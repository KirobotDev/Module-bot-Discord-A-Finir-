import { CacheEntry } from '@types/index';

export class CacheManager {
    private cache: Map<string, CacheEntry> = new Map();
    private timers: Map<string, NodeJS.Timeout> = new Map();
    private config: any;
    private stats = {
        hits: 0,
        misses: 0,
        sets: 0,
        deletes: 0,
        evictions: 0
    };

    constructor(config?: any) {
        this.config = {
            defaultTTL: 300000, // 5 minutes
            maxSize: 1000,
            cleanupInterval: 60000, // 1 minute
            ...config
        };

        this.startCleanupTimer();
    }

    private startCleanupTimer(): void {
        setInterval(() => {
            this.cleanup();
        }, this.config.cleanupInterval);
    }

    public set<T>(key: string, value: T, ttl?: number): void {
        const actualTTL = ttl || this.config.defaultTTL;
        const entry: CacheEntry<T> = {
            key,
            value,
            ttl: actualTTL,
            created: Date.now()
        };

        if (this.cache.has(key)) {
            this.clearTimer(key);
        } else if (this.cache.size >= this.config.maxSize) {
            this.evictOldest();
        }

        this.cache.set(key, entry);
        this.stats.sets++;

        if (actualTTL > 0) {
            const timer = setTimeout(() => {
                this.delete(key);
            }, actualTTL);
            this.timers.set(key, timer);
        }
    }

    public get<T>(key: string): T | undefined {
        const entry = this.cache.get(key) as CacheEntry<T> | undefined;
        
        if (!entry) {
            this.stats.misses++;
            return undefined;
        }

        if (this.isExpired(entry)) {
            this.delete(key);
            this.stats.misses++;
            return undefined;
        }

        this.stats.hits++;
        return entry.value;
    }

    public has(key: string): boolean {
        const entry = this.cache.get(key);
        if (!entry) return false;
        
        if (this.isExpired(entry)) {
            this.delete(key);
            return false;
        }
        
        return true;
    }

    public delete(key: string): boolean {
        const existed = this.cache.has(key);
        this.cache.delete(key);
        this.clearTimer(key);
        
        if (existed) {
            this.stats.deletes++;
        }
        
        return existed;
    }

    public clear(): void {
        this.cache.clear();
        this.timers.forEach(timer => clearTimeout(timer));
        this.timers.clear();
    }

    public keys(): string[] {
        return Array.from(this.cache.keys());
    }

    public values<T>(): T[] {
        return Array.from(this.cache.values()).map(entry => entry.value as T);
    }

    public entries<T>(): [string, T][] {
        return Array.from(this.cache.entries()).map(([key, entry]) => [key, entry.value as T]);)
    }

    public size(): number {
        return this.cache.size;
    }

    public getStats(): typeof this.stats {
        return { ...this.stats };
    }

    public resetStats(): void {
        this.stats = {
            hits: 0,
            misses: 0,
            sets: 0,
            deletes: 0,
            evictions: 0
        };
    }

    public getHitRate(): number {
        const total = this.stats.hits + this.stats.misses;
        return total === 0 ? 0 : this.stats.hits / total;
    }

    public touch(key: string, ttl?: number): boolean {
        const entry = this.cache.get(key);
        if (!entry) return false;

        const actualTTL = ttl || this.config.defaultTTL;
        entry.ttl = actualTTL;
        entry.created = Date.now();

        this.clearTimer(key);
        
        if (actualTTL > 0) {
            const timer = setTimeout(() => {
                this.delete(key);
            }, actualTTL);
            this.timers.set(key, timer);
        }

        return true;
    }

    public getTTL(key: string): number {
        const entry = this.cache.get(key);
        if (!entry) return -1;

        if (entry.ttl <= 0) return -1;

        const remaining = entry.ttl - (Date.now() - entry.created);
        return Math.max(0, remaining);
    }

    public setTTL(key: string, ttl: number): boolean {
        return this.touch(key, ttl);
    }

    public increment(key: string, amount: number = 1): number {
        const current = this.get<number>(key) || 0;
        const newValue = current + amount;
        this.set(key, newValue);
        return newValue;
    }

    public decrement(key: string, amount: number = 1): number {
        return this.increment(key, -amount);
    }

    public getOrSet<T>(key: string, factory: () => T | Promise<T>, ttl?: number): T | Promise<T> {
        if (this.has(key)) {
            return this.get<T>(key)!;
        }

        const value = factory();
        
        if (value instanceof Promise) {
            return value.then(resolvedValue => {
                this.set(key, resolvedValue, ttl);
                return resolvedValue;
            });
        } else {
            this.set(key, value, ttl);
            return value;
        }
    }

    public mget<T>(keys: string[]): (T | undefined)[] {
        return keys.map(key => this.get<T>(key));
    }

    public mset<T>(entries: [string, T, number?][]): void {
        entries.forEach(([key, value, ttl]) => {
            this.set(key, value, ttl);
        });
    }

    public mdelete(keys: string[]): number {
        let deleted = 0;
        keys.forEach(key => {
            if (this.delete(key)) {
                deleted++;
            }
        });
        return deleted;
    }

    public flush(): void {
        this.clear();
        this.resetStats();
    }

    private isExpired(entry: CacheEntry): boolean {
        if (entry.ttl <= 0) return false;
        return Date.now() - entry.created > entry.ttl;
    }

    private clearTimer(key: string): void {
        const timer = this.timers.get(key);
        if (timer) {
            clearTimeout(timer);
            this.timers.delete(key);
        }
    }

    private evictOldest(): void {
        let oldestKey: string | null = null;
        let oldestTime = Date.now();

        for (const [key, entry] of this.cache) {
            if (entry.created < oldestTime) {
                oldestTime = entry.created;
                oldestKey = key;
            }
        }

        if (oldestKey) {
            this.delete(oldestKey);
            this.stats.evictions++;
        }
    }

    private cleanup(): void {
        const now = Date.now();
        const keysToDelete: string[] = [];

        for (const [key, entry] of this.cache) {
            if (this.isExpired(entry)) {
                keysToDelete.push(key);
            }
        }

        keysToDelete.forEach(key => this.delete(key));
    }
}