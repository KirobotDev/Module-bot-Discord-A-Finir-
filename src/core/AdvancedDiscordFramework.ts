import 'reflect-metadata';
import { Container } from 'inversify';
import { Client, GatewayIntentBits, Events, Collection, ActivityType, PresenceUpdateStatus } from 'discord.js';
import { Observable, Subject, BehaviorSubject } from 'rxjs';
import { EventEmitter } from './EventEmitter';
import { Logger } from './Logger';
import { ConfigManager } from './ConfigManager';
import { PluginManager } from './PluginManager';
import { MiddlewareManager } from './MiddlewareManager';
import { CacheManager } from './CacheManager';
import { QueueManager } from './QueueManager';
import { MetricsManager } from './MetricsManager';
import { HealthManager } from './HealthManager';
import { VoiceManager } from '@voice/VoiceManager';
import { StreamingManager } from '@streaming/StreamingManager';
import { CameraManager } from '@camera/CameraManager';
import { DatabaseManager } from '@database/DatabaseManager';
import { WebManager } from '@web/WebManager';
import { CommandManager } from './CommandManager';
import { PermissionManager } from './PermissionManager';
import { SecurityManager } from './SecurityManager';
import { BotConfiguration, BotStats, EventData } from '@types/index';

export class AdvancedDiscordFramework extends EventEmitter {
    private container: Container;
    private client: Client;
    private config: ConfigManager;
    private logger: Logger;
    private pluginManager: PluginManager;
    private middlewareManager: MiddlewareManager;
    private cacheManager: CacheManager;
    private queueManager: QueueManager;
    private metricsManager: MetricsManager;
    private healthManager: HealthManager;
    
    public voiceManager: VoiceManager;
    public streamingManager: StreamingManager;
    public cameraManager: CameraManager;
    public databaseManager: DatabaseManager;
    public webManager: WebManager;
    public commandManager: CommandManager;
    public permissionManager: PermissionManager;
    public securityManager: SecurityManager;

    private isReady$ = new BehaviorSubject<boolean>(false);
    private stats$ = new BehaviorSubject<BotStats | null>(null);
    private events$ = new Subject<EventData>();

    private startTime: number = Date.now();
    private presenceRotationInterval?: NodeJS.Timeout;

    constructor(configuration?: BotConfiguration) {
        super();
        this.container = new Container();
        this.setupDependencyInjection();
        this.initializeManagers(configuration);
        this.setupEventHandlers();
    }

    private setupDependencyInjection(): void {
        this.container.bind<AdvancedDiscordFramework>('Framework').toConstantValue(this);
        this.container.bind<Container>('Container').toConstantValue(this.container);
    }

    private initializeManagers(configuration?: BotConfiguration): void {
        this.config = new ConfigManager(configuration);
        this.logger = new Logger(this.config.get('logging'));
        this.pluginManager = new PluginManager(this);
        this.middlewareManager = new MiddlewareManager();
        this.cacheManager = new CacheManager(this.config.get('cache'));
        this.queueManager = new QueueManager(this.config.get('queue'));
        this.metricsManager = new MetricsManager(this.config.get('metrics'));
        this.healthManager = new HealthManager(this);

        const intents = this.config.get('intents') || [
            GatewayIntentBits.Guilds,
            GatewayIntentBits.GuildMessages,
            GatewayIntentBits.MessageContent,
            GatewayIntentBits.GuildVoiceStates,
            GatewayIntentBits.GuildMembers,
            GatewayIntentBits.DirectMessages,
            GatewayIntentBits.GuildPresences,
            GatewayIntentBits.GuildMessageReactions,
            GatewayIntentBits.GuildIntegrations,
            GatewayIntentBits.GuildWebhooks,
            GatewayIntentBits.GuildInvites,
            GatewayIntentBits.GuildModeration,
            GatewayIntentBits.AutoModerationConfiguration,
            GatewayIntentBits.AutoModerationExecution,
            GatewayIntentBits.GuildMessageTyping,
            GatewayIntentBits.DirectMessageTyping,
            GatewayIntentBits.GuildScheduledEvents
        ];

        this.client = new Client({ intents });

        this.voiceManager = new VoiceManager(this);
        this.streamingManager = new StreamingManager(this);
        this.cameraManager = new CameraManager(this);
        this.databaseManager = new DatabaseManager(this);
        this.webManager = new WebManager(this);
        this.commandManager = new CommandManager(this);
        this.permissionManager = new PermissionManager(this);
        this.securityManager = new SecurityManager(this);

        this.container.bind<VoiceManager>('VoiceManager').toConstantValue(this.voiceManager);
        this.container.bind<StreamingManager>('StreamingManager').toConstantValue(this.streamingManager);
        this.container.bind<CameraManager>('CameraManager').toConstantValue(this.cameraManager);
        this.container.bind<DatabaseManager>('DatabaseManager').toConstantValue(this.databaseManager);
        this.container.bind<WebManager>('WebManager').toConstantValue(this.webManager);
    }

    private setupEventHandlers(): void {
        this.client.once(Events.ClientReady, this.onReady.bind(this));
        this.client.on(Events.Error, this.onError.bind(this));
        this.client.on(Events.Warn, this.onWarn.bind(this));
        this.client.on(Events.Debug, this.onDebug.bind(this));
        this.client.on(Events.InteractionCreate, this.onInteraction.bind(this));
        this.client.on(Events.MessageCreate, this.onMessage.bind(this));
        this.client.on(Events.VoiceStateUpdate, this.onVoiceStateUpdate.bind(this));
        this.client.on(Events.GuildCreate, this.onGuildCreate.bind(this));
        this.client.on(Events.GuildDelete, this.onGuildDelete.bind(this));
        this.client.on(Events.GuildMemberAdd, this.onGuildMemberAdd.bind(this));
        this.client.on(Events.GuildMemberRemove, this.onGuildMemberRemove.bind(this));
        this.client.on(Events.ChannelCreate, this.onChannelCreate.bind(this));
        this.client.on(Events.ChannelDelete, this.onChannelDelete.bind(this));
        this.client.on(Events.RoleCreate, this.onRoleCreate.bind(this));
        this.client.on(Events.RoleDelete, this.onRoleDelete.bind(this));
        this.client.on(Events.MessageReactionAdd, this.onReactionAdd.bind(this));
        this.client.on(Events.MessageReactionRemove, this.onReactionRemove.bind(this));
        this.client.on(Events.PresenceUpdate, this.onPresenceUpdate.bind(this));
        this.client.on(Events.TypingStart, this.onTypingStart.bind(this));
        this.client.on(Events.UserUpdate, this.onUserUpdate.bind(this));
        this.client.on(Events.InviteCreate, this.onInviteCreate.bind(this));
        this.client.on(Events.InviteDelete, this.onInviteDelete.bind(this));
        this.client.on(Events.GuildBanAdd, this.onGuildBanAdd.bind(this));
        this.client.on(Events.GuildBanRemove, this.onGuildBanRemove.bind(this));
        this.client.on(Events.GuildScheduledEventCreate, this.onScheduledEventCreate.bind(this));
        this.client.on(Events.GuildScheduledEventUpdate, this.onScheduledEventUpdate.bind(this));
        this.client.on(Events.GuildScheduledEventDelete, this.onScheduledEventDelete.bind(this));
        this.client.on(Events.AutoModerationActionExecution, this.onAutoModerationAction.bind(this));
    }

    private async onReady(): Promise<void> {
        this.logger.info(`Framework ready as ${this.client.user?.tag}`);
        
        await this.databaseManager.initialize();
        await this.commandManager.registerCommands();
        await this.pluginManager.loadPlugins();
        await this.webManager.start();
        
        this.setupPresence();
        this.startMetricsCollection();
        this.startHealthChecks();
        
        this.isReady$.next(true);
        this.emit('ready', this.client.user);
        
        this.logger.info('All systems initialized successfully');
    }

    private setupPresence(): void {
        const presenceConfig = this.config.get('presence');
        if (!presenceConfig?.enabled) return;

        const activities = presenceConfig.activities || [];
        if (activities.length === 0) return;

        let currentIndex = 0;
        const setActivity = () => {
            const activity = activities[currentIndex];
            this.client.user?.setPresence({
                activities: [{
                    name: activity.name,
                    type: ActivityType[activity.type] as any,
                    url: activity.url,
                    state: activity.state
                }],
                status: presenceConfig.status || 'online',
                afk: presenceConfig.afk || false
            });
            currentIndex = (currentIndex + 1) % activities.length;
        };

        setActivity();

        if (presenceConfig.rotation?.enabled && activities.length > 1) {
            this.presenceRotationInterval = setInterval(
                setActivity,
                presenceConfig.rotation.interval || 30000
            );
        }
    }

    private startMetricsCollection(): void {
        setInterval(() => {
            const stats = this.getStats();
            this.stats$.next(stats);
            this.metricsManager.recordMetric('bot.guilds', stats.guilds);
            this.metricsManager.recordMetric('bot.users', stats.users);
            this.metricsManager.recordMetric('bot.channels', stats.channels);
            this.metricsManager.recordMetric('bot.voice_connections', stats.voiceConnections);
            this.metricsManager.recordMetric('bot.streams', stats.streams);
            this.metricsManager.recordMetric('bot.cameras', stats.cameras);
            this.metricsManager.recordMetric('bot.memory_used', stats.memory.used);
            this.metricsManager.recordMetric('bot.memory_heap_used', stats.memory.heapUsed);
        }, 30000);
    }

    private startHealthChecks(): void {
        setInterval(async () => {
            await this.healthManager.performHealthChecks();
        }, 60000);
    }

    private async onError(error: Error): Promise<void> {
        this.logger.error('Discord client error:', error);
        this.emit('error', error);
        this.metricsManager.recordMetric('bot.errors', 1);
    }

    private async onWarn(warning: string): Promise<void> {
        this.logger.warn('Discord client warning:', warning);
        this.emit('warn', warning);
    }

    private async onDebug(info: string): Promise<void> {
        this.logger.debug('Discord client debug:', info);
    }

    private async onInteraction(interaction: any): Promise<void> {
        await this.middlewareManager.execute('interaction', { interaction }, async () => {
            if (interaction.isChatInputCommand()) {
                await this.commandManager.handleCommand(interaction);
            } else if (interaction.isButton()) {
                await this.commandManager.handleButton(interaction);
            } else if (interaction.isSelectMenu()) {
                await this.commandManager.handleSelectMenu(interaction);
            } else if (interaction.isModalSubmit()) {
                await this.commandManager.handleModal(interaction);
            }
        });

        this.emitEvent('interaction', { type: interaction.type, user: interaction.user?.id });
        this.metricsManager.recordMetric('bot.interactions', 1);
    }

    private async onMessage(message: any): Promise<void> {
        if (message.author.bot) return;

        await this.middlewareManager.execute('message', { message }, async () => {
            this.emit('message', message);
        });

        this.emitEvent('message', { 
            guildId: message.guildId, 
            channelId: message.channelId, 
            userId: message.author.id 
        });
        this.metricsManager.recordMetric('bot.messages', 1);
    }

    private async onVoiceStateUpdate(oldState: any, newState: any): Promise<void> {
        await this.voiceManager.handleVoiceStateUpdate(oldState, newState);
        this.emitEvent('voiceStateUpdate', { 
            userId: newState.member?.id, 
            guildId: newState.guild?.id,
            channelId: newState.channelId,
            oldChannelId: oldState.channelId
        });
    }

    private async onGuildCreate(guild: any): Promise<void> {
        this.logger.info(`Joined guild: ${guild.name} (${guild.id})`);
        await this.databaseManager.createGuild(guild.id, { name: guild.name });
        this.emitEvent('guildJoin', { guildId: guild.id, name: guild.name });
        this.metricsManager.recordMetric('bot.guilds_joined', 1);
    }

    private async onGuildDelete(guild: any): Promise<void> {
        this.logger.info(`Left guild: ${guild.name} (${guild.id})`);
        await this.voiceManager.leaveChannel(guild.id);
        await this.streamingManager.stopStream(guild.id);
        await this.cameraManager.disableCamera(guild.id);
        this.emitEvent('guildLeave', { guildId: guild.id, name: guild.name });
        this.metricsManager.recordMetric('bot.guilds_left', 1);
    }

    private async onGuildMemberAdd(member: any): Promise<void> {
        this.emitEvent('memberJoin', { guildId: member.guild.id, userId: member.id });
        this.metricsManager.recordMetric('bot.members_joined', 1);
    }

    private async onGuildMemberRemove(member: any): Promise<void> {
        this.emitEvent('memberLeave', { guildId: member.guild.id, userId: member.id });
        this.metricsManager.recordMetric('bot.members_left', 1);
    }

    private async onChannelCreate(channel: any): Promise<void> {
        this.emitEvent('channelCreate', { guildId: channel.guildId, channelId: channel.id, type: channel.type });
    }

    private async onChannelDelete(channel: any): Promise<void> {
        this.emitEvent('channelDelete', { guildId: channel.guildId, channelId: channel.id, type: channel.type });
    }

    private async onRoleCreate(role: any): Promise<void> {
        this.emitEvent('roleCreate', { guildId: role.guild.id, roleId: role.id, name: role.name });
    }

    private async onRoleDelete(role: any): Promise<void> {
        this.emitEvent('roleDelete', { guildId: role.guild.id, roleId: role.id, name: role.name });
    }

    private async onReactionAdd(reaction: any, user: any): Promise<void> {
        this.emitEvent('reactionAdd', { 
            messageId: reaction.message.id, 
            userId: user.id, 
            emoji: reaction.emoji.name 
        });
    }

    private async onReactionRemove(reaction: any, user: any): Promise<void> {
        this.emitEvent('reactionRemove', { 
            messageId: reaction.message.id, 
            userId: user.id, 
            emoji: reaction.emoji.name 
        });
    }

    private async onPresenceUpdate(oldPresence: any, newPresence: any): Promise<void> {
        this.emitEvent('presenceUpdate', { 
            userId: newPresence.userId, 
            status: newPresence.status,
            activities: newPresence.activities?.map((a: any) => a.name)
        });
    }

    private async onTypingStart(typing: any): Promise<void> {
        this.emitEvent('typingStart', { 
            userId: typing.user.id, 
            channelId: typing.channel.id,
            guildId: typing.guild?.id
        });
    }

    private async onUserUpdate(oldUser: any, newUser: any): Promise<void> {
        this.emitEvent('userUpdate', { 
            userId: newUser.id, 
            changes: {
                username: oldUser.username !== newUser.username,
                avatar: oldUser.avatar !== newUser.avatar,
                discriminator: oldUser.discriminator !== newUser.discriminator
            }
        });
    }

    private async onInviteCreate(invite: any): Promise<void> {
        this.emitEvent('inviteCreate', { 
            guildId: invite.guild?.id, 
            code: invite.code,
            inviterId: invite.inviter?.id
        });
    }

    private async onInviteDelete(invite: any): Promise<void> {
        this.emitEvent('inviteDelete', { 
            guildId: invite.guild?.id, 
            code: invite.code
        });
    }

    private async onGuildBanAdd(ban: any): Promise<void> {
        this.emitEvent('memberBan', { 
            guildId: ban.guild.id, 
            userId: ban.user.id,
            reason: ban.reason
        });
    }

    private async onGuildBanRemove(ban: any): Promise<void> {
        this.emitEvent('memberUnban', { 
            guildId: ban.guild.id, 
            userId: ban.user.id
        });
    }

    private async onScheduledEventCreate(event: any): Promise<void> {
        this.emitEvent('scheduledEventCreate', { 
            guildId: event.guildId, 
            eventId: event.id,
            name: event.name
        });
    }

    private async onScheduledEventUpdate(oldEvent: any, newEvent: any): Promise<void> {
        this.emitEvent('scheduledEventUpdate', { 
            guildId: newEvent.guildId, 
            eventId: newEvent.id,
            name: newEvent.name
        });
    }

    private async onScheduledEventDelete(event: any): Promise<void> {
        this.emitEvent('scheduledEventDelete', { 
            guildId: event.guildId, 
            eventId: event.id,
            name: event.name
        });
    }

    private async onAutoModerationAction(action: any): Promise<void> {
        this.emitEvent('autoModerationAction', { 
            guildId: action.guild.id, 
            userId: action.userId,
            action: action.action.type
        });
    }

    private emitEvent(type: string, data: Record<string, any>): void {
        const eventData: EventData = {
            type,
            timestamp: Date.now(),
            data,
            source: 'framework'
        };
        this.events$.next(eventData);
        this.emit('event', eventData);
    }

    public async start(token?: string): Promise<void> {
        const botToken = token || this.config.get('token') || process.env.DISCORD_TOKEN;
        if (!botToken) {
            throw new Error('Discord token is required');
        }

        try {
            await this.client.login(botToken);
            this.logger.info('Framework started successfully');
        } catch (error) {
            this.logger.error('Failed to start framework:', error);
            throw error;
        }
    }

    public async stop(): Promise<void> {
        this.logger.info('Shutting down framework...');
        
        if (this.presenceRotationInterval) {
            clearInterval(this.presenceRotationInterval);
        }

        await this.voiceManager.disconnectAll();
        await this.streamingManager.stopAllStreams();
        await this.cameraManager.disableAllCameras();
        await this.webManager.stop();
        await this.databaseManager.close();
        await this.pluginManager.unloadPlugins();
        
        this.client.destroy();
        this.isReady$.next(false);
        
        this.logger.info('Framework shutdown complete');
    }

    public getStats(): BotStats {
        const memory = process.memoryUsage();
        const cpuUsage = process.cpuUsage();
        
        return {
            uptime: Date.now() - this.startTime,
            guilds: this.client.guilds.cache.size,
            users: this.client.users.cache.size,
            channels: this.client.channels.cache.size,
            commands: this.commandManager.getCommandCount(),
            voiceConnections: this.voiceManager.getConnectionCount(),
            streams: this.streamingManager.getStreamCount(),
            cameras: this.cameraManager.getCameraCount(),
            memory,
            cpu: (cpuUsage.user + cpuUsage.system) / 1000000
        };
    }

    public getClient(): Client {
        return this.client;
    }

    public getConfig(): ConfigManager {
        return this.config;
    }

    public getLogger(): Logger {
        return this.logger;
    }

    public getContainer(): Container {
        return this.container;
    }

    public isReady(): Observable<boolean> {
        return this.isReady$.asObservable();
    }

    public getStatsStream(): Observable<BotStats | null> {
        return this.stats$.asObservable();
    }

    public getEventStream(): Observable<EventData> {
        return this.events$.asObservable();
    }

    public async joinVoice(channelId: string, options?: any): Promise<any> {
        const voiceOptions = {
            ...this.config.get('voice'),
            ...options
        };
        
        const connection = await this.voiceManager.joinChannel(channelId, voiceOptions);
        
        if (voiceOptions.autoCamera) {
            await this.cameraManager.enableCamera(connection, voiceOptions.camera);
        }
        
        if (voiceOptions.autoStreaming) {
            await this.streamingManager.startStream(connection, voiceOptions.streaming);
        }
        
        return connection;
    }

    public async leaveVoice(guildId: string): Promise<boolean> {
        await this.streamingManager.stopStream(guildId);
        await this.cameraManager.disableCamera(guildId);
        return await this.voiceManager.leaveChannel(guildId);
    }

    public use(middleware: any): void {
        this.middlewareManager.use(middleware);
    }

    public plugin(plugin: any): void {
        this.pluginManager.register(plugin);
    }

    public command(command: any): void {
        this.commandManager.register(command);
    }

    public cache(key: string, value?: any, ttl?: number): any {
        if (value !== undefined) {
            return this.cacheManager.set(key, value, ttl);
        }
        return this.cacheManager.get(key);
    }

    public queue(job: any): void {
        this.queueManager.add(job);
    }

    public metric(name: string, value: number, tags?: Record<string, string>): void {
        this.metricsManager.recordMetric(name, value, tags);
    }
}