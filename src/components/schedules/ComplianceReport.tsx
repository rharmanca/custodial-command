/**
 * ComplianceReport Component
 * Displays schedule compliance metrics with table, stats cards, and visual indicators
 */

import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, Download, AlertCircle, ClipboardList, ArrowUpDown } from 'lucide-react';
import type { ComplianceRecord } from '@/hooks/useScheduleReports';

// ============================================================================
// Types
// ============================================================================

export interface ComplianceReportProps {
  data: ComplianceRecord[];
  isLoading?: boolean;
  onExport: () => void;
  isExporting?: boolean;
  onScheduleClick?: (scheduleId: number) => void;
}

type SortKey = 'scheduleName' | 'school' | 'complianceRate' | 'expected' | 'actual';
type SortDir = 'asc' | 'desc';

// ============================================================================
// Helper functions
// ============================================================================

function getComplianceColor(rate: number): string {
  if (rate >= 90) return 'text-green-700';
  if (rate >= 70) return 'text-amber-700';
  return 'text-red-700';
}

function getComplianceBgColor(rate: number): string {
  if (rate >= 90) return 'bg-green-500';
  if (rate >= 70) return 'bg-amber-500';
  return 'bg-red-500';
}

function getComplianceBadgeVariant(rate: number): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (rate >= 90) return 'default';
  if (rate >= 70) return 'secondary';
  return 'destructive';
}

function getComplianceBadgeLabel(rate: number): string {
  if (rate >= 90) return 'Excellent';
  if (rate >= 70) return 'Good';
  return 'Needs Attention';
}

function formatRecurrenceType(type: string): string {
  if (type === 'daily') return 'Daily';
  if (type === 'weekly') return 'Weekly';
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function formatDateLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

function getMissedDatePreview(record: ComplianceRecord): string {
  if (!record.missedDates || record.missedDates.length === 0) return 'None';
  const preview = record.missedDates.slice(0, 3).map(formatDateLabel).join(', ');
  const remaining = record.missedDates.length - 3;
  return remaining > 0 ? `${preview} +${remaining} more` : preview;
}

// ============================================================================
// Sub-components
// ============================================================================

function SummaryCards({ data }: { data: ComplianceRecord[] }) {
  const totalSchedules = data.length;
  const totalExpected = data.reduce((sum, r) => sum + r.expected, 0);
  const totalActual = data.reduce((sum, r) => sum + r.actual, 0);
  const overallRate =
    totalExpected > 0 ? Math.round((totalActual / totalExpected) * 100) : 100;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <Card>
        <CardContent className="pt-4 pb-3">
          <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">
            Total Schedules
          </p>
          <p className="text-3xl font-bold text-foreground">{totalSchedules}</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4 pb-3">
          <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">
            Expected
          </p>
          <p className="text-3xl font-bold text-foreground">{totalExpected}</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4 pb-3">
          <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">
            Completed
          </p>
          <p className="text-3xl font-bold text-foreground">{totalActual}</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4 pb-3">
          <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">
            Overall Compliance
          </p>
          <p className={`text-3xl font-bold ${getComplianceColor(overallRate)}`}>
            {overallRate}%
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function ComplianceBar({ rate }: { rate: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 bg-muted rounded-full h-2 overflow-hidden">
        <div
          className={`h-2 rounded-full transition-all ${getComplianceBgColor(rate)}`}
          style={{ width: `${Math.min(rate, 100)}%` }}
          role="progressbar"
          aria-valuenow={rate}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${rate}% compliance`}
        />
      </div>
      <span className={`text-sm font-semibold min-w-[3rem] text-right ${getComplianceColor(rate)}`}>
        {rate}%
      </span>
    </div>
  );
}

function DesktopTable({
  data,
  onScheduleClick,
  sortKey,
  sortDir,
  onSort,
}: {
  data: ComplianceRecord[];
  onScheduleClick?: (id: number) => void;
  sortKey: SortKey;
  sortDir: SortDir;
  onSort: (key: SortKey) => void;
}) {
  const SortButton = ({ label, field }: { label: string; field: SortKey }) => (
    <button
      onClick={() => onSort(field)}
      className="flex items-center gap-1 hover:text-foreground transition-colors"
      aria-label={`Sort by ${label}`}
    >
      {label}
      <ArrowUpDown className={`h-3 w-3 ${sortKey === field ? 'text-primary' : 'text-muted-foreground/50'}`} />
    </button>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-muted-foreground text-left">
            <th className="pb-3 pr-4 font-medium">
              <SortButton label="Schedule" field="scheduleName" />
            </th>
            <th className="pb-3 pr-4 font-medium">
              <SortButton label="School" field="school" />
            </th>
            <th className="pb-3 pr-4 font-medium hidden md:table-cell">Location</th>
            <th className="pb-3 pr-4 font-medium hidden lg:table-cell">Recurrence</th>
            <th className="pb-3 pr-4 font-medium text-right">
              <SortButton label="Expected" field="expected" />
            </th>
            <th className="pb-3 pr-4 font-medium text-right">
              <SortButton label="Actual" field="actual" />
            </th>
            <th className="pb-3 pr-4 font-medium min-w-[160px]">
              <SortButton label="Compliance" field="complianceRate" />
            </th>
            <th className="pb-3 pr-4 font-medium hidden xl:table-cell">Missed Dates</th>
            <th className="pb-3 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {data.map((record) => (
            <tr
              key={record.scheduleId}
              className={`border-b border-border/50 hover:bg-muted/30 transition-colors ${
                onScheduleClick ? 'cursor-pointer' : ''
              }`}
              onClick={() => onScheduleClick?.(record.scheduleId)}
            >
              <td className="py-3 pr-4 font-medium text-foreground max-w-[180px]">
                <span className="line-clamp-2">{record.scheduleName}</span>
              </td>
              <td className="py-3 pr-4 text-muted-foreground">{record.school}</td>
              <td className="py-3 pr-4 text-muted-foreground hidden md:table-cell max-w-[150px]">
                <span className="line-clamp-1">{record.locationDescription}</span>
              </td>
              <td className="py-3 pr-4 text-muted-foreground hidden lg:table-cell">
                {formatRecurrenceType(record.recurrenceType)}
              </td>
              <td className="py-3 pr-4 text-right font-mono">{record.expected}</td>
              <td className="py-3 pr-4 text-right font-mono">{record.actual}</td>
              <td className="py-3 pr-4">
                <ComplianceBar rate={record.complianceRate} />
              </td>
              <td className="py-3 pr-4 text-xs text-muted-foreground hidden xl:table-cell max-w-[220px]">
                <span className={record.missedCount > 0 ? 'text-red-700 font-medium' : ''}>
                  {getMissedDatePreview(record)}
                </span>
              </td>
              <td className="py-3">
                <Badge variant={getComplianceBadgeVariant(record.complianceRate)}>
                  {getComplianceBadgeLabel(record.complianceRate)}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MobileCards({
  data,
  onScheduleClick,
}: {
  data: ComplianceRecord[];
  onScheduleClick?: (id: number) => void;
}) {
  return (
    <div className="space-y-3">
      {data.map((record) => (
        <div
          key={record.scheduleId}
          className={`p-4 border border-border rounded-lg ${
            onScheduleClick ? 'cursor-pointer hover:bg-muted/30 active:bg-muted/50' : ''
          } transition-colors`}
          onClick={() => onScheduleClick?.(record.scheduleId)}
        >
          <div className="flex items-start justify-between gap-2 mb-2">
            <div className="flex-1 min-w-0">
              <p className="font-medium text-foreground text-sm leading-tight">
                {record.scheduleName}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">{record.school}</p>
            </div>
            <Badge
              variant={getComplianceBadgeVariant(record.complianceRate)}
              className="shrink-0"
            >
              {getComplianceBadgeLabel(record.complianceRate)}
            </Badge>
          </div>

          <div className="mb-2">
            <ComplianceBar rate={record.complianceRate} />
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-xs text-muted-foreground">Expected</p>
              <p className="text-sm font-semibold">{record.expected}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Actual</p>
              <p className="text-sm font-semibold">{record.actual}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Missed</p>
              <p className={`text-sm font-semibold ${record.missedCount > 0 ? 'text-red-600' : 'text-green-600'}`}>
                {record.missedCount}
              </p>
            </div>
          </div>
          {record.missedCount > 0 && (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              Missed: {getMissedDatePreview(record)}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 bg-muted animate-pulse rounded-lg" />
        ))}
      </div>
      <div className="h-8 bg-muted animate-pulse rounded" />
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-12 bg-muted/60 animate-pulse rounded" />
      ))}
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export function ComplianceReport({
  data,
  isLoading = false,
  onExport,
  isExporting = false,
  onScheduleClick,
}: ComplianceReportProps) {
  const [sortKey, setSortKey] = useState<SortKey>('complianceRate');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir(key === 'complianceRate' ? 'asc' : 'asc');
    }
  };

  const sortedData = [...data].sort((a, b) => {
    const aVal = a[sortKey];
    const bVal = b[sortKey];
    const cmp =
      typeof aVal === 'number' && typeof bVal === 'number'
        ? aVal - bVal
        : String(aVal).localeCompare(String(bVal));
    return sortDir === 'asc' ? cmp : -cmp;
  });

  if (isLoading) {
    return <LoadingSkeleton />;
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold text-foreground">Schedule Compliance</h2>
        </div>
        <button
          onClick={onExport}
          disabled={isExporting || data.length === 0}
          className="flex items-center gap-2 px-3 py-1.5 text-sm bg-primary text-primary-foreground rounded-md hover:bg-primary/90 disabled:opacity-50 transition-colors min-h-[44px]"
          aria-label="Export compliance data as CSV"
        >
          {isExporting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          Export CSV
        </button>
      </div>

      {/* Summary Stats */}
      {data.length > 0 && <SummaryCards data={data} />}

      {/* Empty State */}
      {data.length === 0 && (
        <div className="text-center py-12 border border-dashed border-border rounded-lg">
          <AlertCircle className="h-10 w-10 text-muted-foreground/50 mx-auto mb-3" />
          <p className="text-muted-foreground font-medium">
            No schedules in selected date range
          </p>
          <p className="text-sm text-muted-foreground mt-1">
            Create schedules and complete inspections to see compliance data here.
          </p>
        </div>
      )}

      {/* Desktop Table */}
      {data.length > 0 && (
        <>
          <div className="hidden sm:block">
            <DesktopTable
              data={sortedData}
              onScheduleClick={onScheduleClick}
              sortKey={sortKey}
              sortDir={sortDir}
              onSort={handleSort}
            />
          </div>

          {/* Mobile Cards */}
          <div className="block sm:hidden">
            <MobileCards data={sortedData} onScheduleClick={onScheduleClick} />
          </div>

          {/* Color Legend */}
          <div className="flex flex-wrap gap-4 text-xs text-muted-foreground pt-2 border-t border-border">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-green-500 inline-block" />
              Excellent (90%+)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-amber-500 inline-block" />
              Good (70–89%)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-red-500 inline-block" />
              Needs Attention (&lt;70%)
            </span>
          </div>
        </>
      )}
    </div>
  );
}

export default ComplianceReport;
