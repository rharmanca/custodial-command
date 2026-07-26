import * as React from "react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { cardVariants } from "@/components/ui/card";
import { PendingBadge } from "./PendingBadge";
import { usePendingInspections } from "@/hooks/usePendingInspections";
import { FileCheck, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { buildAppPath, type AppPage, type NavigationParams } from "@/navigation/appRoutes";
import { getAdminToken } from "@/utils/adminAuth";
import { getSchoolDisplayLabel } from "@/config/instanceConfig";

interface ReviewSectionProps {
  className?: string;
  onNavigate?: (page: AppPage, params?: NavigationParams) => void;
}

/**
 * ReviewSection - Dashboard section for the Review workflow
 * 
 * Features:
 * - Header with "Review Inspections" title and PendingBadge
 * - Quick action to review all pending inspections
 * - Preview of recent pending inspections with thumbnails
 * - Teal/cool color theme for visual distinction from Capture
 * - Integration with usePendingInspections hook for real-time data
 */
export function ReviewSection({ className, onNavigate }: ReviewSectionProps) {
  const [, navigate] = useLocation();
  const adminToken = getAdminToken();
  const { inspections, isLoading, error, pagination, refetch } = usePendingInspections({
    limit: 3,
    adminToken,
  });

  const pendingCount = pagination?.totalCount ?? 0;

  const handleReviewAll = () => {
    if (onNavigate) {
      onNavigate("Photo Review");
    } else {
      navigate(buildAppPath("Photo Review"));
    }
  };

  const handleReviewInspection = (id: number) => {
    if (onNavigate) {
      onNavigate("Photo Review", { id });
    } else {
      navigate(buildAppPath("Photo Review", { id }));
    }
  };

  // Loading state
  if (isLoading) {
    return (
      <div
        className={cn(
          cardVariants({ variant: "compact" }),
          "bg-review-bg/95 border-2 border-review-accent p-4 shadow-lg",
          className
        )}
      >
        <div className="flex items-center justify-between mb-4">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-6 w-8 rounded-full" />
        </div>
        <Skeleton className="h-4 w-full mb-4" />
        <Skeleton className="h-10 w-32" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        cardVariants({ variant: "compact" }),
        "bg-review-bg/95 border-2 border-review-accent p-4 shadow-lg",
        className
      )}
    >
      {/* Header with title and badge */}
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-review-accent flex items-center justify-center flex-shrink-0 shadow-lg">
            <FileCheck className="w-5 h-5 text-white" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-foreground">
              Review Inspections
            </h2>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-review-accent">
              Queue and follow-up
            </p>
          </div>
        </div>
        {error ? (
          <span
            className="inline-flex min-h-6 items-center rounded-full border border-review-accent/30 bg-background/75 px-2 text-xs font-semibold text-muted-foreground"
            role="status"
            aria-label="Pending count unavailable"
          >
            Unavailable
          </span>
        ) : (
          <PendingBadge count={pendingCount} />
        )}
      </div>

      {/* Description */}
      <p className="text-muted-foreground text-sm mb-4">
        Complete detailed assessments from captured photos
      </p>

      {/* Quick action */}
      {error ? (
        <div
          className="mb-4 rounded-2xl border border-review-accent/30 bg-background/75 p-4 shadow-sm"
          role="alert"
        >
          <p className="font-medium text-foreground">Pending inspections are temporarily unavailable.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            We couldn&apos;t load the review queue. Your pending work was not changed.
          </p>
          <Button
            type="button"
            onClick={() => void refetch()}
            variant="outline"
            className="mt-3 min-h-[48px] border-review-accent bg-background/85 hover:border-review-accent hover:bg-background"
          >
            Retry loading pending inspections
          </Button>
        </div>
      ) : pendingCount > 0 ? (
        <div className="mb-4">
          <Button
            type="button"
            onClick={handleReviewAll}
            variant="outline"
            className={cn(
              "w-full sm:w-auto",
              "min-h-[56px]",      // DASH-03: 56px touch target for field/gloved use
              "border-review-accent bg-background/85 hover:bg-background hover:border-review-accent",
              "text-foreground font-medium",
              "group transition-all duration-200"
            )}
          >
            <span>Review All Pending</span>
            <ChevronRight className="w-4 h-4 ml-1 group-hover:translate-x-0.5 transition-transform" />
          </Button>
          <p className="text-muted-foreground text-xs mt-2">
            {pendingCount} inspection{pendingCount !== 1 ? "s" : ""} waiting
          </p>
        </div>
      ) : (
        <div className="mb-4 p-4 bg-background/75 rounded-2xl border border-review-accent/30 shadow-sm">
          <p className="text-muted-foreground text-sm">
            No inspections pending review. Great job!
          </p>
        </div>
      )}

      {/* Recent pending inspections preview */}
      {!error && inspections.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-review-accent uppercase tracking-wide">
            Recent
          </h3>
          <div className="space-y-2">
            {inspections.slice(0, 3).map((inspection) => (
              <button
                key={inspection.id}
                type="button"
                onClick={() => handleReviewInspection(inspection.id)}
                className={cn(
                  "w-full flex items-center gap-3 p-3 rounded-lg",
                  "min-h-[56px]", // DASH-03: 56px touch target for field/gloved use
                  "bg-background/75 hover:bg-background border border-transparent hover:border-review-accent/40 shadow-sm",
                  "transition-all duration-200 text-left",
                  "focus:outline-none focus:ring-2 focus:ring-review-accent/30"
                )}
              >
                {/* Thumbnail */}
                {inspection.thumbnailUrl ? (
                  <img
                    src={inspection.thumbnailUrl}
                    alt=""
                    className="w-12 h-12 rounded object-cover flex-shrink-0"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-12 h-12 rounded bg-review-bg flex items-center justify-center flex-shrink-0">
                    <FileCheck className="w-5 h-5 text-review-accent" />
                  </div>
                )}

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-foreground text-sm truncate">
                    {inspection.locationDescription || "Unknown Location"}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {getSchoolDisplayLabel(inspection.school)}
                    {inspection.photoCount !== undefined &&
                      inspection.photoCount > 0 && (
                        <span className="ml-2">
                          {inspection.photoCount} photo
                          {inspection.photoCount !== 1 ? "s" : ""}
                        </span>
                      )}
                  </p>
                </div>

                {/* Arrow */}
                <ChevronRight className="w-4 h-4 text-review-accent flex-shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}


    </div>
  );
}

export default ReviewSection;
