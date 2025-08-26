import { AdvancedDiscordFramework } from './AdvancedDiscordFramework';
import { BaseModule } from './BaseModule';

export class PermissionManager extends BaseModule {
    private permissions: Map<string, string[]> = new Map();
    private rolePermissions: Map<string, Map<string, string[]>> = new Map();
    private userPermissions: Map<string, Map<string, string[]>> = new Map();

    constructor(framework: AdvancedDiscordFramework) {
        super(framework);
    }

    public async initialize(): Promise<void> {
        this.setupDefaultPermissions();
    }

    public async destroy(): Promise<void> {
        this.permissions.clear();
        this.rolePermissions.clear();
        this.userPermissions.clear();
    }

    private setupDefaultPermissions(): void {
        this.permissions.set('admin', [
            'voice.*',
            'camera.*',
            'stream.*',
            'config.*',
            'bot.*'
        ]);

        this.permissions.set('moderator', [
            'voice.join',
            'voice.leave',
            'voice.move',
            'camera.enable',
            'camera.disable',
            'stream.start',
            'stream.stop'
        ]);

        this.permissions.set('user', [
            'voice.join',
            'camera.enable',
            'stream.start'
        ]);
    }

    public async hasPermission(
        userId: string,
        guildId: string,
        permission: string
    ): Promise<boolean> {
        try {
            const guild = await this.framework.getClient().guilds.fetch(guildId);
            const member = await guild.members.fetch(userId);

            if (member.permissions.has('Administrator')) {
                return true;
            }

            const userPerms = this.getUserPermissions(guildId, userId);
            if (this.checkPermissionMatch(userPerms, permission)) {
                return true;
            }

            for (const [roleId] of member.roles.cache) {
                const rolePerms = this.getRolePermissions(guildId, roleId);
                if (this.checkPermissionMatch(rolePerms, permission)) {
                    return true;
                }
            }

            const defaultPerms = this.permissions.get('user') || [];
            return this.checkPermissionMatch(defaultPerms, permission);
        } catch (error) {
            this.logger.error('Permission check error:', error);
            return false;
        }
    }

    private checkPermissionMatch(permissions: string[], permission: string): boolean {
        return permissions.some(perm => {
            if (perm === permission) return true;
            if (perm.endsWith('.*')) {
                const prefix = perm.slice(0, -2);
                return permission.startsWith(prefix + '.');
            }
            if (perm === '*') return true;
            return false;
        });
    }

    public setRolePermissions(guildId: string, roleId: string, permissions: string[]): void {
        if (!this.rolePermissions.has(guildId)) {
            this.rolePermissions.set(guildId, new Map());
        }
        this.rolePermissions.get(guildId)!.set(roleId, permissions);
    }

    public getRolePermissions(guildId: string, roleId: string): string[] {
        return this.rolePermissions.get(guildId)?.get(roleId) || [];
    }

    public setUserPermissions(guildId: string, userId: string, permissions: string[]): void {
        if (!this.userPermissions.has(guildId)) {
            this.userPermissions.set(guildId, new Map());
        }
        this.userPermissions.get(guildId)!.set(userId, permissions);
    }

    public getUserPermissions(guildId: string, userId: string): string[] {
        return this.userPermissions.get(guildId)?.get(userId) || [];
    }

    public addPermission(type: 'role' | 'user', guildId: string, id: string, permission: string): void {
        const currentPerms = type === 'role' 
            ? this.getRolePermissions(guildId, id)
            : this.getUserPermissions(guildId, id);
        
        if (!currentPerms.includes(permission)) {
            currentPerms.push(permission);
            
            if (type === 'role') {
                this.setRolePermissions(guildId, id, currentPerms);
            } else {
                this.setUserPermissions(guildId, id, currentPerms);
            }
        }
    }

    public removePermission(type: 'role' | 'user', guildId: string, id: string, permission: string): void {
        const currentPerms = type === 'role' 
            ? this.getRolePermissions(guildId, id)
            : this.getUserPermissions(guildId, id);
        
        const index = currentPerms.indexOf(permission);
        if (index > -1) {
            currentPerms.splice(index, 1);
            
            if (type === 'role') {
                this.setRolePermissions(guildId, id, currentPerms);
            } else {
                this.setUserPermissions(guildId, id, currentPerms);
            }
        }
    }

    public async checkCommandPermission(interaction: any, permissions?: string[]): Promise<boolean> {
        if (!permissions || permissions.length === 0) return true;

        for (const permission of permissions) {
            const hasPermission = await this.hasPermission(
                interaction.user.id,
                interaction.guildId,
                permission
            );
            
            if (!hasPermission) {
                await interaction.reply({
                    content: `❌ You don't have permission: \`${permission}\``,
                    ephemeral: true
                });
                return false;
            }
        }

        return true;
    }

    public getEffectivePermissions(guildId: string, userId: string): Promise<string[]> {
        return new Promise(async (resolve) => {
            try {
                const guild = await this.framework.getClient().guilds.fetch(guildId);
                const member = await guild.members.fetch(userId);
                const allPermissions = new Set<string>();

                if (member.permissions.has('Administrator')) {
                    allPermissions.add('*');
                    return resolve(Array.from(allPermissions));
                }

                const userPerms = this.getUserPermissions(guildId, userId);
                userPerms.forEach(perm => allPermissions.add(perm));

                for (const [roleId] of member.roles.cache) {
                    const rolePerms = this.getRolePermissions(guildId, roleId);
                    rolePerms.forEach(perm => allPermissions.add(perm));
                }

                const defaultPerms = this.permissions.get('user') || [];
                defaultPerms.forEach(perm => allPermissions.add(perm));

                resolve(Array.from(allPermissions));
            } catch (error) {
                this.logger.error('Error getting effective permissions:', error);
                resolve([]);
            }
        });
    }
}