import { existsSync, mkdirSync, appendFileSync } from 'fs';
import { join } from 'path';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

class Logger {
  private logLevel: LogLevel;
  private isProduction: boolean;
  private logDir: string;

  constructor() {
    this.isProduction = process.env.NODE_ENV === 'production';
    this.logLevel = (process.env.LOG_LEVEL as LogLevel) || (this.isProduction ? 'info' : 'debug');
    this.logDir = 'logs';
    
    if (!existsSync(this.logDir)) {
      mkdirSync(this.logDir, { recursive: true });
    }
  }

  private shouldLog(level: LogLevel): boolean {
    const levels: LogLevel[] = ['debug', 'info', 'warn', 'error'];
    const currentLevelIndex = levels.indexOf(this.logLevel);
    const messageLevelIndex = levels.indexOf(level);
    return messageLevelIndex >= currentLevelIndex;
  }

  private formatMessage(level: LogLevel, message: string, context?: any): string {
    const timestamp = new Date().toISOString();
    const logEntry = {
      timestamp,
      level,
      message,
      service: 'analyst-backend',
      ...context
    };
    return JSON.stringify(logEntry);
  }

  private writeToFile(level: LogLevel, formattedMessage: string) {
    try {
      appendFileSync(join(this.logDir, 'combined.log'), formattedMessage + '\n');
      
      if (level === 'error') {
        appendFileSync(join(this.logDir, 'error.log'), formattedMessage + '\n');
      }
    } catch (error) {
      // Silently fail if file write fails
    }
  }

  private log(level: LogLevel, message: string, context?: any) {
    if (!this.shouldLog(level)) return;

    const formatted = this.formatMessage(level, message, context);
    
    if (this.isProduction) {
      console.log(formatted);
    } else {
      const timestamp = new Date().toLocaleTimeString();
      const contextStr = context ? ` ${JSON.stringify(context, null, 2)}` : '';
      console.log(`${timestamp} [${level.toUpperCase()}] ${message}${contextStr}`);
    }

    setImmediate(() => this.writeToFile(level, formatted));
  }

  debug(message: string, context?: any) {
    this.log('debug', message, context);
  }

  info(message: string, context?: any) {
    this.log('info', message, context);
  }

  warn(message: string, context?: any) {
    this.log('warn', message, context);
  }

  error(message: string, error?: Error | unknown, context?: any) {
    const errorContext = {
      ...context,
      error: error instanceof Error ? {
        name: error.name,
        message: error.message,
        stack: error.stack
      } : error
    };
    this.log('error', error instanceof Error ? error.message : String(error), errorContext);
  }
}

export default new Logger();
