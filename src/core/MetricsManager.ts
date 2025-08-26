import { MetricData } from '@types/index';
import { EventEmitter } from './EventEmitter';

export class MetricsManager extends EventEmitter {
    private metrics: Map<string, MetricData[]> = new Map();
    private aggregates: Map<string, any> = new Map();
    private config: any;
    private cleanupInterval?: NodeJS.Timeout;

    constructor(config?: any) {
        super();
        this.config = {
            retention: 24 * 60 * 60 * 1000, // 24 hours
            maxPoints: 10000,
            aggregationInterval: 60000, // 1 minute
            ...config
        };

        this.startCleanup();
        this.startAggregation();
    }

    private startCleanup(): void {
        this.cleanupInterval = setInterval(() => {
            this.cleanup();
        }, this.config.retention / 24); // Clean up every hour
    }

    private startAggregation(): void {
        setInterval(() => {
            this.aggregate();
        }, this.config.aggregationInterval);
    }

    public recordMetric(name: string, value: number, tags?: Record<string, string>): void {
        const metric: MetricData = {
            name,
            value,
            tags: tags || {},
            timestamp: Date.now()
        };

        if (!this.metrics.has(name)) {
            this.metrics.set(name, []);
        }

        const metricArray = this.metrics.get(name)!;
        metricArray.push(metric);

        // Limit the number of data points
        if (metricArray.length > this.config.maxPoints) {
            metricArray.splice(0, metricArray.length - this.config.maxPoints);
        }

        this.emit('metric:recorded', metric);
    }

    public getMetrics(name: string, since?: number): MetricData[] {
        const metrics = this.metrics.get(name) || [];
        
        if (since) {
            return metrics.filter(m => m.timestamp >= since);
        }
        
        return [...metrics];
    }

    public getMetricNames(): string[] {
        return Array.from(this.metrics.keys());
    }

    public getLatestValue(name: string): number | undefined {
        const metrics = this.metrics.get(name);
        if (!metrics || metrics.length === 0) return undefined;
        
        return metrics[metrics.length - 1].value;
    }

    public getAverage(name: string, since?: number): number {
        const metrics = this.getMetrics(name, since);
        if (metrics.length === 0) return 0;
        
        const sum = metrics.reduce((acc, m) => acc + m.value, 0);
        return sum / metrics.length;
    }

    public getSum(name: string, since?: number): number {
        const metrics = this.getMetrics(name, since);
        return metrics.reduce((acc, m) => acc + m.value, 0);
    }

    public getMin(name: string, since?: number): number {
        const metrics = this.getMetrics(name, since);
        if (metrics.length === 0) return 0;
        
        return Math.min(...metrics.map(m => m.value));
    }

    public getMax(name: string, since?: number): number {
        const metrics = this.getMetrics(name, since);
        if (metrics.length === 0) return 0;
        
        return Math.max(...metrics.map(m => m.value));
    }

    public getCount(name: string, since?: number): number {
        return this.getMetrics(name, since).length;
    }

    public getRate(name: string, windowMs: number = 60000): number {
        const since = Date.now() - windowMs;
        const count = this.getCount(name, since);
        return count / (windowMs / 1000); // per second
    }

    public getPercentile(name: string, percentile: number, since?: number): number {
        const metrics = this.getMetrics(name, since);
        if (metrics.length === 0) return 0;
        
        const values = metrics.map(m => m.value).sort((a, b) => a - b);
        const index = Math.ceil((percentile / 100) * values.length) - 1;
        return values[Math.max(0, index)];
    }

    public increment(name: string, value: number = 1, tags?: Record<string, string>): void {
        const current = this.getLatestValue(name) || 0;
        this.recordMetric(name, current + value, tags);
    }

    public decrement(name: string, value: number = 1, tags?: Record<string, string>): void {
        this.increment(name, -value, tags);
    }

    public gauge(name: string, value: number, tags?: Record<string, string>): void {
        this.recordMetric(name, value, tags);
    }

    public histogram(name: string, value: number, tags?: Record<string, string>): void {
        this.recordMetric(`${name}.value`, value, tags);
        this.increment(`${name}.count`, 1, tags);
        
        const current = this.getLatestValue(`${name}.sum`) || 0;
        this.recordMetric(`${name}.sum`, current + value, tags);
    }

    public timer(name: string, tags?: Record<string, string>): () => void {
        const start = Date.now();
        
        return () => {
            const duration = Date.now() - start;
            this.histogram(`${name}.duration`, duration, tags);
        };
    }

    public async time<T>(
        name: string,
        fn: () => Promise<T> | T,
        tags?: Record<string, string>
    ): Promise<T> {
        const stopTimer = this.timer(name, tags);
        
        try {
            const result = await fn();
            stopTimer();
            return result;
        } catch (error) {
            stopTimer();
            this.increment(`${name}.error`, 1, tags);
            throw error;
        }
    }

    public createSnapshot(): Record<string, any> {
        const snapshot: Record<string, any> = {};
        
        for (const name of this.getMetricNames()) {
            snapshot[name] = {
                latest: this.getLatestValue(name),
                count: this.getCount(name),
                average: this.getAverage(name),
                min: this.getMin(name),
                max: this.getMax(name),
                sum: this.getSum(name),
                rate: this.getRate(name),
                p50: this.getPercentile(name, 50),
                p95: this.getPercentile(name, 95),
                p99: this.getPercentile(name, 99)
            };
        }
        
        return snapshot;
    }

    public getAggregates(): Record<string, any> {
        return { ...this.aggregates };
    }

    private aggregate(): void {
        const now = Date.now();
        const windowStart = now - this.config.aggregationInterval;
        
        for (const name of this.getMetricNames()) {
            const windowMetrics = this.getMetrics(name, windowStart);
            
            if (windowMetrics.length > 0) {
                this.aggregates.set(name, {
                    timestamp: now,
                    count: windowMetrics.length,
                    sum: this.getSum(name, windowStart),
                    average: this.getAverage(name, windowStart),
                    min: this.getMin(name, windowStart),
                    max: this.getMax(name, windowStart),
                    rate: this.getRate(name, this.config.aggregationInterval)
                });
            }
        }
        
        this.emit('metrics:aggregated', this.aggregates);
    }

    private cleanup(): void {
        const cutoff = Date.now() - this.config.retention;
        let totalRemoved = 0;
        
        for (const [name, metrics] of this.metrics) {
            const originalLength = metrics.length;
            const filtered = metrics.filter(m => m.timestamp >= cutoff);
            
            if (filtered.length !== originalLength) {
                this.metrics.set(name, filtered);
                totalRemoved += originalLength - filtered.length;
            }
        }
        
        if (totalRemoved > 0) {
            this.emit('metrics:cleaned', { removed: totalRemoved });
        }
    }

    public clear(name?: string): void {
        if (name) {
            this.metrics.delete(name);
            this.aggregates.delete(name);
        } else {
            this.metrics.clear();
            this.aggregates.clear();
        }
    }

    public export(format: 'json' | 'prometheus' = 'json'): string {
        if (format === 'prometheus') {
            return this.exportPrometheus();
        }
        
        return JSON.stringify(this.createSnapshot(), null, 2);
    }

    private exportPrometheus(): string {
        let output = '';
        
        for (const name of this.getMetricNames()) {
            const latest = this.getLatestValue(name);
            if (latest !== undefined) {
                output += `# TYPE ${name} gauge\n`;
                output += `${name} ${latest}\n`;
            }
        }
        
        return output;
    }

    public destroy(): void {
        if (this.cleanupInterval) {
            clearInterval(this.cleanupInterval);
        }
        
        this.clear();
        this.removeAllListeners();
    }
}