
export enum CommandStatus {
  IDLE = 'IDLE',
  PENDING = 'PENDING',
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED'
}

export interface LogEntry {
  id: string;
  timestamp: Date;
  source: 'SYSTEM' | 'USER' | 'JARVIS';
  message: string;
  type?: 'info' | 'success' | 'warning' | 'error';
}

export interface AudioConfig {
  sampleRate: number;
  channels: number;
}
