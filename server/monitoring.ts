import { Request, Response, NextFunction } from 'express';
import { logger } from './logger';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

// Read version from package.json
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const packageJson = JSON.parse(
  readFileSync(join(__dirname, '../package.json'), 'utf-8')
);
const APP_VERSION = packageJson.version;

interface HealthCheck {
  status: 'ok' | 'error';
  timestamp: string;
  uptime: number;
  version: string;
  environment: string;
  database: 'connected' | 'disconnected' | 'error';
  redis?: {
    connected: boolean;
    type: "redis" | "memory";
    error?: string;
  };
  memory: {
    used: number;
    total: number;
    percentage: number;
  };
}

// Performance monitoring middleware
export const performanceMonitor = (req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();
  
  res.on('finish', () => {
    const duration = Date.now() - start;
    const method = req.method;
    const url = req.originalUrl;
    const statusCode = res.statusCode;
    
    // Log slow requests
    if (duration > 1000) {
      logger.warn('Slow request detected', {
        method,
        url,
        duration,
        statusCode
      });
    }
    
    // Log errors
    if (statusCode >= 400) {
      logger.error('Request failed', {
        method,
        url,
        statusCode,
        duration
      });
    }
    
    // Log all requests in debug mode
    logger.debug('Request completed', {
      method,
      url,
      statusCode,
      duration
    });
  });
  
  next();
};

// Health check endpoint handler
export const healthCheck = async (req: Request, res: Response): Promise<void> => {
  const startTime = Date.now();

  try {
    // Check database connection
    let dbStatus: HealthCheck['database'] = 'connected';
    try {
      // Import the pool from your db.ts file
      const { pool } = await import('./db');
      await Promise.race([
        pool.query('SELECT 1'),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Database query timeout')), 5000)
        )
      ]);
    } catch (error) {
      dbStatus = 'error';
      logger.error('Database health check failed', { error: error instanceof Error ? error.message : 'Unknown error' });
    }

    // Check Redis connection
    let redisHealth;
    try {
      const { getRedisHealth } = await import('./security');
      redisHealth = await getRedisHealth();
    } catch (error) {
      redisHealth = {
        connected: false,
        type: "memory" as const,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
      logger.error('Redis health check failed', { error: error instanceof Error ? error.message : 'Unknown error' });
    }

    // Memory usage
    const memUsage = process.memoryUsage();
    const memory = {
      used: Math.round(memUsage.heapUsed / 1024 / 1024),
      total: Math.round(memUsage.heapTotal / 1024 / 1024),
      percentage: Math.round((memUsage.heapUsed / memUsage.heapTotal) * 100)
    };

    const health: HealthCheck = {
      status: dbStatus === 'error' ? 'error' : 'ok',
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      version: APP_VERSION,
      environment: process.env.NODE_ENV || 'development',
      database: dbStatus,
      redis: redisHealth,
      memory
    };

    const responseTime = Date.now() - startTime;
    res.setHeader('X-Response-Time', `${responseTime}ms`);

    if (health.status === 'error') {
      res.status(503).json(health);
    } else {
      res.json(health);
    }

  } catch (error) {
    logger.error('Health check failed', { error: error instanceof Error ? error.message : 'Unknown error' });
    if (!res.headersSent) {
      res.status(500).json({
        status: 'error',
        timestamp: new Date().toISOString(),
        message: 'Health check failed'
      });
    }
  }
};

// Error tracking and alerting
export const errorHandler = (error: any, req: Request, res: Response, next: NextFunction) => {
  const errorId = `err_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  
  logger.error('Unhandled error', {
    errorId,
    message: error.message,
    stack: error.stack,
    method: req.method,
    url: req.originalUrl
  });
  
  // In production, you might want to send this to an error tracking service
  if (process.env.NODE_ENV === 'production') {
    // Example: Sentry.captureException(error);
  }
  
  res.status(error.status || 500).json({
    error: 'Internal server error',
    errorId,
    message: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong'
  });
};

// Metrics collection with memory management
class MetricsCollector {
  private metrics: Record<string, number> = {};
  private readonly maxMetricKeys = 500; // Prevent unbounded growth
  private lastResetTime = Date.now();
  private readonly resetIntervalMs = 24 * 60 * 60 * 1000; // Reset daily
  
  increment(metric: string, value = 1) {
    // Auto-reset if interval has passed to prevent memory buildup
    if (Date.now() - this.lastResetTime > this.resetIntervalMs) {
      this.reset();
    }
    
    // Limit total number of metric keys to prevent memory leak
    const keyCount = Object.keys(this.metrics).length;
    if (keyCount >= this.maxMetricKeys && !(metric in this.metrics)) {
      // Don't add new keys once limit reached - just log warning once
      if (!this.metrics['_limit_reached']) {
        this.metrics['_limit_reached'] = 1;
        console.warn(`MetricsCollector: Max metric keys (${this.maxMetricKeys}) reached, ignoring new keys`);
      }
      return;
    }
    
    this.metrics[metric] = (this.metrics[metric] || 0) + value;
  }
  
  getMetrics() {
    return { 
      ...this.metrics,
      _keyCount: Object.keys(this.metrics).length,
      _uptimeHours: Math.round((Date.now() - this.lastResetTime) / 3600000 * 10) / 10
    };
  }
  
  reset() {
    this.metrics = {};
    this.lastResetTime = Date.now();
  }
}

export const metricsCollector = new MetricsCollector();

// Metrics middleware
export const metricsMiddleware = (req: Request, res: Response, next: NextFunction) => {
  metricsCollector.increment('requests_total');
  metricsCollector.increment(`requests_${req.method.toLowerCase()}`);
  
  res.on('finish', () => {
    metricsCollector.increment(`responses_${res.statusCode}`);
    if (res.statusCode >= 400) {
      metricsCollector.increment('errors_total');
    }
  });
  
  next();
};