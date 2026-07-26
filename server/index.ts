// Environment variables are loaded by Railway automatically
import express, { type Request, type Response, type NextFunction, type RequestHandler } from "express";
import { createServer } from "http";
import { randomBytes } from "crypto";
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

// Read version from package.json
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const packageJson = JSON.parse(
  readFileSync(join(__dirname, '../package.json'), 'utf-8')
);
const APP_VERSION = packageJson.version;
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { securityHeaders, validateRequest, sanitizeInput, apiRateLimit, strictRateLimit, healthCheckRateLimit } from "./security";
import { logger, requestIdMiddleware } from "./logger";
import { performanceMonitor, healthCheck, errorHandler, metricsMiddleware, metricsCollector } from "./monitoring";
import { automatedMonitoring } from "./automated-monitoring";
import {
  cacheMiddleware,
  invalidateCache,
  performanceMiddleware,
  memoryMonitoring,
  requestDeduplication,
  apiCache
} from "./cache";
import { storage } from "./storage";
import {
  performanceErrorHandler,
  asyncErrorHandler,
  errorRecoveryMiddleware,
  gracefulDegradation,
  circuitBreakerMiddleware,
  databaseCircuitBreaker,
  cacheCircuitBreaker,
  fileUploadCircuitBreaker
} from "./performanceErrorHandler";
import { csrfProtection, getCsrfToken, getCsrfStats } from "./csrf";
import { pool } from "./db";
import { scheduleNotifications, stopScheduledNotifications } from "./notificationService.js";
 


const app = express();

// Core middleware configuration - MUST be before routes
// Configure trust proxy: Railway and most cloud platforms sit behind proxies.
// Setting to 1 means "trust the first proxy" — req.ip resolves to real client IP
// from the first entry in x-forwarded-for. This is required for correct rate limiting.
if (process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT) {
  app.set('trust proxy', 1);
} else if (process.env.REPL_SLUG) {
  app.set('trust proxy', 1); // Trust first proxy only on Replit
}
// Development: no trust proxy setting (req.ip = direct connection)

// Performance and monitoring middleware (order matters)
app.use(requestIdMiddleware);
app.use(performanceMiddleware);
app.use(memoryMonitoring);
app.use(metricsMiddleware);

// Global request timeout (120 seconds for all requests)
app.use((req: any, res: any, next: any) => {
  // Set timeout for all requests except health checks
  if (!req.path.startsWith('/health')) {
    req.setTimeout(120000, () => {
      logger.warn('Request timeout', { path: req.path, method: req.method });
      if (!res.headersSent) {
        res.status(408).json({ error: 'Request timeout' });
      }
    });
    res.setTimeout(120000, () => {
      logger.warn('Response timeout', { path: req.path, method: req.method });
    });
  }
  next();
});

// Track requests for automated monitoring
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    const isError = res.statusCode >= 400;
    automatedMonitoring.trackRequest(duration, isError);
  });
  next();
});

// Graceful degradation and circuit breaker protection
app.use(gracefulDegradation);
app.use(errorRecoveryMiddleware);

// Request deduplication to prevent duplicate requests
app.use(requestDeduplication);
app.use(helmet({
  // Content Security Policy - disabled for development to allow inline styles
  contentSecurityPolicy: process.env.NODE_ENV === 'production' ? {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"], // Required for Radix UI inline styles
      scriptSrc: ["'self'", "'unsafe-inline'"], // Required for index.html polyfill script
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: [],
    },
  } : false,
  crossOriginEmbedderPolicy: false,
  // Additional security headers
  hsts: process.env.NODE_ENV === 'production' ? {
    maxAge: 31536000, // 1 year
    includeSubDomains: true,
    preload: true
  } : false,
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  permittedCrossDomainPolicies: false,
  // Hide X-Powered-By header
  hidePoweredBy: true,
  // Prevent IE from executing downloads in site context
  ieNoOpen: true,
  // Don't infer MIME type
  noSniff: true,
  // X-Frame-Options - already set in securityHeaders but keeping for consistency
  frameguard: { action: 'deny' },
  // X-XSS-Protection - already set in securityHeaders but keeping for consistency
  xssFilter: true
}));
app.use(compression({
  // Enhanced compression settings
  level: 6, // Compression level (1-9, 6 is default)
  threshold: 1024, // Only compress responses larger than 1KB
  chunkSize: 16 * 1024, // 16KB chunks for better compression
  windowBits: 15,
  memLevel: 8,
  // Compress only these content types
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    // Don't compress compressed responses
    const type = res.getHeader('Content-Type') as string;
    if (type && (type.includes('image/') || type.includes('video/') || type.includes('application/zip'))) {
      return false;
    }
    return compression.filter(req, res);
  }
}));
app.use(securityHeaders);
app.use(validateRequest);

// Body parsing middleware - CRITICAL: Must be before sanitizeInput so req.body is populated
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: false, limit: "10mb" }));

// Cookie parsing middleware - Required for CSRF protection
app.use(cookieParser());

// Input sanitization - MUST be after body parsers so req.body exists
app.use(sanitizeInput);

// Performance optimization middleware
app.use(cacheMiddleware); // Add caching for GET requests

// Apply rate limiting to API routes
app.use('/api/admin/login', strictRateLimit); // Strict rate limiting for auth
// NOTE: Apply apiRateLimit ONLY at the catch-all /api level to avoid double-counting.
// Previously, /api/inspections, /api/custodial-notes, /api/monthly-feedback each had
// their own apiRateLimit application which caused requests to those paths to be counted
// twice (once for the specific prefix, once for /api). Removed per RATE-02 fix.
app.use('/api', apiRateLimit); // Default rate limiting for all API routes (single application point)

// Add cache invalidation for mutation routes
app.use('/api/inspections', invalidateCache(['inspections', 'scores']));
app.use('/api/custodial-notes', invalidateCache(['custodialNotes', 'scores']));
app.use('/api/monthly-feedback', invalidateCache(['monthlyFeedback']));

// Add circuit breaker protection to critical routes
app.use('/api/inspections', circuitBreakerMiddleware(databaseCircuitBreaker, 'inspections'));
app.use('/api/custodial-notes', circuitBreakerMiddleware(databaseCircuitBreaker, 'custodial-notes'));
app.use('/api/monthly-feedback', circuitBreakerMiddleware(fileUploadCircuitBreaker, 'monthly-feedback'));
app.use('/api/scores', circuitBreakerMiddleware(cacheCircuitBreaker, 'scores'));

// Log request metadata only. Request bodies may contain inspection notes,
// credentials, or image data and must never be serialized into access logs.
app.use('/api', (req: any, res: any, next: any) => {
  try {
    const contentType = req.headers['content-type'];
    const accept = req.headers['accept'];
    const contentLength = req.headers['content-length'];
    const path = req.path;
    const method = req.method;

    log(`API REQ ${method} ${path} ct=${contentType || 'n/a'} accept=${accept || 'n/a'} len=${contentLength || 'n/a'}`);
  } catch {}
  next();
});

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

/** ALLOW_IFRAME_FROM_REPLIT (only on Replit) **/
if (process.env.REPL_SLUG) {
  app.use((req: any, res: any, next: any) => {
    // Intercept writeHead to modify headers before they're sent
    const originalWriteHead = res.writeHead;
    res.writeHead = function(...args: any[]) {
      try {
        // Remove headers that block embedding
        res.removeHeader('X-Frame-Options');
        res.removeHeader('Cross-Origin-Opener-Policy');
        res.removeHeader('Cross-Origin-Embedder-Policy');

        // Ensure CSP allows Replit to embed this app in an iframe
        const fa = "frame-ancestors 'self' https://replit.com https://*.replit.com https://*.replit.dev https://*.replit.app";
        const current = res.getHeader('Content-Security-Policy');
        if (!current) {
          res.setHeader('Content-Security-Policy', fa);
        } else {
          const value = Array.isArray(current) ? current.join('; ') : String(current);
          const re = /frame-ancestors[^;]*/i;
          const newVal = re.test(value) ? value.replace(re, fa) : (value ? value + '; ' + fa : fa);
          if (!res.headersSent) {
            res.setHeader('Content-Security-Policy', newVal);
          }
        }
      } catch (err) {
        // Silently fail if headers are already sent
      }
      return originalWriteHead.apply(res, args);
    };
    next();
  });
}
/** END ALLOW_IFRAME_FROM_REPLIT **/

(async () => {
  try {
    logger.info("Starting server setup...");

    // Log Replit environment info
    if (process.env.REPL_SLUG) {
      logger.info('Running on Replit', {
        slug: process.env.REPL_SLUG,
        owner: process.env.REPL_OWNER
      });
    }

    // Add environment validation for required environment variables
    const requiredEnvVars = ['DATABASE_URL', 'SESSION_SECRET'];
    const requiredProdEnvVars = process.env.NODE_ENV === 'production'
      ? ['ADMIN_USERNAME', 'ADMIN_PASSWORD_HASH']
      : [];

    const allRequiredVars = [...requiredEnvVars, ...requiredProdEnvVars];
    const missingEnvVars = allRequiredVars.filter(varName => !process.env[varName]);

    if (missingEnvVars.length > 0) {
      logger.error('Missing required environment variables', {
        missing: missingEnvVars,
        environment: process.env.NODE_ENV || 'development'
      });

      // Provide helpful error messages
      if (missingEnvVars.includes('SESSION_SECRET')) {
        logger.error('SESSION_SECRET is required. Generate one with: openssl rand -hex 32');
      }
      if (missingEnvVars.includes('ADMIN_PASSWORD_HASH')) {
        logger.error('ADMIN_PASSWORD_HASH is required for production. Hash a password using bcrypt.');
      }

      process.exit(1);
    }

    // Validate SESSION_SECRET strength (at least 32 characters)
    if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length < 32) {
      logger.error('SESSION_SECRET must be at least 32 characters long');
      process.exit(1);
    }

    // Test database connection
    try {
      const { db } = await import('./db');
      // Use a simple raw SQL query to test connection
      await db.execute('SELECT 1');
      logger.info('Database connection successful');

      // Start automated health monitoring after successful database connection
      automatedMonitoring.start();
      logger.info('Automated health monitoring started');
    } catch (error) {
      logger.error('Database connection failed', { error: error instanceof Error ? error.message : 'Unknown error' });
      process.exit(1);
    }

    // Enhanced health check with Railway-specific optimizations
    app.get("/health", healthCheckRateLimit, async (req: any, res: any) => {
      try {
        // Add Railway-specific headers BEFORE calling healthCheck
        if (process.env.RAILWAY_SERVICE_ID && !res.headersSent) {
          res.set('X-Railway-Service-ID', process.env.RAILWAY_SERVICE_ID);
          res.set('X-Railway-Environment', process.env.RAILWAY_ENVIRONMENT || 'production');
        }

        // Extended timeout for Railway health checks (30s to match railway.json)
        // healthCheck sends the response, so we don't return or use the result
        await Promise.race([
          healthCheck(req, res),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Health check timeout')), 30000)
          )
        ]);
        // Response already sent by healthCheck, don't do anything else
      } catch (error) {
        logger.error('Health check failed', { error: error instanceof Error ? error.message : 'Unknown error' });
        // Only send response if not already sent
        if (!res.headersSent) {
          res.status(503).json({
            status: 'error',
            timestamp: new Date().toISOString(),
            uptime: process.uptime(),
            error: 'Health check failed'
          });
        }
      }
    });

    app.get("/metrics", healthCheckRateLimit, (req: any, res: any) => {
      try {
        const metrics = metricsCollector.getMetrics();
        res.json({
          ...metrics,
          railway: {
            serviceId: process.env.RAILWAY_SERVICE_ID,
            environment: process.env.RAILWAY_ENVIRONMENT,
            region: process.env.RAILWAY_REGION,
            projectId: process.env.RAILWAY_PROJECT_ID
          }
        });
      } catch (error) {
        logger.error('Metrics endpoint failed', { error });
        res.status(500).json({ error: 'Failed to fetch metrics' });
      }
    });

    // Automated monitoring endpoints
    app.get("/health/metrics", healthCheckRateLimit, (req: any, res: any) => {
      try {
        const currentHealth = automatedMonitoring.getCurrentHealth();
        if (!currentHealth) {
          return res.status(503).json({
            status: 'initializing',
            message: 'Monitoring system is initializing'
          });
        }
        res.json(currentHealth);
      } catch (error) {
        logger.error('Health metrics endpoint failed', { error });
        res.status(500).json({ error: 'Failed to fetch health metrics' });
      }
    });

    app.get("/health/history", healthCheckRateLimit, (req: any, res: any) => {
      try {
        const limit = parseInt(req.query.limit || '20', 10);
        const history = automatedMonitoring.getHealthHistory(limit);
        res.json({
          count: history.length,
          history
        });
      } catch (error) {
        logger.error('Health history endpoint failed', { error });
        res.status(500).json({ error: 'Failed to fetch health history' });
      }
    });

    app.get("/health/alerts", healthCheckRateLimit, (req: any, res: any) => {
      try {
        const alerts = automatedMonitoring.getActiveAlerts();
        res.json({
          count: alerts.length,
          alerts
        });
      } catch (error) {
        logger.error('Health alerts endpoint failed', { error });
        res.status(500).json({ error: 'Failed to fetch alerts' });
      }
    });

    // Performance monitoring endpoints
    app.get("/api/performance/stats", async (req: any, res: any) => {
      try {
        const storageMetrics = await storage.getPerformanceMetrics();
        const cacheStats = apiCache.getStats();
        const memUsage = process.memoryUsage();

        res.json({
          timestamp: new Date().toISOString(),
          uptime: process.uptime(),
          memory: {
            heapUsed: `${(memUsage.heapUsed / 1024 / 1024).toFixed(2)}MB`,
            heapTotal: `${(memUsage.heapTotal / 1024 / 1024).toFixed(2)}MB`,
            external: `${(memUsage.external / 1024 / 1024).toFixed(2)}MB`,
            rss: `${(memUsage.rss / 1024 / 1024).toFixed(2)}MB`
          },
          storage: storageMetrics,
          cache: cacheStats,
          database: {
            connected: true // We'll add more detailed DB stats later
          }
        });
      } catch (error) {
        logger.error('Error fetching performance stats', { error });
        res.status(500).json({ error: 'Failed to fetch performance stats' });
      }
    });

    app.post("/api/performance/clear-cache", (req: any, res: any) => {
      try {
        const { pattern } = req.body;
        if (pattern) {
          storage.clearCache(pattern);
          apiCache.invalidate(pattern);
          res.json({ message: `Cache cleared for pattern: ${pattern}` });
        } else {
          storage.clearCache();
          apiCache.clear();
          res.json({ message: 'All caches cleared' });
        }
      } catch (error) {
        logger.error('Error clearing cache', { error });
        res.status(500).json({ error: 'Failed to clear cache' });
      }
    });

    app.post("/api/performance/warm-cache", async (req: any, res: any) => {
      try {
        await storage.warmCache();
        res.json({ message: 'Cache warming completed' });
      } catch (error) {
        logger.error('Error warming cache', { error });
        res.status(500).json({ error: 'Failed to warm cache' });
      }
    });

    logger.info("Health check and performance endpoints configured");

    // CSRF Protection - Get token endpoint (must be before CSRF middleware)
    app.get("/api/csrf-token", getCsrfToken);
    logger.info("CSRF token endpoint configured");

    // CSRF Protection middleware - Apply to all API routes with state-changing operations
    app.use('/api', csrfProtection);
    logger.info("CSRF protection enabled for API routes");

    // CSRF stats endpoint for monitoring
    app.get("/api/csrf-stats", (req, res) => {
      try {
        res.json(getCsrfStats());
      } catch (error) {
        logger.error("Failed to get CSRF stats", { error });
        res.status(500).json({ error: "Failed to get CSRF stats" });
      }
    });

    await registerRoutes(app);
    logger.info("Routes registered successfully");

    // Use static file serving (frontend is already built) - MUST be before error handler
    serveStatic(app);
    logger.info("Static file serving configured");

    // Enhanced error handling middleware (must be last)
    app.use(performanceErrorHandler);

    const server = createServer(app);
    logger.info("HTTP server created");

    // Initialize database safely in production
    async function initializeDatabase() {
      try {
        // Test database connection with a simple raw SQL query
        const { db } = await import('./db');
        await db.execute('SELECT 1');
        logger.info("Database connection successful");
      } catch (error) {
        logger.error("Database connection failed", { error: error instanceof Error ? error.message : 'Unknown error' });
        // In production, we don't want to fail startup if DB is temporarily unavailable
        if (process.env.NODE_ENV === 'production') {
          logger.warn("Continuing startup despite database connection failure (production mode)");
        } else {
          throw error;
        }
      }
    }

    // Initialize database before starting server
    await initializeDatabase();

    // ALWAYS serve app on port specified in environment variable PORT
    // Other ports are firewalled. Default to 5000 if not specified.
    // this serves both the API and the client.
    // It is the only port that is not firewalled.
    const PORT = parseInt(process.env.PORT || '5000', 10);
    const HOST = '0.0.0.0';
    logger.info(`About to listen on port ${PORT}...`);
    server.listen(PORT, HOST, () => {
      logger.info(`Server running on port ${PORT}`, {
        environment: process.env.NODE_ENV || 'development',
        version: APP_VERSION
      });

      // Initialize notification scheduler
      scheduleNotifications();
    });

    // Graceful shutdown handling
    let isShuttingDown = false;
    const shutdown = async (signal: string) => {
      if (isShuttingDown) {
        return;
      }
      isShuttingDown = true;
      logger.info(`Received ${signal}, shutting down gracefully...`);

      stopScheduledNotifications();
      automatedMonitoring.stop();
      server.closeIdleConnections?.();

      const forceExitTimer = setTimeout(() => {
        logger.error('Graceful shutdown timed out; forcing remaining connections closed');
        server.closeAllConnections?.();
        process.exit(1);
      }, 10_000);
      forceExitTimer.unref();

      try {
        await new Promise<void>((resolve, reject) => {
          server.close(error => {
            if (error) {
              reject(error);
              return;
            }
            resolve();
          });
        });
        await pool.end();
        clearTimeout(forceExitTimer);
        logger.info('Server and database connections closed');
        process.exit(0);
      } catch (error) {
        clearTimeout(forceExitTimer);
        logger.error('Graceful shutdown failed', {
          error: error instanceof Error ? error.message : String(error),
        });
        process.exit(1);
      }
    };

    process.on('SIGTERM', () => void shutdown('SIGTERM'));
    process.on('SIGINT', () => void shutdown('SIGINT'));

  } catch (error) {
    logger.error("Error during server startup", { error: error instanceof Error ? error.message : 'Unknown error' });
    throw error;
  }
})().catch(error => {
  logger.error("Unhandled error in server startup", { error: error instanceof Error ? error.message : 'Unknown error' });
  process.exit(1);
});