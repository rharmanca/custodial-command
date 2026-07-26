import { Request, Response, NextFunction } from "express";
import type { RateLimitInfo } from "express-rate-limit";
import { SessionData } from "../security";

declare global {
  namespace Express {
    interface Request {
      adminSession?: SessionData;
      rateLimit?: RateLimitInfo;
      requestId?: string;
    }
  }
}

export {};
