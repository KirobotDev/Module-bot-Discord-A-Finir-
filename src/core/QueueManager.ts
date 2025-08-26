import { QueueJob } from '@types/index';
import { EventEmitter } from './EventEmitter';

export class QueueManager extends EventEmitter {
    private queues: Map<string, QueueJob[]> = new Map();
    private processing: Map<string, boolean> = new Map();
    private workers: Map<string, (job: QueueJob) => Promise<void>> = new Map();
    private config: any;
    private stats = {
        processed: 0,
        failed: 0,
        retries: 0,
        active: 0
    };

    constructor(config?: any) {
        super();
        this.config = {
            concurrency: 1,
            retryDelay: 5000,
            maxRetries: 3,
            ...config
        };
    }

    public createQueue(name: string, worker: (job: QueueJob) => Promise<void>): void {
        if (this.queues.has(name)) {
            throw new Error(`Queue ${name} already exists`);
        }

        this.queues.set(name, []);
        this.workers.set(name, worker);
        this.processing.set(name, false);
    }

    public add(queueName: string, jobData: any, options?: {
        priority?: number;
        delay?: number;
        maxAttempts?: number;
    }): string {
        const queue = this.queues.get(queueName);
        if (!queue) {
            throw new Error(`Queue ${queueName} does not exist`);
        }

        const job: QueueJob = {
            id: this.generateJobId(),
            type: queueName,
            data: jobData,
            priority: options?.priority || 0,
            attempts: 0,
            maxAttempts: options?.maxAttempts || this.config.maxRetries,
            delay: options?.delay,
            created: Date.now()
        };

        if (job.delay && job.delay > 0) {
            setTimeout(() => {
                this.addJobToQueue(queueName, job);
            }, job.delay);
        } else {
            this.addJobToQueue(queueName, job);
        }

        return job.id;
    }

    private addJobToQueue(queueName: string, job: QueueJob): void {
        const queue = this.queues.get(queueName)!;
        queue.push(job);
        queue.sort((a, b) => b.priority - a.priority);
        
        this.emit('job:added', { queueName, job });
        this.processQueue(queueName);
    }

    private async processQueue(queueName: string): Promise<void> {
        if (this.processing.get(queueName)) {
            return;
        }

        const queue = this.queues.get(queueName);
        const worker = this.workers.get(queueName);
        
        if (!queue || !worker || queue.length === 0) {
            return;
        }

        this.processing.set(queueName, true);

        while (queue.length > 0) {
            const job = queue.shift()!;
            await this.processJob(queueName, job, worker);
        }

        this.processing.set(queueName, false);
    }

    private async processJob(
        queueName: string,
        job: QueueJob,
        worker: (job: QueueJob) => Promise<void>
    ): Promise<void> {
        this.stats.active++;
        this.emit('job:started', { queueName, job });

        try {
            await worker(job);
            this.stats.processed++;
            this.stats.active--;
            this.emit('job:completed', { queueName, job });
        } catch (error) {
            this.stats.active--;
            job.attempts++;

            if (job.attempts < job.maxAttempts) {
                this.stats.retries++;
                this.emit('job:retry', { queueName, job, error });
                
                setTimeout(() => {
                    this.addJobToQueue(queueName, job);
                }, this.config.retryDelay);
            } else {
                this.stats.failed++;
                this.emit('job:failed', { queueName, job, error });
            }
        }
    }

    public pause(queueName: string): void {
        this.processing.set(queueName, true);
        this.emit('queue:paused', { queueName });
    }

    public resume(queueName: string): void {
        this.processing.set(queueName, false);
        this.processQueue(queueName);
        this.emit('queue:resumed', { queueName });
    }

    public clear(queueName: string): number {
        const queue = this.queues.get(queueName);
        if (!queue) return 0;

        const count = queue.length;
        queue.length = 0;
        this.emit('queue:cleared', { queueName, count });
        return count;
    }

    public remove(queueName: string, jobId: string): boolean {
        const queue = this.queues.get(queueName);
        if (!queue) return false;

        const index = queue.findIndex(job => job.id === jobId);
        if (index === -1) return false;

        const job = queue.splice(index, 1)[0];
        this.emit('job:removed', { queueName, job });
        return true;
    }

    public getJob(queueName: string, jobId: string): QueueJob | undefined {
        const queue = this.queues.get(queueName);
        if (!queue) return undefined;

        return queue.find(job => job.id === jobId);
    }

    public getJobs(queueName: string, status?: 'waiting' | 'active' | 'completed' | 'failed'): QueueJob[] {
        const queue = this.queues.get(queueName);
        if (!queue) return [];

        return [...queue];
    }

    public getQueueInfo(queueName: string): any {
        const queue = this.queues.get(queueName);
        if (!queue) return null;

        return {
            name: queueName,
            waiting: queue.length,
            active: this.processing.get(queueName) ? 1 : 0,
            paused: this.processing.get(queueName) === true
        };
    }

    public getAllQueues(): string[] {
        return Array.from(this.queues.keys());
    }

    public getStats(): typeof this.stats {
        return { ...this.stats };
    }

    public resetStats(): void {
        this.stats = {
            processed: 0,
            failed: 0,
            retries: 0,
            active: 0
        };
    }

    private generateJobId(): string {
        return `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    public obliterate(queueName: string): void {
        this.clear(queueName);
        this.queues.delete(queueName);
        this.workers.delete(queueName);
        this.processing.delete(queueName);
        this.emit('queue:obliterated', { queueName });
    }

    public getJobCounts(queueName: string): {
        waiting: number;
        active: number;
        completed: number;
        failed: number;
    } {
        const queue = this.queues.get(queueName);
        
        return {
            waiting: queue ? queue.length : 0,
            active: this.processing.get(queueName) ? 1 : 0,
            completed: 0, // Would need to track this separately
            failed: 0     // Would need to track this separately
        };
    }

    public async drain(queueName: string): Promise<void> {
        return new Promise((resolve) => {
            const checkEmpty = () => {
                const queue = this.queues.get(queueName);
                if (!queue || (queue.length === 0 && !this.processing.get(queueName))) {
                    resolve();
                } else {
                    setTimeout(checkEmpty, 100);
                }
            };
            checkEmpty();
        });
    }

    public async close(): Promise<void> {
        const queueNames = Array.from(this.queues.keys());
        
        for (const queueName of queueNames) {
            this.pause(queueName);
            await this.drain(queueName);
        }
        
        this.removeAllListeners();
    }
}