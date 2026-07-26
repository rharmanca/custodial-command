import {
  BarChart3,
  Calendar,
  CalendarDays,
  ClipboardList,
  FileText,
  Info,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { cardVariants } from "@/components/ui/card";
import type { AppPage } from "@/navigation/appRoutes";

interface AnalyzeSectionProps {
  onNavigate: (page: AppPage) => void;
}

export function AnalyzeSection({ onNavigate }: AnalyzeSectionProps) {
  return (
    <section
      className={cn(
        cardVariants({ variant: "compact" }),
        "bento-analyze bg-analyze-bg border border-analyze-accent p-4"
      )}
      aria-labelledby="analyze-heading"
    >
      <div className="flex items-center gap-2 mb-4">
        <div className="w-8 h-8 rounded-full bg-analyze-accent flex items-center justify-center">
          <BarChart3 className="w-4 h-4 text-white" strokeWidth={1.5} />
        </div>
        <h2 id="analyze-heading" className="text-lg font-bold text-foreground">
          Analyze
        </h2>
        <p className="text-sm text-muted-foreground ml-auto hidden sm:block">
          View reports and insights
        </p>
      </div>

      {/* Analytics Grid */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onNavigate("Scores Dashboard")}
          className="flex min-h-[56px] flex-col items-center justify-center rounded-lg border border-analyze-accent/30 bg-white/80 p-4 text-center transition-colors hover:border-analyze-accent hover:bg-white"
        >
          <TrendingUp className="mb-1 h-6 w-6 text-analyze-accent" aria-hidden="true" />
          <span className="text-sm font-medium text-foreground">Building Scores</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate("Analytics Dashboard")}
          className="flex min-h-[56px] flex-col items-center justify-center rounded-lg border border-analyze-accent/30 bg-white/80 p-4 text-center transition-colors hover:border-analyze-accent hover:bg-white"
        >
          <BarChart3 className="mb-1 h-6 w-6 text-analyze-accent" aria-hidden="true" />
          <span className="text-sm font-medium text-foreground">Analytics</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate("Inspection Data")}
          className="flex min-h-[56px] flex-col items-center justify-center rounded-lg border border-analyze-accent/30 bg-white/80 p-4 text-center transition-colors hover:border-analyze-accent hover:bg-white"
        >
          <ClipboardList className="mb-1 h-6 w-6 text-analyze-accent" aria-hidden="true" />
          <span className="text-sm font-medium text-foreground">Data & Reports</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate("Monthly Feedback")}
          className="flex min-h-[56px] flex-col items-center justify-center rounded-lg border border-analyze-accent/30 bg-white/80 p-4 text-center transition-colors hover:border-analyze-accent hover:bg-white"
        >
          <FileText className="mb-1 h-6 w-6 text-analyze-accent" aria-hidden="true" />
          <span className="text-sm font-medium text-foreground">Monthly Feedback</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate("Schedule Reports")}
          className="flex min-h-[56px] flex-col items-center justify-center rounded-lg border border-analyze-accent/30 bg-white/80 p-4 text-center transition-colors hover:border-analyze-accent hover:bg-white"
        >
          <CalendarDays className="mb-1 h-6 w-6 text-analyze-accent" aria-hidden="true" />
          <span className="text-sm font-medium text-foreground">Schedule Reports</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate("Schedule Management")}
          className="flex min-h-[56px] flex-col items-center justify-center rounded-lg border border-analyze-accent/30 bg-white/80 p-4 text-center transition-colors hover:border-analyze-accent hover:bg-white"
        >
          <Calendar className="mb-1 h-6 w-6 text-analyze-accent" aria-hidden="true" />
          <span className="text-sm font-medium text-foreground">Manage Schedules</span>
        </button>
      </div>

      {/* Rating Criteria - Secondary */}
      <button
        type="button"
        onClick={() => onNavigate("Rating Criteria")}
        className="mt-3 flex min-h-[56px] w-full items-center gap-2 rounded-lg border border-analyze-accent/30 bg-white/80 p-3 text-left transition-colors hover:bg-white"
      >
        <Info className="h-5 w-5 shrink-0 text-analyze-accent" aria-hidden="true" />
        <span className="text-sm font-medium text-muted-foreground">Rating Criteria</span>
      </button>
    </section>
  );
}
