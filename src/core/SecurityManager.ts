import { AdvancedDiscordFramework } from './AdvancedDiscordFramework';
import { BaseModule } from './BaseModule';
import { RateLimiterMemory } from 'rate-limiter-flexible';
import crypto from 'crypto';

export class SecurityManager extends BaseModule {
    private rateLimiters: Map<string, RateLimiterMemory> = new Map();
    private encryptionKey?: Buffer;
    private violations: Map<string, any[]> = new Map();

    constructor(framework: AdvancedDiscordFramework) {
        super(framework);
    }

    public async initialize(): Promise<void> {
        const securityConfig = this.config.get('security', {});
        
        if (securityConfig.encryption?.enabled) {
            this.setupEncryption(securityConfig.encryption);
        }
        
        if (securityConfig.rateLimit?.enabled) {
            this.setupRateLimiting(securityConfig.rateLimit);
        }
    }

    public async destroy(): Promise<void> {
        this.rateLimiters.clear();
        this.violations.clear();
    }

    private setupEncryption(config: any): void {
        if (config.key) {
            this.encryptionKey = Buffer.from(config.key, 'hex');
        } else {
            this.encryptionKey = crypto.randomBytes(32);
            this.logger.warn('Generated new encryption key. Store this securely:', this.encryptionKey.toString('hex'));
        }
    }

    private setupRateLimiting(config: any): void {
        const defaultLimiter = new RateLimiterMemory({
            points: config.points || 5,
            duration: config.duration || 60,
            blockDuration: config.blockDuration || 60
        });

        this.rateLimiters.set('default', defaultLimiter);

        const commandLimiter = new RateLimiterMemory({
            points: 10,
            duration: 60,
            blockDuration: 30
        });

        this.rateLimiters.set('commands', commandLimiter);

        const voiceLimiter = new RateLimiterMemory({
            points: 3,
            duration: 60,
            blockDuration: 120
        });

        this.rateLimiters.set('voice', voiceLimiter);
    }

    public async checkRateLimit(key: string, identifier: string, limiterName: string = 'default'): Promise<boolean> {
        const limiter = this.rateLimiters.get(limiterName);
        if (!limiter) return true;

        try {
            await limiter.consume(`${key}:${identifier}`);
            return true;
        } catch (rejRes) {
            this.recordViolation(identifier, 'rate_limit', {
                limiter: limiterName,
                key,
                remainingPoints: rejRes.remainingPoints,
                msBeforeNext: rejRes.msBeforeNext
            });
            return false;
        }
    }

    public encrypt(data: string): string | null {
        if (!this.encryptionKey) return null;

        try {
            const iv = crypto.randomBytes(16);
            const cipher = crypto.createCipher('aes-256-gcm', this.encryptionKey);
            cipher.setAAD(Buffer.from('additional-data'));
            
            let encrypted = cipher.update(data, 'utf8', 'hex');
            encrypted += cipher.final('hex');
            
            const authTag = cipher.getAuthTag();
            
            return iv.toString('hex') + ':' + authTag.toString('hex') + ':' + encrypted;
        } catch (error) {
            this.logger.error('Encryption error:', error);
            return null;
        }
    }

    public decrypt(encryptedData: string): string | null {
        if (!this.encryptionKey) return null;

        try {
            const parts = encryptedData.split(':');
            if (parts.length !== 3) return null;

            const iv = Buffer.from(parts[0], 'hex');
            const authTag = Buffer.from(parts[1], 'hex');
            const encrypted = parts[2];

            const decipher = crypto.createDecipher('aes-256-gcm', this.encryptionKey);
            decipher.setAAD(Buffer.from('additional-data'));
            decipher.setAuthTag(authTag);

            let decrypted = decipher.update(encrypted, 'hex', 'utf8');
            decrypted += decipher.final('utf8');

            return decrypted;
        } catch (error) {
            this.logger.error('Decryption error:', error);
            return null;
        }
    }

    public hash(data: string, salt?: string): string {
        const actualSalt = salt || crypto.randomBytes(16).toString('hex');
        const hash = crypto.pbkdf2Sync(data, actualSalt, 10000, 64, 'sha512');
        return actualSalt + ':' + hash.toString('hex');
    }

    public verifyHash(data: string, hashedData: string): boolean {
        try {
            const parts = hashedData.split(':');
            if (parts.length !== 2) return false;

            const salt = parts[0];
            const hash = parts[1];
            const newHash = crypto.pbkdf2Sync(data, salt, 10000, 64, 'sha512').toString('hex');

            return hash === newHash;
        } catch (error) {
            this.logger.error('Hash verification error:', error);
            return false;
        }
    }

    public generateToken(length: number = 32): string {
        return crypto.randomBytes(length).toString('hex');
    }

    public generateSecureId(): string {
        return crypto.randomUUID();
    }

    public recordViolation(identifier: string, type: string, metadata: any = {}): void {
        if (!this.violations.has(identifier)) {
            this.violations.set(identifier, []);
        }

        const violation = {
            type,
            metadata,
            timestamp: Date.now()
        };

        const userViolations = this.violations.get(identifier)!;
        userViolations.push(violation);

        if (userViolations.length > 100) {
            userViolations.splice(0, userViolations.length - 100);
        }

        this.framework.databaseManager.log('security_violation', `${type} violation by ${identifier}`, metadata);

        if (userViolations.length >= 10) {
            this.handleRepeatedViolations(identifier);
        }
    }

    private async handleRepeatedViolations(identifier: string): Promise<void> {
        const violations = this.violations.get(identifier) || [];
        const recentViolations = violations.filter(v => Date.now() - v.timestamp < 3600000); // Last hour

        if (recentViolations.length >= 5) {
            this.logger.warn(`User ${identifier} has ${recentViolations.length} violations in the last hour`);
            
            // Could implement automatic actions here like temporary bans
            this.emit('repeatedViolations', {
                identifier,
                violations: recentViolations,
                totalViolations: violations.length
            });
        }
    }

    public getViolations(identifier: string): any[] {
        return this.violations.get(identifier) || [];
    }

    public clearViolations(identifier: string): void {
        this.violations.delete(identifier);
    }

    public async validateInput(input: string, type: 'command' | 'message' | 'filename'): Promise<boolean> {
        switch (type) {
            case 'command':
                return /^[a-zA-Z0-9_-]+$/.test(input) && input.length <= 32;
            case 'message':
                return input.length <= 2000 && !this.containsMaliciousContent(input);
            case 'filename':
                return /^[a-zA-Z0-9._-]+$/.test(input) && input.length <= 255;
            default:
                return false;
        }
    }

    private containsMaliciousContent(content: string): boolean {
        const maliciousPatterns = [
            /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
            /javascript:/gi,
            /on\w+\s*=/gi,
            /data:text\/html/gi,
            /vbscript:/gi
        ];

        return maliciousPatterns.some(pattern => pattern.test(content));
    }

    public sanitizeInput(input: string): string {
        return input
            .replace(/[<>]/g, '')
            .replace(/javascript:/gi, '')
            .replace(/on\w+\s*=/gi, '')
            .trim();
    }

    public async auditLog(action: string, userId: string, metadata: any = {}): Promise<void> {
        const logEntry = {
            action,
            userId,
            metadata,
            timestamp: Date.now(),
            ip: metadata.ip || 'unknown'
        };

        await this.framework.databaseManager.log('audit', `${action} by ${userId}`, logEntry);
        this.emit('auditLog', logEntry);
    }

    public createSecureSession(userId: string, expiresIn: number = 3600000): string {
        const sessionData = {
            userId,
            created: Date.now(),
            expires: Date.now() + expiresIn,
            token: this.generateToken()
        };

        const encrypted = this.encrypt(JSON.stringify(sessionData));
        return encrypted || this.generateToken();
    }

    public validateSession(sessionToken: string): { valid: boolean; userId?: string } {
        try {
            const decrypted = this.decrypt(sessionToken);
            if (!decrypted) return { valid: false };

            const sessionData = JSON.parse(decrypted);
            
            if (Date.now() > sessionData.expires) {
                return { valid: false };
            }

            return { valid: true, userId: sessionData.userId };
        } catch (error) {
            return { valid: false };
        }
    }

    public cleanup(): void {
        const oneHourAgo = Date.now() - 3600000;
        
        for (const [identifier, violations] of this.violations) {
            const recentViolations = violations.filter(v => v.timestamp > oneHourAgo);
            
            if (recentViolations.length === 0) {
                this.violations.delete(identifier);
            } else {
                this.violations.set(identifier, recentViolations);
            }
        }
    }
}