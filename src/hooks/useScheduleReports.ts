/**
 * Schedule Compliance Reporting Hooks
 * React Query hooks for compliance data and CSV export
 */

import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/utils/api';
import { getAdminToken } from '@/utils/adminAuth';

// ============================================================================
// Types
// ============================================================================

export interface ComplianceRecord {
  scheduleId: number;
  scheduleName: string;
  school: string;
  locationDescription: string;
  recurrenceType: string;
  startDate: string;
  endDate: string | null;
  expected: number;
  actual: number;
  complianceRate: number;
  missedCount: number;
  completedDates: string[];
  missedDates: string[];
}

export interface ComplianceOptions {
  scheduleId?: number;
  school?: string;
  startDate: Date;
  endDate: Date;
  enabled?: boolean;
}

export interface ComplianceSummary {
  totalSchedules: number;
  totalExpected: number;
  totalActual: number;
  overallComplianceRate: number;
}

export interface ExportOptions {
  scheduleId?: number;
  school?: string;
  startDate: Date;
  endDate: Date;
}

// ============================================================================
// Query Keys
// ============================================================================

const complianceKeys = {
  all: ['schedules', 'compliance'] as const,
  list: (options: ComplianceOptions) =>
    [...complianceKeys.all, 'list', options] as const,
  single: (scheduleId: number, startDate: string, endDate: string) =>
    [...complianceKeys.all, 'single', scheduleId, startDate, endDate] as const,
};

// ============================================================================
// Fetch Functions
// ============================================================================

async function fetchComplianceData(
  options: ComplianceOptions
): Promise<ComplianceRecord[]> {
  const params = new URLSearchParams();
  params.set('startDate', options.startDate.toISOString().split('T')[0]);
  params.set('endDate', options.endDate.toISOString().split('T')[0]);
  if (options.scheduleId) params.set('scheduleId', String(options.scheduleId));
  if (options.school) params.set('school', options.school);

  const response = await apiGet<{ success: boolean; data: ComplianceRecord[] }>(
    `/api/schedules/compliance?${params.toString()}`
  );
  return response.data || [];
}

async function fetchSingleScheduleCompliance(
  scheduleId: number,
  startDate: Date,
  endDate: Date
): Promise<ComplianceRecord | null> {
  const params = new URLSearchParams();
  params.set('startDate', startDate.toISOString().split('T')[0]);
  params.set('endDate', endDate.toISOString().split('T')[0]);

  const response = await apiGet<{
    success: boolean;
    data: {
      scheduleId: number;
      expected: number;
      actual: number;
      complianceRate: number;
      missedCount: number;
      dateRange: { start: string; end: string };
    };
  }>(`/api/schedules/${scheduleId}/compliance?${params.toString()}`);

  if (!response.data) return null;

  // Map single schedule compliance to ComplianceRecord shape
  return {
    scheduleId: response.data.scheduleId,
    scheduleName: '',
    school: '',
    locationDescription: '',
    recurrenceType: '',
    startDate: response.data.dateRange.start,
    endDate: response.data.dateRange.end,
    expected: response.data.expected,
    actual: response.data.actual,
    complianceRate: response.data.complianceRate,
    missedCount: response.data.missedCount,
    completedDates: [],
    missedDates: [],
  };
}

// ============================================================================
// Hooks
// ============================================================================

/**
 * Hook to fetch compliance data for all schedules (or filtered subset)
 */
export function useScheduleCompliance(options: ComplianceOptions) {
  return useQuery({
    queryKey: complianceKeys.list(options),
    queryFn: () => fetchComplianceData(options),
    enabled: options.enabled !== false,
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000,   // 10 minutes
  });
}

/**
 * Hook that returns aggregated summary stats across all compliance records
 */
export function useScheduleComplianceSummary(options: ComplianceOptions): {
  summary: ComplianceSummary;
  isLoading: boolean;
  error: Error | null;
} {
  const { data = [], isLoading, error } = useScheduleCompliance(options);

  const totalExpected = data.reduce((sum: number, r: ComplianceRecord) => sum + r.expected, 0);
  const totalActual = data.reduce((sum: number, r: ComplianceRecord) => sum + r.actual, 0);

  const summary: ComplianceSummary = {
    totalSchedules: data.length,
    totalExpected,
    totalActual,
    overallComplianceRate:
      data.length === 0
        ? 100
        : totalExpected > 0
          ? Math.round((totalActual / totalExpected) * 100)
          : 100,
  };

  return { summary, isLoading, error: error as Error | null };
}

/**
 * Hook to fetch compliance data for a single schedule
 */
export function useScheduleByIdCompliance(
  scheduleId: number | undefined,
  startDate: Date,
  endDate: Date
) {
  const startStr = startDate.toISOString().split('T')[0];
  const endStr = endDate.toISOString().split('T')[0];

  return useQuery({
    queryKey: complianceKeys.single(scheduleId || 0, startStr, endStr),
    queryFn: () =>
      fetchSingleScheduleCompliance(scheduleId!, startDate, endDate),
    enabled: !!scheduleId,
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Hook that returns an export function to trigger CSV download
 * Returns an object with `exportCsv` function and `isExporting` state
 */
export function useScheduleReportExport() {
  const [isExporting, setIsExporting] = React.useState(false);
  const [exportError, setExportError] = React.useState<string | null>(null);

  const exportCsv = async (options: ExportOptions): Promise<void> => {
    setIsExporting(true);
    setExportError(null);

    try {
      const params = new URLSearchParams();
      params.set('startDate', options.startDate.toISOString().split('T')[0]);
      params.set('endDate', options.endDate.toISOString().split('T')[0]);
      if (options.scheduleId) params.set('scheduleId', String(options.scheduleId));
      if (options.school) params.set('school', options.school);

      // Get admin token from sessionStorage (same pattern as analytics-dashboard)
      const token = getAdminToken();
      const headers: HeadersInit = token
        ? { Authorization: `Bearer ${token}` }
        : {};

      const response = await fetch(
        `/api/schedules/compliance/export?${params.toString()}`,
        { headers, credentials: 'include' }
      );

      if (!response.ok) {
        throw new Error(`Export failed: HTTP ${response.status}`);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;

      const startStr = options.startDate.toISOString().split('T')[0];
      const endStr = options.endDate.toISOString().split('T')[0];
      a.download = `schedule-compliance-${startStr}-to-${endStr}.csv`;

      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Export failed';
      setExportError(message);
      throw err;
    } finally {
      setIsExporting(false);
    }
  };

  return { exportCsv, isExporting, exportError };
}

// Import React for useState in useScheduleReportExport
import React from 'react';
