/**
 * Schedule Management Hooks
 * React Query hooks for schedule CRUD operations
 */

import { useQuery, useMutation } from '@tanstack/react-query';
import { queryClient } from '@/lib/queryClient';
import { apiGet, apiPost, apiPatch, apiDelete } from '@/utils/api';
import type { Schedule, InsertSchedule } from '@shared/schema';
import { useToast } from '@/hooks/use-toast';

// ============================================================================
// Types
// ============================================================================

export interface ScheduleFormData {
  name: string;
  school: string;
  locationDescription: string;
  recurrenceType: 'daily' | 'weekly';
  recurrenceDays?: number[];
  recurrenceInterval: number;
  startDate: string;
  endDate?: string | null;
  assigneeId?: number | null;
  status?: 'active' | 'paused' | 'completed';
}

export interface ScheduleFilters {
  school?: string;
  status?: 'active' | 'paused' | 'completed';
}

export interface DashboardScheduleItem {
  id: number;
  scheduleId: number;
  scheduleName: string;
  school: string;
  locationDescription: string;
  scheduledDate: string;
  status: 'pending' | 'completed' | 'skipped';
  completedAt?: string;
  inspectionId?: number;
}

export interface UpcomingScheduleItem extends DashboardScheduleItem {
  recurrenceType: 'daily' | 'weekly';
}

// ============================================================================
// Query Keys
// ============================================================================

const scheduleKeys = {
  all: ['schedules'] as const,
  lists: () => [...scheduleKeys.all, 'list'] as const,
  list: (filters: ScheduleFilters) => [...scheduleKeys.lists(), filters] as const,
  details: () => [...scheduleKeys.all, 'detail'] as const,
  detail: (id: number) => [...scheduleKeys.details(), id] as const,
  today: () => [...scheduleKeys.all, 'today'] as const,
  todayWithDate: (date: string) => [...scheduleKeys.today(), date] as const,
  upcoming: () => [...scheduleKeys.all, 'upcoming'] as const,
  upcomingWithDays: (days: number) => [...scheduleKeys.upcoming(), days] as const,
};

// ============================================================================
// Fetch Functions
// ============================================================================

async function fetchSchedules(filters: ScheduleFilters = {}): Promise<Schedule[]> {
  const params = new URLSearchParams();
  if (filters.school) params.append('school', filters.school);
  if (filters.status) params.append('status', filters.status);

  const queryString = params.toString();
  const url = `/api/schedules${queryString ? `?${queryString}` : ''}`;

  const response = await apiGet<{ data: Schedule[] }>(url);
  return response.data || [];
}

async function fetchSchedule(id: number): Promise<Schedule | null> {
  if (!id) return null;
  const response = await apiGet<{ data: Schedule }>(`/api/schedules/${id}`);
  return response.data || null;
}

async function createSchedule(data: ScheduleFormData): Promise<Schedule> {
  const response = await apiPost<{ data: Schedule; message: string }>('/api/schedules', data);
  return response.data;
}

async function updateSchedule(id: number, data: Partial<ScheduleFormData>): Promise<Schedule> {
  const response = await apiPatch<{ data: Schedule; message: string }>(`/api/schedules/${id}`, data);
  return response.data;
}

async function deleteSchedule(id: number): Promise<void> {
  await apiDelete(`/api/schedules/${id}`);
}

async function fetchTodaysSchedules(date?: string): Promise<DashboardScheduleItem[]> {
  const params = new URLSearchParams();
  if (date) params.append('date', date);

  const queryString = params.toString();
  const url = `/api/schedules/today${queryString ? `?${queryString}` : ''}`;

  const response = await apiGet<{ data: DashboardScheduleItem[] }>(url);
  return response.data || [];
}

async function fetchUpcomingSchedules(days: number = 7): Promise<UpcomingScheduleItem[]> {
  const response = await apiGet<{ data: UpcomingScheduleItem[] }>(`/api/schedules/upcoming?days=${days}`);
  return response.data || [];
}

// ============================================================================
// Hooks
// ============================================================================

/**
 * Hook to fetch all schedules with optional filters
 */
export function useSchedules(filters: ScheduleFilters = {}) {
  return useQuery({
    queryKey: scheduleKeys.list(filters),
    queryFn: () => fetchSchedules(filters),
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
  });
}

/**
 * Hook to fetch a single schedule by ID
 */
export function useSchedule(id: number | undefined) {
  return useQuery({
    queryKey: scheduleKeys.detail(id || 0),
    queryFn: () => fetchSchedule(id || 0),
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Hook to fetch today's scheduled inspections
 */
export function useTodaysSchedules(date?: string) {
  return useQuery({
    queryKey: date ? scheduleKeys.todayWithDate(date) : scheduleKeys.today(),
    queryFn: () => fetchTodaysSchedules(date),
    staleTime: 2 * 60 * 1000, // 2 minutes - more frequent updates for today's schedule
  });
}

/**
 * Hook to fetch upcoming scheduled inspections
 */
export function useUpcomingSchedules(days: number = 7) {
  return useQuery({
    queryKey: scheduleKeys.upcomingWithDays(days),
    queryFn: () => fetchUpcomingSchedules(days),
    staleTime: 5 * 60 * 1000,
  });
}

// ============================================================================
// Mutation Hooks
// ============================================================================

/**
 * Hook to create a new schedule
 */
export function useCreateSchedule() {
  const { toast } = useToast();

  return useMutation({
    mutationFn: createSchedule,
    onSuccess: () => {
      // Invalidate schedules list
      queryClient.invalidateQueries({ queryKey: scheduleKeys.lists() as unknown as string[] });

      toast({
        title: 'Schedule Created',
        description: 'The schedule has been created successfully.',
      });
    },
    onError: (error: Error) => {
      toast({
        title: 'Error',
        description: error.message || 'Failed to create schedule',
        variant: 'destructive',
      });
    },
  });
}

/**
 * Hook to update an existing schedule
 */
export function useUpdateSchedule() {
  const { toast } = useToast();

  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<ScheduleFormData> }) =>
      updateSchedule(id, data),
    onSuccess: (_data: Schedule, variables: { id: number; data: Partial<ScheduleFormData> }) => {
      // Invalidate the specific schedule and the list
      queryClient.invalidateQueries({ queryKey: scheduleKeys.detail(variables.id) as unknown as string[] });
      queryClient.invalidateQueries({ queryKey: scheduleKeys.lists() as unknown as string[] });

      toast({
        title: 'Schedule Updated',
        description: 'The schedule has been updated successfully.',
      });
    },
    onError: (error: Error) => {
      toast({
        title: 'Error',
        description: error.message || 'Failed to update schedule',
        variant: 'destructive',
      });
    },
  });
}

/**
 * Hook to delete a schedule
 */
export function useDeleteSchedule() {
  const { toast } = useToast();

  return useMutation({
    mutationFn: deleteSchedule,
    onSuccess: () => {
      // Invalidate schedules list
      queryClient.invalidateQueries({ queryKey: scheduleKeys.lists() as unknown as string[] });

      toast({
        title: 'Schedule Deleted',
        description: 'The schedule has been deleted successfully.',
      });
    },
    onError: (error: Error) => {
      toast({
        title: 'Error',
        description: error.message || 'Failed to delete schedule',
        variant: 'destructive',
      });
    },
  });
}

// ============================================================================
// Combined Hook
// ============================================================================

interface UseScheduleManagementReturn {
  // Queries
  schedules: Schedule[];
  schedulesError: Error | null;
  isLoadingSchedules: boolean;

  // Mutations
  createSchedule: ReturnType<typeof useCreateSchedule>['mutate'];
  isCreating: boolean;

  updateSchedule: ReturnType<typeof useUpdateSchedule>['mutate'];
  isUpdating: boolean;

  deleteSchedule: ReturnType<typeof useDeleteSchedule>['mutate'];
  isDeleting: boolean;
}

/**
 * Combined hook for schedule management
 * Provides all CRUD operations in a single hook
 */
export function useScheduleManagement(filters: ScheduleFilters = {}): UseScheduleManagementReturn {
  const { data: schedules = [], error: schedulesError, isLoading: isLoadingSchedules } = useSchedules(filters);
  const createMutation = useCreateSchedule();
  const updateMutation = useUpdateSchedule();
  const deleteMutation = useDeleteSchedule();

  return {
    schedules,
    schedulesError,
    isLoadingSchedules,
    createSchedule: createMutation.mutate,
    isCreating: createMutation.isPending,
    updateSchedule: updateMutation.mutate,
    isUpdating: updateMutation.isPending,
    deleteSchedule: deleteMutation.mutate,
    isDeleting: deleteMutation.isPending,
  };
}

export default useSchedules;
