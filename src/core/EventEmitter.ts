import { EventEmitter as NodeEventEmitter } from 'events';

export class EventEmitter extends NodeEventEmitter {
    private maxListenersWarned: Set<string> = new Set();

    constructor() {
        super();
        this.setMaxListeners(100);
    }

    public onAny(listener: (event: string, ...args: any[]) => void): this {
        const originalEmit = this.emit;
        this.emit = function(event: string | symbol, ...args: any[]): boolean {
            listener(event.toString(), ...args);
            return originalEmit.call(this, event, ...args);
        };
        return this;
    }

    public offAny(listener: (event: string, ...args: any[]) => void): this {
        // Implementation for removing any listener
        return this;
    }

    public once(event: string | symbol, listener: (...args: any[]) => void): this {
        const wrappedListener = (...args: any[]) => {
            this.removeListener(event, wrappedListener);
            listener(...args);
        };
        return this.addListener(event, wrappedListener);
    }

    public prependListener(event: string | symbol, listener: (...args: any[]) => void): this {
        const listeners = this.listeners(event);
        this.removeAllListeners(event);
        this.addListener(event, listener);
        listeners.forEach(l => this.addListener(event, l));
        return this;
    }

    public prependOnceListener(event: string | symbol, listener: (...args: any[]) => void): this {
        const wrappedListener = (...args: any[]) => {
            this.removeListener(event, wrappedListener);
            listener(...args);
        };
        return this.prependListener(event, wrappedListener);
    }

    public async emitAsync(event: string | symbol, ...args: any[]): Promise<boolean> {
        const listeners = this.listeners(event);
        if (listeners.length === 0) return false;

        await Promise.all(listeners.map(async (listener) => {
            try {
                await listener(...args);
            } catch (error) {
                this.emit('error', error);
            }
        }));

        return true;
    }

    public emitSerial(event: string | symbol, ...args: any[]): Promise<boolean> {
        const listeners = this.listeners(event);
        if (listeners.length === 0) return Promise.resolve(false);

        return listeners.reduce(async (promise, listener) => {
            await promise;
            try {
                await listener(...args);
            } catch (error) {
                this.emit('error', error);
            }
        }, Promise.resolve()).then(() => true);
    }

    public getEventNames(): (string | symbol)[] {
        return this.eventNames();
    }

    public getListenerCount(event: string | symbol): number {
        return this.listenerCount(event);
    }

    public hasListeners(event: string | symbol): boolean {
        return this.listenerCount(event) > 0;
    }

    public waitFor(event: string | symbol, timeout?: number): Promise<any[]> {
        return new Promise((resolve, reject) => {
            let timeoutId: NodeJS.Timeout | undefined;

            const listener = (...args: any[]) => {
                if (timeoutId) clearTimeout(timeoutId);
                this.removeListener(event, listener);
                resolve(args);
            };

            this.once(event, listener);

            if (timeout) {
                timeoutId = setTimeout(() => {
                    this.removeListener(event, listener);
                    reject(new Error(`Timeout waiting for event: ${event.toString()}`));
                }, timeout);
            }
        });
    }

    public pipe(target: EventEmitter, events?: string[]): this {
        const eventsToPipe = events || this.eventNames().map(e => e.toString());
        
        eventsToPipe.forEach(event => {
            this.on(event, (...args) => {
                target.emit(event, ...args);
            });
        });

        return this;
    }

    public unpipe(target?: EventEmitter): this {
        if (target) {
            this.eventNames().forEach(event => {
                this.removeAllListeners(event);
            });
        }
        return this;
    }
}