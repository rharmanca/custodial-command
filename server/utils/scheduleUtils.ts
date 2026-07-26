/**
 * Schedule Instance Generation Utilities
 *
 * Provides functions for generating schedule instances and checking
 * scheduled dates using date-fns for reliable date manipulation.
 */

import { addDays, isSameDay, getDay, isBefore, isAfter, format, startOfDay, isEqual } from 'date-fns';
import type { Schedule } from '../../shared/schema';

/**
 * Generate all schedule instances between startDate and endDate
 *
 * @param schedule - The schedule definition
 * @param startDate - Start of the date range to generate instances for
 * @param endDate - End of the date range to generate instances for
 * @returns Array of dates representing scheduled instances
 */
export function generateScheduleInstances(
  schedule: Schedule,
  startDate: Date,
  endDate: Date
): Date[] {
  const instances: Date[] = [];
  let current = startOfDay(new Date(schedule.startDate));
  const rangeStart = startOfDay(startDate);
  const rangeEnd = startOfDay(endDate);
  const scheduleEnd = schedule.endDate ? startOfDay(new Date(schedule.endDate)) : null;

  // Maximum iterations to prevent infinite loops
  const MAX_ITERATIONS = 1000;
  let iterations = 0;

  while (iterations < MAX_ITERATIONS) {
    // Check if schedule has ended
    if (scheduleEnd && isAfter(current, scheduleEnd)) {
      break;
    }

    // Check if we've passed the range end
    if (isAfter(current, rangeEnd)) {
      break;
    }

    // Check if current date is within the requested range
    if (current >= rangeStart || isSameDay(current, rangeStart)) {
      if (schedule.recurrenceType === 'daily') {
        // Daily recurrence - check interval
        const daysSinceStart = Math.floor(
          (current.getTime() - startOfDay(new Date(schedule.startDate)).getTime()) / (1000 * 60 * 60 * 24)
        );
        const interval = schedule.recurrenceInterval || 1;
        if (daysSinceStart % interval === 0) {
          instances.push(new Date(current));
        }
      } else if (schedule.recurrenceType === 'weekly' && schedule.recurrenceDays) {
        // Weekly recurrence - check if current day is in recurrenceDays
        const dayOfWeek = getDay(current); // 0 = Sunday, 1 = Monday, etc.
        if (schedule.recurrenceDays.includes(dayOfWeek)) {
          instances.push(new Date(current));
        }
      }
    }

    // Advance by one day
    current = addDays(current, 1);
    iterations++;
  }

  return instances;
}

/**
 * Check if a schedule has an instance on a specific date
 *
 * @param schedule - The schedule definition
 * @param date - The date to check
 * @returns true if the schedule has an instance on the given date
 */
export function isScheduledForDate(schedule: Schedule, date: Date): boolean {
  const checkDate = startOfDay(date);
  const scheduleStart = startOfDay(new Date(schedule.startDate));
  const scheduleEnd = schedule.endDate ? startOfDay(new Date(schedule.endDate)) : null;

  // Check if date is before schedule start
  if (isBefore(checkDate, scheduleStart)) {
    return false;
  }

  // Check if date is after schedule end
  if (scheduleEnd && isAfter(checkDate, scheduleEnd)) {
    return false;
  }

  // Check if schedule is active
  if (schedule.status !== 'active') {
    return false;
  }

  if (schedule.recurrenceType === 'daily') {
    // Daily recurrence - check interval
    const daysSinceStart = Math.floor(
      (checkDate.getTime() - scheduleStart.getTime()) / (1000 * 60 * 60 * 24)
    );
    const interval = schedule.recurrenceInterval || 1;
    return daysSinceStart % interval === 0;
  } else if (schedule.recurrenceType === 'weekly' && schedule.recurrenceDays) {
    // Weekly recurrence - check if day of week matches
    const dayOfWeek = getDay(checkDate);
    return schedule.recurrenceDays.includes(dayOfWeek);
  }

  return false;
}

/**
 * Get the next scheduled date after a reference date
 *
 * @param schedule - The schedule definition
 * @param fromDate - The reference date (defaults to today)
 * @returns The next scheduled date, or null if no future occurrences
 */
export function getNextScheduledDate(
  schedule: Schedule,
  fromDate: Date = new Date()
): Date | null {
  const referenceDate = startOfDay(fromDate);
  const scheduleStart = startOfDay(new Date(schedule.startDate));
  const scheduleEnd = schedule.endDate ? startOfDay(new Date(schedule.endDate)) : null;

  // Check if schedule has ended
  if (scheduleEnd && isAfter(referenceDate, scheduleEnd)) {
    return null;
  }

  // Check if schedule is not active
  if (schedule.status !== 'active') {
    return null;
  }

  // Start from the later of schedule start or reference date
  let current = isAfter(referenceDate, scheduleStart) ? referenceDate : scheduleStart;

  // Maximum iterations to prevent infinite loops
  const MAX_ITERATIONS = 365;

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    // Check if we've passed the schedule end
    if (scheduleEnd && isAfter(current, scheduleEnd)) {
      return null;
    }

    // Check if current date matches the schedule
    if (schedule.recurrenceType === 'daily') {
      const daysSinceStart = Math.floor(
        (current.getTime() - scheduleStart.getTime()) / (1000 * 60 * 60 * 24)
      );
      const interval = schedule.recurrenceInterval || 1;
      if (daysSinceStart % interval === 0) {
        // If this is the same day as reference, move to next occurrence
        if (!isSameDay(current, referenceDate)) {
          return new Date(current);
        }
      }
    } else if (schedule.recurrenceType === 'weekly' && schedule.recurrenceDays) {
      const dayOfWeek = getDay(current);
      if (schedule.recurrenceDays.includes(dayOfWeek)) {
        // If this is the same day as reference, continue to find next
        if (!isSameDay(current, referenceDate)) {
          return new Date(current);
        }
      }
    }

    // Move to next day
    current = addDays(current, 1);
  }

  return null;
}

/**
 * Calculate compliance metrics for a schedule over a date range
 *
 * @param schedule - The schedule definition
 * @param completedDates - Array of dates when inspections were completed
 * @param startDate - Start of the date range
 * @param endDate - End of the date range
 * @returns Compliance metrics including expected count, actual count, and rate
 */
export function calculateComplianceMetrics(
  schedule: Schedule,
  completedDates: Date[],
  startDate: Date,
  endDate: Date
): { expected: number; actual: number; complianceRate: number; missedCount: number } {
  const expectedDates = generateScheduleInstances(schedule, startDate, endDate);
  const expected = expectedDates.length;

  // Count actual completions that match expected dates
  let actual = 0;
  const completedSet = new Set(completedDates.map(d => format(d, 'yyyy-MM-dd')));

  for (const expectedDate of expectedDates) {
    const dateKey = format(expectedDate, 'yyyy-MM-dd');
    if (completedSet.has(dateKey)) {
      actual++;
    }
  }

  const complianceRate = expected > 0 ? Math.round((actual / expected) * 100) : 100;
  const missedCount = expected - actual;

  return {
    expected,
    actual,
    complianceRate,
    missedCount,
  };
}

/**
 * Format a date for display in dashboard items
 * Uses UTC to avoid timezone issues
 */
export function formatScheduleDate(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

/**
 * Get status for a scheduled date based on the target date and completion
 *
 * @param scheduledDate - The date the inspection is scheduled for
 * @param isCompleted - Whether an inspection has been completed
 * @param referenceDate - The date to compare against (defaults to today)
 * @returns Status: 'overdue', 'due-today', or 'upcoming'
 */
export function getScheduleItemStatus(
  scheduledDate: Date,
  isCompleted: boolean,
  referenceDate: Date = new Date()
): 'overdue' | 'due-today' | 'upcoming' | 'completed' {
  if (isCompleted) {
    return 'completed';
  }

  const target = startOfDay(scheduledDate);
  const today = startOfDay(referenceDate);

  if (isSameDay(target, today)) {
    return 'due-today';
  } else if (isBefore(target, today)) {
    return 'overdue';
  } else {
    return 'upcoming';
  }
}
