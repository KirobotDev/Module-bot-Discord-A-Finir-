import { AdvancedDiscordFramework } from './AdvancedDiscordFramework';
import { BaseModule } from './BaseModule';
import { Command } from '@types/index';
import { REST, Routes, SlashCommandBuilder } from 'discord.js';
import { Collection } from 'discord.js';

export class CommandManager extends BaseModule {
    private commands: Collection<string, Command> = new Collection();
    private cooldowns: Collection<string, Collection<string, number>> = new Collection();
    private rest: REST;

    constructor(framework: AdvancedDiscordFramework) {
        super(framework);
        this.rest = new REST({ version: '10' });
    }

    public async initialize(): Promise<void> {
        const token = this.config.get('token');
        if (token) {
            this.rest.setToken(token);
        }
        
        this.loadDefaultCommands();
    }

    public async destroy(): Promise<void> {
        this.commands.clear();
        this.cooldowns.clear();
    }

    private loadDefaultCommands(): void {
        const defaultCommands: Command[] = [
            {
                name: 'join',
                description: 'Join a voice channel with optional camera and streaming',
                options: [
                    {
                        name: 'channel',
                        description: 'Voice channel to join',
                        type: 7,
                        required: false
                    },
                    {
                        name: 'camera',
                        description: 'Enable camera',
                        type: 5,
                        required: false
                    },
                    {
                        name: 'streaming',
                        description: 'Enable streaming',
                        type: 5,
                        required: false
                    },
                    {
                        name: 'quality',
                        description: 'Stream quality',
                        type: 3,
                        required: false,
                        choices: [
                            { name: 'Low', value: 'low' },
                            { name: 'Medium', value: 'medium' },
                            { name: 'High', value: 'high' },
                            { name: 'Ultra', value: 'ultra' }
                        ]
                    }
                ],
                execute: this.joinCommand.bind(this)
            },
            {
                name: 'leave',
                description: 'Leave the voice channel',
                execute: this.leaveCommand.bind(this)
            },
            {
                name: 'stream',
                description: 'Control streaming',
                options: [
                    {
                        name: 'action',
                        description: 'Stream action',
                        type: 3,
                        required: true,
                        choices: [
                            { name: 'Start', value: 'start' },
                            { name: 'Stop', value: 'stop' },
                            { name: 'Status', value: 'status' },
                            { name: 'Quality', value: 'quality' }
                        ]
                    },
                    {
                        name: 'platform',
                        description: 'Streaming platform',
                        type: 3,
                        required: false,
                        choices: [
                            { name: 'Discord', value: 'discord' },
                            { name: 'Twitch', value: 'twitch' },
                            { name: 'YouTube', value: 'youtube' }
                        ]
                    },
                    {
                        name: 'quality',
                        description: 'Stream quality',
                        type: 3,
                        required: false,
                        choices: [
                            { name: 'Low', value: 'low' },
                            { name: 'Medium', value: 'medium' },
                            { name: 'High', value: 'high' },
                            { name: 'Ultra', value: 'ultra' }
                        ]
                    }
                ],
                execute: this.streamCommand.bind(this)
            },
            {
                name: 'camera',
                description: 'Control camera',
                options: [
                    {
                        name: 'action',
                        description: 'Camera action',
                        type: 3,
                        required: true,
                        choices: [
                            { name: 'Enable', value: 'enable' },
                            { name: 'Disable', value: 'disable' },
                            { name: 'Picture', value: 'picture' },
                            { name: 'Record', value: 'record' },
                            { name: 'Status', value: 'status' },
                            { name: 'Effects', value: 'effects' }
                        ]
                    },
                    {
                        name: 'device',
                        description: 'Camera device',
                        type: 3,
                        required: false
                    },
                    {
                        name: 'resolution',
                        description: 'Camera resolution',
                        type: 3,
                        required: false,
                        choices: [
                            { name: '720p', value: '1280x720' },
                            { name: '1080p', value: '1920x1080' },
                            { name: '4K', value: '3840x2160' }
                        ]
                    }
                ],
                execute: this.cameraCommand.bind(this)
            },
            {
                name: 'stats',
                description: 'Show bot statistics',
                execute: this.statsCommand.bind(this)
            },
            {
                name: 'health',
                description: 'Show system health',
                execute: this.healthCommand.bind(this)
            },
            {
                name: 'config',
                description: 'Manage bot configuration',
                options: [
                    {
                        name: 'action',
                        description: 'Configuration action',
                        type: 3,
                        required: true,
                        choices: [
                            { name: 'Show', value: 'show' },
                            { name: 'Set', value: 'set' },
                            { name: 'Reset', value: 'reset' }
                        ]
                    },
                    {
                        name: 'key',
                        description: 'Configuration key',
                        type: 3,
                        required: false
                    },
                    {
                        name: 'value',
                        description: 'Configuration value',
                        type: 3,
                        required: false
                    }
                ],
                permissions: ['ADMINISTRATOR'],
                execute: this.configCommand.bind(this)
            }
        ];

        defaultCommands.forEach(cmd => this.register(cmd));
    }

    public register(command: Command): void {
        this.commands.set(command.name, command);
        this.logger.debug(`Registered command: ${command.name}`);
    }

    public unregister(name: string): boolean {
        return this.commands.delete(name);
    }

    public async registerCommands(): Promise<void> {
        const clientId = this.config.get('clientId') || this.framework.getClient().user?.id;
        if (!clientId) {
            this.logger.warn('Client ID not available, skipping command registration');
            return;
        }

        const commandData = this.commands.map(cmd => ({
            name: cmd.name,
            description: cmd.description,
            options: cmd.options || []
        }));

        try {
            await this.rest.put(
                Routes.applicationCommands(clientId),
                { body: commandData }
            );
            this.logger.info(`Registered ${commandData.length} commands`);
        } catch (error) {
            this.logger.error('Failed to register commands:', error);
            throw error;
        }
    }

    public async handleCommand(interaction: any): Promise<void> {
        const command = this.commands.get(interaction.commandName);
        if (!command) return;

        if (!this.checkCooldown(interaction.user.id, command.name, command.cooldown)) {
            await interaction.reply({
                content: 'Command is on cooldown!',
                ephemeral: true
            });
            return;
        }

        if (command.permissions && !this.checkPermissions(interaction, command.permissions)) {
            await interaction.reply({
                content: 'You do not have permission to use this command!',
                ephemeral: true
            });
            return;
        }

        try {
            await command.execute(interaction, this.framework);
            this.framework.metric('commands.executed', 1, { command: command.name });
        } catch (error) {
            this.logger.error(`Command ${command.name} failed:`, error);
            this.framework.metric('commands.failed', 1, { command: command.name });
            
            const reply = {
                content: 'An error occurred while executing the command.',
                ephemeral: true
            };

            if (interaction.replied || interaction.deferred) {
                await interaction.editReply(reply);
            } else {
                await interaction.reply(reply);
            }
        }
    }

    public async handleButton(interaction: any): Promise<void> {
        // Handle button interactions
        this.emit('buttonInteraction', interaction);
    }

    public async handleSelectMenu(interaction: any): Promise<void> {
        // Handle select menu interactions
        this.emit('selectMenuInteraction', interaction);
    }

    public async handleModal(interaction: any): Promise<void> {
        // Handle modal interactions
        this.emit('modalInteraction', interaction);
    }

    private checkCooldown(userId: string, commandName: string, cooldown?: number): boolean {
        if (!cooldown) return true;

        if (!this.cooldowns.has(commandName)) {
            this.cooldowns.set(commandName, new Collection());
        }

        const now = Date.now();
        const timestamps = this.cooldowns.get(commandName)!;
        const cooldownAmount = cooldown * 1000;

        if (timestamps.has(userId)) {
            const expirationTime = timestamps.get(userId)! + cooldownAmount;
            if (now < expirationTime) {
                return false;
            }
        }

        timestamps.set(userId, now);
        setTimeout(() => timestamps.delete(userId), cooldownAmount);
        return true;
    }

    private checkPermissions(interaction: any, permissions: string[]): boolean {
        if (!interaction.member) return false;
        
        return permissions.every(permission => {
            if (permission === 'ADMINISTRATOR') {
                return interaction.member.permissions.has('Administrator');
            }
            return interaction.member.permissions.has(permission);
        });
    }

    private async joinCommand(interaction: any): Promise<void> {
        const channel = interaction.options.getChannel('channel') || interaction.member?.voice?.channel;
        const enableCamera = interaction.options.getBoolean('camera') || false;
        const enableStreaming = interaction.options.getBoolean('streaming') || false;
        const quality = interaction.options.getString('quality') || 'high';

        if (!channel?.isVoiceBased()) {
            return await interaction.reply({
                content: 'Please specify a valid voice channel or join one first.',
                ephemeral: true
            });
        }

        try {
            await interaction.deferReply();

            const connection = await this.framework.joinVoice(channel.id, {
                autoCamera: enableCamera,
                autoStreaming: enableStreaming,
                quality
            });

            let response = `✅ Joined ${channel.name}`;
            if (enableCamera) response += ' with camera enabled';
            if (enableStreaming) response += ' with streaming enabled';

            await interaction.editReply(response);
        } catch (error) {
            await interaction.editReply(`❌ Failed to join channel: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    }

    private async leaveCommand(interaction: any): Promise<void> {
        const success = await this.framework.leaveVoice(interaction.guildId);
        
        await interaction.reply({
            content: success ? '✅ Left the voice channel' : '❌ Not connected to any voice channel',
            ephemeral: true
        });
    }

    private async streamCommand(interaction: any): Promise<void> {
        const action = interaction.options.getString('action');
        const platform = interaction.options.getString('platform') || 'discord';
        const quality = interaction.options.getString('quality') || 'high';
        const guildId = interaction.guildId;

        await interaction.deferReply();

        try {
            switch (action) {
                case 'start': {
                    const connection = this.framework.voiceManager.getConnection(guildId);
                    if (!connection) {
                        return await interaction.editReply('❌ Bot must be in a voice channel to start streaming');
                    }

                    const stream = await this.framework.streamingManager.startStream(connection, {
                        platform,
                        quality: { resolution: '1280x720', fps: 30, bitrate: 2500, codec: 'libx264' }
                    });

                    await interaction.editReply(`✅ Streaming started on ${platform} with ${quality} quality`);
                    break;
                }
                case 'stop': {
                    const success = await this.framework.streamingManager.stopStream(guildId);
                    await interaction.editReply(success ? '✅ Streaming stopped' : '❌ No active stream found');
                    break;
                }
                case 'status': {
                    const streamInfo = this.framework.streamingManager.getStreamInfo(guildId);
                    if (!streamInfo) {
                        return await interaction.editReply('❌ No active stream found');
                    }

                    const embed = {
                        title: '📺 Stream Status',
                        fields: [
                            { name: 'Status', value: streamInfo.status, inline: true },
                            { name: 'Platform', value: streamInfo.platform, inline: true },
                            { name: 'Viewers', value: streamInfo.viewers.toString(), inline: true },
                            { name: 'Duration', value: `${Math.floor(streamInfo.duration / 60000)} minutes`, inline: true },
                            { name: 'Quality', value: `${streamInfo.quality.resolution} @ ${streamInfo.quality.fps}fps`, inline: true }
                        ],
                        color: 0x00ff00,
                        timestamp: new Date().toISOString()
                    };

                    await interaction.editReply({ embeds: [embed] });
                    break;
                }
            }
        } catch (error) {
            await interaction.editReply(`❌ Stream command failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    }

    private async cameraCommand(interaction: any): Promise<void> {
        const action = interaction.options.getString('action');
        const device = interaction.options.getString('device');
        const resolution = interaction.options.getString('resolution') || '1280x720';
        const guildId = interaction.guildId;

        await interaction.deferReply();

        try {
            switch (action) {
                case 'enable': {
                    const connection = this.framework.voiceManager.getConnection(guildId);
                    if (!connection) {
                        return await interaction.editReply('❌ Bot must be in a voice channel to enable camera');
                    }

                    await this.framework.cameraManager.enableCamera(connection, {
                        device,
                        resolution
                    });

                    await interaction.editReply('✅ Camera enabled');
                    break;
                }
                case 'disable': {
                    const success = await this.framework.cameraManager.disableCamera(guildId);
                    await interaction.editReply(success ? '✅ Camera disabled' : '❌ No active camera found');
                    break;
                }
                case 'picture': {
                    const filename = await this.framework.cameraManager.takePicture(guildId);
                    await interaction.editReply(`📸 Picture taken: ${filename}`);
                    break;
                }
                case 'status': {
                    const cameraInfo = this.framework.cameraManager.getCameraInfo(guildId);
                    if (!cameraInfo) {
                        return await interaction.editReply('❌ No active camera found');
                    }

                    const embed = {
                        title: '📷 Camera Status',
                        fields: [
                            { name: 'Status', value: cameraInfo.status, inline: true },
                            { name: 'Device', value: cameraInfo.device, inline: true },
                            { name: 'Resolution', value: cameraInfo.resolution, inline: true },
                            { name: 'FPS', value: cameraInfo.fps.toString(), inline: true },
                            { name: 'Recording', value: cameraInfo.recording ? 'Yes' : 'No', inline: true }
                        ],
                        color: 0x0099ff,
                        timestamp: new Date().toISOString()
                    };

                    await interaction.editReply({ embeds: [embed] });
                    break;
                }
            }
        } catch (error) {
            await interaction.editReply(`❌ Camera command failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    }

    private async statsCommand(interaction: any): Promise<void> {
        const stats = this.framework.getStats();
        
        const embed = {
            title: '📊 Bot Statistics',
            fields: [
                { name: 'Guilds', value: stats.guilds.toString(), inline: true },
                { name: 'Users', value: stats.users.toString(), inline: true },
                { name: 'Channels', value: stats.channels.toString(), inline: true },
                { name: 'Commands', value: stats.commands.toString(), inline: true },
                { name: 'Voice Connections', value: stats.voiceConnections.toString(), inline: true },
                { name: 'Active Streams', value: stats.streams.toString(), inline: true },
                { name: 'Active Cameras', value: stats.cameras.toString(), inline: true },
                { name: 'Uptime', value: `${Math.floor(stats.uptime / 60000)} minutes`, inline: true },
                { name: 'Memory Usage', value: `${Math.round(stats.memory.heapUsed / 1024 / 1024)}MB`, inline: true },
                { name: 'CPU Usage', value: `${stats.cpu.toFixed(2)}%`, inline: true }
            ],
            color: 0xff9900,
            timestamp: new Date().toISOString()
        };

        await interaction.reply({ embeds: [embed] });
    }

    private async healthCommand(interaction: any): Promise<void> {
        const health = this.framework.healthManager.getOverallHealth();
        
        const statusColors = {
            healthy: 0x00ff00,
            degraded: 0xffaa00,
            unhealthy: 0xff0000
        };

        const embed = {
            title: '🏥 System Health',
            description: health.message,
            fields: health.checks.map(check => ({
                name: check.service,
                value: `${check.status === 'healthy' ? '✅' : check.status === 'degraded' ? '⚠️' : '❌'} ${check.message}`,
                inline: true
            })),
            color: statusColors[health.status],
            timestamp: new Date().toISOString()
        };

        await interaction.reply({ embeds: [embed] });
    }

    private async configCommand(interaction: any): Promise<void> {
        const action = interaction.options.getString('action');
        const key = interaction.options.getString('key');
        const value = interaction.options.getString('value');

        switch (action) {
            case 'show': {
                if (key) {
                    const configValue = this.config.get(key);
                    await interaction.reply({
                        content: `**${key}**: \`${JSON.stringify(configValue, null, 2)}\``,
                        ephemeral: true
                    });
                } else {
                    const allConfig = this.config.getAll();
                    const configString = JSON.stringify(allConfig, null, 2);
                    
                    if (configString.length > 1900) {
                        await interaction.reply({
                            content: 'Configuration is too large to display. Use a specific key.',
                            ephemeral: true
                        });
                    } else {
                        await interaction.reply({
                            content: `\`\`\`json\n${configString}\`\`\``,
                            ephemeral: true
                        });
                    }
                }
                break;
            }
            case 'set': {
                if (!key || value === null) {
                    await interaction.reply({
                        content: 'Both key and value are required for set action.',
                        ephemeral: true
                    });
                    return;
                }

                try {
                    const parsedValue = JSON.parse(value);
                    this.config.set(key, parsedValue);
                    await interaction.reply({
                        content: `✅ Set **${key}** to \`${value}\``,
                        ephemeral: true
                    });
                } catch (error) {
                    this.config.set(key, value);
                    await interaction.reply({
                        content: `✅ Set **${key}** to \`${value}\``,
                        ephemeral: true
                    });
                }
                break;
            }
            case 'reset': {
                this.config.reset();
                await interaction.reply({
                    content: '✅ Configuration reset to defaults',
                    ephemeral: true
                });
                break;
            }
        }
    }

    public getCommand(name: string): Command | undefined {
        return this.commands.get(name);
    }

    public getAllCommands(): Command[] {
        return Array.from(this.commands.values());
    }

    public getCommandCount(): number {
        return this.commands.size;
    }

    public hasCommand(name: string): boolean {
        return this.commands.has(name);
    }
}