/**
 * Schedule Management Page
 * Admin interface for creating and managing recurring inspection schedules
 */

import { useState } from 'react';
import { Plus, ArrowLeft, Calendar, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useIsMobile } from '@/hooks/use-mobile';
import { ScheduleForm } from '@/components/schedules/ScheduleForm';
import { ScheduleList } from '@/components/schedules/ScheduleList';
import {
  useSchedules,
  useCreateSchedule,
  useUpdateSchedule,
  useDeleteSchedule,
  type ScheduleFormData,
} from '@/hooks/useSchedules';
import type { Schedule } from '@shared/schema';
import { Skeleton } from '@/components/ui/skeleton';

// ============================================================================
// Types
// ============================================================================

interface SchedulesPageProps {
  onBack?: () => void;
}

type ViewMode = 'list' | 'create' | 'edit';

// ============================================================================
// Loading State
// ============================================================================

function LoadingState() {
  return (
    <div className="container mx-auto px-4 md:px-6 py-6 space-y-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-10 w-32" />
      </div>
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-32" />
        </CardHeader>
        <CardContent className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================================
// Empty State
// ============================================================================

function EmptySchedulesState({ onCreate }: { onCreate: () => void }) {
  return (
    <Card className="border-dashed">
      <CardContent className="p-12 text-center">
        <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
          <Calendar className="w-8 h-8 text-primary" />
        </div>
        <h3 className="text-xl font-semibold text-foreground mb-2">
          No Schedules Yet
        </h3>
        <p className="text-muted-foreground max-w-md mx-auto mb-6">
          Create recurring inspection schedules to automatically generate inspection
          tasks on a daily or weekly basis.
        </p>
        <Button onClick={onCreate} size="lg" className="min-h-[48px]">
          <Plus className="w-5 h-5 mr-2" />
          Create Your First Schedule
        </Button>
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Stats Card
// ============================================================================

interface StatsCardProps {
  title: string;
  value: number | string;
  description?: string;
  variant?: 'default' | 'active' | 'paused';
}

function StatsCard({ title, value, description, variant = 'default' }: StatsCardProps) {
  const variantClasses = {
    default: 'bg-card',
    active: 'bg-green-50/50 border-green-200',
    paused: 'bg-amber-50/50 border-amber-200',
  };

  return (
    <Card className={variantClasses[variant]}>
      <CardHeader className="pb-2">
        <CardDescription className="text-sm font-medium">{title}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="text-section">{value}</div>
        {description && (
          <p className="text-xs text-muted-foreground mt-1">{description}</p>
        )}
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export default function SchedulesPage({ onBack }: SchedulesPageProps) {
  const { isMobile } = useIsMobile();
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [editingSchedule, setEditingSchedule] = useState<Schedule | null>(null);

  // React Query hooks
  const { data: schedules = [], isLoading, error } = useSchedules();
  const createScheduleMutation = useCreateSchedule();
  const updateScheduleMutation = useUpdateSchedule();
  const deleteScheduleMutation = useDeleteSchedule();

  // Calculate stats
  const activeSchedules = schedules.filter((s: Schedule) => s.status === 'active').length;
  const pausedSchedules = schedules.filter((s: Schedule) => s.status === 'paused').length;
  const completedSchedules = schedules.filter((s: Schedule) => s.status === 'completed').length;

  // Handle create
  const handleCreate = () => {
    setEditingSchedule(null);
    setViewMode('create');
  };

  // Handle edit
  const handleEdit = (schedule: Schedule) => {
    setEditingSchedule(schedule);
    setViewMode('edit');
  };

  // Handle cancel
  const handleCancel = () => {
    setViewMode('list');
    setEditingSchedule(null);
  };

  // Handle form submit
  const handleSubmit = async (formData: ScheduleFormData) => {
    if (viewMode === 'edit' && editingSchedule) {
      await updateScheduleMutation.mutateAsync({
        id: editingSchedule.id,
        data: formData,
      });
    } else {
      await createScheduleMutation.mutateAsync(formData);
    }
    setViewMode('list');
    setEditingSchedule(null);
  };

  // Handle delete
  const handleDelete = async (schedule: Schedule) => {
    await deleteScheduleMutation.mutateAsync(schedule.id);
  };

  if (isLoading) {
    return <LoadingState />;
  }

  if (error) {
    return (
      <div className="container mx-auto px-4 md:px-6 py-8">
        <Card className="border-destructive">
          <CardContent className="p-8 text-center">
            <h2 className="text-xl font-semibold text-destructive mb-2">
              Error Loading Schedules
            </h2>
            <p className="text-muted-foreground mb-4">
              {error.message || 'Failed to load schedules. Please try again.'}
            </p>
            <Button onClick={() => window.location.reload()} variant="outline">
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background bg-[radial-gradient(circle_at_top,hsl(var(--analyze-bg)/0.28),transparent_32%)]">
      {/* Header */}
      <header className="border-b border-analyze-accent/20 bg-card/95 sticky top-0 z-10 shadow-sm backdrop-blur">
        <div className="container mx-auto px-4 md:px-6 py-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {onBack && (
                <Button
                  variant="outline"
                  size="icon"
                  onClick={onBack}
                  className="min-h-[44px] min-w-[44px] shrink-0"
                  aria-label="Go back"
                >
                  <ArrowLeft className="w-5 h-5" />
                </Button>
              )}
              <div>
                <div className="text-xs font-bold uppercase tracking-[0.18em] text-analyze-accent">Planned inspection cadence</div>
                <h1 className="text-page-title text-foreground flex items-center gap-2">
                  <Settings className="w-6 h-6 text-analyze-accent" />
                  Schedule Management
                </h1>
                <p className="text-sm text-muted-foreground">
                  Manage recurring inspection schedules
                </p>
              </div>
            </div>

            {viewMode === 'list' && (
              <Button
                onClick={handleCreate}
                className="min-h-[44px]"
                disabled={createScheduleMutation.isPending}
              >
                <Plus className="w-4 h-4 mr-2" />
                Create Schedule
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-4 md:px-6 pt-6 pb-32 md:pb-8">
        {viewMode === 'list' ? (
          <div className="space-y-6">
            {/* Stats Overview */}
            {schedules.length > 0 && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <StatsCard
                  title="Total Schedules"
                  value={schedules.length}
                  description="All schedules"
                />
                <StatsCard
                  title="Active"
                  value={activeSchedules}
                  description="Currently running"
                  variant="active"
                />
                <StatsCard
                  title="Paused"
                  value={pausedSchedules}
                  description="Temporarily stopped"
                  variant="paused"
                />
                <StatsCard
                  title="Completed"
                  value={completedSchedules}
                  description="Finished schedules"
                />
              </div>
            )}

            {/* Schedule List */}
            {schedules.length === 0 ? (
              <EmptySchedulesState onCreate={handleCreate} />
            ) : (
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">All Schedules</CardTitle>
                  <CardDescription>
                    View and manage your recurring inspection schedules
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ScheduleList
                    schedules={schedules}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                    isLoading={
                      updateScheduleMutation.isPending ||
                      deleteScheduleMutation.isPending
                    }
                  />
                </CardContent>
              </Card>
            )}
          </div>
        ) : (
          /* Create/Edit Form */
          <div className="max-w-2xl mx-auto">
            <ScheduleForm
              schedule={editingSchedule}
              onSubmit={handleSubmit}
              onCancel={handleCancel}
              isLoading={
                createScheduleMutation.isPending ||
                updateScheduleMutation.isPending
              }
            />
          </div>
        )}
      </main>
    </div>
  );
}
