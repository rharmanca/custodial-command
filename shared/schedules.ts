/**
 * Inspection Schedule Types and Utilities
 * Recurring inspection schedules with daily and weekly patterns
 */

import { z } from "zod";

// ============================================================================
// Type Definitions
// ============================================================================

export type RecurrenceType = 'daily' | 'weekly';
export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type ScheduleStatus = 'active' | 'paused' | 'completed';

// ============================================================================
// Constants
// ============================================================================

export const DEFAULT_RECURRENCE_INTERVAL = 1;
export const MAX_SCHEDULE_NAME_LENGTH = 100;

export const DAYS_OF_WEEK = [
  { value: 0, label: 'Sun' },
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
] as const;

export const RECURRENCE_TYPE_OPTIONS = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
] as const;

export const SCHEDULE_STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Completed' },
] as const;

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Validate that recurrence days are valid DayOfWeek values (0-6)
 */
export function isValidRecurrenceDays(days: number[]): boolean {
  if (!Array.isArray(days)) return false;
  if (days.length === 0) return false;
  return days.every(day => day >= 0 && day <= 6 && Number.isInteger(day));
}

/**
 * Format recurrence days as a human-readable string
 * e.g., [1, 3, 5] -> "Mon, Wed, Fri"
 */
export function formatRecurrenceDays(days: number[]): string {
  if (!isValidRecurrenceDays(days)) return '';

  const sortedDays = [...days].sort((a, b) => a - b);
  const dayLabels = sortedDays.map(day => DAYS_OF_WEEK[day]?.label || '');

  return dayLabels.join(', ');
}

/**
 * Calculate the next scheduled date based on a schedule and reference date
 */
export function getNextScheduledDate(
  recurrenceType: RecurrenceType,
  recurrenceDays: DayOfWeek[] | null | undefined,
  recurrenceInterval: number,
  startDate: Date,
  fromDate: Date = new Date()
): Date | null {
  // If schedule hasn't started yet, return the start date
  if (fromDate < startDate) {
    return startDate;
  }

  if (recurrenceType === 'daily') {
    // For daily recurrence, next date is interval days from fromDate
    const nextDate = new Date(fromDate);
    nextDate.setDate(nextDate.getDate() + recurrenceInterval);
    return nextDate;
  }

  if (recurrenceType === 'weekly') {
    if (!recurrenceDays || recurrenceDays.length === 0) {
      return null;
    }

    const sortedDays = [...recurrenceDays].sort((a, b) => a - b);
    const currentDayOfWeek = fromDate.getDay();

    // Find the next scheduled day in the current week
    const nextDayThisWeek = sortedDays.find(day => day > currentDayOfWeek);

    if (nextDayThisWeek !== undefined) {
      // Next occurrence is later this week
      const daysUntil = nextDayThisWeek - currentDayOfWeek;
      const nextDate = new Date(fromDate);
      nextDate.setDate(nextDate.getDate() + daysUntil);
      return nextDate;
    }

    // Next occurrence is next week (after interval)
    const firstDay = sortedDays[0];
    const daysUntil = (7 - currentDayOfWeek) + firstDay + ((recurrenceInterval - 1) * 7);
    const nextDate = new Date(fromDate);
    nextDate.setDate(nextDate.getDate() + daysUntil);
    return nextDate;
  }

  return null;
}

/**
 * Get all scheduled dates between start and end dates
 */
export function getScheduledDates(
  recurrenceType: RecurrenceType,
  recurrenceDays: DayOfWeek[] | null | undefined,
  recurrenceInterval: number,
  startDate: Date,
  endDate: Date | null,
  maxDates: number = 100
): Date[] {
  const dates: Date[] = [];
  let currentDate = new Date(startDate);

  while (dates.length < maxDates) {
    // Check if we've passed the end date
    if (endDate && currentDate > endDate) {
      break;
    }

    dates.push(new Date(currentDate));

    // Calculate next date
    const nextDate = getNextScheduledDate(
      recurrenceType,
      recurrenceDays,
      recurrenceInterval,
      startDate,
      currentDate
    );

    if (!nextDate || nextDate <= currentDate) {
      break;
    }

    currentDate = nextDate;
  }

  return dates;
}

// ============================================================================
// Zod Schemas
// ============================================================================

export const recurrenceTypeSchema = z.enum(['daily', 'weekly']);

export const recurrenceDaysSchema = z.array(
  z.number().int().min(0).max(6)
).refine(
  (days) => days.length > 0,
  "At least one day must be selected for weekly recurrence"
);

export const scheduleStatusSchema = z.enum(['active', 'paused', 'completed']);

/**
 * Base schema for schedule insertion (without id/timestamps)
 * This will be extended in schema.ts with createInsertSchema
 */
export const insertScheduleSchemaBase = z.object({
  name: z.string()
    .min(1, "Schedule name is required")
    .max(MAX_SCHEDULE_NAME_LENGTH, `Schedule name must be ${MAX_SCHEDULE_NAME_LENGTH} characters or less`),
  school: z.string().min(1, "School is required"),
  locationDescription: z.string().min(1, "Location is required"),
  recurrenceType: recurrenceTypeSchema,
  recurrenceDays: z.array(z.number().int().min(0).max(6))
    .optional()
    .nullable()
    .refine(
      (days) => {
        if (!days) return true;
        return days.length > 0;
      },
      "At least one day must be selected for weekly recurrence"
    ),
  recurrenceInterval: z.number()
    .int("Interval must be a whole number")
    .min(1, "Interval must be at least 1")
    .default(DEFAULT_RECURRENCE_INTERVAL),
  startDate: z.date(),
  endDate: z.date().optional().nullable(),
  assigneeId: z.number().int().positive().optional().nullable(),
  status: scheduleStatusSchema.default('active'),
});

/**
 * Schema for updating a schedule
 */
export const updateScheduleSchema = insertScheduleSchemaBase.partial().extend({
  id: z.number().int().positive("Schedule ID is required"),
});

// ============================================================================
// Type Exports
// ============================================================================

export type InsertScheduleBase = z.infer<typeof insertScheduleSchemaBase>;
export type UpdateSchedule = z.infer<typeof updateScheduleSchema>;
