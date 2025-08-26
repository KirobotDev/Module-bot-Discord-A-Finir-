import { BotConfiguration } from '@types/index';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';

export class ConfigManager {
    private config: BotConfiguration;
    private defaults: BotConfiguration;

    constructor(initialConfig?: BotConfiguration) {
        this.defaults = this.getDefaults();
        this.config = this.mergeConfigs(this.defaults, this.loadFromFile(), initialConfig || {});
        this.loadFromEnvironment();
    }

    private getDefaults(): BotConfiguration {
        return {
            presence: {
                enabled: false,
                activities: [],
                status: 'online',
                afk: false,
                rotation: {
                    enabled: false,
                    interval: 30000
                }
            },
            voice: {
                autoJoin: false,
                autoCamera: false,
                autoStreaming: false,
                quality: 'high',
                bitrate: 128000,
                channels: 2,
                sampleRate: 48000,
                frameSize: 960
            },
            streaming: {
                enabled: false,
                platforms: [],
                quality: {
                    resolution: '1280x720',
                    fps: 30,
                    bitrate: 2500,
                    codec: 'libx264'
                },
                encoding: {
                    preset: 'ultrafast',
                    tune: 'zerolatency',
                    profile: 'baseline',
                    level: '3.1',
                    pixelFormat: 'yuv420p'
                },
                rtmp: {
                    enabled: false,
                    port: 1935,
                    path: '/live'
                },
                webrtc: {
                    enabled: false,
                    iceServers: [
                        { urls: 'stun:stun.l.google.com:19302' }
                    ]
                }
            },
            camera: {
                enabled: false,
                device: 'default',
                resolution: '1280x720',
                fps: 30,
                format: 'mjpeg',
                effects: [],
                recording: {
                    enabled: false,
                    format: 'mp4',
                    quality: 'high',
                    autoSave: true
                }
            },
            database: {
                type: 'file',
                options: {
                    path: './data'
                },
                collections: ['guilds', 'users', 'settings'],
                indexes: []
            },
            web: {
                enabled: false,
                port: 3000,
                host: '0.0.0.0',
                ssl: {
                    enabled: false
                },
                cors: {
                    enabled: true,
                    origins: ['*']
                },
                rateLimit: {
                    enabled: true,
                    windowMs: 15 * 60 * 1000,
                    max: 100
                },
                dashboard: {
                    enabled: false,
                    path: '/dashboard'
                }
            },
            logging: {
                level: 'info',
                format: 'combined',
                transports: [
                    { type: 'console', options: {} }
                ]
            },
            security: {
                encryption: {
                    enabled: false,
                    algorithm: 'aes-256-gcm'
                },
                rateLimit: {
                    enabled: true,
                    points: 5,
                    duration: 60
                },
                permissions: {
                    enabled: true
                }
            },
            plugins: []
        };
    }

    private loadFromFile(): BotConfiguration {
        const configPaths = [
            './bot.config.json',
            './config.json',
            './package.json'
        ];

        for (const configPath of configPaths) {
            if (existsSync(resolve(configPath))) {
                try {
                    const fileContent = readFileSync(resolve(configPath), 'utf8');
                    const parsed = JSON.parse(fileContent);
                    
                    if (configPath.endsWith('package.json')) {
                        return parsed.botConfig || {};
                    }
                    
                    return parsed;
                } catch (error) {
                    console.warn(`Failed to load config from ${configPath}:`, error);
                }
            }
        }

        return {};
    }

    private loadFromEnvironment(): void {
        const envMappings = {
            'DISCORD_TOKEN': 'token',
            'DISCORD_CLIENT_ID': 'clientId',
            'DISCORD_GUILD_ID': 'guildId',
            'BOT_PREFIX': 'prefix',
            'LOG_LEVEL': 'logging.level',
            'WEB_PORT': 'web.port',
            'WEB_HOST': 'web.host',
            'DATABASE_URL': 'database.url',
            'REDIS_URL': 'cache.url',
            'STREAM_QUALITY': 'streaming.quality.resolution',
            'CAMERA_DEVICE': 'camera.device',
            'AUTO_CAMERA': 'voice.autoCamera',
            'AUTO_STREAMING': 'voice.autoStreaming'
        };

        Object.entries(envMappings).forEach(([envKey, configPath]) => {
            const envValue = process.env[envKey];
            if (envValue !== undefined) {
                this.setNestedValue(this.config, configPath, this.parseEnvValue(envValue));
            }
        });
    }

    private parseEnvValue(value: string): any {
        if (value.toLowerCase() === 'true') return true;
        if (value.toLowerCase() === 'false') return false;
        if (/^\d+$/.test(value)) return parseInt(value, 10);
        if (/^\d+\.\d+$/.test(value)) return parseFloat(value);
        try {
            return JSON.parse(value);
        } catch {
            return value;
        }
    }

    private setNestedValue(obj: any, path: string, value: any): void {
        const keys = path.split('.');
        let current = obj;
        
        for (let i = 0; i < keys.length - 1; i++) {
            const key = keys[i];
            if (!(key in current) || typeof current[key] !== 'object') {
                current[key] = {};
            }
            current = current[key];
        }
        
        current[keys[keys.length - 1]] = value;
    }

    private mergeConfigs(...configs: BotConfiguration[]): BotConfiguration {
        return configs.reduce((merged, config) => {
            return this.deepMerge(merged, config);
        }, {});
    }

    private deepMerge(target: any, source: any): any {
        const result = { ...target };
        
        Object.keys(source).forEach(key => {
            if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
                result[key] = this.deepMerge(result[key] || {}, source[key]);
            } else {
                result[key] = source[key];
            }
        });
        
        return result;
    }

    public get<T = any>(path: string, defaultValue?: T): T {
        const keys = path.split('.');
        let current: any = this.config;
        
        for (const key of keys) {
            if (current && typeof current === 'object' && key in current) {
                current = current[key];
            } else {
                return defaultValue as T;
            }
        }
        
        return current as T;
    }

    public set(path: string, value: any): void {
        this.setNestedValue(this.config, path, value);
    }

    public has(path: string): boolean {
        return this.get(path) !== undefined;
    }

    public getAll(): BotConfiguration {
        return { ...this.config };
    }

    public update(updates: Partial<BotConfiguration>): void {
        this.config = this.deepMerge(this.config, updates);
    }

    public reset(): void {
        this.config = { ...this.defaults };
    }

    public validate(): boolean {
        const required = ['token'];
        return required.every(key => this.has(key));
    }

    public getSchema(): any {
        return {
            type: 'object',
            properties: {
                token: { type: 'string' },
                clientId: { type: 'string' },
                guildId: { type: 'string' },
                intents: { type: 'array', items: { type: 'number' } },
                presence: {
                    type: 'object',
                    properties: {
                        enabled: { type: 'boolean' },
                        activities: { type: 'array' },
                        status: { type: 'string', enum: ['online', 'idle', 'dnd', 'invisible'] }
                    }
                }
            },
            required: ['token']
        };
    }
}