import { HealthCheck } from '@types/index';
import { AdvancedDiscordFramework } from './AdvancedDiscordFramework';
import { EventEmitter } from './EventEmitter';

export class HealthManager extends EventEmitter {
    private framework: AdvancedDiscordFramework;
    private checks: Map<string, () => Promise<HealthCheck>> = new Map();
    private lastResults: Map<string, HealthCheck> = new Map();
    private config: any;

    constructor(framework: AdvancedDiscordFramework, config?: any) {
        super();
        this.framework = framework;
        this.config = {
            interval: 60000, // 1 minute
            timeout: 10000,  // 10 seconds
            ...config
        };

        this.setupDefaultChecks();
    }

    private setupDefaultChecks(): void {
        this.addCheck('discord', async () => {
            const client = this.framework.getClient();
            const isReady = client.readyAt !== null;
            const ping = client.ws.ping;
            
            return {
                service: 'discord',
                status: isReady && ping < 1000 ? 'healthy' : 'unhealthy',
                message: isReady ? `Connected with ${ping}ms ping` : 'Not connected',
                timestamp: Date.now(),
                details: {
                    ready: isReady,
                    ping,
                    guilds: client.guilds.cache.size,
                    users: client.users.cache.size
                }
            };
        });

        this.addCheck('memory', async () => {
            const usage = process.memoryUsage();
            const totalMB = Math.round(usage.heapTotal / 1024 / 1024);
            const usedMB = Math.round(usage.heapUsed / 1024 / 1024);
            const usagePercent = (usedMB / totalMB) * 100;
            
            let status: 'healthy' | 'unhealthy' | 'degraded' = 'healthy';
            if (usagePercent > 90) status = 'unhealthy';
            else if (usagePercent > 75) status = 'degraded';
            
            return {
                service: 'memory',
                status,
                message: `${usedMB}MB / ${totalMB}MB (${usagePercent.toFixed(1)}%)`,
                timestamp: Date.now(),
                details: {
                    heapUsed: usage.heapUsed,
                    heapTotal: usage.heapTotal,
                    external: usage.external,
                    rss: usage.rss,
                    usagePercent
                }
            };
        });

        this.addCheck('voice', async () => {
            const connectionCount = this.framework.voiceManager.getConnectionCount();
            const connections = this.framework.voiceManager.getAllConnections();
            
            let healthyConnections = 0;
            for (const connection of connections) {
                if (connection.status === 'ready') {
                    healthyConnections++;
                }
            }
            
            const status = connectionCount === 0 ? 'healthy' : 
                          healthyConnections === connectionCount ? 'healthy' : 'degraded';
            
            return {
                service: 'voice',
                status,
                message: `${healthyConnections}/${connectionCount} connections healthy`,
                timestamp: Date.now(),
                details: {
                    total: connectionCount,
                    healthy: healthyConnections,
                    connections: connections.map(c => ({
                        guildId: c.guildId,
                        status: c.status
                    }))
                }
            };
        });

        this.addCheck('database', async () => {
            try {
                await this.framework.databaseManager.healthCheck();
                return {
                    service: 'database',
                    status: 'healthy' as const,
                    message: 'Database connection healthy',
                    timestamp: Date.now()
                };
            } catch (error) {
                return {
                    service: 'database',
                    status: 'unhealthy' as const,
                    message: `Database error: ${error instanceof Error ? error.message : 'Unknown error'}`,
                    timestamp: Date.now(),
                    details: { error: error instanceof Error ? error.message : String(error) }
                };
            }
        });

        this.addCheck('streaming', async () => {
            const streamCount = this.framework.streamingManager.getStreamCount();
            const streams = this.framework.streamingManager.getAllStreams();
            
            let activeStreams = 0;
            for (const stream of streams) {
                if (stream.status === 'active') {
                    activeStreams++;
                }
            }
            
            return {
                service: 'streaming',
                status: 'healthy' as const,
                message: `${activeStreams}/${streamCount} streams active`,
                timestamp: Date.now(),
                details: {
                    total: streamCount,
                    active: activeStreams,
                    streams: streams.map(s => ({
                        id: s.id,
                        status: s.status,
                        platform: s.platform
                    }))
                }
            };
        });

        this.addCheck('camera', async () => {
            const cameraCount = this.framework.cameraManager.getCameraCount();
            const cameras = this.framework.cameraManager.getAllCameras();
            
            let activeCameras = 0;
            for (const camera of cameras) {
                if (camera.status === 'active') {
                    activeCameras++;
                }
            }
            
            return {
                service: 'camera',
                status: 'healthy' as const,
                message: `${activeCameras}/${cameraCount} cameras active`,
                timestamp: Date.now(),
                details: {
                    total: cameraCount,
                    active: activeCameras,
                    cameras: cameras.map(c => ({
                        id: c.id,
                        status: c.status,
                        device: c.device
                    }))
                }
            };
        });
    }

    public addCheck(name: string, check: () => Promise<HealthCheck>): void {
        this.checks.set(name, check);
    }

    public removeCheck(name: string): boolean {
        return this.checks.delete(name);
    }

    public async performHealthCheck(name: string): Promise<HealthCheck> {
        const check = this.checks.get(name);
        if (!check) {
            throw new Error(`Health check '${name}' not found`);
        }

        try {
            const result = await Promise.race([
                check(),
                new Promise<HealthCheck>((_, reject) => {
                    setTimeout(() => reject(new Error('Health check timeout')), this.config.timeout);
                })
            ]);

            this.lastResults.set(name, result);
            this.emit('healthCheck', result);
            
            return result;
        } catch (error) {
            const result: HealthCheck = {
                service: name,
                status: 'unhealthy',
                message: error instanceof Error ? error.message : 'Unknown error',
                timestamp: Date.now(),
                details: { error: error instanceof Error ? error.message : String(error) }
            };

            this.lastResults.set(name, result);
            this.emit('healthCheck', result);
            
            return result;
        }
    }

    public async performHealthChecks(): Promise<HealthCheck[]> {
        const checkNames = Array.from(this.checks.keys());
        const results = await Promise.allSettled(
            checkNames.map(name => this.performHealthCheck(name))
        );

        const healthChecks = results.map((result, index) => {
            if (result.status === 'fulfilled') {
                return result.value;
            } else {
                return {
                    service: checkNames[index],
                    status: 'unhealthy' as const,
                    message: result.reason?.message || 'Health check failed',
                    timestamp: Date.now(),
                    details: { error: result.reason?.message || 'Unknown error' }
                };
            }
        });

        this.emit('healthChecks', healthChecks);
        return healthChecks;
    }

    public getLastResult(name: string): HealthCheck | undefined {
        return this.lastResults.get(name);
    }

    public getAllLastResults(): HealthCheck[] {
        return Array.from(this.lastResults.values());
    }

    public getOverallHealth(): {
        status: 'healthy' | 'unhealthy' | 'degraded';
        message: string;
        timestamp: number;
        checks: HealthCheck[];
    } {
        const checks = this.getAllLastResults();
        
        if (checks.length === 0) {
            return {
                status: 'unhealthy',
                message: 'No health checks available',
                timestamp: Date.now(),
                checks: []
            };
        }

        const unhealthyCount = checks.filter(c => c.status === 'unhealthy').length;
        const degradedCount = checks.filter(c => c.status === 'degraded').length;
        
        let status: 'healthy' | 'unhealthy' | 'degraded';
        let message: string;
        
        if (unhealthyCount > 0) {
            status = 'unhealthy';
            message = `${unhealthyCount} service(s) unhealthy`;
        } else if (degradedCount > 0) {
            status = 'degraded';
            message = `${degradedCount} service(s) degraded`;
        } else {
            status = 'healthy';
            message = 'All services healthy';
        }

        return {
            status,
            message,
            timestamp: Date.now(),
            checks
        };
    }

    public isHealthy(): boolean {
        const overall = this.getOverallHealth();
        return overall.status === 'healthy';
    }

    public getHealthSummary(): Record<string, string> {
        const checks = this.getAllLastResults();
        const summary: Record<string, string> = {};
        
        for (const check of checks) {
            summary[check.service] = check.status;
        }
        
        return summary;
    }

    public async waitForHealthy(timeout: number = 30000): Promise<boolean> {
        const start = Date.now();
        
        while (Date.now() - start < timeout) {
            if (this.isHealthy()) {
                return true;
            }
            
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        
        return false;
    }

    public startPeriodicChecks(): void {
        setInterval(async () => {
            await this.performHealthChecks();
        }, this.config.interval);
    }

    public getCheckNames(): string[] {
        return Array.from(this.checks.keys());
    }

    public hasCheck(name: string): boolean {
        return this.checks.has(name);
    }

    public clearResults(): void {
        this.lastResults.clear();
    }
}