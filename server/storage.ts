import { db, pool, withDatabaseReconnection } from './db';
import { inspections, custodialNotes, roomInspections, monthlyFeedback, inspectionPhotos, syncQueue, schedules, scheduledInspections } from '../shared/schema';
import type { InsertInspection, InsertCustodialNote, InsertRoomInspection, InsertMonthlyFeedback, InsertInspectionPhoto, InsertSyncQueue, InsertSchedule, InsertScheduledInspection, Schedule, ScheduledInspection } from '../shared/schema';
import { eq, desc, and, gte, lte, count, sql, inArray, arrayOverlaps } from 'drizzle-orm';
import { logger } from './logger';
import { CacheManager } from './security';
import { generateScheduleInstances, isScheduledForDate, calculateComplianceMetrics, getScheduleItemStatus, formatScheduleDate } from './utils/scheduleUtils';

// Performance monitoring for storage operations
const performanceMetrics = {
  cacheHits: 0,
  cacheMisses: 0,
  slowQueries: 0,
  totalQueries: 0
};

const DEFAULT_TTL = 5 * 60 * 1000; // 5 minutes

async function getFromCache(key: string): Promise<any | null> {
  try {
    const cached = await CacheManager.get(key);
    if (cached !== null) {
      performanceMetrics.cacheHits++;
      return cached;
    }
    performanceMetrics.cacheMisses++;
    return null;
  } catch (error) {
    logger.error('Cache retrieval failed', { error, key });
    performanceMetrics.cacheMisses++;
    return null;
  }
}

async function setCache(key: string, data: any, ttl: number = DEFAULT_TTL): Promise<void> {
  try {
    await CacheManager.set(key, data, ttl / 1000); // Convert ms to seconds for Redis
  } catch (error) {
    logger.error('Cache storage failed', { error, key });
  }
}

// Query performance wrapper with database reconnection
async function executeQuery<T>(
  operation: string,
  queryFn: () => Promise<T>,
  cacheKey?: string,
  ttl?: number
): Promise<T> {
  const startTime = Date.now();
  performanceMetrics.totalQueries++;

  try {
    // Check cache first if cache key provided
    if (cacheKey) {
      const cached = await getFromCache(cacheKey);
      if (cached !== null) {
        logger.debug('Cache hit for operation', { operation, cacheKey });
        return cached;
      }
    }

    // Wrap database operation with reconnection logic
    const result = await withDatabaseReconnection(queryFn, operation);
    const duration = Date.now() - startTime;

    // Log slow queries
    if (duration > 1000) {
      performanceMetrics.slowQueries++;
      logger.warn('Slow query detected', {
        operation,
        duration,
        cacheKey
      });
    }

    // Cache result if cache key provided
    if (cacheKey && result) {
      await setCache(cacheKey, result, ttl);
    }

    logger.debug('Query completed', {
      operation,
      duration,
      cacheHit: false
    });

    return result;
  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error('Query failed', {
      operation,
      duration,
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    throw error;
  }
}

export const storage = {
  // Inspection methods
  async createInspection(data: InsertInspection) {
    return executeQuery('createInspection', async () => {
      const [result] = await db.insert(inspections).values(data).returning();
      logger.info('Created inspection:', { id: result.id });

      // Invalidate relevant cache entries
      await CacheManager.clearPattern('inspections:all');

      return result;
    });
  },

  async getInspections(options?: {
    page?: number;
    limit?: number;
    startDate?: string;
    endDate?: string;
    school?: string;
    inspectionType?: 'single_room' | 'whole_building';
    isCompleted?: boolean;
    tags?: string[];
  }): Promise<{
    data: any[];
    totalCount: number;
    pagination: {
      currentPage: number;
      pageSize: number;
      totalPages: number;
      totalRecords: number;
      hasNextPage: boolean;
      hasPreviousPage: boolean;
    };
  }> {
    const cacheKey = `inspections:list:${JSON.stringify(options || {})}`;
    return executeQuery('getInspections', async () => {
      // Build filter conditions
      const conditions = [];

      if (options?.startDate) {
        conditions.push(gte(inspections.date, options.startDate));
      }

      if (options?.endDate) {
        conditions.push(lte(inspections.date, options.endDate));
      }

      if (options?.school) {
        conditions.push(eq(inspections.school, options.school));
      }

      if (options?.inspectionType) {
        conditions.push(eq(inspections.inspectionType, options.inspectionType));
      }

      if (options?.isCompleted !== undefined) {
        conditions.push(eq(inspections.isCompleted, options.isCompleted));
      }

      if (options?.tags?.length) {
        // PostgreSQL array overlap operator -- type-safe via drizzle-orm
        conditions.push(arrayOverlaps(inspections.tags, options.tags));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      // Pagination parameters with defaults and validation
      const page = options?.page && options.page > 0 ? options.page : 1;
      const limit = options?.limit && options.limit > 0 && options.limit <= 100
        ? options.limit
        : 50; // Default 50 records per page, max 100

      const offset = (page - 1) * limit;

      // Execute queries in parallel for performance
      const [inspectionsData, totalCountResult] = await Promise.all([
        // Fetch paginated data with column selection
        db.select({
          id: inspections.id,
          inspectorName: inspections.inspectorName,
          school: inspections.school,
          date: inspections.date,
          inspectionType: inspections.inspectionType,
          locationDescription: inspections.locationDescription,
          roomNumber: inspections.roomNumber,
          locationCategory: inspections.locationCategory,
          buildingName: inspections.buildingName,
          buildingInspectionId: inspections.buildingInspectionId,
          floors: inspections.floors,
          verticalHorizontalSurfaces: inspections.verticalHorizontalSurfaces,
          ceiling: inspections.ceiling,
          restrooms: inspections.restrooms,
          customerSatisfaction: inspections.customerSatisfaction,
          trash: inspections.trash,
          projectCleaning: inspections.projectCleaning,
          activitySupport: inspections.activitySupport,
          safetyCompliance: inspections.safetyCompliance,
          equipment: inspections.equipment,
          monitoring: inspections.monitoring,
          notes: inspections.notes,
          images: inspections.images,
          verifiedRooms: inspections.verifiedRooms,
          isCompleted: inspections.isCompleted,
          createdAt: inspections.createdAt,
        })
          .from(inspections)
          .where(whereClause)
          .orderBy(desc(inspections.date))
          .limit(limit)
          .offset(offset),

        // Fetch total count for pagination metadata
        db.select({ count: sql<number>`count(*)` })
          .from(inspections)
          .where(whereClause)
      ]);

      const totalCount = Number(totalCountResult[0]?.count || 0);
      const totalPages = Math.ceil(totalCount / limit);

      logger.info(`Retrieved ${inspectionsData.length} inspections (page ${page}/${totalPages})`, {
        options,
        totalCount
      });

      return {
        data: inspectionsData,
        totalCount,
        pagination: {
          currentPage: page,
          pageSize: limit,
          totalPages,
          totalRecords: totalCount,
          hasNextPage: page < totalPages,
          hasPreviousPage: page > 1
        }
      };
    }, cacheKey, 60000); // 1 minute cache for list queries
  },

  async getInspection(id: number) {
    const cacheKey = `inspection:${id}`;
    return executeQuery('getInspection', async () => {
      const [result] = await db.select().from(inspections).where(eq(inspections.id, id));
      logger.info('Retrieved inspection:', { id });
      return result;
    }, cacheKey, 300000); // 5 minutes cache for single items
  },

  async updateInspection(id: number, data: Partial<InsertInspection>) {
    return executeQuery('updateInspection', async () => {
      const [result] = await db.update(inspections).set(data).where(eq(inspections.id, id)).returning();
      logger.info('Updated inspection:', { id });

      // Invalidate relevant cache entries
      await CacheManager.delete(`inspection:${id}`);
      await CacheManager.clearPattern('inspections:all');

      return result;
    });
  },

  async deleteInspection(id: number) {
    return executeQuery('deleteInspection', async () => {
      await db.delete(inspections).where(eq(inspections.id, id));
      logger.info('Deleted inspection:', { id });

      // Invalidate relevant cache entries
      await CacheManager.delete(`inspection:${id}`);
      await CacheManager.clearPattern('inspections:all');

      return true;
    });
  },

  // Quick Capture / Pending Review workflow methods
  async createQuickCapture(data: { school: string; captureLocation: string; inspectorName: string; quickNotes?: string; images?: string[]; tags?: string[] }) {
    return executeQuery('createQuickCapture', async () => {
      // Validate required fields
      if (!data.school || !data.captureLocation || !data.inspectorName) {
        throw new Error('Missing required fields: school, captureLocation, and inspectorName are required');
      }

      const inspectionData = {
        inspectorName: data.inspectorName,
        school: data.school,
        date: new Date().toISOString(),
        inspectionType: 'single_room' as const,
        locationDescription: data.captureLocation,
        status: 'pending_review' as const,
        captureTimestamp: new Date(),
        captureLocation: data.captureLocation,
        quickNotes: data.quickNotes || null,
        images: data.images || [],
        tags: data.tags || [],
        isCompleted: false,
      };

      const [result] = await db.insert(inspections).values(inspectionData).returning();
      logger.info('Created quick capture inspection:', { id: result.id, school: data.school });

      // Invalidate relevant cache entries
      await CacheManager.clearPattern('inspections:pending');
      await CacheManager.clearPattern('inspections:list');

      return result;
    });
  },

  async getPendingInspections(options?: {
    school?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    data: any[];
    totalCount: number;
    pagination: {
      currentPage: number;
      pageSize: number;
      totalPages: number;
      totalRecords: number;
      hasNextPage: boolean;
      hasPreviousPage: boolean;
    };
  }> {
    const cacheKey = `inspections:pending:${JSON.stringify(options || {})}`;
    return executeQuery('getPendingInspections', async () => {
      // Build filter conditions
      const conditions = [eq(inspections.status, 'pending_review')];

      if (options?.school) {
        conditions.push(eq(inspections.school, options.school));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      // Pagination parameters with defaults and validation
      const page = options?.page && options.page > 0 ? options.page : 1;
      const limit = options?.limit && options.limit > 0 && options.limit <= 100
        ? options.limit
        : 20; // Default 20 records per page for pending reviews

      const offset = (page - 1) * limit;

      // Execute queries in parallel for performance
      const [inspectionsData, totalCountResult] = await Promise.all([
        // Fetch paginated data ordered by captureTimestamp (newest first)
        db.select({
          id: inspections.id,
          inspectorName: inspections.inspectorName,
          school: inspections.school,
          date: inspections.date,
          inspectionType: inspections.inspectionType,
          locationDescription: inspections.locationDescription,
          roomNumber: inspections.roomNumber,
          locationCategory: inspections.locationCategory,
          buildingName: inspections.buildingName,
          buildingInspectionId: inspections.buildingInspectionId,
          notes: inspections.notes,
          images: inspections.images,
          verifiedRooms: inspections.verifiedRooms,
          isCompleted: inspections.isCompleted,
          status: inspections.status,
          captureTimestamp: inspections.captureTimestamp,
          completionTimestamp: inspections.completionTimestamp,
          quickNotes: inspections.quickNotes,
          captureLocation: inspections.captureLocation,
          createdAt: inspections.createdAt,
        })
          .from(inspections)
          .where(whereClause)
          .orderBy(desc(inspections.captureTimestamp))
          .limit(limit)
          .offset(offset),

        // Fetch total count for pagination metadata
        db.select({ count: sql<number>`count(*)` })
          .from(inspections)
          .where(whereClause)
      ]);

      const totalCount = Number(totalCountResult[0]?.count || 0);
      const totalPages = Math.ceil(totalCount / limit);

      logger.info(`Retrieved ${inspectionsData.length} pending inspections (page ${page}/${totalPages})`, {
        options,
        totalCount
      });

      return {
        data: inspectionsData,
        totalCount,
        pagination: {
          currentPage: page,
          pageSize: limit,
          totalPages,
          totalRecords: totalCount,
          hasNextPage: page < totalPages,
          hasPreviousPage: page > 1
        }
      };
    }, cacheKey, 60000); // 1 minute cache for pending list queries
  },

  async completePendingInspection(id: number, data: Partial<InsertInspection>) {
    return executeQuery('completePendingInspection', async () => {
      // First check if inspection exists and is in pending_review status
      const [existing] = await db.select()
        .from(inspections)
        .where(eq(inspections.id, id))
        .limit(1);

      if (!existing) {
        throw new Error('Inspection not found');
      }

      if (existing.status !== 'pending_review') {
        throw new Error(`Inspection is not in pending_review status (current: ${existing.status})`);
      }

      // Update with completion data
      const updateData = {
        ...data,
        status: 'completed' as const,
        completionTimestamp: new Date(),
        isCompleted: true,
      };

      const [result] = await db.update(inspections)
        .set(updateData)
        .where(eq(inspections.id, id))
        .returning();

      logger.info('Completed pending inspection:', { id });

      // Invalidate relevant cache entries
      await CacheManager.delete(`inspection:${id}`);
      await CacheManager.clearPattern('inspections:pending');
      await CacheManager.clearPattern('inspections:list');

      return result;
    });
  },

  async discardInspection(id: number) {
    return executeQuery('discardInspection', async () => {
      // First check if inspection exists and is in pending_review status
      const [existing] = await db.select()
        .from(inspections)
        .where(eq(inspections.id, id))
        .limit(1);

      if (!existing) {
        throw new Error('Inspection not found');
      }

      if (existing.status !== 'pending_review') {
        throw new Error(`Inspection is not in pending_review status (current: ${existing.status})`);
      }

      // Soft delete by updating status to discarded
      const [result] = await db.update(inspections)
        .set({ status: 'discarded' as const })
        .where(eq(inspections.id, id))
        .returning();

      logger.info('Discarded inspection:', { id });

      // Invalidate relevant cache entries
      await CacheManager.delete(`inspection:${id}`);
      await CacheManager.clearPattern('inspections:pending');
      await CacheManager.clearPattern('inspections:list');

      return result;
    });
  },

  // Custodial Notes methods
  async createCustodialNote(data: InsertCustodialNote) {
    return executeQuery('createCustodialNote', async () => {
      const [result] = await db.insert(custodialNotes).values(data).returning();
      logger.info('Created custodial note:', { id: result.id });

      // Invalidate relevant cache entries
      await CacheManager.delete('custodialNotes:all');

      return result;
    });
  },

  async getCustodialNotes(options?: {
    limit?: number;
    offset?: number;
    school?: string;
    startDate?: string;
    endDate?: string;
  }) {
    const cacheKey = `custodialNotes:all:${JSON.stringify(options || {})}`;
    return executeQuery('getCustodialNotes', async () => {
      let query = db.select().from(custodialNotes);

      // Build filter conditions
      const conditions = [];

      if (options?.school) {
        conditions.push(eq(custodialNotes.school, options.school));
      }

      if (options?.startDate) {
        conditions.push(gte(custodialNotes.date, options.startDate));
      }

      if (options?.endDate) {
        conditions.push(lte(custodialNotes.date, options.endDate));
      }

      // Apply all conditions if any exist
      const filteredQuery =
        conditions.length > 0
          ? query.where(and(...conditions))
          : query;

      // Order by creation date descending (most recent first)
      const orderedQuery = filteredQuery.orderBy(desc(custodialNotes.createdAt));
      const limitedQuery = options?.limit
        ? orderedQuery.limit(options.limit)
        : orderedQuery;
      const paginatedQuery = options?.offset
        ? limitedQuery.offset(options.offset)
        : limitedQuery;

      const result = await paginatedQuery;
      logger.info(`Retrieved ${result.length} custodial notes`, { options });
      return result;
    }, cacheKey, 60000); // 1 minute cache for list queries
  },

  async getCustodialNote(id: number) {
    const cacheKey = `custodialNote:${id}`;
    return executeQuery('getCustodialNote', async () => {
      const [result] = await db.select().from(custodialNotes).where(eq(custodialNotes.id, id));
      logger.info('Retrieved custodial note:', { id });
      return result;
    }, cacheKey, 300000); // 5 minutes cache for single items
  },

  async deleteCustodialNote(id: number) {
    return executeQuery('deleteCustodialNote', async () => {
      await db.delete(custodialNotes).where(eq(custodialNotes.id, id));
      logger.info('Deleted custodial note:', { id });

      // Invalidate relevant cache entries
      await CacheManager.delete(`custodialNote:${id}`);
      await CacheManager.clearPattern('custodialNotes:all');

      return true;
    });
  },

  // Room Inspections methods
  async createRoomInspection(data: InsertRoomInspection) {
    return executeQuery('createRoomInspection', async () => {
      const [result] = await db.insert(roomInspections).values(data).returning();
      logger.info('Created room inspection:', { id: result.id });

      // Invalidate relevant cache entries
      await CacheManager.delete('roomInspections:all');

      return result;
    });
  },

  async getRoomInspections(options?: {
    buildingInspectionId?: number;
    roomIdentifier?: string;
    roomType?: string;
    page?: number;
    limit?: number;
  }) {
    const cacheKey = `roomInspections:list:${JSON.stringify(options || {})}`;
    return executeQuery('getRoomInspections', async () => {
      // Build filter conditions
      const conditions = [];

      if (options?.buildingInspectionId) {
        conditions.push(eq(roomInspections.buildingInspectionId, options.buildingInspectionId));
      }

      if (options?.roomIdentifier) {
        conditions.push(eq(roomInspections.roomIdentifier, options.roomIdentifier));
      }

      if (options?.roomType) {
        conditions.push(eq(roomInspections.roomType, options.roomType));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      // Pagination parameters with defaults and validation
      const page = options?.page && options.page > 0 ? options.page : 1;
      const limit = options?.limit && options.limit > 0 && options.limit <= 100
        ? options.limit
        : 50; // Default 50 records per page, max 100

      const offset = (page - 1) * limit;

      // Execute queries in parallel for performance
      const [roomData, totalCountResult] = await Promise.all([
        // Fetch paginated data with column selection for performance
        db.select({
          id: roomInspections.id,
          buildingInspectionId: roomInspections.buildingInspectionId,
          roomType: roomInspections.roomType,
          roomIdentifier: roomInspections.roomIdentifier,
          floors: roomInspections.floors,
          verticalHorizontalSurfaces: roomInspections.verticalHorizontalSurfaces,
          ceiling: roomInspections.ceiling,
          restrooms: roomInspections.restrooms,
          customerSatisfaction: roomInspections.customerSatisfaction,
          trash: roomInspections.trash,
          projectCleaning: roomInspections.projectCleaning,
          activitySupport: roomInspections.activitySupport,
          safetyCompliance: roomInspections.safetyCompliance,
          equipment: roomInspections.equipment,
          monitoring: roomInspections.monitoring,
          notes: roomInspections.notes,
          createdAt: roomInspections.createdAt,
        })
          .from(roomInspections)
          .where(whereClause)
          .orderBy(desc(roomInspections.createdAt))
          .limit(limit)
          .offset(offset),

        // Fetch total count for pagination metadata
        db.select({ count: sql<number>`count(*)` })
          .from(roomInspections)
          .where(whereClause)
      ]);

      const totalCount = Number(totalCountResult[0]?.count || 0);
      const totalPages = Math.ceil(totalCount / limit);

      logger.info(`Retrieved ${roomData.length} room inspections (page ${page}/${totalPages})`, {
        options,
        totalCount
      });

      return {
        data: roomData,
        totalCount,
        pagination: {
          currentPage: page,
          pageSize: limit,
          totalPages,
          totalRecords: totalCount,
          hasNextPage: page < totalPages,
          hasPreviousPage: page > 1
        }
      };
    }, cacheKey, 60000); // 1 minute cache for list queries
  },

  async getRoomInspection(id: number) {
    const cacheKey = `roomInspection:${id}`;
    return executeQuery('getRoomInspection', async () => {
      const [result] = await db.select().from(roomInspections).where(eq(roomInspections.id, id));
      logger.info('Retrieved room inspection:', { id });
      return result;
    }, cacheKey, 300000); // 5 minutes cache for single items
  },

  async getRoomInspectionsByBuildingId(buildingInspectionId: number) {
    return this.getRoomInspections({ buildingInspectionId });
  },

  async updateRoomInspection(roomId: number, buildingInspectionId: number, data: Partial<InsertRoomInspection>) {
    return executeQuery('updateRoomInspection', async () => {
      const [result] = await db.update(roomInspections)
        .set(data)
        .where(
          and(
            eq(roomInspections.id, roomId),
            eq(roomInspections.buildingInspectionId, buildingInspectionId)
          )
        )
        .returning();

      if (!result) {
        logger.warn('Room inspection not found for update:', { roomId, buildingInspectionId });
        return null;
      }

      logger.info('Updated room inspection:', { roomId, buildingInspectionId });

      // Invalidate relevant cache entries
      await CacheManager.delete(`roomInspection:${roomId}`);
      await CacheManager.delete(`roomInspections:all:${buildingInspectionId}`);
      await CacheManager.clearPattern('roomInspections:all');

      return result;
    });
  },

  // Monthly Feedback methods
  async createMonthlyFeedback(data: InsertMonthlyFeedback) {
    return executeQuery('createMonthlyFeedback', async () => {
      const [result] = await db.insert(monthlyFeedback).values(data).returning();
      logger.info('Created monthly feedback:', { id: result.id, school: result.school });

      // Invalidate relevant cache entries
      await CacheManager.delete('monthlyFeedback:all');

      return result;
    });
  },

  async getMonthlyFeedback(options?: {
    school?: string;
    year?: number;
    month?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    data: any[];
    totalCount: number;
    pagination: {
      currentPage: number;
      pageSize: number;
      totalPages: number;
      totalRecords: number;
      hasNextPage: boolean;
      hasPreviousPage: boolean;
    };
  }> {
    const cacheKey = `monthlyFeedback:all:${JSON.stringify(options || {})}`;
    return executeQuery('getMonthlyFeedback', async () => {
      // Build filter conditions
      const conditions = [];

      if (options?.school) {
        conditions.push(eq(monthlyFeedback.school, options.school));
      }

      if (options?.year) {
        conditions.push(eq(monthlyFeedback.year, options.year));
      }

      if (options?.month) {
        conditions.push(eq(monthlyFeedback.month, options.month));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      // Pagination parameters with defaults and validation
      const page = options?.page && options.page > 0 ? options.page : 1;
      const limit = options?.limit && options.limit > 0 && options.limit <= 100
        ? options.limit
        : 50; // Default 50 records per page, max 100

      const offset = (page - 1) * limit;

      // Execute queries in parallel for performance
      const [feedbackData, totalCountResult] = await Promise.all([
        // Fetch paginated data
        db.select()
          .from(monthlyFeedback)
          .where(whereClause)
          .orderBy(desc(monthlyFeedback.year), desc(monthlyFeedback.month))
          .limit(limit)
          .offset(offset),

        // Fetch total count for pagination metadata
        db.select({ count: sql<number>`count(*)` })
          .from(monthlyFeedback)
          .where(whereClause)
      ]);

      const totalCount = Number(totalCountResult[0]?.count || 0);
      const totalPages = Math.ceil(totalCount / limit);

      logger.info(`Retrieved ${feedbackData.length} monthly feedback documents (page ${page}/${totalPages})`, {
        options,
        totalCount
      });

      return {
        data: feedbackData,
        totalCount,
        pagination: {
          currentPage: page,
          pageSize: limit,
          totalPages,
          totalRecords: totalCount,
          hasNextPage: page < totalPages,
          hasPreviousPage: page > 1
        }
      };
    }, cacheKey, 120000); // 2 minutes cache for feedback queries
  },

  async getMonthlyFeedbackById(id: number) {
    const cacheKey = `monthlyFeedback:${id}`;
    return executeQuery('getMonthlyFeedbackById', async () => {
      const [result] = await db.select().from(monthlyFeedback)
        .where(eq(monthlyFeedback.id, id));
      logger.info('Retrieved monthly feedback:', { id });
      return result;
    }, cacheKey, 300000); // 5 minutes cache for single items
  },

  async deleteMonthlyFeedback(id: number) {
    return executeQuery('deleteMonthlyFeedback', async () => {
      await db.delete(monthlyFeedback).where(eq(monthlyFeedback.id, id));
      logger.info('Deleted monthly feedback:', { id });

      // Invalidate relevant cache entries
      await CacheManager.delete(`monthlyFeedback:${id}`);
      await CacheManager.clearPattern('monthlyFeedback:all');

      return true;
    });
  },

  async updateMonthlyFeedbackNotes(id: number, notes: string) {
    return executeQuery('updateMonthlyFeedbackNotes', async () => {
      const [result] = await db.update(monthlyFeedback)
        .set({ notes })
        .where(eq(monthlyFeedback.id, id))
        .returning();
      logger.info('Updated monthly feedback notes:', { id });

      // Invalidate relevant cache entries
      await CacheManager.delete(`monthlyFeedback:${id}`);
      await CacheManager.clearPattern('monthlyFeedback:all');

      return result;
    });
  },

  // Performance metrics and cache management
  async getPerformanceMetrics() {
    const cacheStats = await CacheManager.getStats();
    return {
      ...performanceMetrics,
      cacheHitRate: performanceMetrics.totalQueries > 0
        ? (performanceMetrics.cacheHits / performanceMetrics.totalQueries * 100).toFixed(2) + '%'
        : '0%',
      slowQueryRate: performanceMetrics.totalQueries > 0
        ? (performanceMetrics.slowQueries / performanceMetrics.totalQueries * 100).toFixed(2) + '%'
        : '0%',
      cacheSize: cacheStats.size,
      cacheType: cacheStats.type,
      poolStatus: {
        totalCount: pool.totalCount,
        idleCount: pool.idleCount,
        waitingCount: pool.waitingCount
      }
    };
  },

  async clearCache(pattern?: string) {
    try {
      if (pattern) {
        await CacheManager.clearPattern(pattern);
        logger.info('Cleared cache entries matching pattern', { pattern });
      } else {
        // Clear all cache - this would require implementation in CacheManager
        logger.warn('Full cache clearing not implemented with Redis - use pattern-based clearing');
      }
    } catch (error) {
      logger.error('Failed to clear cache', { error, pattern });
    }
  },

  // Cache warming for frequently accessed data
  async warmCache() {
    logger.info('Warming cache...');
    try {
      // Pre-load recent inspections and notes
      await this.getInspections({ limit: 50 });
      await this.getCustodialNotes({ limit: 50 });
      await this.getMonthlyFeedback();
      logger.info('Cache warming completed');
    } catch (error) {
      logger.error('Cache warming failed', { error });
    }
  },

  // Photo storage methods
  async createInspectionPhoto(photoData: InsertInspectionPhoto) {
    return executeQuery(
      'createInspectionPhoto',
      async () => {
        const [photo] = await db.insert(inspectionPhotos)
          .values(photoData)
          .returning();
        return photo;
      },
      `photo_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    );
  },

  async getInspectionPhoto(photoId: number) {
    return executeQuery(
      'getInspectionPhoto',
      async () => {
        const [photo] = await db.select()
          .from(inspectionPhotos)
          .where(eq(inspectionPhotos.id, photoId))
          .limit(1);
        return photo;
      },
      `inspection_photo_${photoId}`
    );
  },

  async getInspectionPhotosByInspectionId(inspectionId: number) {
    return executeQuery(
      'getInspectionPhotosByInspectionId',
      async () => {
        const photos = await db.select()
          .from(inspectionPhotos)
          .where(eq(inspectionPhotos.inspectionId, inspectionId))
          .orderBy(desc(inspectionPhotos.createdAt));
        return photos;
      },
      `photos_inspection_${inspectionId}`,
      10 * 60 * 1000 // 10 minute cache
    );
  },

  async getAllInspectionPhotos() {
    return executeQuery(
      'getAllInspectionPhotos',
      async () => {
        const photos = await db.select()
          .from(inspectionPhotos)
          .orderBy(desc(inspectionPhotos.createdAt));
        return photos;
      },
      'all_photos',
      5 * 60 * 1000 // 5 minute cache
    );
  },

  async updateInspectionPhoto(photoId: number, updateData: Partial<InsertInspectionPhoto>) {
    return executeQuery(
      'updateInspectionPhoto',
      async () => {
        const [photo] = await db.update(inspectionPhotos)
          .set(updateData)
          .where(eq(inspectionPhotos.id, photoId))
          .returning();
        return photo;
      },
      `update_photo_${photoId}`
    );
  },

  async deleteInspectionPhoto(photoId: number) {
    return executeQuery(
      'deleteInspectionPhoto',
      async () => {
        await db.delete(inspectionPhotos)
          .where(eq(inspectionPhotos.id, photoId));
      },
      `delete_photo_${photoId}`
    );
  },

  // Sync queue methods
  async createSyncQueue(queueData: InsertSyncQueue) {
    return executeQuery(
      'createSyncQueue',
      async () => {
        const [queueItem] = await db.insert(syncQueue)
          .values(queueData)
          .returning();
        return queueItem;
      },
      `sync_queue_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    );
  },

  async getSyncQueueItems(status?: string) {
    return executeQuery(
      'getSyncQueueItems',
      async () => {
        const filteredQuery = status
          ? db.select().from(syncQueue).where(eq(syncQueue.type, status))
          : db.select().from(syncQueue);
        const orderedQuery = filteredQuery.orderBy(desc(syncQueue.createdAt));

        const items = await orderedQuery;
        return items;
      },
      `sync_queue_${status || 'all'}`,
      5 * 60 * 1000 // 5 minute cache
    );
  },

  async updateSyncQueue(queueId: number, updateData: Partial<InsertSyncQueue>) {
    return executeQuery(
      'updateSyncQueue',
      async () => {
        const [queueItem] = await db.update(syncQueue)
          .set(updateData)
          .where(eq(syncQueue.id, queueId))
          .returning();
        return queueItem;
      },
      `update_sync_queue_${queueId}`
    );
  },

  async deleteSyncQueue(queueId: number) {
    return executeQuery(
      'deleteSyncQueue',
      async () => {
        await db.delete(syncQueue)
          .where(eq(syncQueue.id, queueId));
      },
      `delete_sync_queue_${queueId}`
    );
  },

  // ─── Analytics Query Functions ───────────────────────────────────────────

  async getSchoolTrends(school: string, months: number = 6): Promise<Array<{
    month: string;
    avgRating: number;
    inspectionCount: number;
  }>> {
    const cacheKey = `analytics_trends_${school}_${months}`;
    const cached = await CacheManager.get(cacheKey);
    if (cached !== null) return cached as any;

    const rows = await db.execute(sql`
      SELECT
        to_char(date_trunc('month', created_at), 'YYYY-MM') AS month,
        ROUND(
          AVG(
            NULLIF(
              (
                COALESCE(floors, 0) +
                COALESCE(vertical_horizontal_surfaces, 0) +
                COALESCE(ceiling, 0) +
                COALESCE(restrooms, 0) +
                COALESCE(customer_satisfaction, 0) +
                COALESCE(trash, 0) +
                COALESCE(project_cleaning, 0) +
                COALESCE(activity_support, 0) +
                COALESCE(safety_compliance, 0) +
                COALESCE(equipment, 0) +
                COALESCE(monitoring, 0)
              )::numeric /
              NULLIF(
                (CASE WHEN floors IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN vertical_horizontal_surfaces IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN ceiling IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN restrooms IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN customer_satisfaction IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN trash IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN project_cleaning IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN activity_support IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN safety_compliance IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN equipment IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN monitoring IS NOT NULL THEN 1 ELSE 0 END
                ), 0
              )
            , 0)
          )::numeric,
          2
        ) AS avg_rating,
        COUNT(*) AS inspection_count
      FROM inspections
      WHERE school = ${school}
        AND status = 'completed'
        AND created_at >= NOW() - (${months} * interval '1 month')
      GROUP BY date_trunc('month', created_at)
      ORDER BY date_trunc('month', created_at)
    `);

    const result = ((rows as any).rows as any[]).map((row: any) => ({
      month: row.month as string,
      avgRating: parseFloat(row.avg_rating ?? '0'),
      inspectionCount: parseInt(row.inspection_count ?? '0', 10),
    }));

    await CacheManager.set(cacheKey, result, 10 * 60 * 1000);
    return result;
  },

  async getSchoolComparison(startDate?: string, endDate?: string): Promise<Array<{
    school: string;
    avgRating: number;
    inspectionCount: number;
    completedCount: number;
  }>> {
    const cacheKey = `analytics_comparison_${startDate ?? 'none'}_${endDate ?? 'none'}`;
    const cached = await CacheManager.get(cacheKey);
    if (cached !== null) return cached as any;

    const startCondition = startDate ? sql`AND created_at >= ${startDate}::date` : sql``;
    const endCondition = endDate ? sql`AND created_at <= (${endDate}::date + interval '1 day')` : sql``;

    const rows = await db.execute(sql`
      SELECT
        school,
        ROUND(
          AVG(
            NULLIF(
              (
                COALESCE(floors, 0) +
                COALESCE(vertical_horizontal_surfaces, 0) +
                COALESCE(ceiling, 0) +
                COALESCE(restrooms, 0) +
                COALESCE(customer_satisfaction, 0) +
                COALESCE(trash, 0) +
                COALESCE(project_cleaning, 0) +
                COALESCE(activity_support, 0) +
                COALESCE(safety_compliance, 0) +
                COALESCE(equipment, 0) +
                COALESCE(monitoring, 0)
              )::numeric /
              NULLIF(
                (CASE WHEN floors IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN vertical_horizontal_surfaces IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN ceiling IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN restrooms IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN customer_satisfaction IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN trash IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN project_cleaning IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN activity_support IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN safety_compliance IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN equipment IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN monitoring IS NOT NULL THEN 1 ELSE 0 END
                ), 0
              )
            , 0)
          )::numeric,
          2
        ) AS avg_rating,
        COUNT(*) AS inspection_count,
        COUNT(*) FILTER (WHERE status = 'completed') AS completed_count
      FROM inspections
      WHERE 1=1
        ${startCondition}
        ${endCondition}
      GROUP BY school
      ORDER BY school
    `);

    const result = ((rows as any).rows as any[]).map((row: any) => ({
      school: row.school as string,
      avgRating: parseFloat(row.avg_rating ?? '0'),
      inspectionCount: parseInt(row.inspection_count ?? '0', 10),
      completedCount: parseInt(row.completed_count ?? '0', 10),
    }));

    await CacheManager.set(cacheKey, result, 10 * 60 * 1000);
    return result;
  },

  async getInspectionsCsvRows(school?: string, startDate?: string, endDate?: string, status?: string): Promise<Array<Record<string, any>>> {
    // No cache — streaming export
    const statusCondition = status
      ? sql`AND status = ${status}`
      : sql`AND status = 'completed'`;
    const schoolCondition = school ? sql`AND school = ${school}` : sql``;
    const startCondition = startDate ? sql`AND created_at >= ${startDate}::date` : sql``;
    const endCondition = endDate ? sql`AND created_at <= (${endDate}::date + interval '1 day')` : sql``;

    const rows = await db.execute(sql`
      SELECT
        id,
        school,
        date,
        inspector_name,
        inspection_type,
        location_description,
        status,
        floors,
        vertical_horizontal_surfaces,
        ceiling,
        restrooms,
        customer_satisfaction,
        trash,
        project_cleaning,
        activity_support,
        safety_compliance,
        equipment,
        monitoring,
        created_at
      FROM inspections
      WHERE 1=1
        ${statusCondition}
        ${schoolCondition}
        ${startCondition}
        ${endCondition}
      ORDER BY created_at DESC
      LIMIT 5000
    `);

    return (rows as any).rows as any[];
  },

  // ============================================================================
  // Schedule Management Methods
  // ============================================================================

  async createSchedule(data: InsertSchedule): Promise<Schedule> {
    return executeQuery('createSchedule', async () => {
      const [result] = await db.insert(schedules).values(data).returning();
      logger.info('Created schedule:', { id: result.id, name: result.name });

      // Invalidate relevant cache entries
      await CacheManager.clearPattern('schedules:all');

      return result;
    });
  },

  async getSchedules(options?: {
    school?: string;
    assigneeId?: number;
    status?: string;
  }): Promise<Schedule[]> {
    const cacheKey = `schedules:all:${JSON.stringify(options || {})}`;
    return executeQuery('getSchedules', async () => {
      // Build filter conditions
      const conditions = [];

      if (options?.school) {
        conditions.push(eq(schedules.school, options.school));
      }

      if (options?.assigneeId !== undefined) {
        conditions.push(eq(schedules.assigneeId, options.assigneeId));
      }

      if (options?.status) {
        conditions.push(eq(schedules.status, options.status));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const result = await db.select()
        .from(schedules)
        .where(whereClause)
        .orderBy(desc(schedules.createdAt));

      logger.info(`Retrieved ${result.length} schedules`, { options });
      return result;
    }, cacheKey, 60000); // 1 minute cache for list queries
  },

  async getScheduleById(id: number): Promise<Schedule | null> {
    const cacheKey = `schedule:${id}`;
    return executeQuery('getScheduleById', async () => {
      const [result] = await db.select()
        .from(schedules)
        .where(eq(schedules.id, id));

      if (!result) {
        logger.warn('Schedule not found:', { id });
        return null;
      }

      logger.info('Retrieved schedule:', { id });
      return result;
    }, cacheKey, 300000); // 5 minutes cache for single items
  },

  async updateSchedule(id: number, data: Partial<InsertSchedule>): Promise<Schedule | null> {
    return executeQuery('updateSchedule', async () => {
      const [result] = await db.update(schedules)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(schedules.id, id))
        .returning();

      if (!result) {
        logger.warn('Schedule not found for update:', { id });
        return null;
      }

      logger.info('Updated schedule:', { id });

      // Invalidate relevant cache entries
      await CacheManager.delete(`schedule:${id}`);
      await CacheManager.clearPattern('schedules:all');

      return result;
    });
  },

  async deleteSchedule(id: number): Promise<boolean> {
    return executeQuery('deleteSchedule', async () => {
      // Soft delete by setting status to 'completed'
      const [result] = await db.update(schedules)
        .set({ status: 'completed', updatedAt: new Date() })
        .where(eq(schedules.id, id))
        .returning();

      if (!result) {
        logger.warn('Schedule not found for deletion:', { id });
        return false;
      }

      logger.info('Soft-deleted schedule:', { id });

      // Invalidate relevant cache entries
      await CacheManager.delete(`schedule:${id}`);
      await CacheManager.clearPattern('schedules:all');

      return true;
    });
  },

  // ============================================================================
  // Dashboard Schedule Query
  // ============================================================================

  async getTodaysSchedule(
    userId: number,
    date: Date = new Date()
  ): Promise<DashboardScheduleItem[]> {
    const cacheKey = `schedule:today:${userId}:${formatScheduleDate(date)}`;
    return executeQuery('getTodaysSchedule', async () => {
      // Get all active schedules
      const activeSchedules = await db.select()
        .from(schedules)
        .where(eq(schedules.status, 'active'));

      // Filter schedules assigned to user or unassigned (userId 0 = admin, sees all)
      const relevantSchedules = userId === 0
        ? activeSchedules
        : activeSchedules.filter(s => !s.assigneeId || s.assigneeId === userId);

      // Get inspections linked to these schedules for today
      const dateStr = formatScheduleDate(date);
      const scheduleIds = relevantSchedules.map(s => s.id);

      let completedInspections: { scheduleId: number; inspectionId: number }[] = [];

      if (scheduleIds.length > 0) {
        const inspectionsResult = await db.select({
          scheduleId: inspections.scheduleId,
          inspectionId: inspections.id,
        })
          .from(inspections)
          .where(
            and(
              inArray(inspections.scheduleId, scheduleIds),
              eq(inspections.date, dateStr)
            )
          );

        completedInspections = inspectionsResult as { scheduleId: number; inspectionId: number }[];
      }

      // Build completion lookup map
      const completionMap = new Map<number, number>();
      for (const item of completedInspections) {
        if (item.scheduleId) {
          completionMap.set(item.scheduleId, item.inspectionId);
        }
      }

      // Generate dashboard items
      const dashboardItems: DashboardScheduleItem[] = [];

      for (const schedule of relevantSchedules) {
        // Check if this schedule has an instance on the target date
        if (isScheduledForDate(schedule, date)) {
          const completedInspectionId = completionMap.get(schedule.id);
          const status = getScheduleItemStatus(date, !!completedInspectionId, date);

          dashboardItems.push({
            scheduleId: schedule.id,
            scheduleName: schedule.name,
            school: schedule.school,
            locationDescription: schedule.locationDescription,
            scheduledDate: date,
            status,
            completedInspectionId,
            assigneeId: schedule.assigneeId ?? undefined,
          });
        }
      }

      // Sort by status: overdue first, then due-today, then upcoming
      const statusOrder = { 'overdue': 0, 'due-today': 1, 'upcoming': 2, 'completed': 3 };
      dashboardItems.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);

      logger.info(`Retrieved ${dashboardItems.length} scheduled items for user ${userId}`, {
        date: dateStr
      });

      return dashboardItems;
    }, cacheKey, 60000); // 1 minute cache
  },

  // ============================================================================
  // Schedule Completion Tracking
  // ============================================================================

  async linkInspectionToSchedule(
    inspectionId: number,
    scheduleId: number
  ): Promise<void> {
    return executeQuery('linkInspectionToSchedule', async () => {
      // Update inspection with scheduleId
      await db.update(inspections)
        .set({ scheduleId })
        .where(eq(inspections.id, inspectionId));

      // Get the inspection date to link to scheduled_inspections
      const [inspection] = await db.select({ date: inspections.date })
        .from(inspections)
        .where(eq(inspections.id, inspectionId));

      if (inspection) {
        // Update or create scheduled_inspections entry
        const scheduledDate = new Date(inspection.date);

        await db.insert(scheduledInspections)
          .values({
            scheduleId,
            scheduledDate,
            inspectionId,
            status: 'completed',
            completedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [scheduledInspections.scheduleId, scheduledInspections.scheduledDate],
            set: {
              inspectionId,
              status: 'completed',
              completedAt: new Date(),
            },
          });
      }

      logger.info('Linked inspection to schedule:', { inspectionId, scheduleId });

      // Invalidate cache
      await CacheManager.clearPattern('schedule:today');
    });
  },

  async getCompletedInspectionsForSchedule(
    scheduleId: number,
    startDate: Date,
    endDate: Date
  ): Promise<{ date: Date; inspectionId: number }[]> {
    return executeQuery('getCompletedInspectionsForSchedule', async () => {
      const result = await db.select({
        date: scheduledInspections.scheduledDate,
        inspectionId: scheduledInspections.inspectionId,
      })
        .from(scheduledInspections)
        .where(
          and(
            eq(scheduledInspections.scheduleId, scheduleId),
            eq(scheduledInspections.status, 'completed'),
            gte(scheduledInspections.scheduledDate, startDate),
            lte(scheduledInspections.scheduledDate, endDate)
          )
        );

      return result
        .filter(r => r.inspectionId !== null)
        .map(r => ({
          date: new Date(r.date),
          inspectionId: r.inspectionId!,
        }));
    });
  },

  async getScheduleCompliance(
    scheduleId: number,
    startDate: Date,
    endDate: Date
  ): Promise<{ expected: number; actual: number; complianceRate: number; missedCount: number }> {
    return executeQuery('getScheduleCompliance', async () => {
      // Get schedule definition
      const [schedule] = await db.select()
        .from(schedules)
        .where(eq(schedules.id, scheduleId));

      if (!schedule) {
        throw new Error(`Schedule not found: ${scheduleId}`);
      }

      // Get completed inspections for the date range
      const completedInspections = await this.getCompletedInspectionsForSchedule(
        scheduleId,
        startDate,
        endDate
      );

      // Calculate compliance using utility function
      const completedDates = completedInspections.map(c => c.date);
      const metrics = calculateComplianceMetrics(schedule, completedDates, startDate, endDate);

      logger.info('Calculated schedule compliance:', {
        scheduleId,
        expected: metrics.expected,
        actual: metrics.actual,
        complianceRate: metrics.complianceRate,
      });

      return metrics;
    });
  },

  // ============================================================================
  // Enhanced Quick Capture with Schedule Linking
  // ============================================================================

  async createQuickCaptureWithSchedule(
    data: {
      school: string;
      captureLocation: string;
      inspectorName: string;
      quickNotes?: string;
      images?: string[];
      tags?: string[];
      scheduleId?: number;
    }
  ) {
    return executeQuery('createQuickCaptureWithSchedule', async () => {
      // Validate required fields
      if (!data.school || !data.captureLocation || !data.inspectorName) {
        throw new Error('Missing required fields: school, captureLocation, and inspectorName are required');
      }

      const inspectionData = {
        inspectorName: data.inspectorName,
        school: data.school,
        date: new Date().toISOString(),
        inspectionType: 'single_room' as const,
        locationDescription: data.captureLocation,
        status: 'pending_review' as const,
        captureTimestamp: new Date(),
        captureLocation: data.captureLocation,
        quickNotes: data.quickNotes || null,
        images: data.images || [],
        tags: data.tags || [],
        isCompleted: false,
        scheduleId: data.scheduleId,
      };

      const [result] = await db.insert(inspections).values(inspectionData).returning();
      logger.info('Created quick capture inspection with schedule link:', {
        id: result.id,
        school: data.school,
        scheduleId: data.scheduleId,
      });

      // If scheduleId provided, link to scheduled_inspections
      if (data.scheduleId) {
        await this.linkInspectionToSchedule(result.id, data.scheduleId);
      }

      // Invalidate relevant cache entries
      await CacheManager.clearPattern('inspections:pending');
      await CacheManager.clearPattern('inspections:list');
      await CacheManager.clearPattern('schedule:today');

      return result;
    });
  },

  async completePendingInspectionWithSchedule(
    id: number,
    data: Partial<InsertInspection> & { scheduleId?: number }
  ) {
    return executeQuery('completePendingInspectionWithSchedule', async () => {
      // First check if inspection exists and is in pending_review status
      const [existing] = await db.select()
        .from(inspections)
        .where(eq(inspections.id, id))
        .limit(1);

      if (!existing) {
        throw new Error('Inspection not found');
      }

      if (existing.status !== 'pending_review') {
        throw new Error(`Inspection is not in pending_review status (current: ${existing.status})`);
      }

      // Update with completion data
      const updateData = {
        ...data,
        status: 'completed' as const,
        completionTimestamp: new Date(),
        isCompleted: true,
      };

      const [result] = await db.update(inspections)
        .set(updateData)
        .where(eq(inspections.id, id))
        .returning();

      logger.info('Completed pending inspection with schedule link:', {
        id,
        scheduleId: data.scheduleId,
      });

      // If scheduleId provided, link to scheduled_inspections
      if (data.scheduleId) {
        await this.linkInspectionToSchedule(id, data.scheduleId);
      }

      // Invalidate relevant cache entries
      await CacheManager.delete(`inspection:${id}`);
      await CacheManager.clearPattern('inspections:pending');
      await CacheManager.clearPattern('inspections:list');
      await CacheManager.clearPattern('schedule:today');

      return result;
    });
  },
};

// ============================================================================
// Type Exports
// ============================================================================

export interface DashboardScheduleItem {
  scheduleId: number;
  scheduleName: string;
  school: string;
  locationDescription: string;
  scheduledDate: Date;
  status: 'overdue' | 'due-today' | 'upcoming' | 'completed';
  completedInspectionId?: number;
  assigneeId?: number;
}

