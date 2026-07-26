import { Building2, Camera, ClipboardCheck, Megaphone } from "lucide-react";
import { cn } from "@/lib/utils";
import { cardVariants } from "@/components/ui/card";
import { QuickCaptureCard } from "@/components/dashboard/QuickCaptureCard";
import { ScheduleWidget } from "@/components/dashboard/ScheduleWidget";
import type { AppPage, NavigationParams } from "@/navigation/appRoutes";

interface CaptureSectionProps {
  onNavigate: (page: AppPage, params?: NavigationParams) => void;
}

export function CaptureSection({ onNavigate }: CaptureSectionProps) {
  return (
    <section
      className={cn(
        cardVariants({ variant: "elevated" }),
        "bento-capture bg-capture-bg border-2 border-capture-accent p-4"
      )}
      aria-labelledby="capture-heading"
    >
      <div className="flex items-center gap-2 mb-4">
        <div className="w-8 h-8 rounded-full bg-capture-accent flex items-center justify-center">
          <Camera className="w-4 h-4 text-white" strokeWidth={1.5} />
        </div>
        <h2 id="capture-heading" className="text-lg font-bold text-foreground">
          Capture
        </h2>
        <p className="text-sm text-muted-foreground ml-auto hidden sm:block">
          Document issues in the field
        </p>
      </div>

      {/* Quick Capture Card - Primary Action */}
      <QuickCaptureCard
        onClick={() => onNavigate("Quick Capture")}
        className="mb-4"
      />

      {/* Today's Schedule Widget */}
      <div className="mb-4">
        <ScheduleWidget
          onNavigate={onNavigate}
          maxItems={3}
        />
      </div>

      {/* Secondary Capture Options */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-capture-accent uppercase tracking-wide px-1">
          Full Inspections
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onNavigate("Custodial Notes")}
            className="flex min-h-[56px] items-center gap-2 rounded-lg border border-capture-accent bg-white/80 p-3 text-left transition-colors hover:border-capture-accent hover:bg-white"
          >
            <Megaphone className="h-5 w-5 shrink-0 text-capture-accent" aria-hidden="true" />
            <span className="text-sm font-medium text-foreground">Report Concern</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("Custodial Inspection")}
            className="flex min-h-[56px] items-center gap-2 rounded-lg border border-capture-accent bg-white/80 p-3 text-left transition-colors hover:border-capture-accent hover:bg-white"
          >
            <ClipboardCheck className="h-5 w-5 shrink-0 text-capture-accent" aria-hidden="true" />
            <span className="text-sm font-medium text-foreground">Single Area</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("Whole Building Inspection")}
            className="flex min-h-[56px] items-center gap-2 rounded-lg border border-capture-accent bg-white/80 p-3 text-left transition-colors hover:border-capture-accent hover:bg-white sm:col-span-2"
          >
            <Building2 className="h-5 w-5 shrink-0 text-capture-accent" aria-hidden="true" />
            <span className="text-sm font-medium text-foreground">Building Inspection</span>
          </button>
        </div>
      </div>
    </section>
  );
}
