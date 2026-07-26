import React from 'react';
import { cn } from '@/lib/utils';
import { Camera } from 'lucide-react';

interface QuickCaptureCardProps {
  onClick: () => void;
  className?: string;
}

/**
 * QuickCaptureCard - Prominent card for Quick Capture workflow entry
 * 
 * Design specs per Phase 12-01:
 * - Positioned in thumb zone (bottom 1/3 of mobile viewport)
 * - Large camera icon (48px) with amber/warm color theme
 * - Clear label + description for field staff
 * - Minimum 120px touch target height for gloved hands
 * - Full width on mobile for easy tapping
 * 
 * @example
 * <QuickCaptureCard 
 *   onClick={() => navigate('/quick-capture')}
 *   className="mb-4"
 * />
 */
export function QuickCaptureCard({
  onClick,
  className,
}: QuickCaptureCardProps) {
  return (
    <button
      onClick={onClick}
      className={cn(
        // Layout - full width, large field-first touch target
        'w-full min-h-[120px] sm:min-h-[132px] p-4 sm:p-5 rounded-3xl',
        // Capture section tokens — command-card emphasis for primary workflow
        'bg-gradient-to-br from-background via-capture-bg/70 to-capture-bg border-2 border-capture-accent',
        // Interactive states
        'hover:bg-capture-bg/80 hover:border-capture-accent hover:-translate-y-0.5',
        'active:scale-[0.98] active:bg-capture-bg/80',
        'transition-all duration-200',
        // Shadow for prominence (upgraded per v5.1 field-first direction)
        'shadow-xl hover:shadow-2xl',
        // Focus states for accessibility
        'focus:outline-none focus:ring-2 focus:ring-capture-accent/50 focus:ring-offset-2',
        // Cursor
        'cursor-pointer',
        // Flex layout for content
        'flex items-center gap-3 sm:gap-5',
        className
      )}
      aria-label="Quick Capture"
      type="button"
    >
      {/* Large camera icon - 48px for visibility */}
      <div
        className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-capture-accent flex items-center justify-center flex-shrink-0 shadow-lg"
        aria-hidden="true"
      >
        <Camera className="w-6 h-6 sm:w-7 sm:h-7 text-white" />
      </div>
      
      {/* Label and description */}
      <div className="flex-1 text-left">
        <h3 className="font-bold text-foreground text-xl leading-tight">
          Quick Capture
        </h3>
        <p className="text-muted-foreground text-sm mt-1">
          Capture issues while walking
        </p>
        <p className="mt-1 sm:mt-2 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.16em] text-capture-accent">
          Photo • location • sync
        </p>
      </div>
      
      {/* Arrow indicator for affordance */}
      <svg
        className="w-5 h-5 text-capture-accent flex-shrink-0"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d="M9 5l7 7-7 7"
        />
      </svg>
    </button>
  );
}

export default QuickCaptureCard;
