import { AdvancedDiscordFramework } from './AdvancedDiscordFramework';
import { Logger } from './Logger';
import { ConfigManager } from './ConfigManager';
import { EventEmitter } from './EventEmitter';

export abstract class BaseModule extends EventEmitter {
    protected framework: AdvancedDiscordFramework;
    protected logger: Logger;
    protected config: ConfigManager;
    protected isInitialized: boolean = false;

    constructor(framework: AdvancedDiscordFramework) {
        super();
        this.framework = framework;
        this.logger = framework.getLogger();
        this.config = framework.getConfig();
    }

    public abstract initialize(): Promise<void>;
    public abstract destroy(): Promise<void>;

    protected async beforeInitialize(): Promise<void> {
        // Override in subclasses if needed
    }

    protected async afterInitialize(): Promise<void> {
        // Override in subclasses if needed
    }

    protected async beforeDestroy(): Promise<void> {
        // Override in subclasses if needed
    }

    protected async afterDestroy(): Promise<void> {
        // Override in subclasses if needed
    }

    public async init(): Promise<void> {
        if (this.isInitialized) return;

        try {
            await this.beforeInitialize();
            await this.initialize();
            await this.afterInitialize();
            this.isInitialized = true;
            this.logger.debug(`Module ${this.constructor.name} initialized`);
        } catch (error) {
            this.logger.error(`Failed to initialize module ${this.constructor.name}:`, error);
            throw error;
        }
    }

    public async cleanup(): Promise<void> {
        if (!this.isInitialized) return;

        try {
            await this.beforeDestroy();
            await this.destroy();
            await this.afterDestroy();
            this.isInitialized = false;
            this.logger.debug(`Module ${this.constructor.name} destroyed`);
        } catch (error) {
            this.logger.error(`Failed to destroy module ${this.constructor.name}:`, error);
            throw error;
        }
    }

    public getFramework(): AdvancedDiscordFramework {
        return this.framework;
    }

    public getLogger(): Logger {
        return this.logger;
    }

    public getConfig(): ConfigManager {
        return this.config;
    }

    public isReady(): boolean {
        return this.isInitialized;
    }
}