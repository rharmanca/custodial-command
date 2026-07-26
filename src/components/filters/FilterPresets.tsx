import React from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, AlertCircle, Calendar, School, TrendingDown, X } from 'lucide-react';
import { instanceConfig } from '@/config/instanceConfig';
import { buildFeaturedSchoolIssuePresets } from '@/utils/featuredSchoolPresets';
import type { FilterState } from './AdvancedFilters';

// Helper to ensure boolean values are never null
const ensureBoolean = (value: boolean | null | undefined): boolean => value ?? false;

// Helper to ensure all boolean fields are properly typed
const ensureFilterState = (filters: FilterState): FilterState => ({
  ...filters,
  showProblemsOnly: Boolean(filters.showProblemsOnly),
  hasCustodialNotes: Boolean(filters.hasCustodialNotes),
});

interface FilterPreset {
  id: string;
  label: string;
  description: string;
  icon: React.ReactNode;
  applyFilter: (currentFilters: FilterState) => FilterState;
  isActive: (filters: FilterState) => boolean;
}

interface FilterPresetsProps {
  filters: FilterState;
  onApplyPreset: (newFilters: FilterState) => void;
  schools: string[];
}

const FilterPresets: React.FC<FilterPresetsProps> = ({
  filters,
  onApplyPreset,
  schools,
}) => {
  const featuredSchoolPresets = buildFeaturedSchoolIssuePresets(
    instanceConfig.schools,
    instanceConfig.featuredSchools,
  );

  const featuredSchoolFilterPresets: FilterPreset[] = featuredSchoolPresets.map((preset) => ({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    icon: <School className="w-4 h-4 text-orange-600" />,
    applyFilter: (current) => ({
      ...current,
      schools: [preset.schoolValue],
      severityLevels: ['critical', 'needs-attention'],
      showProblemsOnly: true,
    }),
    isActive: (current) =>
      current.schools.length === 1 &&
      current.schools.includes(preset.schoolValue) &&
      ensureBoolean(current.showProblemsOnly),
  }));

  const presets: FilterPreset[] = [
    {
      id: 'critical-only',
      label: 'Critical Only',
      description: 'Show only critical issues (rating < 2.0)',
      icon: <AlertTriangle className="w-4 h-4 text-red-600" />,
      applyFilter: (current) => ({
        ...current,
        severityLevels: ['critical'],
        showProblemsOnly: true,
        ratingThreshold: 0,
      }),
      isActive: (current) =>
        current.severityLevels.length === 1 &&
        current.severityLevels.includes('critical') &&
        ensureBoolean(current.showProblemsOnly),
    },
    ...featuredSchoolFilterPresets,
    {
      id: 'recent-problems',
      label: 'Recent Problems',
      description: 'Problems from last 30 days',
      icon: <Calendar className="w-4 h-4 text-blue-600" />,
      applyFilter: (current) => ({
        ...current,
        dateRange: {
          from: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          to: new Date(),
        },
        severityLevels: ['critical', 'needs-attention'],
        showProblemsOnly: true,
      }),
      isActive: (current) => {
        const safe = ensureFilterState(current);
        return (
          safe.showProblemsOnly === true &&
          current.severityLevels.includes('critical') &&
          current.severityLevels.includes('needs-attention') &&
          Boolean(current.dateRange.from) &&
          Math.abs(current.dateRange.from!.getTime() - (Date.now() - 30 * 24 * 60 * 60 * 1000)) < 24 * 60 * 60 * 1000
        );
      },
    },
    {
      id: 'urgent-notes',
      label: 'Notes + Problems',
      description: 'Show problem inspections with related custodial notes',
      icon: <AlertCircle className="w-4 h-4 text-red-600" />,
      applyFilter: (current) => ({
        ...current,
        hasCustodialNotes: true,
        severityLevels: ['critical', 'needs-attention'],
        showProblemsOnly: true,
      }),
      isActive: (current) =>
        ensureBoolean(current.hasCustodialNotes) === true &&
        ensureBoolean(current.showProblemsOnly) === true &&
        current.severityLevels.includes('critical'),
    },
    {
      id: 'low-performance',
      label: 'Low Performance',
      description: 'All ratings below 3.0',
      icon: <TrendingDown className="w-4 h-4 text-orange-600" />,
      applyFilter: (current) => ({
        ...current,
        ratingThreshold: 0,
        severityLevels: ['critical', 'needs-attention'],
        showProblemsOnly: true,
      }),
      isActive: (current) =>
        current.ratingThreshold === 0 &&
        ensureBoolean(current.showProblemsOnly) &&
        current.severityLevels.includes('critical') &&
        current.severityLevels.includes('needs-attention'),
    },
    {
      id: 'this-month',
      label: 'This Month',
      description: 'All inspections from current month',
      icon: <Calendar className="w-4 h-4 text-green-600" />,
      applyFilter: (current) => ({
        ...current,
        dateRange: {
          from: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
          to: new Date(),
        },
        schools: [],
        severityLevels: [],
        showProblemsOnly: false,
      }),
      isActive: (current) => {
        const safe = ensureFilterState(current);
        return (
          Boolean(current.dateRange.from) &&
          current.dateRange.from!.getMonth() === new Date().getMonth() &&
          current.dateRange.from!.getFullYear() === new Date().getFullYear() &&
          safe.showProblemsOnly === false
        );
      },
    },
    {
      id: 'all-schools',
      label: 'Problem Areas',
      description: 'Show critical and needs-attention issues across all schools',
      icon: <School className="w-4 h-4 text-purple-600" />,
      applyFilter: (current) => ({
        ...current,
        schools,
        severityLevels: ['critical', 'needs-attention'],
        showProblemsOnly: true,
      }),
      isActive: (current) =>
        current.schools.length === schools.length &&
        ensureBoolean(current.showProblemsOnly) &&
        current.severityLevels.includes('critical') &&
        current.severityLevels.includes('needs-attention'),
    },
  ];

  const handlePresetClick = (preset: FilterPreset) => {
    const newFilters = preset.applyFilter(filters);
    onApplyPreset(newFilters);
  };

  const handleDeselectPreset = (_preset: FilterPreset) => {
    // Reset to default filters when deselecting
    onApplyPreset({
      search: '',
      dateRange: { from: null, to: null },
      schools: [],
      severityLevels: [],
      categories: [],
      inspectors: [],
      ratingThreshold: 0,
      inspectionType: 'all',
      showProblemsOnly: false,
      hasCustodialNotes: false,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h3 className="text-lg font-semibold">Quick Filters</h3>
        <Badge variant="outline" className="text-xs">
          {presets.filter((p) => p.isActive(filters)).length} active
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
        {presets.map((preset) => {
          const isActive = preset.isActive(filters);

          return (
            <div key={preset.id} className="relative min-w-0">
              <Button
                type="button"
                variant={isActive ? 'default' : 'outline'}
                className={`flex h-auto w-full min-w-0 flex-col items-start gap-2 whitespace-normal p-4 text-left ${
                  isActive
                    ? 'border-2 border-primary bg-primary text-primary-foreground shadow-lg'
                    : 'hover:bg-muted/50'
                } ${isActive ? 'outline outline-2 outline-primary' : ''}`}
                onClick={() => handlePresetClick(preset)}
              >
                <div className="flex w-full min-w-0 items-center gap-2">
                  {preset.icon}
                  <span className="min-w-0 text-sm font-medium">{preset.label}</span>
                </div>
                <p className="w-full min-w-0 break-words whitespace-normal text-left text-xs text-muted-foreground">
                  {preset.description}
                </p>
              </Button>
              {isActive && (
                <button
                  type="button"
                  onClick={() => handleDeselectPreset(preset)}
                  className="absolute right-2 top-2 rounded-full p-2 transition-colors hover:bg-primary-foreground/20"
                  aria-label={`Remove ${preset.label} filter`}
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default FilterPresets;
