/**
 * Global type declarations for server-side code
 */

import type { RateLimitInfo } from "express-rate-limit";
import type { SessionData } from "../security";

export interface AdminSession extends SessionData {
  expiresAt: Date;
}

export interface AppCacheEntry {
  data: unknown;
  expiresAt: Date;
}

declare global {
  var adminSessions: Map<string, AdminSession> | undefined;
  var appCache: Map<string, AppCacheEntry> | undefined;

  namespace Express {
    interface Request {
      adminSession?: SessionData;
      rateLimit?: RateLimitInfo;
    }
  }
}

export {};
