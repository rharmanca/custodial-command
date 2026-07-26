/**
 * Schedule Form Component
 * Form for creating and editing recurring inspection schedules
 */

import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { format, parseISO } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { instanceConfig } from '@/config/instanceConfig';
import type { Schedule } from '@shared/schema';
import { DAYS_OF_WEEK, RECURRENCE_TYPE_OPTIONS } from '@shared/schedules';

// ============================================================================
// Constants
// ============================================================================

const SCHOOL_OPTIONS = instanceConfig.schools;

// ============================================================================
// Types & Schemas
// ============================================================================

export interface ScheduleFormData {
  name: string;
  school: string;
  locationDescription: string;
  recurrenceType: 'daily' | 'weekly';
  recurrenceDays: number[];
  recurrenceInterval: number;
  startDate: string;
  endDate: string | null;
  status: 'active' | 'paused' | 'completed';
}

interface ScheduleFormProps {
  schedule?: Schedule | null;
  onSubmit: (data: ScheduleFormData) => void;
  onCancel: () => void;
  isLoading?: boolean;
}

// Zod validation schema
const scheduleFormSchema = z.object({
  name: z.string()
    .min(1, 'Schedule name is required')
    .max(100, 'Schedule name must be 100 characters or less'),
  school: z.string().min(1, `${instanceConfig.schoolLabel} is required`),
  locationDescription: z.string().min(1, 'Location is required'),
  recurrenceType: z.enum(['daily', 'weekly']),
  recurrenceDays: z.array(z.number()).default([]),
  recurrenceInterval: z.coerce.number()
    .min(1, 'Interval must be at least 1')
    .max(52, 'Interval cannot exceed 52'),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().nullable().optional(),
  status: z.enum(['active', 'paused', 'completed']).default('active'),
}).refine(
  (data) => {
    // Weekly recurrence requires at least one day selected
    if (data.recurrenceType === 'weekly') {
      return data.recurrenceDays.length > 0;
    }
    return true;
  },
  {
    message: 'At least one day must be selected for weekly recurrence',
    path: ['recurrenceDays'],
  }
).refine(
  (data) => {
    // End date must be after start date if provided
    if (data.endDate && data.startDate) {
      return data.endDate > data.startDate;
    }
    return true;
  },
  {
    message: 'End date must be after start date',
    path: ['endDate'],
  }
);

type FormSchema = z.infer<typeof scheduleFormSchema>;

// ============================================================================
// Component
// ============================================================================

export function ScheduleForm({ schedule, onSubmit, onCancel, isLoading }: ScheduleFormProps) {
  const isEditMode = !!schedule;

  const getFormDefaults = (s?: Schedule | null): FormSchema => ({
    name: s?.name ?? '',
    school: s?.school ?? '',
    locationDescription: s?.locationDescription ?? '',
    recurrenceType: (s?.recurrenceType as 'daily' | 'weekly') ?? 'weekly',
    recurrenceDays: s?.recurrenceDays ?? [],
    recurrenceInterval: s?.recurrenceInterval ?? 1,
    startDate: s?.startDate
      ? format(new Date(s.startDate), 'yyyy-MM-dd')
      : format(new Date(), 'yyyy-MM-dd'),
    endDate: s?.endDate
      ? format(new Date(s.endDate), 'yyyy-MM-dd')
      : null,
    status: (s?.status as 'active' | 'paused' | 'completed') ?? 'active',
  });

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isDirty },
    reset,
  } = useForm<FormSchema>({
    resolver: zodResolver(scheduleFormSchema),
    defaultValues: getFormDefaults(schedule),
  });

  // Watch recurrence type for conditional fields
  const recurrenceType = watch('recurrenceType');
  const recurrenceDays = watch('recurrenceDays');
  const selectedSchool = watch('school');

  // Populate form when schedule prop changes (e.g., switching from create to edit)
  useEffect(() => {
    if (schedule) {
      reset(getFormDefaults(schedule));
    }
  }, [schedule, reset]);

  // Handle day toggle
  const toggleDay = (day: number) => {
    const currentDays = recurrenceDays || [];
    if (currentDays.includes(day)) {
      setValue('recurrenceDays', currentDays.filter((d) => d !== day), {
        shouldValidate: true,
      });
    } else {
      setValue('recurrenceDays', [...currentDays, day].sort(), {
        shouldValidate: true,
      });
    }
  };

  // Format recurrence display
  const getRecurrenceDisplay = () => {
    if (recurrenceType === 'daily') {
      const interval = watch('recurrenceInterval') || 1;
      return interval === 1 ? 'Every day' : `Every ${interval} days`;
    }

    const days = recurrenceDays || [];
    if (days.length === 0) return 'Select days below';

    const dayLabels = days
      .sort((a, b) => a - b)
      .map((d) => DAYS_OF_WEEK[d]?.label)
      .filter(Boolean);

    return dayLabels.join(', ');
  };

  const onFormSubmit = (data: FormSchema) => {
    onSubmit({
      ...data,
      endDate: data.endDate || null,
    });
  };

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="text-xl">
          {isEditMode ? 'Edit Schedule' : 'Create New Schedule'}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onFormSubmit)} className="space-y-6">
          {/* Name Field */}
          <div className="space-y-2">
            <Label htmlFor="name" className="text-sm font-medium">
              Schedule Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="name"
              {...register('name')}
              placeholder="e.g., Daily Gym Check"
              className={cn(
                'min-h-[44px]',
                errors.name && 'border-destructive focus-visible:ring-destructive'
              )}
              aria-invalid={errors.name ? 'true' : 'false'}
              aria-describedby={errors.name ? 'name-error' : undefined}
            />
            {errors.name && (
              <p id="name-error" className="text-sm text-destructive">
                {errors.name.message}
              </p>
            )}
          </div>

          {/* School and Location Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* School Select */}
            <div className="space-y-2">
              <Label htmlFor="school" className="text-sm font-medium">
                {instanceConfig.schoolLabel} <span className="text-destructive">*</span>
              </Label>
              <Select
                value={selectedSchool}
                onValueChange={(value) => setValue('school', value, { shouldValidate: true })}
              >
                <SelectTrigger
                  id="school"
                  className={cn(
                    'min-h-[44px]',
                    errors.school && 'border-destructive focus-visible:ring-destructive'
                  )}
                  aria-invalid={errors.school ? 'true' : 'false'}
                >
                  <SelectValue placeholder={`Select ${instanceConfig.schoolLabel.toLowerCase()}...`} />
                </SelectTrigger>
                <SelectContent>
                  {SCHOOL_OPTIONS.map((option) => (
                    <SelectItem
                      key={option.value}
                      value={option.value}
                      className="min-h-[44px]"
                    >
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.school && (
                <p className="text-sm text-destructive">{errors.school.message}</p>
              )}
            </div>

            {/* Location Field */}
            <div className="space-y-2">
              <Label htmlFor="locationDescription" className="text-sm font-medium">
                Location <span className="text-destructive">*</span>
              </Label>
              <Input
                id="locationDescription"
                {...register('locationDescription')}
                placeholder="e.g., Gym, Library, etc."
                className={cn(
                  'min-h-[44px]',
                  errors.locationDescription && 'border-destructive focus-visible:ring-destructive'
                )}
                aria-invalid={errors.locationDescription ? 'true' : 'false'}
              />
              {errors.locationDescription && (
                <p className="text-sm text-destructive">
                  {errors.locationDescription.message}
                </p>
              )}
            </div>
          </div>

          {/* Recurrence Type */}
          <div className="space-y-2">
            <Label htmlFor="recurrenceType" className="text-sm font-medium">
              Recurrence Pattern <span className="text-destructive">*</span>
            </Label>
            <Select
              value={recurrenceType}
              onValueChange={(value: 'daily' | 'weekly') =>
                setValue('recurrenceType', value, { shouldValidate: true })
              }
            >
              <SelectTrigger id="recurrenceType" className="min-h-[44px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RECURRENCE_TYPE_OPTIONS.map((option) => (
                  <SelectItem
                    key={option.value}
                    value={option.value}
                    className="min-h-[44px]"
                  >
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Weekly Day Selection */}
            {recurrenceType === 'weekly' && (
              <div className="mt-3 p-4 border rounded-lg bg-muted/30">
                <Label className="text-sm font-medium mb-3 block">
                  Select Days <span className="text-destructive">*</span>
                </Label>
                <div className="flex flex-wrap gap-2">
                  {DAYS_OF_WEEK.map((day) => {
                    const isSelected = recurrenceDays?.includes(day.value);
                    return (
                      <button
                        key={day.value}
                        type="button"
                        onClick={() => toggleDay(day.value)}
                        className={cn(
                          'px-3 py-2 text-sm rounded-md border-2 min-h-[44px] min-w-[48px]',
                          'transition-all duration-200 touch-manipulation',
                          'focus:outline-none focus:ring-2 focus:ring-primary/50',
                          isSelected
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background border-muted-foreground/20 hover:border-primary/50'
                        )}
                        aria-pressed={isSelected}
                        aria-label={`Toggle ${day.label}`}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
                {errors.recurrenceDays && (
                  <p className="text-sm text-destructive mt-2">
                    {errors.recurrenceDays.message}
                  </p>
                )}
                <p className="text-sm text-muted-foreground mt-2">
                  {getRecurrenceDisplay()}
                </p>
              </div>
            )}

            {/* Daily interval display */}
            {recurrenceType === 'daily' && (
              <p className="text-sm text-muted-foreground mt-2">
                {getRecurrenceDisplay()}
              </p>
            )}
          </div>

          {/* Interval Field */}
          <div className="space-y-2">
            <Label htmlFor="recurrenceInterval" className="text-sm font-medium">
              Repeat Every
            </Label>
            <Input
              id="recurrenceInterval"
              type="number"
              min={1}
              max={52}
              {...register('recurrenceInterval')}
              className="min-h-[44px] w-32"
            />
            <p className="text-sm text-muted-foreground">
              {recurrenceType === 'daily' ? 'days' : 'weeks'} between occurrences
            </p>
            {errors.recurrenceInterval && (
              <p className="text-sm text-destructive">
                {errors.recurrenceInterval.message}
              </p>
            )}
          </div>

          {/* Date Range */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Start Date */}
            <div className="space-y-2">
              <Label htmlFor="startDate" className="text-sm font-medium">
                Start Date <span className="text-destructive">*</span>
              </Label>
              <Input
                id="startDate"
                type="date"
                {...register('startDate')}
                className={cn(
                  'min-h-[44px]',
                  errors.startDate && 'border-destructive focus-visible:ring-destructive'
                )}
                aria-invalid={errors.startDate ? 'true' : 'false'}
              />
              {errors.startDate && (
                <p className="text-sm text-destructive">{errors.startDate.message}</p>
              )}
            </div>

            {/* End Date */}
            <div className="space-y-2">
              <Label htmlFor="endDate" className="text-sm font-medium">
                End Date <span className="text-muted-foreground">(Optional)</span>
              </Label>
              <Input
                id="endDate"
                type="date"
                {...register('endDate')}
                className={cn(
                  'min-h-[44px]',
                  errors.endDate && 'border-destructive focus-visible:ring-destructive'
                )}
                aria-invalid={errors.endDate ? 'true' : 'false'}
              />
              {errors.endDate && (
                <p className="text-sm text-destructive">{errors.endDate.message}</p>
              )}
            </div>
          </div>

          {/* Status Field (Edit Mode Only) */}
          {isEditMode && (
            <div className="space-y-2">
              <Label htmlFor="status" className="text-sm font-medium">
                Status
              </Label>
              <Select
                value={watch('status')}
                onValueChange={(value: 'active' | 'paused' | 'completed') =>
                  setValue('status', value)
                }
              >
                <SelectTrigger id="status" className="min-h-[44px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active" className="min-h-[44px]">
                    Active
                  </SelectItem>
                  <SelectItem value="paused" className="min-h-[44px]">
                    Paused
                  </SelectItem>
                  <SelectItem value="completed" className="min-h-[44px]">
                    Completed
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t">
            <Button
              type="submit"
              disabled={isLoading || !isDirty}
              className="min-h-[44px] flex-1"
            >
              {isLoading
                ? isEditMode
                  ? 'Updating...'
                  : 'Creating...'
                : isEditMode
                ? 'Update Schedule'
                : 'Create Schedule'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              disabled={isLoading}
              className="min-h-[44px] flex-1"
            >
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export default ScheduleForm;
