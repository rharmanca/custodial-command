import { useRef, useCallback } from 'react';
import { ratingDescriptions } from '../../../shared/custodial-criteria';

interface RatingPillsProps {
  value: number;           // Current rating (0 or -1 = not rated, 1-5 = rated)
  onChange: (rating: number) => void;
  categoryLabel: string;   // For ARIA labels (e.g., "Floors")
  disabled?: boolean;
}

/**
 * 5-stop color ramp: each rating 1-5 gets a distinct hue.
 * Selected: filled bg + white text. Unselected: colored border + text on background.
 * All 10 color pairs verified WCAG AA (4.5:1) — see scripts/check-contrast.cjs.
 */
function getPillClasses(rating: number, isSelected: boolean): string {
  const RAMP: Record<number, { filled: string; unselected: string }> = {
    1: {
      filled:     'bg-red-600    text-white border-red-600',
      unselected: 'bg-background text-red-700   border-red-600',
    },
    2: {
      filled:     'bg-orange-700 text-white border-orange-700',
      unselected: 'bg-background text-orange-700 border-orange-700',
    },
    3: {
      filled:     'bg-amber-700  text-white border-amber-700',
      unselected: 'bg-background text-amber-700  border-amber-700',
    },
    4: {
      filled:     'bg-lime-700   text-white border-lime-700',
      unselected: 'bg-background text-lime-700   border-lime-700',
    },
    5: {
      filled:     'bg-green-700  text-white border-green-700',
      unselected: 'bg-background text-green-700  border-green-700',
    },
  };
  const entry = RAMP[rating] ?? RAMP[3];
  return isSelected ? entry.filled : entry.unselected;
}

export function RatingPills({ value, onChange, categoryLabel, disabled = false }: RatingPillsProps) {
  const pillRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
      let nextIndex: number | null = null;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        nextIndex = index < 4 ? index + 1 : 4;
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        nextIndex = index > 0 ? index - 1 : 0;
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        onChange(index + 1);
        return;
      }

      if (nextIndex !== null) {
        pillRefs.current[nextIndex]?.focus();
      }
    },
    [onChange]
  );

  const focusedIndex = value >= 1 && value <= 5 ? value - 1 : 0;

  return (
    <div className="space-y-3">
      <div
        role="radiogroup"
        aria-label={`Rating for ${categoryLabel}`}
        className="flex justify-center gap-2 sm:gap-3"
      >
        {[1, 2, 3, 4, 5].map((rating) => {
          const index = rating - 1;
          const isSelected = value === rating;
          const pillClasses = getPillClasses(rating, isSelected);

          return (
            <button
              key={rating}
              ref={(el) => { pillRefs.current[index] = el; }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={`Rate ${rating} for ${categoryLabel}`}
              tabIndex={index === focusedIndex ? 0 : -1}
              disabled={disabled}
              className={`rounded-full border-2 min-w-[48px] min-h-[48px] font-semibold text-base shadow-sm transition-all duration-200 ${pillClasses} ${
                disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:opacity-90 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'
              }`}
              onClick={() => onChange(rating)}
              onKeyDown={(e) => handleKeyDown(e, index)}
            >
              {rating}
            </button>
          );
        })}
      </div>

      {/* Rating description text */}
      <div className="text-center">
        {value >= 1 && value <= 5 ? (
          <div className="space-y-1">
            <div className="text-sm font-bold text-foreground">
              {ratingDescriptions[value - 1]?.label}
            </div>
            <div className="text-xs text-muted-foreground">
              {ratingDescriptions[value - 1]?.description}
            </div>
          </div>
        ) : (
          <div className="text-sm text-muted-foreground">
            No rating selected
          </div>
        )}
      </div>
    </div>
  );
}
