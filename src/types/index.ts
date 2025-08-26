export interface BotConfiguration {
  token?: string;
  clientId?: string;
  guildId?: string;
  intents?: number[];
  presence?: PresenceConfiguration;
  voice?: VoiceConfiguration;
  streaming?: StreamingConfiguration;
  camera?: CameraConfiguration;
  database?: DatabaseConfiguration;
  web?: WebConfiguration;
  logging?: LoggingConfiguration;
  security?: SecurityConfiguration;
  plugins?: PluginConfiguration[];
}

export interface PresenceConfiguration {
  enabled?: boolean;
  activities?: ActivityConfiguration[];
  status?: 'online' | 'idle' | 'dnd' | 'invisible';
  afk?: boolean;
  rotation?: {
    enabled: boolean;
    interval: number;
  };
}

export interface ActivityConfiguration {
  name: string;
  type: 'Playing' | 'Streaming' | 'Listening' | 'Watching' | 'Custom' | 'Competing';
  url?: string;
  state?: string;
  details?: string;
}

export interface VoiceConfiguration {
  autoJoin?: boolean;
  autoCamera?: boolean;
  autoStreaming?: boolean;
  quality?: 'low' | 'medium' | 'high' | 'ultra';
  bitrate?: number;
  channels?: number;
  sampleRate?: number;
  frameSize?: number;
}

export interface StreamingConfiguration {
  enabled?: boolean;
  platforms?: StreamingPlatform[];
  quality?: StreamQuality;
  encoding?: EncodingSettings;
  rtmp?: RTMPConfiguration;
  webrtc?: WebRTCConfiguration;
}

export interface StreamingPlatform {
  name: 'twitch' | 'youtube' | 'discord' | 'custom';
  url?: string;
  key?: string;
  enabled: boolean;
}

export interface StreamQuality {
  resolution: string;
  fps: number;
  bitrate: number;
  codec: string;
}

export interface EncodingSettings {
  preset: string;
  tune: string;
  profile: string;
  level: string;
  pixelFormat: string;
}

export interface RTMPConfiguration {
  enabled: boolean;
  port: number;
  path: string;
  authentication?: {
    enabled: boolean;
    key?: string;
  };
}

export interface WebRTCConfiguration {
  enabled: boolean;
  iceServers: RTCIceServer[];
  signaling?: {
    url: string;
    protocol: 'ws' | 'wss';
  };
}

export interface CameraConfiguration {
  enabled?: boolean;
  device?: string;
  resolution?: string;
  fps?: number;
  format?: string;
  effects?: CameraEffect[];
  recording?: RecordingConfiguration;
}

export interface CameraEffect {
  type: 'blur' | 'brightness' | 'contrast' | 'saturation' | 'hue' | 'filter';
  value: number | string;
  enabled: boolean;
}

export interface RecordingConfiguration {
  enabled: boolean;
  format: 'mp4' | 'webm' | 'avi';
  quality: 'low' | 'medium' | 'high';
  maxDuration?: number;
  autoSave: boolean;
  path?: string;
}

export interface DatabaseConfiguration {
  type: 'memory' | 'file' | 'mongodb' | 'redis' | 'postgresql' | 'mysql';
  url?: string;
  options?: Record<string, any>;
  collections?: string[];
  indexes?: DatabaseIndex[];
}

export interface DatabaseIndex {
  collection: string;
  fields: Record<string, 1 | -1>;
  options?: Record<string, any>;
}

export interface WebConfiguration {
  enabled?: boolean;
  port?: number;
  host?: string;
  ssl?: {
    enabled: boolean;
    cert?: string;
    key?: string;
  };
  cors?: {
    enabled: boolean;
    origins?: string[];
  };
  rateLimit?: {
    enabled: boolean;
    windowMs: number;
    max: number;
  };
  dashboard?: DashboardConfiguration;
}

export interface DashboardConfiguration {
  enabled: boolean;
  path: string;
  authentication?: {
    enabled: boolean;
    type: 'basic' | 'oauth' | 'jwt';
    credentials?: Record<string, string>;
  };
}

export interface LoggingConfiguration {
  level: 'error' | 'warn' | 'info' | 'debug' | 'verbose';
  format: 'json' | 'simple' | 'combined';
  transports: LogTransport[];
}

export interface LogTransport {
  type: 'console' | 'file' | 'database' | 'webhook';
  options?: Record<string, any>;
}

export interface SecurityConfiguration {
  encryption?: {
    enabled: boolean;
    algorithm: string;
    key?: string;
  };
  rateLimit?: {
    enabled: boolean;
    points: number;
    duration: number;
  };
  permissions?: {
    enabled: boolean;
    roles?: Record<string, string[]>;
  };
}

export interface PluginConfiguration {
  name: string;
  enabled: boolean;
  options?: Record<string, any>;
  dependencies?: string[];
}

export interface BotStats {
  uptime: number;
  guilds: number;
  users: number;
  channels: number;
  commands: number;
  voiceConnections: number;
  streams: number;
  cameras: number;
  memory: NodeJS.MemoryUsage;
  cpu: number;
}

export interface VoiceConnection {
  guildId: string;
  channelId: string;
  status: string;
  quality: string;
  bitrate: number;
  latency: number;
  connected: boolean;
  camera: boolean;
  streaming: boolean;
}

export interface StreamSession {
  id: string;
  guildId: string;
  platform: string;
  quality: StreamQuality;
  viewers: number;
  duration: number;
  status: 'starting' | 'active' | 'stopping' | 'stopped' | 'error';
  url?: string;
}

export interface CameraSession {
  id: string;
  guildId: string;
  device: string;
  resolution: string;
  fps: number;
  effects: CameraEffect[];
  recording: boolean;
  status: 'starting' | 'active' | 'stopping' | 'stopped' | 'error';
}

export interface EventData {
  type: string;
  timestamp: number;
  data: Record<string, any>;
  source: string;
}

export interface Command {
  name: string;
  description: string;
  options?: CommandOption[];
  permissions?: string[];
  cooldown?: number;
  category?: string;
  execute: (interaction: any, framework: any) => Promise<void>;
}

export interface CommandOption {
  name: string;
  description: string;
  type: number;
  required?: boolean;
  choices?: { name: string; value: string | number }[];
}

export interface Plugin {
  name: string;
  version: string;
  description: string;
  dependencies?: string[];
  initialize: (framework: any) => Promise<void>;
  destroy?: () => Promise<void>;
}

export interface Middleware {
  name: string;
  priority: number;
  execute: (context: any, next: () => Promise<void>) => Promise<void>;
}

export interface WebhookPayload {
  event: string;
  data: Record<string, any>;
  timestamp: number;
  signature?: string;
}

export interface APIResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  timestamp: number;
}

export interface CacheEntry<T = any> {
  key: string;
  value: T;
  ttl: number;
  created: number;
}

export interface QueueJob {
  id: string;
  type: string;
  data: Record<string, any>;
  priority: number;
  attempts: number;
  maxAttempts: number;
  delay?: number;
  created: number;
}

export interface MetricData {
  name: string;
  value: number;
  tags?: Record<string, string>;
  timestamp: number;
}

export interface HealthCheck {
  service: string;
  status: 'healthy' | 'unhealthy' | 'degraded';
  message?: string;
  timestamp: number;
  details?: Record<string, any>;
}