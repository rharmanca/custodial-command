/**
 * Schedule Reports Page
 * Admin-only page for viewing schedule compliance metrics and exporting reports
 */

import React, { useState, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertCircle, FileBarChart, ArrowLeft, CalendarDays } from 'lucide-react';
import { ComplianceReport } from '@/components/schedules/ComplianceReport';
import { getAdminToken } from '@/utils/adminAuth';
import {
  useScheduleCompliance,
  useScheduleReportExport,
  type ComplianceRecord,
} from '@/hooks/useScheduleReports';
import type { AppPage, NavigationParams } from '@/navigation/appRoutes';

// ============================================================================
// Types
// ============================================================================

export interface ScheduleReportsPageProps {
  onNavigate: (page: AppPage, params?: NavigationParams) => void;
}

// ============================================================================
// Helpers
// ============================================================================

function formatDateInputValue(date: Date): string {
  return date.toISOString().split('T')[0];
}

function getDefaultStartDate(): Date {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d;
}

// ============================================================================
// Component
// ============================================================================

const ScheduleReportsPage: React.FC<ScheduleReportsPageProps> = ({ onNavigate }) => {
  // Filter state
  const [startDateStr, setStartDateStr] = useState<string>(
    formatDateInputValue(getDefaultStartDate())
  );
  const [endDateStr, setEndDateStr] = useState<string>(
    formatDateInputValue(new Date())
  );
  const [schoolFilter, setSchoolFilter] = useState<string>('');

  // Applied filter state (only update on "Apply Filters" click)
  const [appliedFilters, setAppliedFilters] = useState({
    startDate: getDefaultStartDate(),
    endDate: new Date(),
    school: '',
  });

  const [filterError, setFilterError] = useState<string | null>(null);

  // Auth check — same pattern as analytics-dashboard
  const token = getAdminToken();

  // Compliance data query
  const {
    data: complianceData = [],
    isLoading,
    error: queryError,
    refetch,
  } = useScheduleCompliance({
    startDate: appliedFilters.startDate,
    endDate: appliedFilters.endDate,
    school: appliedFilters.school || undefined,
    enabled: !!token,
  });

  // Export hook
  const { exportCsv, isExporting, exportError } = useScheduleReportExport();

  // Extract unique schools from compliance data for filter dropdown
  const schoolNames: string[] = complianceData.map((r: ComplianceRecord) => r.school).filter((s: string) => !!s);
  const availableSchools: string[] = Array.from(new Set(schoolNames)).sort();

  // Apply filters
  const handleApplyFilters = useCallback(() => {
    setFilterError(null);

    const start = new Date(startDateStr);
    const end = new Date(endDateStr);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      setFilterError('Please enter valid dates.');
      return;
    }

    if (start >= end) {
      setFilterError('Start date must be before end date.');
      return;
    }

    const diffDays = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays > 365) {
      setFilterError('Date range cannot exceed 365 days.');
      return;
    }

    setAppliedFilters({
      startDate: start,
      endDate: end,
      school: schoolFilter,
    });
  }, [startDateStr, endDateStr, schoolFilter]);

  const handleExport = useCallback(async () => {
    try {
      await exportCsv({
        startDate: appliedFilters.startDate,
        endDate: appliedFilters.endDate,
        school: appliedFilters.school || undefined,
      });
    } catch {
      // Error is captured in exportError from hook
    }
  }, [exportCsv, appliedFilters]);

  // Not authenticated
  if (!token) {
    return (
      <div className="min-h-screen bg-background p-4">
        <button
          onClick={() => onNavigate('Custodial')}
          className="mb-4 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors min-h-[44px]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </button>
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>Admin login required to view schedule reports.</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background bg-[radial-gradient(circle_at_top,hsl(var(--analyze-bg)/0.28),transparent_32%)]">
      {/* Sticky Header */}
      <div className="sticky top-0 z-10 bg-card/95 border-b border-analyze-accent/20 px-4 py-3 shadow-sm backdrop-blur">
        <div className="flex items-center gap-3 max-w-6xl mx-auto">
          <button
            onClick={() => onNavigate('Custodial')}
            className="text-sm text-muted-foreground hover:text-foreground transition-colors min-h-[44px] flex items-center gap-1"
            aria-label="Back to dashboard"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Back</span>
          </button>

          <div className="flex items-center gap-2 flex-1">
            <FileBarChart className="h-5 w-5 text-analyze-accent" />
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.18em] text-analyze-accent">Compliance reporting</div>
              <h1 className="text-page-title text-foreground">
                Schedule Compliance Reports
              </h1>
            </div>
          </div>

          <button
            onClick={() => onNavigate('Schedule Management')}
            className="text-sm text-muted-foreground hover:text-foreground transition-colors min-h-[44px] flex items-center gap-1"
            aria-label="Go to schedule management"
          >
            <CalendarDays className="h-4 w-4" />
            <span className="hidden sm:inline">Manage Schedules</span>
          </button>
        </div>
      </div>

      <div className="px-4 md:px-6 pt-4 pb-32 md:pb-8 max-w-6xl mx-auto space-y-4">
        {/* Error alerts */}
        {queryError && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              {queryError instanceof Error
                ? queryError.message
                : 'Failed to load compliance data'}
              <button
                onClick={() => refetch()}
                className="ml-2 underline text-sm hover:no-underline min-h-[44px]"
              >
                Retry
              </button>
            </AlertDescription>
          </Alert>
        )}

        {exportError && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>Export failed: {exportError}</AlertDescription>
          </Alert>
        )}

        {/* Filters Card */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Filters</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Start Date */}
              <div>
                <label
                  htmlFor="start-date"
                  className="block text-sm font-medium text-muted-foreground mb-1"
                >
                  Start Date
                </label>
                <input
                  id="start-date"
                  type="date"
                  value={startDateStr}
                  onChange={(e) => setStartDateStr(e.target.value)}
                  className="w-full border border-input rounded-md px-3 py-2 text-sm bg-background text-foreground min-h-[44px]"
                  aria-label="Start date for compliance report"
                />
              </div>

              {/* End Date */}
              <div>
                <label
                  htmlFor="end-date"
                  className="block text-sm font-medium text-muted-foreground mb-1"
                >
                  End Date
                </label>
                <input
                  id="end-date"
                  type="date"
                  value={endDateStr}
                  onChange={(e) => setEndDateStr(e.target.value)}
                  className="w-full border border-input rounded-md px-3 py-2 text-sm bg-background text-foreground min-h-[44px]"
                  aria-label="End date for compliance report"
                />
              </div>

              {/* School Filter */}
              <div>
                <label
                  htmlFor="school-filter"
                  className="block text-sm font-medium text-muted-foreground mb-1"
                >
                  School
                </label>
                <select
                  id="school-filter"
                  value={schoolFilter}
                  onChange={(e) => setSchoolFilter(e.target.value)}
                  className="w-full border border-input rounded-md px-3 py-2 text-sm bg-background text-foreground min-h-[44px]"
                  aria-label="Filter by school"
                >
                  <option value="">All Schools</option>
                  {availableSchools.map((school) => (
                    <option key={school} value={school}>
                      {school}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filterError && (
              <p className="text-sm text-destructive" role="alert">
                {filterError}
              </p>
            )}

            <button
              onClick={handleApplyFilters}
              className="px-4 py-2 bg-primary text-primary-foreground text-sm font-medium rounded-md hover:bg-primary/90 transition-colors min-h-[44px]"
              aria-label="Apply date range and school filters"
            >
              Apply Filters
            </button>
          </CardContent>
        </Card>

        {/* Compliance Report */}
        <ComplianceReport
          data={complianceData}
          isLoading={isLoading}
          onExport={handleExport}
          isExporting={isExporting}
          onScheduleClick={() => onNavigate('Schedule Management')}
        />
      </div>
    </div>
  );
};

export default ScheduleReportsPage;
