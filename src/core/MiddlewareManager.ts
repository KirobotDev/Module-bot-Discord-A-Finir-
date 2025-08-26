import { Middleware } from '@types/index';

export class MiddlewareManager {
    private middlewares: Map<string, Middleware[]> = new Map();
    private globalMiddlewares: Middleware[] = [];

    public use(middleware: Middleware, event?: string): void {
        if (event) {
            if (!this.middlewares.has(event)) {
                this.middlewares.set(event, []);
            }
            this.middlewares.get(event)!.push(middleware);
            this.middlewares.get(event)!.sort((a, b) => b.priority - a.priority);
        } else {
            this.globalMiddlewares.push(middleware);
            this.globalMiddlewares.sort((a, b) => b.priority - a.priority);
        }
    }

    public async execute(event: string, context: any, next: () => Promise<void>): Promise<void> {
        const eventMiddlewares = this.middlewares.get(event) || [];
        const allMiddlewares = [...this.globalMiddlewares, ...eventMiddlewares];
        
        if (allMiddlewares.length === 0) {
            return await next();
        }

        let index = 0;
        
        const executeNext = async (): Promise<void> => {
            if (index >= allMiddlewares.length) {
                return await next();
            }
            
            const middleware = allMiddlewares[index++];
            await middleware.execute(context, executeNext);
        };
        
        await executeNext();
    }

    public remove(middlewareName: string, event?: string): boolean {
        if (event) {
            const middlewares = this.middlewares.get(event);
            if (middlewares) {
                const index = middlewares.findIndex(m => m.name === middlewareName);
                if (index >= 0) {
                    middlewares.splice(index, 1);
                    return true;
                }
            }
        } else {
            const index = this.globalMiddlewares.findIndex(m => m.name === middlewareName);
            if (index >= 0) {
                this.globalMiddlewares.splice(index, 1);
                return true;
            }
        }
        return false;
    }

    public clear(event?: string): void {
        if (event) {
            this.middlewares.delete(event);
        } else {
            this.globalMiddlewares = [];
            this.middlewares.clear();
        }
    }

    public getMiddlewares(event?: string): Middleware[] {
        if (event) {
            return [...this.globalMiddlewares, ...(this.middlewares.get(event) || [])];
        }
        return [...this.globalMiddlewares];
    }

    public hasMiddleware(middlewareName: string, event?: string): boolean {
        const middlewares = this.getMiddlewares(event);
        return middlewares.some(m => m.name === middlewareName);
    }

    public getMiddlewareCount(event?: string): number {
        return this.getMiddlewares(event).length;
    }

    public createMiddleware(
        name: string,
        execute: (context: any, next: () => Promise<void>) => Promise<void>,
        priority: number = 0
    ): Middleware {
        return {
            name,
            priority,
            execute
        };
    }

    public timing(name: string = 'timing'): Middleware {
        return this.createMiddleware(name, async (context, next) => {
            const start = Date.now();
            await next();
            const duration = Date.now() - start;
            context.timing = { ...context.timing, [name]: duration };
        }, 1000);
    }

    public logging(name: string = 'logging'): Middleware {
        return this.createMiddleware(name, async (context, next) => {
            console.log(`[${name}] Before:`, context);
            await next();
            console.log(`[${name}] After:`, context);
        }, 900);
    }

    public rateLimit(
        name: string,
        maxRequests: number,
        windowMs: number
    ): Middleware {
        const requests = new Map<string, number[]>();
        
        return this.createMiddleware(name, async (context, next) => {
            const key = context.userId || context.ip || 'anonymous';
            const now = Date.now();
            
            if (!requests.has(key)) {
                requests.set(key, []);
            }
            
            const userRequests = requests.get(key)!;
            const validRequests = userRequests.filter(time => now - time < windowMs);
            
            if (validRequests.length >= maxRequests) {
                throw new Error('Rate limit exceeded');
            }
            
            validRequests.push(now);
            requests.set(key, validRequests);
            
            await next();
        }, 800);
    }

    public authentication(name: string = 'auth'): Middleware {
        return this.createMiddleware(name, async (context, next) => {
            if (!context.user && !context.interaction?.user) {
                throw new Error('Authentication required');
            }
            await next();
        }, 700);
    }

    public validation(
        name: string,
        validator: (context: any) => boolean | Promise<boolean>
    ): Middleware {
        return this.createMiddleware(name, async (context, next) => {
            const isValid = await validator(context);
            if (!isValid) {
                throw new Error('Validation failed');
            }
            await next();
        }, 600);
    }

    public errorHandler(name: string = 'errorHandler'): Middleware {
        return this.createMiddleware(name, async (context, next) => {
            try {
                await next();
            } catch (error) {
                console.error(`Error in ${name}:`, error);
                context.error = error;
                throw error;
            }
        }, -1000);
    }

    public cors(name: string = 'cors', origins: string[] = ['*']): Middleware {
        return this.createMiddleware(name, async (context, next) => {
            if (context.req && context.res) {
                const origin = context.req.headers.origin;
                if (origins.includes('*') || origins.includes(origin)) {
                    context.res.setHeader('Access-Control-Allow-Origin', origin || '*');
                    context.res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
                    context.res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
                }
            }
            await next();
        }, 500);
    }
}