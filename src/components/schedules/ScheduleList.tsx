/**
 * Schedule List Component
 * Displays schedules in a responsive table/card layout with edit/delete actions
 */

import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Pencil, Trash2, Calendar, Building2, MapPin, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import type { Schedule } from '@shared/schema';
import { formatRecurrenceDays, DAYS_OF_WEEK } from '@shared/schedules';

// ============================================================================
// Types
// ============================================================================

interface ScheduleListProps {
  schedules: Schedule[];
  onEdit: (schedule: Schedule) => void;
  onDelete: (schedule: Schedule) => void;
  isLoading?: boolean;
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Format recurrence pattern for display
 */
function formatRecurrence(schedule: Schedule): string {
  if (schedule.recurrenceType === 'daily') {
    const interval = schedule.recurrenceInterval || 1;
    return interval === 1 ? 'Daily' : `Every ${interval} days`;
  }

  if (schedule.recurrenceType === 'weekly') {
    const days = schedule.recurrenceDays || [];
    if (days.length === 0) return 'Weekly';

    const dayLabels = days
      .sort((a, b) => a - b)
      .map((d) => DAYS_OF_WEEK[d]?.label)
      .filter(Boolean);

    if (dayLabels.length === 7) return 'Daily (Weekly)';
    if (dayLabels.length <= 3) {
      return `Weekly: ${dayLabels.join(', ')}`;
    }
    return `Weekly: ${dayLabels.slice(0, 2).join(', ')} +${dayLabels.length - 2} more`;
  }

  return 'Unknown';
}

/**
 * Get status badge variant
 */
function getStatusBadge(status: string): {
  variant: 'default' | 'secondary' | 'destructive' | 'outline';
  label: string;
  className?: string;
} {
  switch (status) {
    case 'active':
      return {
        variant: 'default',
        label: 'Active',
        className: 'bg-green-100 text-green-800 hover:bg-green-100',
      };
    case 'paused':
      return {
        variant: 'secondary',
        label: 'Paused',
        className: 'bg-amber-100 text-amber-800 hover:bg-amber-100',
      };
    case 'completed':
      return {
        variant: 'outline',
        label: 'Completed',
        className: 'bg-gray-100 text-gray-600 hover:bg-gray-100',
      };
    default:
      return { variant: 'outline', label: status };
  }
}

/**
 * Format date safely
 */
function formatDate(dateString: string | Date | null): string {
  if (!dateString) return 'N/A';
  try {
    const date = typeof dateString === 'string' ? parseISO(dateString) : dateString;
    return format(date, 'MMM d, yyyy');
  } catch {
    return 'Invalid date';
  }
}

// ============================================================================
// Loading Skeleton
// ============================================================================

function ScheduleListSkeleton() {
  return (
    <div className="space-y-4">
      {/* Desktop Table Skeleton */}
      <div className="hidden md:block">
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex gap-4 p-4 border rounded-lg">
              <Skeleton className="h-5 w-1/4" />
              <Skeleton className="h-5 w-1/6" />
              <Skeleton className="h-5 w-1/4" />
              <Skeleton className="h-5 w-1/6" />
              <Skeleton className="h-5 w-20" />
            </div>
          ))}
        </div>
      </div>

      {/* Mobile Card Skeleton */}
      <div className="md:hidden space-y-4">
        {Array.from({ length: 2 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="p-4 space-y-3">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
              <div className="flex gap-2 pt-2">
                <Skeleton className="h-10 w-10" />
                <Skeleton className="h-10 w-10" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// Empty State
// ============================================================================

function EmptyState() {
  return (
    <Card className="border-dashed">
      <CardContent className="p-8 text-center">
        <Calendar className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
        <h3 className="text-lg font-medium text-foreground mb-2">
          No schedules defined yet
        </h3>
        <p className="text-sm text-muted-foreground max-w-sm mx-auto">
          Create a schedule to start tracking recurring inspections for your schools.
        </p>
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Desktop Table View
// ============================================================================

function DesktopTableView({
  schedules,
  onEdit,
  onDeleteClick,
}: {
  schedules: Schedule[];
  onEdit: (schedule: Schedule) => void;
  onDeleteClick: (schedule: Schedule) => void;
}) {
  return (
    <div className="hidden md:block border rounded-lg overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-[25%] text-foreground">Name</TableHead>
            <TableHead className="w-[15%] text-foreground">School</TableHead>
            <TableHead className="w-[20%] text-foreground">Location</TableHead>
            <TableHead className="w-[20%] text-foreground">Recurrence</TableHead>
            <TableHead className="w-[10%] text-foreground">Status</TableHead>
            <TableHead className="w-[10%] text-right text-foreground">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {schedules.map((schedule) => {
            const statusBadge = getStatusBadge(schedule.status);

            return (
              <TableRow key={schedule.id} className="group">
                <TableCell className="font-medium">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                    <span className="truncate" title={schedule.name}>
                      {schedule.name}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                    {schedule.school}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                    <span className="truncate" title={schedule.locationDescription}>
                      {schedule.locationDescription}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                    <span className="text-sm text-muted-foreground">
                      {formatRecurrence(schedule)}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge
                    variant={statusBadge.variant}
                    className={cn('font-medium', statusBadge.className)}
                  >
                    {statusBadge.label}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onEdit(schedule)}
                      className="h-10 w-10 min-h-[44px] min-w-[44px]"
                      aria-label={`Edit ${schedule.name}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onDeleteClick(schedule)}
                      className="h-10 w-10 min-h-[44px] min-w-[44px] text-destructive hover:text-destructive"
                      aria-label={`Delete ${schedule.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

// ============================================================================
// Mobile Card View
// ============================================================================

function MobileCardView({
  schedules,
  onEdit,
  onDeleteClick,
}: {
  schedules: Schedule[];
  onEdit: (schedule: Schedule) => void;
  onDeleteClick: (schedule: Schedule) => void;
}) {
  return (
    <div className="md:hidden space-y-4">
      {schedules.map((schedule) => {
        const statusBadge = getStatusBadge(schedule.status);

        return (
          <Card key={schedule.id} className="overflow-hidden">
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <CardTitle className="text-base font-semibold flex-1">
                  {schedule.name}
                </CardTitle>
                <Badge
                  variant={statusBadge.variant}
                  className={cn('font-medium flex-shrink-0', statusBadge.className)}
                >
                  {statusBadge.label}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="pt-0 space-y-2">
              <div className="flex items-center gap-2 text-sm">
                <Building2 className="w-4 h-4 text-muted-foreground" />
                <span className="font-medium">{schedule.school}</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <MapPin className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground">
                  {schedule.locationDescription}
                </span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Clock className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground">
                  {formatRecurrence(schedule)}
                </span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Calendar className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground">
                  Started {formatDate(schedule.startDate)}
                </span>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 pt-3 border-t">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onEdit(schedule)}
                  className="flex-1 min-h-[44px]"
                >
                  <Pencil className="w-4 h-4 mr-2" />
                  Edit
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onDeleteClick(schedule)}
                  className="flex-1 min-h-[44px] text-destructive hover:text-destructive"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  Delete
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export function ScheduleList({ schedules, onEdit, onDelete, isLoading }: ScheduleListProps) {
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [scheduleToDelete, setScheduleToDelete] = useState<Schedule | null>(null);

  // Handle delete click - open dialog
  const handleDeleteClick = (schedule: Schedule) => {
    setScheduleToDelete(schedule);
    setDeleteDialogOpen(true);
  };

  // Confirm delete
  const handleConfirmDelete = () => {
    if (scheduleToDelete) {
      onDelete(scheduleToDelete);
      setDeleteDialogOpen(false);
      setScheduleToDelete(null);
    }
  };

  // Cancel delete
  const handleCancelDelete = () => {
    setDeleteDialogOpen(false);
    setScheduleToDelete(null);
  };

  if (isLoading) {
    return <ScheduleListSkeleton />;
  }

  if (schedules.length === 0) {
    return <EmptyState />;
  }

  return (
    <div className="space-y-4">
      {/* Desktop Table View */}
      <DesktopTableView
        schedules={schedules}
        onEdit={onEdit}
        onDeleteClick={handleDeleteClick}
      />

      {/* Mobile Card View */}
      <MobileCardView
        schedules={schedules}
        onEdit={onEdit}
        onDeleteClick={handleDeleteClick}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Schedule?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete{' '}
              <span className="font-medium">{scheduleToDelete?.name}</span>?
              This action cannot be undone and will remove all future scheduled
              inspections for this schedule.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={handleCancelDelete}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default ScheduleList;
