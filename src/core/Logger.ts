import winston from 'winston';
import { LoggingConfiguration } from '@types/index';

export class Logger {
    private logger: winston.Logger;
    private config: LoggingConfiguration;

    constructor(config?: LoggingConfiguration) {
        this.config = {
            level: 'info',
            format: 'combined',
            transports: [
                { type: 'console', options: {} }
            ],
            ...config
        };

        this.setupLogger();
    }

    private setupLogger(): void {
        const transports: winston.transport[] = [];

        this.config.transports.forEach(transportConfig => {
            switch (transportConfig.type) {
                case 'console':
                    transports.push(new winston.transports.Console({
                        format: this.getFormat(),
                        ...transportConfig.options
                    }));
                    break;
                case 'file':
                    transports.push(new winston.transports.File({
                        format: this.getFormat(),
                        filename: 'bot.log',
                        ...transportConfig.options
                    }));
                    break;
            }
        });

        this.logger = winston.createLogger({
            level: this.config.level,
            transports,
            exitOnError: false,
            handleExceptions: true,
            handleRejections: true
        });
    }

    private getFormat(): winston.Logform.Format {
        const baseFormat = winston.format.combine(
            winston.format.timestamp(),
            winston.format.errors({ stack: true })
        );

        switch (this.config.format) {
            case 'json':
                return winston.format.combine(
                    baseFormat,
                    winston.format.json()
                );
            case 'simple':
                return winston.format.combine(
                    baseFormat,
                    winston.format.simple()
                );
            case 'combined':
            default:
                return winston.format.combine(
                    baseFormat,
                    winston.format.colorize(),
                    winston.format.printf(({ timestamp, level, message, stack, ...meta }) => {
                        let log = `${timestamp} [${level}]: ${message}`;
                        if (stack) log += `\n${stack}`;
                        if (Object.keys(meta).length > 0) {
                            log += `\n${JSON.stringify(meta, null, 2)}`;
                        }
                        return log;
                    })
                );
        }
    }

    public error(message: string, error?: Error | any, meta?: any): void {
        if (error instanceof Error) {
            this.logger.error(message, { error: error.message, stack: error.stack, ...meta });
        } else if (error) {
            this.logger.error(message, { error, ...meta });
        } else {
            this.logger.error(message, meta);
        }
    }

    public warn(message: string, meta?: any): void {
        this.logger.warn(message, meta);
    }

    public info(message: string, meta?: any): void {
        this.logger.info(message, meta);
    }

    public debug(message: string, meta?: any): void {
        this.logger.debug(message, meta);
    }

    public verbose(message: string, meta?: any): void {
        this.logger.verbose(message, meta);
    }

    public log(level: string, message: string, meta?: any): void {
        this.logger.log(level, message, meta);
    }

    public child(meta: any): Logger {
        const childLogger = new Logger(this.config);
        childLogger.logger = this.logger.child(meta);
        return childLogger;
    }

    public setLevel(level: string): void {
        this.logger.level = level;
    }

    public getLevel(): string {
        return this.logger.level;
    }

    public profile(id: string, meta?: any): void {
        this.logger.profile(id, meta);
    }

    public startTimer(): winston.Profiler {
        return this.logger.startTimer();
    }
}