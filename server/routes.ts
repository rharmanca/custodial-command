import type { Express } from "express";
import * as express from "express";
import * as path from "path";
import { createServer, type Server } from "http";
import { Request, Response, NextFunction } from "express";
import { randomBytes } from "crypto";
import { storage } from "./storage";
import {
  insertInspectionSchema,
  insertCustodialNoteSchema,
  insertRoomInspectionSchema,
  insertMonthlyFeedbackSchema,
  insertScheduleSchema,
  type InsertInspectionPhoto,
} from "../shared/schema";
import { quickCaptureRequestSchema } from "../shared/quickCapture";
import { PasswordManager, SessionManager, photoUploadRateLimit, apiRateLimit } from "./security";
import { z } from "zod";
import multer from "multer";
import { logger } from "./logger";
import { doclingService } from "./doclingService";

import { ObjectStorageService } from "./objectStorage";
import {
  calculateBuildingScore,
  calculateSchoolScores,
  getComplianceStatus,
} from "./utils/scoring";
import { sanitizeFilePath, isValidFilename } from "./utils/pathValidation";
import { generateThumbnail } from "./services/thumbnail";
import { sendAlertIfNeeded } from "./notificationService.js";

const objectStorageService = new ObjectStorageService();

function getErrorProperty(error: unknown, key: string): string | undefined {
  if (typeof error !== "object" || error === null || !(key in error)) {
    return undefined;
  }

  const value = (error as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

function getErrorCode(error: unknown): string | undefined {
  return getErrorProperty(error, "code");
}

function getErrorMessage(error: unknown): string | undefined {
  return getErrorProperty(error, "message");
}

// Configure multer for file uploads (5MB limit to match client-side)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
    files: 5, // Maximum 5 files
  },
  fileFilter: (req, file, cb) => {
    // Only allow image files
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed"));
    }
  },
});

// Standard API response interface for consistency across all endpoints
interface StandardResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  details?: any;
  meta?: {
    total?: number;
    page?: number;
    pageSize?: number;
  };
}

export async function registerRoutes(app: Express): Promise<void> {
  // All application routes with /api prefix
  // Security: Directory traversal protection implemented via pathValidation.ts
  // API: Standardized response format for all list endpoints

  // Admin session validation middleware (defined early for use by all routes)
  const validateAdminSession = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    const sessionToken = req.headers.authorization?.replace("Bearer ", "");

    if (!sessionToken) {
      return res.status(401).json({
        success: false,
        message: "No session token provided",
      });
    }

    // Use secure session management
    const session = await SessionManager.getSession(sessionToken);

    if (!session) {
      return res.status(401).json({
        success: false,
        message: "Invalid session token",
      });
    }

    // Add session info to request
    (req as any).adminSession = session;
    next();
  };

  // Inspection routes
  // POST /api/inspections
  app.post("/api/inspections", upload.array("images"), async (req, res) => {
    logger.info("[POST] Building inspection submission started", {
      files: req.files ? req.files.length : 0,
    });

    try {
      const { inspectorName, school, inspectionType } = req.body;
      const files = req.files as Express.Multer.File[];

      // Validate required fields
      if (!school || !inspectionType) {
        logger.warn("[POST] Missing required fields", {
          school,
          inspectionType,
        });
        return res.status(400).json({
          message: "Missing required fields",
          details: { school: !!school, inspectionType: !!inspectionType },
        });
      }

      let imageUrls: string[] = [];

      // Process uploaded files using object storage
      if (files && files.length > 0) {
        logger.info("[POST] Processing uploaded files with object storage", {
          count: files.length,
        });

        for (const file of files) {
          try {
            const filename = `inspections/${Date.now()}-${Math.round(Math.random() * 1e9)}-${file.originalname}`;
            const uploadResult = await objectStorageService.uploadLargeFile(
              file.buffer,
              filename,
              file.mimetype,
            );

            if (uploadResult.success) {
              imageUrls.push(`/objects/${filename}`);
              logger.info("[POST] File uploaded to object storage", {
                size: file.size,
                mimetype: file.mimetype,
              });
            } else {
              logger.error("[POST] Failed to upload file to object storage", {
                error: uploadResult.error,
              });
            }
          } catch (uploadError) {
            logger.error(
              "[POST] Error uploading file to object storage:",
              uploadError,
            );
          }
        }
      }

      // Helper function to parse numeric values properly (0 is valid, not null)
      const parseNumericField = (value: any): number | null => {
        if (value === null || value === undefined || value === '') return null;
        const num = typeof value === 'string' ? parseInt(value, 10) : value;
        return isNaN(num) ? null : num;
      };

      const inspectionData = {
        inspectorName: inspectorName || "",
        school,
        date: req.body.date || new Date().toISOString(),
        inspectionType,
        locationDescription: req.body.locationDescription || "",
        roomNumber: req.body.roomNumber || null,
        locationCategory: req.body.locationCategory || null,
        floors: parseNumericField(req.body.floors),
        verticalHorizontalSurfaces: parseNumericField(req.body.verticalHorizontalSurfaces),
        ceiling: parseNumericField(req.body.ceiling),
        restrooms: parseNumericField(req.body.restrooms),
        customerSatisfaction: parseNumericField(req.body.customerSatisfaction),
        trash: parseNumericField(req.body.trash),
        projectCleaning: parseNumericField(req.body.projectCleaning),
        activitySupport: parseNumericField(req.body.activitySupport),
        safetyCompliance: parseNumericField(req.body.safetyCompliance),
        equipment: parseNumericField(req.body.equipment),
        monitoring: parseNumericField(req.body.monitoring),
        notes: req.body.notes || null,
        images: imageUrls,
        verifiedRooms: [],
        isCompleted: false,
      };

      logger.info("[POST] Creating building inspection", {
        school,
        inspectionType,
        imageCount: imageUrls.length,
      });

      // Now validate the data before saving
      try {
        const validatedData = insertInspectionSchema.parse(inspectionData);
        const newInspection = await storage.createInspection(validatedData);

        logger.info("[POST] Building inspection created successfully", {
          id: newInspection.id,
        });

        res.status(201).json({
          message: "Building inspection created successfully",
          id: newInspection.id,
          imageCount: imageUrls.length,
        });
      } catch (validationError) {
        if (validationError instanceof z.ZodError) {
          logger.warn("[POST] Validation failed", {
            errors: validationError.errors,
          });
          return res.status(400).json({
            message: "Invalid inspection data",
            details: validationError.errors,
          });
        }
        throw validationError;
      }
    } catch (error) {
      logger.error("[POST] Error creating building inspection:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.get("/api/inspections", async (req: Request, res: Response) => {
    try {
      const { type, incomplete, page = "1", limit = "50", school, startDate, endDate, tags } = req.query;

      // Validate pagination parameters
      const pageNum = parseInt(page as string, 10);
      const limitNum = parseInt(limit as string, 10);
      if (
        isNaN(pageNum) ||
        pageNum < 1 ||
        isNaN(limitNum) ||
        limitNum < 1 ||
        limitNum > 100
      ) {
        return res.status(400).json({
          error: "Invalid pagination parameters",
          details: {
            page: isNaN(pageNum) ? "invalid" : page,
            limit: isNaN(limitNum) ? "invalid" : limit,
            validRange: "1-100",
          },
        });
      }

      // Build query options with server-side filtering
      const options: {
        page: number;
        limit: number;
        school?: string;
        startDate?: string;
        endDate?: string;
        inspectionType?: 'single_room' | 'whole_building';
        isCompleted?: boolean;
        tags?: string[];
      } = {
        page: pageNum,
        limit: limitNum,
      };

      // Apply filters at database level
      if (school) {
        options.school = school as string;
      }

      if (startDate) {
        options.startDate = startDate as string;
      }

      if (endDate) {
        options.endDate = endDate as string;
      }

      if (type === "whole_building" && incomplete === "true") {
        options.inspectionType = "whole_building";
        options.isCompleted = false;
      } else if (type) {
        options.inspectionType = type as 'single_room' | 'whole_building';
      }

      // Parse tags filter (comma-separated string to array)
      if (tags && typeof tags === 'string' && tags.length > 0) {
        options.tags = tags.split(',').map(t => t.trim()).filter(t => t.length > 0);
      }

      const result = await storage.getInspections(options);

      logger.info(`[GET] Retrieved ${result.data.length} inspections (page ${result.pagination.currentPage}/${result.pagination.totalPages})`);

      res.json({
        success: true,
        data: result.data,
        pagination: result.pagination,
        filters: {
          type: options.inspectionType,
          incomplete: incomplete === "true" ? true : undefined,
          school: options.school,
          startDate: options.startDate,
          endDate: options.endDate,
        },
      });
    } catch (error) {
      logger.error("Error fetching inspections:", error);
      res.status(500).json({ error: "Failed to fetch inspections" });
    }
  });

  // Restrict generic :id route to numeric IDs so /pending is never shadowed
  app.get("/api/inspections/:id(\\d+)", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);

      const inspection = await storage.getInspection(id);
      if (!inspection) {
        return res.status(404).json({ error: "Inspection not found" });
      }
      res.json(inspection);
    } catch (error) {
      logger.error("Error fetching inspection:", error);
      res.status(500).json({ error: "Failed to fetch inspection" });
    }
  });

  // Pending Review endpoints
  // GET /api/inspections/pending - List pending inspections
  app.get("/api/inspections/pending", validateAdminSession, async (req: Request, res: Response) => {
    try {
      const { school, page = "1", limit = "20" } = req.query;

      // Validate pagination parameters
      const pageNum = parseInt(page as string, 10);
      const limitNum = parseInt(limit as string, 10);

      if (
        isNaN(pageNum) ||
        pageNum < 1 ||
        isNaN(limitNum) ||
        limitNum < 1 ||
        limitNum > 100
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid pagination parameters",
          details: {
            page: isNaN(pageNum) ? "invalid" : page,
            limit: isNaN(limitNum) ? "invalid" : limit,
            validRange: "1-100",
          },
        });
      }

      const options: {
        school?: string;
        page: number;
        limit: number;
      } = {
        page: pageNum,
        limit: limitNum,
      };

      if (school) {
        options.school = school as string;
      }

      const result = await storage.getPendingInspections(options);

      logger.info(`[GET] Retrieved ${result.data.length} pending inspections (page ${result.pagination.currentPage}/${result.pagination.totalPages})`);

      res.json({
        success: true,
        data: result.data,
        pagination: result.pagination,
        filters: {
          school: options.school,
        },
      });
    } catch (error) {
      logger.error("[GET] Error fetching pending inspections:", error);
      res.status(500).json({
        success: false,
        message: "Failed to fetch pending inspections",
      });
    }
  });

  // PATCH /api/inspections/:id/complete - Complete a pending inspection
  app.patch("/api/inspections/:id/complete", validateAdminSession, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid inspection ID",
        });
      }

      logger.info(`[PATCH] Completing pending inspection ${id}`);

      const completedInspection = await storage.completePendingInspection(id, req.body);

      res.json({
        success: true,
        message: "Inspection completed successfully",
        data: completedInspection,
      });
    } catch (error) {
      logger.error(`[PATCH] Error completing inspection ${req.params.id}:`, error);

      if (error instanceof Error) {
        if (error.message.includes("not found")) {
          return res.status(404).json({
            success: false,
            message: "Inspection not found",
          });
        }
        if (error.message.includes("not in pending_review status")) {
          return res.status(400).json({
            success: false,
            message: error.message,
          });
        }
      }

      res.status(500).json({
        success: false,
        message: "Failed to complete inspection",
      });
    }
  });

  // PATCH /api/inspections/:id/discard - Discard a pending inspection
  app.patch("/api/inspections/:id/discard", validateAdminSession, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid inspection ID",
        });
      }

      logger.info(`[PATCH] Discarding inspection ${id}`);

      const discardedInspection = await storage.discardInspection(id);

      res.json({
        success: true,
        message: "Inspection discarded successfully",
        data: discardedInspection,
      });
    } catch (error) {
      logger.error(`[PATCH] Error discarding inspection ${req.params.id}:`, error);

      if (error instanceof Error) {
        if (error.message.includes("not found")) {
          return res.status(404).json({
            success: false,
            message: "Inspection not found",
          });
        }
        if (error.message.includes("not in pending_review status")) {
          return res.status(400).json({
            success: false,
            message: error.message,
          });
        }
      }

      res.status(500).json({
        success: false,
        message: "Failed to discard inspection",
      });
    }
  });

  // Quick Capture endpoint - POST /api/inspections/quick-capture
  app.post("/api/inspections/quick-capture", async (req: Request, res: Response) => {
    logger.info("[POST] Quick capture submission started", {
      route: "/api/inspections/quick-capture",
      school:
        typeof req.body?.school === "string"
          ? req.body.school.trim().slice(0, 100)
          : undefined,
      imageCount: Array.isArray(req.body?.images) ? req.body.images.length : 0,
      hasScheduleId: req.body?.scheduleId !== undefined,
    });

    try {
      const validatedData = quickCaptureRequestSchema.parse(req.body);

      // Create quick capture inspection (with schedule linking if scheduleId provided)
      const newInspection = await storage.createQuickCaptureWithSchedule({
        school: validatedData.school,
        captureLocation: validatedData.captureLocation,
        inspectorName: validatedData.inspectorName,
        quickNotes: validatedData.quickNotes,
        images: validatedData.images,
        tags: validatedData.tags,
        scheduleId: validatedData.scheduleId,
      });

      logger.info("[POST] Quick capture created successfully", {
        route: "/api/inspections/quick-capture",
        id: newInspection.id,
        school: validatedData.school,
        imageCount: validatedData.images.length,
        hasScheduleId: validatedData.scheduleId !== undefined,
      });

      res.status(201).json({
        success: true,
        message: "Quick capture created successfully",
        data: newInspection,
      });
    } catch (error) {
      const route = "/api/inspections/quick-capture";
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      const errorName = error instanceof Error ? error.name : "UnknownError";
      const errorCode =
        typeof (error as { code?: unknown })?.code === "string"
          ? (error as { code: string }).code
          : undefined;

      if (error instanceof z.ZodError) {
        logger.warn("[POST] Quick capture validation failed", {
          route,
          error: "Invalid request payload",
          issueCount: error.errors.length,
        });
        return res.status(400).json({
          success: false,
          message: "Invalid quick capture data",
          details: error.errors.map((err) => ({
            field: err.path.join("."),
            message: err.message,
          })),
        });
      }

      logger.error("[POST] Error creating quick capture", {
        route,
        error: errorName,
        code: errorCode,
      });

      if (error instanceof Error && error.message.includes("Missing required fields")) {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }

      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  });

  // Custodial Notes routes - now supports file uploads
  app.post("/api/custodial-notes", upload.array("images"), async (req, res) => {
    logger.info("[POST] Custodial Notes submission started", {
      contentType: req.headers["content-type"],
      files: req.files ? req.files.length : 0,
    });

    // Explicit content type validation - ensure multipart/form-data
    const contentType = req.headers["content-type"];
    if (!contentType || !contentType.includes("multipart/form-data")) {
      logger.warn("[POST] Invalid content type for multipart endpoint", {
        contentType,
        userAgent: req.headers["user-agent"],
      });
      return res.status(400).json({
        success: false,
        message: "Invalid content type",
        details:
          "This endpoint requires multipart/form-data. Please use the form to submit data.",
        technical:
          "Expected multipart/form-data, got " + (contentType || "none"),
      });
    }

    try {
      const {
        inspectorName,
        school,
        date,
        locationDescription,
        location,
        notes,
      } = req.body;
      const files = Array.isArray(req.files)
        ? (req.files as Express.Multer.File[])
        : [];

      logger.info("[POST] Parsed form data", {
        school,
        hasInspector: Boolean(inspectorName),
        hasDate: Boolean(date),
        hasLocation: Boolean(location),
        hasLocationDescription: Boolean(locationDescription),
        hasNotes: Boolean(notes),
        fileCount: files.length,
      });

      // Validate required fields
      if (!inspectorName || !school || !date || !location) {
        logger.warn("[POST] Missing required fields", {
          validation: {
            hasInspector: Boolean(inspectorName),
            hasSchool: Boolean(school),
            hasDate: Boolean(date),
            hasLocation: Boolean(location),
          },
        });
        return res.status(400).json({
          success: false,
          message: "Missing required fields",
          details: {
            inspectorName: !!inspectorName ? "✓" : "✗ required",
            school: !!school ? "✓" : "✗ required",
            date: !!date ? "✓" : "✗ required",
            location: !!location ? "✓" : "✗ required",
          },
          receivedFields: { inspectorName, school, date, location },
        });
      }

      let imageUrls: string[] = [];

      // Process uploaded files using object storage
      if (files && files.length > 0) {
        logger.info("[POST] Processing uploaded files with object storage", {
          count: files.length,
        });

        for (const file of files) {
          try {
            const filename = `custodial-notes/${Date.now()}-${Math.round(Math.random() * 1e9)}-${file.originalname}`;
            const uploadResult = await objectStorageService.uploadLargeFile(
              file.buffer,
              filename,
              file.mimetype,
            );

            if (uploadResult.success) {
              imageUrls.push(`/objects/${filename}`);
              logger.info("[POST] File uploaded to object storage", {
                size: file.size,
                mimetype: file.mimetype,
              });
            } else {
              logger.error("[POST] Failed to upload file to object storage", {
                error: uploadResult.error,
              });
            }
          } catch (uploadError) {
            logger.error(
              "[POST] Error uploading file to object storage:",
              uploadError,
            );
          }
        }
      }

      const custodialNote = {
        inspectorName,
        school,
        date,
        location,
        locationDescription: locationDescription || null,
        notes: notes || "",
        images: imageUrls,
      };

      logger.info("[POST] Validating custodial note data", {
        school,
        hasInspector: Boolean(inspectorName),
        hasLocation: Boolean(location),
        hasNotes: Boolean(notes),
        imageCount: imageUrls.length,
      });

      // Validate data with Zod schema
      const validatedData = insertCustodialNoteSchema.parse(custodialNote);

      logger.info("[POST] Creating custodial note", {
        school: validatedData.school,
        imageCount: validatedData.images.length,
      });

      const custodialNoteResult =
        await storage.createCustodialNote(validatedData);

      logger.info("[POST] Custodial note created successfully", {
        id: custodialNoteResult.id,
      });

      res.status(201).json({
        success: true,
        message: "Custodial note submitted successfully",
        id: custodialNoteResult.id,
        imageCount: imageUrls.length,
      });
    } catch (error) {
      logger.error("[POST] Error creating custodial note:", error);

      // Handle multer/busboy specific errors
      const errorCode = getErrorCode(error);
      if (errorCode === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          success: false,
          message: "File size too large",
          details: "Maximum file size is 5MB per image",
        });
      }

      if (errorCode === "LIMIT_FILE_COUNT") {
        return res.status(400).json({
          success: false,
          message: "Too many files",
          details: "Maximum 5 images allowed",
        });
      }

      if (errorCode === "LIMIT_UNEXPECTED_FILE") {
        return res.status(400).json({
          success: false,
          message: "Invalid file field",
          details: "Only image files are allowed",
        });
      }

      // Handle Zod validation errors
      if (error instanceof z.ZodError) {
        logger.warn("[POST] Validation failed", { errors: error.errors });
        return res.status(400).json({
          success: false,
          message: "Invalid form data",
          details: error.errors.map((err) => ({
            field: err.path.join("."),
            message: err.message,
          })),
        });
      }

      // Handle multer parsing errors
      const errorMessage = getErrorMessage(error);
      if (errorMessage?.includes("Unexpected end of form")) {
        logger.error(
          "[POST] FormData parsing error - likely malformed request",
          error,
        );
        return res.status(400).json({
          success: false,
          message: "Invalid form data format",
          details:
            "The form data was not properly formatted. Please try again.",
          technical: "FormData parsing failed",
        });
      }

      // Generic error
      res.status(500).json({
        success: false,
        message: "Internal server error",
        details:
          process.env.NODE_ENV === "development"
            ? error instanceof Error
              ? error.message
              : "Unknown error"
            : "Please try again or contact support",
      });
    }
  });

  // Add multer error handling middleware for the custodial notes route
  app.use(
    "/api/custodial-notes",
    (err: any, req: Request, res: Response, next: NextFunction) => {
      logger.error("[POST] Multipart error in custodial notes:", err);

      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({
            success: false,
            message: "File size too large",
            details: "Maximum file size is 5MB per image",
          });
        }

        if (err.code === "LIMIT_FILE_COUNT") {
          return res.status(400).json({
            success: false,
            message: "Too many files",
            details: "Maximum 5 images allowed",
          });
        }

        if (err.code === "LIMIT_UNEXPECTED_FILE") {
          return res.status(400).json({
            success: false,
            message: "Invalid file field",
            details: "Only image files are allowed",
          });
        }

        return res.status(400).json({
          success: false,
          message: "File upload error",
          details: err.message,
        });
      }

      // Handle various multipart parsing errors
      if (err && err.message) {
        if (
          err.message.includes("Unexpected end of form") ||
          err.message.includes("Multipart: Boundary not found") ||
          err.message.includes("Malformed part header")
        ) {
          return res.status(400).json({
            success: false,
            message: "Form data is malformed",
            details:
              "The request format was invalid. Please try submitting the form again.",
            technical: "FormData parsing failed",
          });
        }

        // Handle JSON sent to multipart endpoint
        if (
          err.message.includes("Unexpected field") ||
          err.message.includes("Error: Multipart") ||
          req.headers["content-type"]?.includes("application/json")
        ) {
          return res.status(400).json({
            success: false,
            message: "Invalid content type",
            details:
              "This endpoint requires multipart/form-data. Please use the form to submit data.",
            technical: "Wrong content type for multipart endpoint",
          });
        }
      }

      // Generic multipart error
      return res.status(400).json({
        success: false,
        message: "Invalid request format",
        details:
          "The request could not be processed. Please ensure you are submitting the form correctly.",
        technical: "Multipart processing error",
      });
    },
  );

  app.get("/api/custodial-notes", async (req: Request, res: Response) => {
    try {
      const { page = "1", limit = "50", school } = req.query;

      // Validate pagination parameters
      const pageNum = parseInt(page as string, 10);
      const limitNum = parseInt(limit as string, 10);

      if (
        isNaN(pageNum) ||
        pageNum < 1 ||
        isNaN(limitNum) ||
        limitNum < 1 ||
        limitNum > 100
      ) {
        return res.status(400).json({
          error: "Invalid pagination parameters",
          details: {
            page: isNaN(pageNum) ? "invalid" : page,
            limit: isNaN(limitNum) ? "invalid" : limit,
            validRange: "1-100",
          },
        });
      }

      const offset = (pageNum - 1) * limitNum;

      const allNotes = await storage.getCustodialNotes({
        school: school as string,
      });

      const totalCount = allNotes.length;
      const paginatedNotes = allNotes.slice(offset, offset + limitNum);

      res.json({
        data: paginatedNotes,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total: totalCount,
          totalPages: Math.ceil(totalCount / limitNum),
        },
      });
    } catch (error) {
      logger.error("Error fetching custodial notes:", error);
      res.status(500).json({ error: "Failed to fetch custodial notes" });
    }
  });

  app.get("/api/custodial-notes/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({ error: "Invalid custodial note ID" });
      }

      const custodialNote = await storage.getCustodialNote(id);
      if (!custodialNote) {
        return res.status(404).json({ error: "Custodial note not found" });
      }
      res.json(custodialNote);
    } catch (error) {
      logger.error("Error fetching custodial note:", error);
      res.status(500).json({ error: "Failed to fetch custodial note" });
    }
  });

  // Update inspection (for marking building inspections as completed)
  app.patch("/api/inspections/:id", validateAdminSession, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({ error: "Invalid inspection ID" });
      }

      const updates = req.body;
      logger.info(`[PATCH] Updating inspection ${id} with:`, updates);

      const inspection = await storage.updateInspection(id, updates);
      if (!inspection) {
        logger.info(`[PATCH] Inspection ${id} not found`);
        return res.status(404).json({ error: "Inspection not found" });
      }

      logger.info(
        `[PATCH] Successfully updated inspection ${id}. isCompleted: ${inspection.isCompleted}`,
      );
      res.json(inspection);
    } catch (error) {
      logger.error("Error updating inspection:", error);
      res.status(500).json({ error: "Failed to update inspection" });
    }
  });

  // Delete inspection
  app.delete("/api/inspections/:id", validateAdminSession, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({ error: "Invalid inspection ID" });
      }

      const success = await storage.deleteInspection(id);
      if (!success) {
        return res.status(404).json({ error: "Inspection not found" });
      }
      res.json({ message: "Inspection deleted successfully" });
    } catch (error) {
      logger.error("Error deleting inspection:", error);
      res.status(500).json({ error: "Failed to delete inspection" });
    }
  });

  // Update inspection (full update)
  app.put("/api/inspections/:id", validateAdminSession, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({ error: "Invalid inspection ID" });
      }

      const validatedData = insertInspectionSchema.parse(req.body);
      const inspection = await storage.updateInspection(id, validatedData);
      if (!inspection) {
        return res.status(404).json({ error: "Inspection not found" });
      }
      res.json(inspection);
    } catch (error) {
      logger.error("Error updating inspection:", error);
      if (error instanceof z.ZodError) {
        res
          .status(400)
          .json({ error: "Invalid inspection data", details: error.errors });
      } else {
        res.status(500).json({ error: "Failed to update inspection" });
      }
    }
  });

  // Submit building inspection endpoint (alias for POST /api/inspections)
  app.post(
    "/api/submit-building-inspection",
    async (req: Request, res: Response) => {
      const requestId = `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      logger.info("Creating building inspection via submit endpoint", {
        requestId,
      });

      try {
        logger.info(`[${requestId}] Building inspection request received`, {
          contentType: req.get("content-type"),
          contentLength: req.get("content-length"),
        });

        // Ensure we have a body
        if (!req.body) {
          logger.warn(`[${requestId}] No request body received`);
          return res.status(400).json({
            error: "No request body received",
            message: "Please ensure the request contains valid JSON data",
          });
        }

        const validatedData = insertInspectionSchema.parse(req.body);
        logger.info(`[${requestId}] Building inspection data validated`, {
          school: validatedData.school,
          inspectionType: validatedData.inspectionType,
          imageCount: Array.isArray(validatedData.images)
            ? validatedData.images.length
            : 0,
        });

        const result = await storage.createInspection(validatedData);

        logger.info("Building inspection created successfully", {
          requestId,
          inspectionId: result.id,
        });
        const responsePayload = { success: true, ...result };
        logger.info(`[${requestId}] Building inspection response ready`, {
          status: 201,
          inspectionId: result.id,
        });
        res.setHeader("Content-Type", "application/json");
        return res.status(201).json(responsePayload);
      } catch (err) {
        logger.error(
          `[${requestId}] Failed to create building inspection:`,
          err,
        );
        logger.error("Failed to create building inspection", {
          requestId,
          error: err,
        });

        if (err instanceof z.ZodError) {
          logger.error(`[${requestId}] Validation errors:`, err.errors);
          return res.status(400).json({
            error: "Invalid building inspection data",
            details: err.errors,
            message: "Please check all required fields are filled correctly",
          });
        }

        // Ensure we always return JSON, never HTML
        const errorPayload = {
          error: "Failed to create building inspection",
          message: "An internal server error occurred. Please try again.",
          requestId,
        };
        logger.info(`[${requestId}] Building inspection error response ready`, {
          status: 500,
          requestId,
        });
        res.setHeader("Content-Type", "application/json");
        return res.status(500).json(errorPayload);
      }
    },
  );

  // Get rooms for a specific building inspection
  app.get("/api/inspections/:id/rooms", async (req: Request, res: Response) => {
    try {
      const buildingInspectionId = parseInt(req.params.id);
      if (isNaN(buildingInspectionId)) {
        return res
          .status(400)
          .json({ error: "Invalid building inspection ID" });
      }

      const rooms =
        await storage.getRoomInspectionsByBuildingId(buildingInspectionId);
      res.json(rooms);
    } catch (error) {
      logger.error("Error fetching rooms for building inspection:", error);
      res.status(500).json({ error: "Failed to fetch rooms" });
    }
  });

  // Room Inspection routes
  app.post("/api/room-inspections", async (req: Request, res: Response) => {
    try {
      logger.info("[POST] Room inspection request received");

      const validatedData = insertRoomInspectionSchema.parse(req.body);
      logger.info("[POST] Room inspection data validated");

      const roomInspection = await storage.createRoomInspection(validatedData);
      logger.info(
        "[POST] Successfully created room inspection:",
        roomInspection.id,
      );

      res.status(201).json(roomInspection);
    } catch (error) {
      logger.error("Error creating room inspection:", error);
      if (error instanceof z.ZodError) {
        logger.error("Validation errors:", error.errors);
        res.status(400).json({
          error: "Invalid room inspection data",
          details: error.errors,
          message: "Please check that all required fields are properly filled.",
        });
      } else {
        logger.error("Database or server error:", error);
        res.status(500).json({
          error: "Failed to create room inspection",
          message:
            process.env.NODE_ENV === "development"
              ? error instanceof Error
                ? error.message
                : "Unknown server error"
              : "Server error occurred. Please try again.",
        });
      }
    }
  });

  app.get("/api/room-inspections", async (req: Request, res: Response) => {
    try {
      const { buildingInspectionId, roomIdentifier, roomType, page = "1", limit = "50" } = req.query;

      // Validate pagination parameters
      const pageNum = parseInt(page as string, 10);
      const limitNum = parseInt(limit as string, 10);

      if (
        isNaN(pageNum) ||
        pageNum < 1 ||
        isNaN(limitNum) ||
        limitNum < 1 ||
        limitNum > 100
      ) {
        return res.status(400).json({
          error: "Invalid pagination parameters",
          details: {
            page: isNaN(pageNum) ? "invalid" : page,
            limit: isNaN(limitNum) ? "invalid" : limit,
            validRange: "1-100",
          },
        });
      }

      // Build query options
      const options: {
        buildingInspectionId?: number;
        roomIdentifier?: string;
        roomType?: string;
        page: number;
        limit: number;
      } = {
        page: pageNum,
        limit: limitNum,
      };

      if (buildingInspectionId) {
        const parsedId = parseInt(buildingInspectionId as string, 10);
        if (!isNaN(parsedId)) {
          options.buildingInspectionId = parsedId;
        }
      }

      if (roomIdentifier) {
        options.roomIdentifier = roomIdentifier as string;
      }

      if (roomType) {
        options.roomType = roomType as string;
      }

      const result = await storage.getRoomInspections(options);

      res.json({
        success: true,
        data: result.data,
        pagination: result.pagination,
        filters: {
          buildingInspectionId: options.buildingInspectionId,
          roomIdentifier: options.roomIdentifier,
          roomType: options.roomType,
        },
      });
    } catch (error) {
      logger.error("Error fetching room inspections:", error);
      res.status(500).json({ error: "Failed to fetch room inspections" });
    }
  });

  app.get("/api/room-inspections/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({ error: "Invalid room inspection ID" });
      }

      const roomInspection = await storage.getRoomInspection(id);
      if (!roomInspection) {
        return res.status(404).json({ error: "Room inspection not found" });
      }
      res.json(roomInspection);
    } catch (error) {
      logger.error("Error fetching room inspection:", error);
      res.status(500).json({ error: "Failed to fetch room inspection" });
    }
  });

  // Submit single area inspection
  app.post(
    "/api/inspections/:id/rooms/:roomId/submit",
    upload.array("images"),
    async (req, res) => {
      logger.info("[POST] Room inspection submission started", {
        inspectionId: req.params.id,
        roomId: req.params.roomId,
        files: req.files ? req.files.length : 0,
      });

      try {
        const inspectionId = parseInt(req.params.id);
        const roomId = parseInt(req.params.roomId);
        const { responses } = req.body;
        const files = req.files as Express.Multer.File[];

        // Validate required fields
        if (!responses) {
          logger.warn("[POST] Missing responses", { inspectionId, roomId });
          return res.status(400).json({ message: "Missing responses data" });
        }

        let parsedResponses;
        try {
          parsedResponses =
            typeof responses === "string" ? JSON.parse(responses) : responses;
        } catch (parseError) {
          logger.error("[POST] Error parsing responses:", parseError);
          return res.status(400).json({ message: "Invalid responses format" });
        }

        let imageUrls: string[] = [];

        // Process uploaded files using object storage
        if (files && files.length > 0) {
          logger.info("[POST] Processing uploaded files with object storage", {
            count: files.length,
          });

          for (const file of files) {
            try {
              const filename = `room-inspections/${Date.now()}-${Math.round(Math.random() * 1e9)}-${file.originalname}`;
              const uploadResult = await objectStorageService.uploadLargeFile(
                file.buffer,
                filename,
                file.mimetype,
              );

              if (uploadResult.success) {
                imageUrls.push(`/objects/${filename}`);
                logger.info("[POST] File uploaded to object storage", {
                  size: file.size,
                  mimetype: file.mimetype,
                });
              } else {
                logger.error("[POST] Failed to upload file to object storage", {
                  error: uploadResult.error,
                });
              }
            } catch (uploadError) {
              logger.error(
                "[POST] Error uploading file to object storage:",
                uploadError,
              );
            }
          }
        }

        // Update room with responses and images
        const updatedRoom = await storage.updateRoomInspection(
          roomId,
          inspectionId,
          {
            responses: JSON.stringify(parsedResponses),
            images: imageUrls,
          },
        );

        if (!updatedRoom) {
          logger.error("[POST] Room not found", { inspectionId, roomId });
          return res.status(404).json({ message: "Room not found" });
        }

        logger.info("[POST] Room inspection completed successfully", {
          inspectionId,
          roomId,
          responseCount: Object.keys(parsedResponses).length,
          imageCount: imageUrls.length,
        });

        res.status(200).json({
          message: "Room inspection submitted successfully",
          roomId: updatedRoom.id,
          responseCount: Object.keys(parsedResponses).length,
          imageCount: imageUrls.length,
        });
      } catch (error) {
        logger.error("[POST] Error submitting room inspection:", error);
        res.status(500).json({ message: "Internal server error" });
      }
    },
  );

  // Finalize building inspection
  app.post(
    "/api/inspections/:id/finalize",
    async (req: Request, res: Response) => {
      try {
        const id = parseInt(req.params.id);
        if (isNaN(id)) {
          return res.status(400).json({ error: "Invalid inspection ID" });
        }

        const inspection = await storage.updateInspection(id, {
          isCompleted: true,
        });
        if (!inspection) {
          return res.status(404).json({ error: "Inspection not found" });
        }
        res.json(inspection);
      } catch (error) {
        logger.error("Error finalizing inspection:", error);
        res.status(500).json({ error: "Failed to finalize inspection" });
      }
    },
  );

  // Static file serving for uploads
  app.use("/uploads", express.static(path.join(process.cwd(), "uploads")));

  // Object storage image serving route with directory traversal protection
  app.get("/objects/:filename(*)", async (req, res) => {
    try {
      const requestedPath = req.params.filename;

      // SECURITY: Validate file path to prevent directory traversal attacks
      let filename: string;
      try {
        filename = sanitizeFilePath(requestedPath);
      } catch (securityError) {
        logger.error("[GET] Security validation failed for file path", {
          error: securityError instanceof Error ? securityError.message : securityError,
        });
        return res.status(400).json({
          error: "Invalid file path",
          message: "File path validation failed"
        });
      }

      logger.info("[GET] Serving object from storage");

      const objectFile = await objectStorageService.getObjectFile(filename);
      if (!objectFile || !objectFile.success) {
        logger.warn("[GET] Object not found in storage");
        return res.status(404).json({ message: "File not found" });
      }

      const downloadResult =
        await objectStorageService.downloadObject(filename);
      if (!downloadResult.success || !downloadResult.data) {
        logger.error("[GET] Failed to download object", {
          error: downloadResult.error,
        });
        return res.status(500).json({ message: "Failed to serve file" });
      }

      // Set appropriate headers
      res.set({
        "Content-Type":
          objectFile.httpMetadata?.contentType || "application/octet-stream",
        "Content-Length": downloadResult.data.length.toString(),
        "Cache-Control": "public, max-age=31536000", // 1 year cache
        ETag: `"${objectFile.httpEtag}"`,
      });

      res.send(downloadResult.data);
      logger.info("[GET] Object served successfully", {
        size: downloadResult.data.length,
      });
    } catch (error) {
      logger.error("[GET] Error serving object:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Admin authentication endpoint
  app.post("/api/admin/login", async (req, res) => {
    try {
      const { username, password } = req.body;

      // Validate input
      if (!username || !password) {
        return res.status(400).json({
          success: false,
          message: "Username and password are required",
        });
      }

      // Check credentials against environment variables (more secure)
      const adminUsername = process.env.ADMIN_USERNAME;
      if (!adminUsername) {
        logger.error("ADMIN_USERNAME environment variable not set. Admin login unavailable.", {
          endpoint: "/api/admin/login",
          timestamp: new Date().toISOString(),
          attemptedFrom: req.ip || req.connection.remoteAddress,
          userAgent: req.headers["user-agent"]
        });
        return res.status(500).json({
          success: false,
          message: "Internal server error. Please try again later.",
        });
      }
      // Secure password verification using bcrypt
      const hashedPassword = process.env.ADMIN_PASSWORD_HASH;

      if (!hashedPassword) {
        logger.error(
          "ADMIN_PASSWORD_HASH environment variable not set - please run password setup",
          {
            endpoint: "/api/admin/login",
            timestamp: new Date().toISOString(),
            attemptedFrom: req.ip || req.connection.remoteAddress,
            userAgent: req.headers["user-agent"]
          }
        );
        return res.status(500).json({
          success: false,
          message: "Internal server error. Please try again later.",
        });
      }

      const isValidPassword = await PasswordManager.verifyPassword(
        password,
        hashedPassword,
      );

      if (username === adminUsername && isValidPassword) {
        // Generate a cryptographically secure session token
        const sessionToken = "admin_" + randomBytes(32).toString("hex");

        // Store session securely using Redis or fallback to memory
        await SessionManager.setSession(sessionToken, {
          username,
          loginTime: new Date().toISOString(),
          userAgent: req.headers["user-agent"],
          ip: req.ip || req.connection.remoteAddress,
        });

        logger.info("Admin login successful", { username });

        res.json({
          success: true,
          message: "Login successful",
          sessionToken,
        });
      } else {
        logger.warn("Admin login failed - invalid credentials", {
          username,
          timestamp: new Date().toISOString(),
          attemptedFrom: req.ip || req.connection.remoteAddress,
          userAgent: req.headers["user-agent"]
        });
        res.status(401).json({
          success: false,
          message: "Invalid credentials",
        });
      }
    } catch (error) {
      logger.error("Admin login error", { error });
      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  });

  // validateAdminSession moved to top of registerRoutes for use by all routes

  // Logout endpoint — does NOT use validateAdminSession middleware intentionally.
  // Any token (even expired) should be accepted and deleted. Using the middleware
  // would return 401 for expired tokens, preventing cleanup.
  app.post("/api/admin/logout", async (req, res) => {
    try {
      const token = req.headers.authorization?.replace("Bearer ", "");
      if (!token) {
        return res.status(401).json({ success: false, message: "No session token provided" });
      }
      await SessionManager.deleteSession(token);
      logger.info("Admin logout", { timestamp: new Date().toISOString() });
      res.json({ success: true, message: "Logged out" });
    } catch (error) {
      logger.error("Admin logout error", { error });
      res.status(500).json({ success: false, message: "Internal server error" });
    }
  });

  // Protected admin routes
  app.get("/api/admin/inspections", validateAdminSession, async (req, res) => {
    try {
      const { page = "1", limit = "50" } = req.query;
      const pageNum = parseInt(page as string, 10) || 1;
      const limitNum = parseInt(limit as string, 10) || 50;

      const result = await storage.getInspections({
        page: pageNum,
        limit: Math.min(limitNum, 100),
      });
      res.json({ success: true, data: result.data, pagination: result.pagination });
    } catch (error) {
      logger.error("Error fetching admin inspections", { error });
      res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    }
  });

  app.delete(
    "/api/admin/inspections/:id",
    validateAdminSession,
    async (req, res) => {
      try {
        const id = parseInt(req.params.id);
        const success = await storage.deleteInspection(id);

        if (success) {
          res.json({
            success: true,
            message: "Inspection deleted successfully",
          });
        } else {
          res
            .status(404)
            .json({ success: false, message: "Inspection not found" });
        }
      } catch (error) {
        logger.error("Error deleting admin inspection", { error });
        res
          .status(500)
          .json({ success: false, message: "Internal server error" });
      }
    },
  );

  app.delete(
    "/api/admin/custodial-notes/:id",
    validateAdminSession,
    async (req, res) => {
      try {
        const id = parseInt(req.params.id);
        if (isNaN(id)) {
          return res
            .status(400)
            .json({ success: false, message: "Invalid custodial note ID" });
        }

        const success = await storage.deleteCustodialNote(id);

        if (success) {
          res.json({
            success: true,
            message: "Custodial note deleted successfully",
          });
        } else {
          res
            .status(404)
            .json({ success: false, message: "Custodial note not found" });
        }
      } catch (error) {
        logger.error("Error deleting custodial note", { error });
        res
          .status(500)
          .json({ success: false, message: "Internal server error" });
      }
    },
  );

  // PDF upload configuration for monthly feedback
  const pdfUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 10 * 1024 * 1024, // 10MB limit
      files: 1, // Only one PDF at a time
    },
    fileFilter: (req, file, cb) => {
      // Strict PDF validation
      if (
        file.mimetype === "application/pdf" &&
        file.originalname.toLowerCase().endsWith(".pdf")
      ) {
        cb(null, true);
      } else {
        cb(new Error("Only PDF files are allowed"));
      }
    },
  });

  // Monthly Feedback routes
  app.post(
    "/api/monthly-feedback",
    pdfUpload.single("pdf"),
    async (req, res) => {
      logger.info("[POST] Monthly feedback upload started", {
        hasFile: !!req.file,
      });

      try {
        const { school, month, year, notes, uploadedBy } = req.body;
        const file = req.file as Express.Multer.File;

        // Validate required fields
        if (!school || !month || !year || !file) {
          logger.warn("[POST] Missing required fields");
          return res.status(400).json({
            message: "Missing required fields",
            details: {
              school: !!school,
              month: !!month,
              year: !!year,
              file: !!file,
            },
          });
        }

        // Validate year is a number
        const yearNum = parseInt(year);
        if (isNaN(yearNum) || yearNum < 2020 || yearNum > 2100) {
          return res.status(400).json({ message: "Invalid year" });
        }

        // Upload PDF to storage
        const filename = `monthly-feedback/${Date.now()}-${Math.round(Math.random() * 1e9)}-${file.originalname}`;
        const uploadResult = await objectStorageService.uploadLargeFile(
          file.buffer,
          filename,
          file.mimetype,
        );

        if (!uploadResult.success) {
          logger.error("[POST] Failed to upload PDF", {
            error: uploadResult.error,
          });
          return res.status(500).json({ message: "Failed to upload PDF file" });
        }

        const pdfUrl = `/objects/${filename}`;
        logger.info("[POST] PDF uploaded successfully", {
          size: file.size,
          mimetype: file.mimetype,
        });

        // Extract text using Docling
        let extractedText: string | null = null;
        try {
          extractedText = await doclingService.extractTextFromPDF(
            file.buffer,
            file.originalname,
          );
          if (!extractedText) {
            logger.warn(
              "[POST] Docling returned empty content, continuing without text",
            );
          }
        } catch (extractError) {
          logger.error(
            "[POST] Docling extraction failed, continuing without text:",
            extractError,
          );
          // Continue without extracted text rather than failing the upload
        }

        // Create database record
        const feedbackData = {
          school,
          month,
          year: yearNum,
          pdfUrl,
          pdfFileName: file.originalname,
          extractedText,
          notes: notes || null,
          uploadedBy: uploadedBy || null,
          fileSize: file.size,
        };

        // Validate with Zod
        const validatedData = insertMonthlyFeedbackSchema.parse(feedbackData);
        const newFeedback = await storage.createMonthlyFeedback(validatedData);

        logger.info("[POST] Monthly feedback created successfully", {
          id: newFeedback.id,
        });

        res.status(201).json({
          message: "Monthly feedback uploaded successfully",
          id: newFeedback.id,
          hasExtractedText: !!extractedText,
        });
      } catch (error) {
        logger.error("[POST] Error creating monthly feedback:", error);
        if (error instanceof z.ZodError) {
          return res.status(400).json({
            message: "Invalid data",
            details: error.errors,
          });
        }
        res.status(500).json({ message: "Internal server error" });
      }
    },
  );

  app.get("/api/monthly-feedback", async (req, res) => {
    try {
      // Validate and sanitize query parameters
      const school =
        typeof req.query.school === "string" && req.query.school.trim().length > 0
          ? req.query.school.trim()
          : undefined;
      const yearStr =
        typeof req.query.year === "string" ? req.query.year.trim() : "";
      const month =
        typeof req.query.month === "string" && req.query.month.trim().length > 0
          ? req.query.month.trim()
          : undefined;

      // Parse and validate year parameter
      let validYear: number | undefined = undefined;
      if (yearStr) {
        const yearNum = parseInt(yearStr, 10);
        if (isNaN(yearNum) || yearNum < 2000 || yearNum > 2100) {
          return res.status(400).json({
            success: false,
            message: "Invalid year parameter. Year must be between 2000 and 2100.",
          });
        }
        validYear = yearNum;
      }

      // Parse pagination parameters
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;

      // Validate pagination parameters
      if (page < 1) {
        return res.status(400).json({
          success: false,
          message: "Page number must be greater than 0",
        });
      }

      if (limit < 1 || limit > 100) {
        return res.status(400).json({
          success: false,
          message: "Limit must be between 1 and 100",
        });
      }

      // Fetch paginated data with filters
      const result = await storage.getMonthlyFeedback({
        school,
        year: validYear,
        month,
        page,
        limit,
      });

      logger.info("[GET] Retrieved filtered monthly feedback", {
        page: result.pagination.currentPage,
        totalPages: result.pagination.totalPages,
        totalRecords: result.pagination.totalRecords,
        filters: { school, year: validYear, month },
      });

      // Return paginated response with metadata
      res.json({
        success: true,
        data: result.data,
        pagination: result.pagination,
        filters: {
          school,
          year: validYear,
          month,
        },
      });
    } catch (error) {
      logger.error("[GET] Error fetching monthly feedback:", {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined
      });
      // Include error details in development/debugging
      const errorDetails = {
        message: "Failed to fetch monthly feedback",
        error: process.env.NODE_ENV === 'development' && error instanceof Error ? error.message : undefined,
        stack: process.env.NODE_ENV === 'development' && error instanceof Error ? error.stack : undefined,
        details: error instanceof Error ? error.message : String(error)
      };
      res.status(500).json(errorDetails);
    }
  });

  app.get("/api/monthly-feedback/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({ message: "Invalid feedback ID" });
      }

      const feedback = await storage.getMonthlyFeedbackById(id);
      if (!feedback) {
        return res.status(404).json({ message: "Feedback not found" });
      }

      res.json(feedback);
    } catch (error) {
      logger.error("[GET] Error fetching feedback by ID:", error);
      res.status(500).json({ message: "Failed to fetch feedback" });
    }
  });

  // Diagnostic endpoint for Monthly Feedback debugging
  // In production, return a plain 404 before auth so this debug route is not exposed.
  if (process.env.NODE_ENV === 'production') {
    app.get("/api/monthly-feedback-diagnostic", (_req, res) => {
      res.status(404).json({ message: "Not found" });
    });
  } else {
    app.get("/api/monthly-feedback-diagnostic", validateAdminSession, async (req, res) => {
      try {
        const diagnostic: Record<string, any> = {
          timestamp: new Date().toISOString(),
          environment: process.env.NODE_ENV,
          database_url_exists: !!process.env.DATABASE_URL,
        };

      // Import pool for raw SQL queries
      const { pool } = await import('./db');

      // Step 1: Check if table exists using raw SQL
      try {
        const tableCheck = await pool.query(`
          SELECT EXISTS (
            SELECT FROM information_schema.tables 
            WHERE table_schema = 'public' 
            AND table_name = 'monthly_feedback'
          ) as table_exists
        `);
        diagnostic.table_exists = tableCheck.rows[0]?.table_exists || false;
      } catch (tableCheckError) {
        diagnostic.table_check_error = tableCheckError instanceof Error ? tableCheckError.message : String(tableCheckError);
      }

      // Step 2: Check table structure if it exists
      if (diagnostic.table_exists) {
        try {
          const columns = await pool.query(`
            SELECT column_name, data_type 
            FROM information_schema.columns 
            WHERE table_name = 'monthly_feedback' 
            ORDER BY ordinal_position
          `);
          diagnostic.table_columns = columns.rows;
        } catch (colError) {
          diagnostic.columns_error = colError instanceof Error ? colError.message : String(colError);
        }

        // Step 3: Try raw count query
        try {
          const countResult = await pool.query('SELECT count(*) FROM monthly_feedback');
          diagnostic.raw_count = parseInt(countResult.rows[0]?.count || '0');
        } catch (countError) {
          diagnostic.raw_count_error = countError instanceof Error ? countError.message : String(countError);
        }

        // Step 4: Try simple select
        try {
          const selectResult = await pool.query('SELECT * FROM monthly_feedback LIMIT 3');
          diagnostic.raw_select_success = true;
          diagnostic.raw_select_count = selectResult.rows.length;
        } catch (selectError) {
          diagnostic.raw_select_error = selectError instanceof Error ? selectError.message : String(selectError);
        }
      }

      // Step 5: Test the ORM query
      try {
        const testQuery = await storage.getMonthlyFeedback();
        diagnostic.orm_query_success = true;
        diagnostic.orm_records_count = testQuery?.data ? testQuery.data.length : 0;
      } catch (queryError) {
        diagnostic.orm_query_success = false;
        diagnostic.orm_query_error = queryError instanceof Error ? queryError.message : String(queryError);
        diagnostic.orm_query_stack = queryError instanceof Error ? queryError.stack?.split('\n').slice(0, 5) : undefined;
      }

      res.json(diagnostic);
    } catch (error) {
      res.status(500).json({
        message: "Diagnostic failed",
        error: error instanceof Error ? error.message : String(error)
      });
    }
    });
  }

  app.delete(
    "/api/monthly-feedback/:id",
    validateAdminSession,
    async (req, res) => {
      try {
        const id = parseInt(req.params.id);
        if (isNaN(id)) {
          return res.status(400).json({ message: "Invalid feedback ID" });
        }

        const success = await storage.deleteMonthlyFeedback(id);
        if (success) {
          res.json({ message: "Monthly feedback deleted successfully" });
        } else {
          res.status(404).json({ message: "Feedback not found" });
        }
      } catch (error) {
        logger.error("[DELETE] Error deleting monthly feedback:", error);
        res.status(500).json({ message: "Failed to delete feedback" });
      }
    },
  );

  app.patch("/api/monthly-feedback/:id/notes", validateAdminSession, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { notes } = req.body;

      if (isNaN(id)) {
        return res.status(400).json({ message: "Invalid feedback ID" });
      }

      if (typeof notes !== "string") {
        return res.status(400).json({ message: "Notes must be a string" });
      }

      const updated = await storage.updateMonthlyFeedbackNotes(id, notes);
      if (!updated) {
        return res.status(404).json({ message: "Feedback not found" });
      }

      res.json({ message: "Notes updated successfully", feedback: updated });
    } catch (error) {
      logger.error("[PATCH] Error updating notes:", error);
      res.status(500).json({ message: "Failed to update notes" });
    }
  });

  // Scoring routes
  // GET /api/scores - Get scores for all schools
  app.get("/api/scores", async (req, res) => {
    try {
      // Validate and sanitize query parameters
      const startDate =
        typeof req.query.startDate === "string"
          ? req.query.startDate.trim()
          : "";
      const endDate =
        typeof req.query.endDate === "string" ? req.query.endDate.trim() : "";

      // Validate date format (YYYY-MM-DD)
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      const validStartDate =
        startDate && dateRegex.test(startDate) ? startDate : "";
      const validEndDate = endDate && dateRegex.test(endDate) ? endDate : "";

      logger.info("[GET] Fetching building scores", {
        startDate: validStartDate,
        endDate: validEndDate,
      });

      // Fetch filtered inspections and notes directly from database (optimized query)
      const inspectionsResult = await storage.getInspections({
        startDate: validStartDate || undefined,
        endDate: validEndDate || undefined,
        limit: 1000, // Get more records for analytics
      });

      const filteredNotes = await storage.getCustodialNotes({
        startDate: validStartDate || undefined,
        endDate: validEndDate || undefined,
      });

      // Group by school
      const inspectionsBySchool: Record<string, any[]> = {};
      const notesBySchool: Record<string, any[]> = {};

      inspectionsResult.data.forEach((inspection) => {
        if (!inspectionsBySchool[inspection.school]) {
          inspectionsBySchool[inspection.school] = [];
        }
        inspectionsBySchool[inspection.school].push(inspection);
      });

      filteredNotes.forEach((note) => {
        if (!notesBySchool[note.school]) {
          notesBySchool[note.school] = [];
        }
        notesBySchool[note.school].push(note);
      });

      // Calculate scores for each school
      const schoolScores = calculateSchoolScores(
        inspectionsBySchool,
        notesBySchool,
        startDate && endDate
          ? { start: startDate as string, end: endDate as string }
          : undefined,
      );

      // Add complianceStatus to each school score (required by frontend BuildingScoreCard)
      const scoresWithCompliance = schoolScores.map(schoolScore => ({
        ...schoolScore,
        complianceStatus: getComplianceStatus(schoolScore.score.overallScore)
      }));

      res.json({
        success: true,
        scores: scoresWithCompliance,
        dateRange: {
          start: startDate || "all",
          end: endDate || "all",
        },
      });
    } catch (error) {
      logger.error("[GET] Error fetching scores:", error);
      res.status(500).json({ message: "Failed to fetch scores" });
    }
  });

  // GET /api/scores/:school - Get score for a specific school
  app.get("/api/scores/:school", async (req, res) => {
    try {
      // Validate and sanitize parameters
      const school = req.params.school ? req.params.school.trim() : "";
      const startDate =
        typeof req.query.startDate === "string"
          ? req.query.startDate.trim()
          : "";
      const endDate =
        typeof req.query.endDate === "string" ? req.query.endDate.trim() : "";

      // Validate school parameter
      if (!school || school.length === 0) {
        return res
          .status(400)
          .json({ message: "School parameter is required" });
      }

      // Validate date format (YYYY-MM-DD)
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      const validStartDate =
        startDate && dateRegex.test(startDate) ? startDate : "";
      const validEndDate = endDate && dateRegex.test(endDate) ? endDate : "";

      logger.info("[GET] Fetching score for school", {
        school,
        startDate: validStartDate,
        endDate: validEndDate,
      });

      // Fetch filtered inspections and notes directly from database (optimized query)
      const inspectionsResult = await storage.getInspections({
        school,
        startDate: validStartDate || undefined,
        endDate: validEndDate || undefined,
        limit: 1000, // Get more records for analytics
      });

      const notes = await storage.getCustodialNotes({
        school,
        startDate: validStartDate || undefined,
        endDate: validEndDate || undefined,
      });

      const inspectionsData = inspectionsResult.data;

      // Calculate score
      const scoringResult = calculateBuildingScore(inspectionsData, notes);
      const complianceStatus = getComplianceStatus(scoringResult.overallScore);

      res.json({
        success: true,
        school,
        score: scoringResult,
        complianceStatus,
        dateRange: {
          start: startDate || inspectionsData[0]?.date || notes[0]?.date,
          end:
            endDate ||
            inspectionsData[inspectionsData.length - 1]?.date ||
            notes[notes.length - 1]?.date,
        },
      });
    } catch (error) {
      logger.error("[GET] Error fetching school score:", error);
      res.status(500).json({ message: "Failed to fetch school score" });
    }
  });

  // ─── Analytics Routes ────────────────────────────────────────────────────

  // GET /api/analytics/trends - Monthly average ratings for a specific school
  app.get("/api/analytics/trends", validateAdminSession, async (req, res) => {
    try {
      const school = typeof req.query.school === "string" ? req.query.school.trim() : "";
      const monthsRaw = parseInt((req.query.months as string) ?? "6", 10);
      const months = isNaN(monthsRaw) || monthsRaw < 1 ? 6 : Math.min(monthsRaw, 24);

      if (!school) {
        return res.status(400).json({ success: false, message: "school parameter is required" });
      }

      const data = await storage.getSchoolTrends(school, months);
      return res.json({ success: true, data, meta: { school, months } });
    } catch (error) {
      logger.error("Error fetching analytics trends", { error });
      return res.status(500).json({ success: false, message: "Internal server error" });
    }
  });

  // GET /api/analytics/comparison - Per-school aggregate comparison
  app.get("/api/analytics/comparison", validateAdminSession, async (req, res) => {
    try {
      const startDate = typeof req.query.startDate === "string" ? req.query.startDate.trim() : undefined;
      const endDate = typeof req.query.endDate === "string" ? req.query.endDate.trim() : undefined;

      const data = await storage.getSchoolComparison(startDate, endDate);
      return res.json({ success: true, data, meta: { startDate, endDate } });
    } catch (error) {
      logger.error("Error fetching analytics comparison", { error });
      return res.status(500).json({ success: false, message: "Internal server error" });
    }
  });

  // GET /api/export/inspections.csv - Stream inspections as CSV download
  app.get("/api/export/inspections.csv", validateAdminSession, async (req, res) => {
    try {
      const school = typeof req.query.school === "string" ? req.query.school.trim() : undefined;
      const startDate = typeof req.query.startDate === "string" ? req.query.startDate.trim() : undefined;
      const endDate = typeof req.query.endDate === "string" ? req.query.endDate.trim() : undefined;
      const status = typeof req.query.status === "string" ? req.query.status.trim() : undefined;

      const rows = await storage.getInspectionsCsvRows(school, startDate, endDate, status);

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="inspections.csv"');

      const escapeField = (val: unknown): string => {
        if (val === null || val === undefined) return "";
        const str = String(val);
        if (str.includes(",") || str.includes('"') || str.includes("\n")) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      };

      const header = [
        "id","school","date","inspectorName","inspectionType","location","status",
        "floors","vhSurfaces","ceiling","restrooms","custSatisfaction","trash",
        "projectCleaning","activitySupport","safetyCompliance","equipment","monitoring","createdAt"
      ].join(",");
      res.write(header + "\n");

      for (const row of rows) {
        const line = [
          row.id, row.school, row.date, row.inspector_name, row.inspection_type,
          row.location_description, row.status, row.floors,
          row.vertical_horizontal_surfaces, row.ceiling, row.restrooms,
          row.customer_satisfaction, row.trash, row.project_cleaning,
          row.activity_support, row.safety_compliance, row.equipment,
          row.monitoring, row.created_at
        ].map(escapeField).join(",");
        res.write(line + "\n");
      }

      res.end();
    } catch (error) {
      logger.error("Error exporting inspections CSV", { error });
      if (!res.headersSent) {
        res.status(500).json({ success: false, message: "Internal server error" });
      } else {
        res.end();
      }
    }
  });

  // Photo upload endpoint for mobile photo capture (with rate limiting to prevent storage exhaustion)
  app.post("/api/photos/upload", photoUploadRateLimit, upload.single("photo"), async (req, res) => {
    logger.info("[POST] Photo upload started", {
      contentType: req.get("Content-Type"),
      hasFile: !!req.file,
      hasMetadata: !!req.body.metadata,
      hasLocation: !!req.body.location,
      inspectionId: req.body.inspectionId,
    });

    try {
      // Validate required file
      if (!req.file) {
        logger.warn("[POST] No photo file provided");
        return res.status(400).json({
          success: false,
          message: "Photo file is required",
        });
      }

      // Validate metadata
      let metadata;
      try {
        metadata = JSON.parse(req.body.metadata || "{}");

        // Validate required metadata fields
        if (!metadata.width || !metadata.height || !metadata.fileSize) {
          logger.warn("[POST] Missing required metadata fields", {
            hasWidth: Boolean(metadata.width),
            hasHeight: Boolean(metadata.height),
            hasFileSize: Boolean(metadata.fileSize),
          });
          return res.status(400).json({
            success: false,
            message:
              "Invalid metadata: missing required fields (width, height, fileSize)",
          });
        }

        // Validate metadata values
        if (metadata.width <= 0 || metadata.height <= 0) {
          return res.status(400).json({
            success: false,
            message: "Invalid image dimensions",
          });
        }

        if (metadata.fileSize <= 0) {
          return res.status(400).json({
            success: false,
            message: "Invalid file size",
          });
        }
      } catch (parseError) {
        logger.warn("[POST] Invalid metadata format", {
          error: parseError,
        });
        return res.status(400).json({
          success: false,
          message: "Invalid metadata format",
        });
      }

      // Validate location data if provided
      let locationData;
      try {
        locationData = req.body.location ? JSON.parse(req.body.location) : null;

        if (locationData) {
          // Validate location data structure
          if (
            typeof locationData.latitude !== "number" ||
            typeof locationData.longitude !== "number" ||
            locationData.latitude < -90 ||
            locationData.latitude > 90 ||
            locationData.longitude < -180 ||
            locationData.longitude > 180
          ) {
            return res.status(400).json({
              success: false,
              message: "Invalid location coordinates",
            });
          }

          if (
            locationData.accuracy &&
            (typeof locationData.accuracy !== "number" ||
              locationData.accuracy < 0)
          ) {
            return res.status(400).json({
              success: false,
              message: "Invalid location accuracy",
            });
          }
        }
      } catch (locationError) {
        logger.warn("[POST] Invalid location data format", {
          error: locationError,
        });
        // Don't fail the request for invalid location data, just log it
        locationData = null;
      }

      // Validate inspection ID if provided
      let inspectionId;
      if (req.body.inspectionId) {
        try {
          inspectionId = parseInt(req.body.inspectionId, 10);
          if (isNaN(inspectionId) || inspectionId <= 0) {
            return res.status(400).json({
              success: false,
              message: "Invalid inspection ID",
            });
          }

          // Verify inspection exists
          const inspection = await storage.getInspection(inspectionId);
          if (!inspection) {
            return res.status(404).json({
              success: false,
              message: "Inspection not found",
            });
          }
        } catch (inspectionError) {
          return res.status(400).json({
            success: false,
            message: "Invalid inspection ID format",
          });
        }
      }

      // Generate unique filename
      const timestamp = Date.now();
      const randomId = Math.round(Math.random() * 1e9);
      const filename = `photos/${timestamp}-${randomId}-${req.file.originalname}`;

      logger.info("[POST] Uploading photo to object storage", {
        size: req.file.size,
        mimetype: req.file.mimetype,
      });

      // Upload to object storage
      const uploadResult = await objectStorageService.uploadLargeFile(
        req.file.buffer,
        filename,
        req.file.mimetype,
      );

      if (!uploadResult.success) {
        logger.error("[POST] Failed to upload photo to object storage", {
          error: uploadResult.error,
        });
        return res.status(500).json({
          success: false,
          message: "Failed to upload photo",
        });
      }

      const photoUrl = `/objects/${filename}`;

      // Generate thumbnail
      let thumbnailUrl: string | undefined = undefined;
      try {
        logger.info("[POST] Generating thumbnail", {
          size: req.file.buffer.length,
        });

        const thumbnailBuffer = await generateThumbnail(req.file.buffer);
        const thumbnailFilename = `photos/${timestamp}-${randomId}-thumb-${req.file.originalname}`;

        // Upload thumbnail to object storage
        const thumbnailUploadResult = await objectStorageService.uploadLargeFile(
          thumbnailBuffer,
          thumbnailFilename,
          req.file.mimetype,
        );

        if (thumbnailUploadResult.success) {
          thumbnailUrl = `/objects/${thumbnailFilename}`;
          logger.info("[POST] Thumbnail generated and uploaded", {
            originalSize: req.file.buffer.length,
            thumbnailSize: thumbnailBuffer.length,
          });
        } else {
          logger.error("[POST] Failed to upload thumbnail", {
            error: thumbnailUploadResult.error,
          });
        }
      } catch (thumbnailError) {
        logger.error("[POST] Thumbnail generation failed", {
          error: thumbnailError instanceof Error ? thumbnailError.message : 'Unknown error',
        });
        // Continue without thumbnail - don't fail the entire upload
      }

      // Save to database
      const photoData: InsertInspectionPhoto = {
        inspectionId: inspectionId ?? undefined,
        photoUrl: photoUrl,
        thumbnailUrl: thumbnailUrl,
        locationLat: locationData ? locationData.latitude.toString() : null,
        locationLng: locationData ? locationData.longitude.toString() : null,
        locationAccuracy:
          locationData && locationData.accuracy
            ? locationData.accuracy.toString()
            : null,
        locationSource: locationData?.source || "gps",
        buildingId: locationData?.buildingId || null,
        floor: locationData?.floor || null,
        room: locationData?.room || null,
        capturedAt: metadata.capturedAt
          ? new Date(metadata.capturedAt)
          : new Date(),
        notes: metadata.notes || null,
        syncStatus: "synced" as const,
        fileSize: metadata.fileSize,
        imageWidth: metadata.width,
        imageHeight: metadata.height,
        compressionRatio: metadata.compressionRatio || null,
        deviceInfo: metadata.deviceInfo
          ? JSON.stringify(metadata.deviceInfo)
          : null,
      };

      const savedPhoto = await storage.createInspectionPhoto(photoData);

      logger.info("[POST] Photo uploaded and saved successfully", {
        photoId: savedPhoto.id,
        inspectionId,
      });

      res.status(201).json({
        success: true,
        message: "Photo uploaded successfully",
        photo: {
          id: savedPhoto.id,
          url: photoUrl,
          thumbnailUrl: thumbnailUrl || null,
          metadata: {
            width: metadata.width,
            height: metadata.height,
            fileSize: metadata.fileSize,
            capturedAt: metadata.capturedAt,
          },
          location: locationData
            ? {
                latitude: locationData.latitude,
                longitude: locationData.longitude,
                accuracy: locationData.accuracy,
                source: locationData.source,
              }
            : null,
          inspectionId: inspectionId || null,
        },
      });
    } catch (error) {
      logger.error("[POST] Error uploading photo:", error);
      res.status(500).json({
        success: false,
        message: "Internal server error during photo upload",
      });
    }
  });

  // Get photo sync status (must be before /:inspectionId to avoid parameter matching)
  app.get("/api/photos/sync-status", async (req, res) => {
    try {
      // Get all photos with sync status
      const photos = await storage.getAllInspectionPhotos();

      const syncStats = {
        total: photos.length,
        pending: photos.filter((p) => p.syncStatus === "pending").length,
        synced: photos.filter((p) => p.syncStatus === "synced").length,
        failed: photos.filter((p) => p.syncStatus === "failed").length,
        lastSyncTime:
          photos.length > 0
            ? Math.max(...photos.map((p) => new Date(p.updatedAt).getTime()))
            : null,
      };

      res.json({
        success: true,
        stats: syncStats,
      });
    } catch (error) {
      logger.error("[GET] Error fetching sync status:", error);
      res.status(500).json({
        success: false,
        message: "Failed to fetch sync status",
      });
    }
  });

  // Get photos for an inspection
  app.get("/api/photos/:inspectionId", async (req, res) => {
    try {
      const inspectionId = parseInt(req.params.inspectionId, 10);

      if (isNaN(inspectionId) || inspectionId <= 0) {
        return res.status(400).json({
          success: false,
          message: "Invalid inspection ID",
        });
      }

      // Verify inspection exists
      const inspection = await storage.getInspection(inspectionId);
      if (!inspection) {
        return res.status(404).json({
          success: false,
          message: "Inspection not found",
        });
      }

      // Get photos for this inspection
      const photos =
        await storage.getInspectionPhotosByInspectionId(inspectionId);

      res.json({
        success: true,
        inspectionId,
        photos: photos.map((photo) => ({
          id: photo.id,
          url: photo.photoUrl,
          thumbnailUrl: photo.thumbnailUrl,
          capturedAt: photo.capturedAt,
          location:
            photo.locationLat && photo.locationLng
              ? {
                  latitude: parseFloat(photo.locationLat),
                  longitude: parseFloat(photo.locationLng),
                  accuracy: photo.locationAccuracy
                    ? parseFloat(photo.locationAccuracy)
                    : null,
                  source: photo.locationSource,
                }
              : null,
          buildingId: photo.buildingId,
          floor: photo.floor,
          room: photo.room,
          syncStatus: photo.syncStatus,
          fileSize: photo.fileSize,
          dimensions:
            photo.imageWidth && photo.imageHeight
              ? {
                  width: photo.imageWidth,
                  height: photo.imageHeight,
                }
              : null,
        })),
      });
    } catch (error) {
      logger.error("[GET] Error fetching photos:", error);
      res.status(500).json({
        success: false,
        message: "Failed to fetch photos",
      });
    }
  });

  // Delete a photo
  app.delete("/api/photos/:photoId", validateAdminSession, async (req, res) => {
    try {
      const photoId = parseInt(req.params.photoId, 10);

      if (isNaN(photoId) || photoId <= 0) {
        return res.status(400).json({
          success: false,
          message: "Invalid photo ID",
        });
      }

      // Get photo details
      const photo = await storage.getInspectionPhoto(photoId);
      if (!photo) {
        return res.status(404).json({
          success: false,
          message: "Photo not found",
        });
      }

      // Delete from database first (so if file deletion fails, we don't have orphaned DB records)
      await storage.deleteInspectionPhoto(photoId);

      // Delete from object storage if it's a valid URL
      // Note: We use skipReferenceCheck=true because we just deleted the DB record
      if (photo.photoUrl && photo.photoUrl.startsWith("/objects/")) {
        const filename = photo.photoUrl.replace("/objects/", "");
        const deleteResult = await objectStorageService.deleteFile(filename, true);

        if (!deleteResult.success) {
          logger.warn("[DELETE] Failed to delete photo from object storage", {
            photoId,
            error: deleteResult.error,
            note: "Database record already deleted, file may be orphaned"
          });
          // Continue anyway - database record is already gone
        }
      }

      logger.info("[DELETE] Photo deleted successfully", { photoId });

      res.json({
        success: true,
        message: "Photo deleted successfully",
      });
    } catch (error) {
      logger.error("[DELETE] Error deleting photo:", error);
      res.status(500).json({
        success: false,
        message: "Failed to delete photo",
      });
    }
  });

  // Notification trigger endpoint (admin only)
  app.post("/api/notifications/trigger", validateAdminSession, async (req, res) => {
    try {
      const result = await sendAlertIfNeeded();
      res.json({
        success: true,
        sent: result.sent,
        message: result.message,
      });
    } catch (error) {
      logger.error("Error triggering notification", { error });
      res.status(500).json({
        success: false,
        message: "Failed to trigger notification",
      });
    }
  });

  // ============================================================================
  // Schedule Management Routes
  // ============================================================================

  // POST /api/schedules - Create new schedule
  app.post("/api/schedules", apiRateLimit, validateAdminSession, async (req: Request, res: Response) => {
    try {
      const parseResult = insertScheduleSchema.safeParse(req.body);

      if (!parseResult.success) {
        const errors = parseResult.error.errors.map(e => ({
          field: e.path.join('.'),
          message: e.message,
        }));

        return res.status(400).json({
          success: false,
          message: "Validation failed",
          errors,
        });
      }

      // Additional validation for weekly recurrence
      if (parseResult.data.recurrenceType === 'weekly') {
        if (!parseResult.data.recurrenceDays || parseResult.data.recurrenceDays.length === 0) {
          return res.status(400).json({
            success: false,
            message: "Weekly schedules must have at least one day selected",
          });
        }
      }

      const schedule = await storage.createSchedule(parseResult.data);

      res.status(201).json({
        success: true,
        message: "Schedule created successfully",
        data: schedule,
      });
    } catch (error) {
      logger.error("Error creating schedule", { error });
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : "Failed to create schedule",
      });
    }
  });

  // GET /api/schedules - List schedules with optional filters
  app.get("/api/schedules", apiRateLimit, validateAdminSession, async (req: Request, res: Response) => {
    try {
      const { school, assigneeId, status } = req.query;

      const options: { school?: string; assigneeId?: number; status?: string } = {};

      if (school) options.school = school as string;
      if (assigneeId) options.assigneeId = parseInt(assigneeId as string, 10);
      if (status) options.status = status as string;

      const schedules = await storage.getSchedules(options);

      res.json({
        success: true,
        data: schedules,
        count: schedules.length,
      });
    } catch (error) {
      logger.error("Error fetching schedules", { error });
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : "Failed to fetch schedules",
      });
    }
  });

  // GET /api/schedules/compliance - Get compliance data for all schedules
  app.get("/api/schedules/compliance", validateAdminSession, async (req: Request, res: Response) => {
    try {
      const { scheduleId, school, startDate, endDate } = req.query;

      // Validate required date parameters
      if (!startDate || !endDate) {
        return res.status(400).json({
          success: false,
          message: "startDate and endDate are required query parameters",
        });
      }

      const start = new Date(startDate as string);
      const end = new Date(endDate as string);

      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return res.status(400).json({
          success: false,
          message: "Invalid date format. Use ISO 8601 (YYYY-MM-DD)",
        });
      }

      if (start >= end) {
        return res.status(400).json({
          success: false,
          message: "startDate must be before endDate",
        });
      }

      // Limit date range to 365 days
      const diffDays = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays > 365) {
        return res.status(400).json({
          success: false,
          message: "Date range cannot exceed 365 days",
        });
      }

      // Fetch all schedules with optional filters
      const scheduleFilters: { school?: string; status?: string } = { status: 'active' };
      if (school) scheduleFilters.school = school as string;

      let allSchedules = await storage.getSchedules(scheduleFilters);

      // Filter by specific schedule ID if provided
      if (scheduleId) {
        const sid = parseInt(scheduleId as string, 10);
        if (!isNaN(sid)) {
          allSchedules = allSchedules.filter(s => s.id === sid);
        }
      }

      // Calculate compliance for each schedule
      const { generateScheduleInstances } = await import('./utils/scheduleUtils');
      const complianceRecords = await Promise.all(
        allSchedules.map(async (schedule) => {
          const compliance = await storage.getScheduleCompliance(schedule.id, start, end);

          // Get completed dates for the schedule
          const completedInspections = await storage.getCompletedInspectionsForSchedule(
            schedule.id,
            start,
            end
          );
          const completedDates = completedInspections.map(c =>
            c.date instanceof Date ? c.date.toISOString().split('T')[0] : String(c.date).split('T')[0]
          );

          // Generate expected dates and find missed dates
          const expectedDates = generateScheduleInstances(schedule, start, end);
          const completedSet = new Set(completedDates);
          const missedDates = expectedDates
            .map(d => d.toISOString().split('T')[0])
            .filter(d => !completedSet.has(d));

          return {
            scheduleId: schedule.id,
            scheduleName: schedule.name,
            school: schedule.school,
            locationDescription: schedule.locationDescription,
            recurrenceType: schedule.recurrenceType,
            startDate: schedule.startDate instanceof Date
              ? schedule.startDate.toISOString().split('T')[0]
              : String(schedule.startDate).split('T')[0],
            endDate: schedule.endDate
              ? (schedule.endDate instanceof Date
                ? schedule.endDate.toISOString().split('T')[0]
                : String(schedule.endDate).split('T')[0])
              : null,
            expected: compliance.expected,
            actual: compliance.actual,
            complianceRate: compliance.complianceRate,
            missedCount: compliance.missedCount,
            completedDates,
            missedDates,
          };
        })
      );

      res.json({
        success: true,
        data: complianceRecords,
        meta: {
          dateRange: {
            start: start.toISOString().split('T')[0],
            end: end.toISOString().split('T')[0],
          },
          total: complianceRecords.length,
        },
      });
    } catch (error) {
      logger.error("Error fetching compliance data", { error });
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : "Failed to fetch compliance data",
      });
    }
  });

  // GET /api/schedules/compliance/export - Export compliance data as CSV
  app.get("/api/schedules/compliance/export", validateAdminSession, async (req: Request, res: Response) => {
    try {
      const { scheduleId, school, startDate, endDate } = req.query;

      if (!startDate || !endDate) {
        return res.status(400).json({
          success: false,
          message: "startDate and endDate are required query parameters",
        });
      }

      const start = new Date(startDate as string);
      const end = new Date(endDate as string);

      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return res.status(400).json({
          success: false,
          message: "Invalid date format. Use ISO 8601 (YYYY-MM-DD)",
        });
      }

      if (start >= end) {
        return res.status(400).json({
          success: false,
          message: "startDate must be before endDate",
        });
      }

      const diffDays = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays > 365) {
        return res.status(400).json({
          success: false,
          message: "Date range cannot exceed 365 days",
        });
      }

      const scheduleFilters: { school?: string; status?: string } = { status: 'active' };
      if (school) scheduleFilters.school = school as string;

      let allSchedules = await storage.getSchedules(scheduleFilters);

      if (scheduleId) {
        const sid = parseInt(scheduleId as string, 10);
        if (!isNaN(sid)) {
          allSchedules = allSchedules.filter(s => s.id === sid);
        }
      }

      const complianceRecords = await Promise.all(
        allSchedules.map(async (schedule) => {
          const compliance = await storage.getScheduleCompliance(schedule.id, start, end);
          return {
            scheduleName: schedule.name,
            school: schedule.school,
            locationDescription: schedule.locationDescription,
            recurrenceType: schedule.recurrenceType,
            expected: compliance.expected,
            actual: compliance.actual,
            complianceRate: compliance.complianceRate,
            missedCount: compliance.missedCount,
          };
        })
      );

      const escapeField = (val: unknown): string => {
        if (val === null || val === undefined) return "";
        const str = String(val);
        if (str.includes(",") || str.includes('"') || str.includes("\n")) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      };

      const filename = `schedule-compliance-${start.toISOString().split('T')[0]}-to-${end.toISOString().split('T')[0]}.csv`;
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

      const header = "Schedule Name,School,Location,Recurrence,Expected,Actual,Compliance %,Missed";
      res.write(header + "\n");

      for (const row of complianceRecords) {
        const line = [
          row.scheduleName,
          row.school,
          row.locationDescription,
          row.recurrenceType,
          row.expected,
          row.actual,
          row.complianceRate,
          row.missedCount,
        ].map(escapeField).join(",");
        res.write(line + "\n");
      }

      res.end();
    } catch (error) {
      logger.error("Error exporting compliance CSV", { error });
      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          message: "Failed to export compliance data",
        });
      } else {
        res.end();
      }
    }
  });

  // GET /api/schedules/today - Get today's schedule for current user
  app.get("/api/schedules/today", apiRateLimit, validateAdminSession, async (req: Request, res: Response) => {
    try {
      // Admin users see all schedules (assigneeId 0 matches unassigned + all)
      const adminSession = (req as any).adminSession;
      const userId = adminSession?.userId || 0;

      // Parse optional date parameter (defaults to today)
      let targetDate = new Date();
      const { date } = req.query;

      if (date && typeof date === 'string') {
        const parsedDate = new Date(date);
        if (!isNaN(parsedDate.getTime())) {
          targetDate = parsedDate;
        }
      }

      const scheduleItems = await storage.getTodaysSchedule(userId, targetDate);

      res.json({
        success: true,
        data: scheduleItems,
        count: scheduleItems.length,
        date: targetDate.toISOString().split('T')[0],
      });
    } catch (error) {
      logger.error("Error fetching today's schedule", { error });
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : "Failed to fetch schedule",
      });
    }
  });

  // GET /api/schedules/upcoming - Get upcoming schedules
  app.get("/api/schedules/upcoming", apiRateLimit, validateAdminSession, async (req: Request, res: Response) => {
    try {
      const { days = '7', school } = req.query;
      const daysNum = parseInt(days as string, 10) || 7;

      // Get all active schedules
      const options: { school?: string; status?: string } = { status: 'active' };
      if (school) options.school = school as string;

      const schedules = await storage.getSchedules(options);

      // Calculate date range
      const today = new Date();
      const endDate = new Date(today);
      endDate.setDate(today.getDate() + daysNum);

      // Generate upcoming instances for each schedule
      const upcomingItems: Array<{
        scheduleId: number;
        scheduleName: string;
        school: string;
        locationDescription: string;
        scheduledDate: string;
      }> = [];

      const { generateScheduleInstances } = await import('./utils/scheduleUtils');

      for (const schedule of schedules) {
        const instances = generateScheduleInstances(schedule, today, endDate);

        for (const instanceDate of instances) {
          upcomingItems.push({
            scheduleId: schedule.id,
            scheduleName: schedule.name,
            school: schedule.school,
            locationDescription: schedule.locationDescription,
            scheduledDate: instanceDate.toISOString().split('T')[0],
          });
        }
      }

      // Sort by date
      upcomingItems.sort((a, b) =>
        new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime()
      );

      res.json({
        success: true,
        data: upcomingItems,
        count: upcomingItems.length,
        days: daysNum,
      });
    } catch (error) {
      logger.error("Error fetching upcoming schedules", { error });
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : "Failed to fetch upcoming schedules",
      });
    }
  });

  // GET /api/schedules/:id - Get single schedule
  app.get("/api/schedules/:id", apiRateLimit, validateAdminSession, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id, 10);

      if (isNaN(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid schedule ID",
        });
      }

      const schedule = await storage.getScheduleById(id);

      if (!schedule) {
        return res.status(404).json({
          success: false,
          message: "Schedule not found",
        });
      }

      res.json({
        success: true,
        data: schedule,
      });
    } catch (error) {
      logger.error("Error fetching schedule", { error });
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : "Failed to fetch schedule",
      });
    }
  });

  // PATCH /api/schedules/:id - Update schedule
  app.patch("/api/schedules/:id", apiRateLimit, validateAdminSession, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id, 10);

      if (isNaN(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid schedule ID",
        });
      }

      // Partial validation for update
      const updateSchema = insertScheduleSchema.partial();
      const parseResult = updateSchema.safeParse(req.body);

      if (!parseResult.success) {
        const errors = parseResult.error.errors.map(e => ({
          field: e.path.join('.'),
          message: e.message,
        }));

        return res.status(400).json({
          success: false,
          message: "Validation failed",
          errors,
        });
      }

      // Additional validation for weekly recurrence if being updated
      if (parseResult.data.recurrenceType === 'weekly') {
        if (parseResult.data.recurrenceDays !== undefined &&
            (!parseResult.data.recurrenceDays || parseResult.data.recurrenceDays.length === 0)) {
          return res.status(400).json({
            success: false,
            message: "Weekly schedules must have at least one day selected",
          });
        }
      }

      const schedule = await storage.updateSchedule(id, parseResult.data);

      if (!schedule) {
        return res.status(404).json({
          success: false,
          message: "Schedule not found",
        });
      }

      res.json({
        success: true,
        message: "Schedule updated successfully",
        data: schedule,
      });
    } catch (error) {
      logger.error("Error updating schedule", { error });
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : "Failed to update schedule",
      });
    }
  });

  // DELETE /api/schedules/:id - Delete (soft) schedule
  app.delete("/api/schedules/:id", apiRateLimit, validateAdminSession, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id, 10);

      if (isNaN(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid schedule ID",
        });
      }

      const success = await storage.deleteSchedule(id);

      if (!success) {
        return res.status(404).json({
          success: false,
          message: "Schedule not found",
        });
      }

      res.status(204).send();
    } catch (error) {
      logger.error("Error deleting schedule", { error });
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : "Failed to delete schedule",
      });
    }
  });

  // GET /api/schedules/:id/compliance - Get compliance metrics for a schedule
  app.get("/api/schedules/:id/compliance", apiRateLimit, validateAdminSession, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id, 10);

      if (isNaN(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid schedule ID",
        });
      }

      // Parse date range (defaults to last 30 days)
      const { startDate, endDate } = req.query;

      let start: Date;
      let end: Date;

      if (startDate && typeof startDate === 'string') {
        start = new Date(startDate);
      } else {
        // Default to 30 days ago
        start = new Date();
        start.setDate(start.getDate() - 30);
      }

      if (endDate && typeof endDate === 'string') {
        end = new Date(endDate);
      } else {
        end = new Date();
      }

      const compliance = await storage.getScheduleCompliance(id, start, end);

      res.json({
        success: true,
        data: {
          scheduleId: id,
          dateRange: {
            start: start.toISOString().split('T')[0],
            end: end.toISOString().split('T')[0],
          },
          ...compliance,
        },
      });
    } catch (error) {
      logger.error("Error fetching schedule compliance", { error });
      res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : "Failed to fetch compliance metrics",
      });
    }
  });

  // Update availableEndpoints to include schedule endpoints
  // (The catch-all handler below will include these)

  // Catch-all handler for unknown API routes (must be at the end)
  app.use("/api/*", (req: Request, res: Response) => {
    res.status(404).json({
      error: "API endpoint not found",
      path: req.path,
      method: req.method,
      timestamp: new Date().toISOString(),
        availableEndpoints: [
          "POST /api/inspections",
          "GET /api/inspections",
          "POST /api/submit-building-inspection",
          "POST /api/custodial-notes",
          "POST /api/room-inspections",
          "GET /api/scores",
          "GET /api/scores/:school",
          "POST /api/photos/upload",
          "GET /api/photos/:inspectionId",
          "DELETE /api/photos/:photoId",
          "GET /api/photos/sync-status",
          "GET /api/analytics/trends",
          "GET /api/analytics/comparison",
          "GET /api/export/inspections.csv",
          "POST /api/notifications/trigger",
          "POST /api/schedules",
          "GET /api/schedules",
          "GET /api/schedules/:id",
          "PATCH /api/schedules/:id",
          "DELETE /api/schedules/:id",
          "GET /api/schedules/today",
          "GET /api/schedules/upcoming",
          "GET /api/schedules/:id/compliance",
          "GET /api/schedules/compliance",
          "GET /api/schedules/compliance/export",
        ],
    });
  });

  // Routes are now registered on the app
}
