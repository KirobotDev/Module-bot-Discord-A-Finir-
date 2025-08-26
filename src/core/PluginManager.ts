import { AdvancedDiscordFramework } from './AdvancedDiscordFramework';
import { Plugin, PluginConfiguration } from '@types/index';
import { Logger } from './Logger';
import { readdir, stat } from 'fs/promises';
import { resolve, join } from 'path';

export class PluginManager {
    private framework: AdvancedDiscordFramework;
    private logger: Logger;
    private plugins: Map<string, Plugin> = new Map();
    private loadedPlugins: Set<string> = new Set();
    private pluginDependencies: Map<string, string[]> = new Map();

    constructor(framework: AdvancedDiscordFramework) {
        this.framework = framework;
        this.logger = framework.getLogger();
    }

    public async loadPlugins(): Promise<void> {
        const pluginConfigs = this.framework.getConfig().get('plugins', []);
        
        await this.loadFromDirectory('./plugins');
        await this.loadFromDirectory('./node_modules');
        
        for (const config of pluginConfigs) {
            if (config.enabled) {
                await this.loadPlugin(config.name, config.options);
            }
        }
    }

    private async loadFromDirectory(directory: string): Promise<void> {
        try {
            const pluginPath = resolve(directory);
            const entries = await readdir(pluginPath);
            
            for (const entry of entries) {
                const entryPath = join(pluginPath, entry);
                const stats = await stat(entryPath);
                
                if (stats.isDirectory()) {
                    await this.loadPluginFromPath(entryPath);
                }
            }
        } catch (error) {
            this.logger.debug(`Plugin directory ${directory} not found or inaccessible`);
        }
    }

    private async loadPluginFromPath(pluginPath: string): Promise<void> {
        try {
            const packageJsonPath = join(pluginPath, 'package.json');
            const indexPath = join(pluginPath, 'index.js');
            
            let pluginModule;
            
            try {
                const packageJson = await import(packageJsonPath);
                if (packageJson.keywords?.includes('discord-bot-plugin')) {
                    pluginModule = await import(pluginPath);
                }
            } catch {
                try {
                    pluginModule = await import(indexPath);
                } catch {
                    return;
                }
            }
            
            if (pluginModule && pluginModule.default) {
                const plugin = pluginModule.default;
                if (this.isValidPlugin(plugin)) {
                    this.register(plugin);
                }
            }
        } catch (error) {
            this.logger.warn(`Failed to load plugin from ${pluginPath}:`, error);
        }
    }

    private isValidPlugin(plugin: any): plugin is Plugin {
        return (
            plugin &&
            typeof plugin.name === 'string' &&
            typeof plugin.version === 'string' &&
            typeof plugin.initialize === 'function'
        );
    }

    public register(plugin: Plugin): void {
        if (this.plugins.has(plugin.name)) {
            this.logger.warn(`Plugin ${plugin.name} is already registered`);
            return;
        }

        this.plugins.set(plugin.name, plugin);
        
        if (plugin.dependencies) {
            this.pluginDependencies.set(plugin.name, plugin.dependencies);
        }

        this.logger.info(`Registered plugin: ${plugin.name} v${plugin.version}`);
    }

    public async loadPlugin(name: string, options?: any): Promise<void> {
        if (this.loadedPlugins.has(name)) {
            this.logger.warn(`Plugin ${name} is already loaded`);
            return;
        }

        const plugin = this.plugins.get(name);
        if (!plugin) {
            throw new Error(`Plugin ${name} not found`);
        }

        await this.loadDependencies(name);

        try {
            await plugin.initialize(this.framework, options);
            this.loadedPlugins.add(name);
            this.logger.info(`Loaded plugin: ${name}`);
        } catch (error) {
            this.logger.error(`Failed to load plugin ${name}:`, error);
            throw error;
        }
    }

    private async loadDependencies(pluginName: string): Promise<void> {
        const dependencies = this.pluginDependencies.get(pluginName);
        if (!dependencies) return;

        for (const dependency of dependencies) {
            if (!this.loadedPlugins.has(dependency)) {
                await this.loadPlugin(dependency);
            }
        }
    }

    public async unloadPlugin(name: string): Promise<void> {
        if (!this.loadedPlugins.has(name)) {
            this.logger.warn(`Plugin ${name} is not loaded`);
            return;
        }

        const plugin = this.plugins.get(name);
        if (!plugin) return;

        try {
            if (plugin.destroy) {
                await plugin.destroy();
            }
            this.loadedPlugins.delete(name);
            this.logger.info(`Unloaded plugin: ${name}`);
        } catch (error) {
            this.logger.error(`Failed to unload plugin ${name}:`, error);
            throw error;
        }
    }

    public async unloadPlugins(): Promise<void> {
        const loadedPluginNames = Array.from(this.loadedPlugins);
        
        for (const name of loadedPluginNames.reverse()) {
            await this.unloadPlugin(name);
        }
    }

    public async reloadPlugin(name: string, options?: any): Promise<void> {
        await this.unloadPlugin(name);
        await this.loadPlugin(name, options);
    }

    public getPlugin(name: string): Plugin | undefined {
        return this.plugins.get(name);
    }

    public getLoadedPlugins(): string[] {
        return Array.from(this.loadedPlugins);
    }

    public getAllPlugins(): Plugin[] {
        return Array.from(this.plugins.values());
    }

    public isPluginLoaded(name: string): boolean {
        return this.loadedPlugins.has(name);
    }

    public getPluginInfo(name: string): any {
        const plugin = this.plugins.get(name);
        if (!plugin) return null;

        return {
            name: plugin.name,
            version: plugin.version,
            description: plugin.description,
            dependencies: plugin.dependencies || [],
            loaded: this.loadedPlugins.has(name)
        };
    }

    public async enablePlugin(name: string, options?: any): Promise<void> {
        const config = this.framework.getConfig();
        const plugins = config.get('plugins', []);
        
        const existingIndex = plugins.findIndex((p: PluginConfiguration) => p.name === name);
        
        if (existingIndex >= 0) {
            plugins[existingIndex].enabled = true;
            plugins[existingIndex].options = options;
        } else {
            plugins.push({
                name,
                enabled: true,
                options
            });
        }
        
        config.set('plugins', plugins);
        await this.loadPlugin(name, options);
    }

    public async disablePlugin(name: string): Promise<void> {
        const config = this.framework.getConfig();
        const plugins = config.get('plugins', []);
        
        const plugin = plugins.find((p: PluginConfiguration) => p.name === name);
        if (plugin) {
            plugin.enabled = false;
        }
        
        config.set('plugins', plugins);
        await this.unloadPlugin(name);
    }

    public validateDependencies(): string[] {
        const issues: string[] = [];
        
        for (const [pluginName, dependencies] of this.pluginDependencies) {
            for (const dependency of dependencies) {
                if (!this.plugins.has(dependency)) {
                    issues.push(`Plugin ${pluginName} requires ${dependency} which is not available`);
                }
            }
        }
        
        return issues;
    }

    public getLoadOrder(): string[] {
        const visited = new Set<string>();
        const visiting = new Set<string>();
        const order: string[] = [];
        
        const visit = (pluginName: string) => {
            if (visiting.has(pluginName)) {
                throw new Error(`Circular dependency detected involving ${pluginName}`);
            }
            
            if (visited.has(pluginName)) return;
            
            visiting.add(pluginName);
            
            const dependencies = this.pluginDependencies.get(pluginName) || [];
            for (const dependency of dependencies) {
                visit(dependency);
            }
            
            visiting.delete(pluginName);
            visited.add(pluginName);
            order.push(pluginName);
        };
        
        for (const pluginName of this.plugins.keys()) {
            visit(pluginName);
        }
        
        return order;
    }
}