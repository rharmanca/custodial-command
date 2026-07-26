import * as React from "react";
import { useState, useEffect, useCallback } from "react";
import { cn } from "@/lib/utils";
import { ChevronRight, ChevronDown, Calendar, AlertCircle } from "lucide-react";
import { clearAdminToken, getAdminToken } from "@/utils/adminAuth";
import { getSchoolDisplayLabel } from "@/config/instanceConfig";
import type { AppPage, NavigationParams } from "@/navigation/appRoutes";

interface ScheduleWidgetProps {
  onNavigate: (page: AppPage, params?: NavigationParams) => void;
  maxItems?: number;
}

interface ScheduledInspection {
  id: number;
  scheduleId: number;
  scheduleName: string;
  school: string;
  locationDescription: string;
  scheduledDate: string;
  status: "pending" | "completed" | "skipped";
}

interface ScheduleResponse {
  today: ScheduledInspection[];
  overdue: ScheduledInspection[];
  upcoming: ScheduledInspection[];
}

type ItemStatus = "overdue" | "due-today" | "upcoming";

interface ScheduleItem {
  id: number;
  scheduleId: number;
  name: string;
  school: string;
  location: string;
  status: ItemStatus;
}

// Hook to fetch today's schedule - implements 14-03 functionality inline
function useTodaysSchedule() {
  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSchedule = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      // Include admin token if available
      const token = getAdminToken();
      
      // Skip fetch if no admin token (user not logged in)
      if (!token) {
        setItems([]);
        setIsLoading(false);
        return;
      }
      
      const headers: HeadersInit = {
        Authorization: `Bearer ${token}`,
      };

      const response = await fetch("/api/schedules/today", {
        headers,
        credentials: "include",
      });

      if (response.status === 401 || response.status === 403) {
        clearAdminToken();
        setItems([]);
        return;
      }

      if (!response.ok) {
        throw new Error("Failed to fetch schedule");
      }

      const result = await response.json();
      const scheduleData: ScheduledInspection[] = result.data || [];

      // Transform items — compare scheduledDate to today for overdue detection
      const todayStr = new Date().toISOString().split("T")[0];
      const transformedItems: ScheduleItem[] = scheduleData.map((item) => {
        let itemStatus: ItemStatus;
        if (item.status === "completed") {
          itemStatus = "upcoming";
        } else if (item.scheduledDate < todayStr) {
          itemStatus = "overdue";
        } else {
          itemStatus = "due-today";
        }
        return {
          id: item.id,
          scheduleId: item.scheduleId,
          name: item.scheduleName,
          school: item.school,
          location: item.locationDescription,
          status: itemStatus,
        };
      });

      setItems(transformedItems);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load schedule";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSchedule();

    // Refresh every 5 minutes
    const interval = setInterval(fetchSchedule, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [fetchSchedule]);

  return { items, isLoading, error, refetch: fetchSchedule };
}

// Status configuration
const STATUS_CONFIG = {
  overdue: {
    bg: "bg-red-100",
    border: "border-red-200",
    text: "text-red-800",
    dot: "bg-red-600",
    label: "Overdue",
    accentBorder: "border-l-4 border-red-500",
    hoverBg: "hover:bg-red-200",
    activeBg: "active:bg-red-300",
  },
  "due-today": {
    bg: "bg-amber-50",
    border: "border-amber-200",
    text: "text-amber-800",
    dot: "bg-amber-500",
    label: "Due Today",
    accentBorder: "border-l-4 border-amber-400",
    hoverBg: "hover:bg-amber-100",
    activeBg: "active:bg-amber-200",
  },
  upcoming: {
    bg: "bg-white",
    border: "border-gray-200",
    text: "text-gray-600",
    dot: "bg-gray-400",
    label: "Upcoming",
    accentBorder: "",
    hoverBg: "hover:bg-gray-50",
    activeBg: "active:bg-gray-100",
  },
};

// Skeleton loader for schedule items
function ScheduleItemSkeleton() {
  return (
    <div className="flex items-center gap-3 p-3 rounded-lg bg-white/50 animate-pulse">
      <div className="w-2 h-2 rounded-full bg-gray-300" />
      <div className="flex-1 min-w-0 space-y-2">
        <div className="h-4 bg-gray-300 rounded w-3/4" />
        <div className="h-3 bg-gray-200 rounded w-1/2" />
      </div>
      <div className="w-4 h-4 bg-gray-300 rounded" />
    </div>
  );
}

/**
 * ScheduleWidget - Dashboard widget showing today's scheduled inspections
 *
 * Features:
 * - Visual urgency indicators (overdue=red, due-today=amber, upcoming=gray)
 * - Expandable list (default shows maxItems)
 * - Click to open Quick Capture with pre-filled location
 * - Auto-refresh every 5 minutes
 *
 * @example
 * <ScheduleWidget onNavigate={(page, params) => navigate(page, params)} maxItems={3} />
 */
export function ScheduleWidget({
  onNavigate,
  maxItems = 5,
}: ScheduleWidgetProps) {
  const { items, isLoading, error, refetch } = useTodaysSchedule();
  const [isExpanded, setIsExpanded] = useState(false);

  // Count items by status for badge
  const pendingCount = items.filter(
    (item) => item.status === "overdue" || item.status === "due-today"
  ).length;

  // Determine visible items based on expanded state
  const visibleItems = isExpanded ? items : items.slice(0, maxItems);
  const hasMore = items.length > maxItems;
  const hiddenCount = items.length - maxItems;

  // Handle item click - navigate to Quick Capture with pre-fill params
  const handleItemClick = useCallback(
    (item: ScheduleItem) => {
      onNavigate("Quick Capture", {
        school: item.school,
        location: item.location,
        scheduleId: String(item.scheduleId),
      });
    },
    [onNavigate]
  );

  // Loading state
  if (isLoading) {
    return (
      <div className="rounded-xl border border-capture-accent bg-white/80 shadow-sm overflow-hidden">
        <div className="p-3 border-b border-capture-accent/20 bg-capture-bg">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-capture-accent" />
            <h3 className="font-semibold text-foreground">Today&apos;s Schedule</h3>
          </div>
        </div>
        <div className="p-3 space-y-2" role="list" aria-label="Loading schedule">
          <ScheduleItemSkeleton />
          <ScheduleItemSkeleton />
          <ScheduleItemSkeleton />
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 shadow-sm overflow-hidden">
        <div className="p-3 border-b border-red-100">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600" />
            <h3 className="font-semibold text-red-900">Schedule Error</h3>
          </div>
        </div>
        <div className="p-4">
          <p className="text-sm text-red-700 mb-3">{error}</p>
          <button
            type="button"
            onClick={refetch}
            className="min-h-[48px] px-3 py-2 text-sm font-medium text-red-700 bg-red-100 hover:bg-red-200 rounded-lg transition-colors"
            aria-label="Retry loading schedule"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  // Empty state
  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-capture-accent bg-white/80 shadow-sm overflow-hidden">
        <div className="p-3 border-b border-capture-accent/20 bg-capture-bg">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-capture-accent" />
            <h3 className="font-semibold text-foreground">Today&apos;s Schedule</h3>
          </div>
        </div>
        <div className="p-6 text-center">
          <p className="text-sm font-medium text-foreground mb-1">
            No scheduled inspections for today
          </p>
          <p className="text-xs text-muted-foreground">You&apos;re all caught up!</p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-capture-accent bg-white/80 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="p-3 border-b border-capture-accent/20 bg-capture-bg">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-capture-accent" />
            <h3 className="font-semibold text-foreground">Today&apos;s Schedule</h3>
          </div>
          {pendingCount > 0 && (
            <span
              className={cn(
                "px-2 py-0.5 text-xs font-medium rounded-full",
                pendingCount >= 5
                  ? "bg-red-100 text-red-700"
                  : "bg-capture-bg text-capture-accent"
              )}
              aria-label={`${pendingCount} pending inspections`}
            >
              {pendingCount}
            </span>
          )}
        </div>
      </div>

      {/* Schedule Items List */}
      <ul
        role="list"
        aria-label="Scheduled inspections"
        className="divide-y divide-gray-100"
      >
        {visibleItems.map((item) => {
          const statusConfig = STATUS_CONFIG[item.status];
          const schoolDisplayLabel = getSchoolDisplayLabel(item.school);

          return (
            <li key={`${item.scheduleId}-${item.id}`}>
              <button
                type="button"
                onClick={() => handleItemClick(item)}
                className={cn(
                  "w-full flex items-center gap-3 p-3 text-left",
                  "min-h-[56px]",
                  statusConfig.bg,
                  statusConfig.accentBorder,
                  statusConfig.hoverBg,
                  statusConfig.activeBg,
                  "transition-colors duration-150",
                  "focus:outline-none focus:ring-2 focus:ring-inset focus:ring-capture-accent/50"
                )}
                aria-label={`${item.name} at ${schoolDisplayLabel} - ${item.location}. Status: ${statusConfig.label}`}
              >
                {/* Status Indicator */}
                <div
                  className={cn(
                    "w-2.5 h-2.5 rounded-full flex-shrink-0",
                    statusConfig.dot
                  )}
                  aria-hidden="true"
                />

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <p className={cn("font-medium text-sm truncate", statusConfig.text)}>
                    {item.name}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {schoolDisplayLabel} - {item.location}
                  </p>
                </div>

                {/* Arrow */}
                <ChevronRight
                  className="w-4 h-4 text-muted-foreground/60 flex-shrink-0"
                  aria-hidden="true"
                />
              </button>
            </li>
          );
        })}
      </ul>

      {/* Expand/Collapse Button */}
      {hasMore && (
        <div className="p-2 border-t border-gray-100 bg-gray-50/50">
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className={cn(
              "w-full flex items-center justify-center gap-1",
              "py-2 px-3 text-sm font-medium text-muted-foreground",
              "hover:bg-muted rounded-lg",
              "transition-colors duration-150",
              "focus:outline-none focus:ring-2 focus:ring-capture-accent/50",
              "min-h-[48px]"
            )}
            aria-expanded={isExpanded}
            aria-label={isExpanded ? "Show fewer scheduled items" : `Show ${hiddenCount} more scheduled items`}
          >
            {isExpanded ? (
              <>
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
                Show less
              </>
            ) : (
              <>
                <ChevronDown
                  className="w-4 h-4 rotate-180"
                  aria-hidden="true"
                />
                Show {hiddenCount} more
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

export default ScheduleWidget;
