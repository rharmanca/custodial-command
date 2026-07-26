// Quick Capture Page - Simplified "Snap + Where" layout
// Native camera input bypasses WebRTC/getUserMedia permission issues on Android

import { useState, useCallback, useEffect, useRef } from 'react';
import { useToast } from '@/hooks/use-toast';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { NetworkIndicator } from '@/components/ui/network-indicator';
import { PENDING_COUNT_UPDATED_EVENT } from '@/hooks/usePendingCount';
import { getCsrfToken, refreshCsrfTokenIfNeeded } from '@/utils/csrf';
import { prepareQuickCaptureImage } from '@/utils/quickCaptureImages';
import { PhotoPreviewStrip } from '@/components/capture/PhotoPreviewStrip';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ArrowLeft,
  Save,
  Camera,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Building2,
  MapPin,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { instanceConfig } from '@/config/instanceConfig';

interface QuickCapturePageProps {
  onBack?: () => void;
}

interface QuickCaptureQuery {
  school?: string;
  location?: string;
  scheduleId?: number;
}

export function parseQuickCaptureQuery(search: string): QuickCaptureQuery {
  const params = new URLSearchParams(search);
  const rawScheduleId = params.get('scheduleId')?.trim() ?? '';
  const parsedScheduleId = /^\d+$/.test(rawScheduleId) ? Number(rawScheduleId) : undefined;

  return {
    school: params.get('school')?.trim() || undefined,
    location: params.get('location')?.trim() || undefined,
    scheduleId:
      parsedScheduleId !== undefined &&
      Number.isSafeInteger(parsedScheduleId) &&
      parsedScheduleId > 0
        ? parsedScheduleId
        : undefined,
  };
}

const SCHOOL_OPTIONS = instanceConfig.schools;

const LOCATION_PRESETS = [
  'Hallway',
  'Restroom',
  'Classroom',
  'Cafeteria',
  'Gym',
  'Office',
  'Stairwell',
  'Exterior',
  'Storage',
  'Utility',
];

export default function QuickCapturePage({ onBack }: QuickCapturePageProps) {
  const { toast } = useToast();
  const { isOnline } = useNetworkStatus();

  const [queryParams, setQueryParams] = useState<QuickCaptureQuery>(() => {
    if (typeof window === 'undefined') return {};
    return parseQuickCaptureQuery(window.location.search);
  });

  // Form state
  const [school, setSchool] = useState<string>(() => queryParams.school ?? '');
  const [inspectorName, setInspectorName] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem('inspectorName') ?? '';
  });
  const [captureLocation, setCaptureLocation] = useState<string>(() => queryParams.location ?? '');
  const [scheduleId, setScheduleId] = useState<number | undefined>(() => queryParams.scheduleId);
  const [capturedImages, setCapturedImages] = useState<string[]>([]);

  const inspectorNameRef = useRef<HTMLInputElement>(null);
  const schoolTriggerRef = useRef<HTMLButtonElement>(null);
  const captureLocationRef = useRef<HTMLButtonElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isProcessingPhotos, setIsProcessingPhotos] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoErrors, setPhotoErrors] = useState<string[]>([]);

  // Auto-populate school from localStorage on mount when the URL did not provide one.
  useEffect(() => {
    if (queryParams.school) return;
    const lastSchool = localStorage.getItem('lastSchool');
    if (lastSchool) setSchool(lastSchool);
  }, [queryParams.school]);

  // Persist school selection
  const handleSchoolChange = useCallback((value: string) => {
    setSchool(value);
    localStorage.setItem('lastSchool', value);
  }, []);

  const handleInspectorNameBlur = useCallback(() => {
    const trimmedName = inspectorName.trim();
    setInspectorName(trimmedName);
    localStorage.setItem('inspectorName', trimmedName);
  }, [inspectorName]);

  // Native file input → validated, compressed data URLs
  const handleFileCapture = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;

    // Reset input so the same file can be re-selected after removal or an error.
    e.target.value = '';
    setError(null);
    setPhotoErrors([]);

    setIsProcessingPhotos(true);
    // Keep the polite status visible for at least one paint so assistive
    // technology and deterministic browser checks can observe the transition.
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });

    try {
      const results = await Promise.allSettled(files.map((file) => prepareQuickCaptureImage(file)));
      const acceptedImages: string[] = [];
      const errors: string[] = [];

      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          acceptedImages.push(result.value);
          return;
        }

        const fileName = files[index].name;
        const message = result.reason instanceof Error ? result.reason.message : 'Unable to process this photo';
        errors.push(message.startsWith(fileName) ? message : `${fileName}: ${message}`);
      });

      if (acceptedImages.length > 0) {
        setCapturedImages((previousImages) => [...previousImages, ...acceptedImages]);
      }
      setPhotoErrors(errors);
    } finally {
      setIsProcessingPhotos(false);
    }

    if ('vibrate' in navigator) {
      navigator.vibrate(50);
    }
  }, []);

  const handleRemovePhoto = useCallback((index: number) => {
    if (isProcessingPhotos) return;
    setCapturedImages((prev) => prev.filter((_, i) => i !== index));
  }, [isProcessingPhotos]);

  const handleClearPhotos = useCallback(() => {
    if (isProcessingPhotos) return;
    setCapturedImages([]);
    setPhotoErrors([]);
  }, [isProcessingPhotos]);

  const resetForm = useCallback(() => {
    setCaptureLocation('');
    setCapturedImages([]);
    setError(null);
    setPhotoErrors([]);
    setShowSuccess(false);
  }, []);

  const getValidationError = (): string | null => {
    if (!inspectorName.trim()) return 'Inspector name is required';
    if (!school) return 'Please select a school';
    if (!captureLocation) return 'Please select a location';
    if (capturedImages.length === 0) return 'Please capture at least one photo';
    return null;
  };

  const focusFirstInvalidField = () => {
    if (!inspectorName.trim()) {
      inspectorNameRef.current?.focus();
    } else if (!school) {
      schoolTriggerRef.current?.focus();
    } else if (!captureLocation) {
      captureLocationRef.current?.focus();
    } else if (capturedImages.length === 0) {
      photoInputRef.current?.focus();
    }
  };

  const handleSubmit = async () => {
    setError(null);

    const validationError = getValidationError();
    if (validationError) {
      setError(validationError);
      focusFirstInvalidField();
      toast({
        variant: 'destructive',
        title: 'Validation Error',
        description: validationError,
        duration: 4000,
      });
      return;
    }

    if (!isOnline) {
      const offlineMessage = 'You are offline. This draft is not saved. Keep this draft open; reconnect before submitting.';
      setError(offlineMessage);
      toast({
        variant: 'destructive',
        title: 'Offline — not saved',
        description: offlineMessage,
        duration: 6000,
      });
      return;
    }

    setIsSubmitting(true);

    try {
      await refreshCsrfTokenIfNeeded();
      const csrfToken = getCsrfToken();
      const normalizedInspectorName = inspectorName.trim();

      const requestBody = {
        school,
        captureLocation,
        inspectorName: normalizedInspectorName,
        ...(scheduleId !== undefined ? { scheduleId } : {}),
        images: capturedImages,
      };

      const response = await fetch('/api/inspections/quick-capture', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
        },
        credentials: 'include',
        body: JSON.stringify(requestBody),
      });

      if (response.ok) {
        setInspectorName(normalizedInspectorName);
        localStorage.setItem('inspectorName', normalizedInspectorName);
        setQueryParams({});
        setScheduleId(undefined);
        window.history.replaceState(window.history.state, '', '/quick-capture');
        setShowSuccess(true);
        toast({
          title: '✅ Quick Capture Saved!',
          description: `${capturedImages.length} photo${capturedImages.length !== 1 ? 's' : ''} saved for ${school}. Ready for review from the dashboard.`,
          duration: 5000,
        });
        window.dispatchEvent(new Event(PENDING_COUNT_UPDATED_EVENT));
        setTimeout(() => resetForm(), 2000);
      } else {
        const errorData = await response.json().catch(() => ({ message: 'Unknown error' }));
        throw new Error(errorData.message || 'Failed to save quick capture');
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to save';
      setError(errorMessage);
      toast({
        variant: 'destructive',
        title: 'Save Failed',
        description: errorMessage,
        duration: 5000,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ---------- Success screen ----------
  if (showSuccess) {
    return (
      <div className="min-h-screen bg-background p-4 flex flex-col items-center justify-center">
        <div className="text-center space-y-6 rounded-3xl border-2 border-success/30 bg-card p-6 shadow-xl">
          <div className="w-24 h-24 bg-success/15 rounded-3xl flex items-center justify-center mx-auto border border-success/25">
            <CheckCircle2 className="w-12 h-12 text-green-600" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-foreground">Capture Saved!</h2>
            <p className="text-muted-foreground max-w-xs mx-auto">
              {capturedImages.length} photo{capturedImages.length !== 1 ? 's' : ''} saved for {school}
            </p>
            <p className="text-sm text-muted-foreground">Ready for review from the dashboard.</p>
          </div>
          <div className="flex flex-col gap-3">
            <Button onClick={resetForm} className="min-h-[56px] text-lg" size="lg">
              <Camera className="w-5 h-5 mr-2" />
              Capture Another
            </Button>
            <Button variant="outline" onClick={onBack} className="min-h-[48px]">
              <ArrowLeft className="w-5 h-5 mr-2" />
              Back to Dashboard
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Main capture layout ----------
  const isFormValid = capturedImages.length > 0 && !!school && !!captureLocation && !!inspectorName.trim();
  const canSave = isFormValid && isOnline;
  const scheduledLocation = queryParams.location && !LOCATION_PRESETS.includes(queryParams.location)
    ? queryParams.location
    : undefined;
  const locationOptions = scheduledLocation
    ? [scheduledLocation, ...LOCATION_PRESETS]
    : LOCATION_PRESETS;

  return (
    <div className="min-h-screen bg-background bg-[radial-gradient(circle_at_top,hsl(var(--capture-bg)/0.45),transparent_32%)]">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b-2 border-capture-accent/25 bg-card/95 shadow-lg backdrop-blur">
        <div className="flex items-center justify-between max-w-2xl mx-auto px-4 py-3">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={onBack}
              className="min-h-[48px] min-w-[48px] -ml-2"
              aria-label="Go back"
            >
              <ArrowLeft className="w-6 h-6" />
            </Button>
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.18em] text-capture-accent">Field capture</div>
              <h1 className="text-page-title text-foreground">Quick Capture</h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <NetworkIndicator variant="compact" />
            {capturedImages.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleClearPhotos}
                disabled={isProcessingPhotos || isSubmitting}
                className="text-destructive min-h-[48px]"
              >
                Clear All
              </Button>
            )}
          </div>
        </div>

        {!isOnline && (
          <div role="alert" aria-live="assertive" className="bg-amber-50 border-t border-amber-200 px-4 py-2">
            <p className="text-sm text-amber-800 font-medium text-center">
              You are offline. This draft is not saved. Keep this draft open; reconnect before submitting.
            </p>
          </div>
        )}
      </header>

      {/* Main content */}
      <main className="px-4 md:px-6 pt-4 md:pt-6 pb-36 max-w-2xl mx-auto space-y-6">
        {/* Error banner */}
        {error && (
          <div
            id="quick-capture-error"
            role="alert"
            aria-live="assertive"
            className="bg-destructive/10 border border-destructive/30 rounded-2xl p-4 flex items-start gap-3 shadow-sm"
          >
            <AlertCircle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
            <p className="text-sm text-destructive">{error}</p>
          </div>
        )}

        {/* 1. Native camera button */}
        <section className="space-y-3 rounded-3xl border-2 border-capture-accent/35 bg-card/95 p-4 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Camera className="w-5 h-5 text-capture-accent" />
              <Label className="text-base font-medium">
                Photos <span className="text-destructive">*</span>
              </Label>
            </div>
            <span className="text-sm font-medium text-muted-foreground">
              {capturedImages.length} {capturedImages.length === 1 ? 'photo' : 'photos'} selected
            </span>
          </div>
          {isProcessingPhotos && (
            <div role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Processing photos...
            </div>
          )}
          {photoErrors.length > 0 && (
            <div role="alert" aria-label="Photo errors" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              <ul className="list-disc space-y-1 pl-5">
                {photoErrors.map((photoError) => (
                  <li key={photoError}>{photoError}</li>
                ))}
              </ul>
            </div>
          )}
          <label
            className={cn(
              'flex flex-col items-center justify-center gap-2 cursor-pointer',
              'w-full min-h-[156px] rounded-3xl border-2 border-dashed',
              'border-capture-accent/55 bg-capture-bg/30 hover:bg-capture-bg/45',
              'text-capture-accent transition-all duration-200 shadow-inner',
              (isSubmitting || isProcessingPhotos) && 'opacity-50 pointer-events-none',
            )}
          >
            <Camera className="w-10 h-10" />
            <span className="text-base font-medium">Take Photo</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="sr-only"
              ref={photoInputRef}
              onChange={handleFileCapture}
              multiple
              disabled={isSubmitting || isProcessingPhotos}
            />
          </label>
        </section>

        {/* 2. Photo preview strip */}
        {capturedImages.length > 0 && (
          <section>
            <PhotoPreviewStrip
              photos={capturedImages}
              onRemove={handleRemovePhoto}
              disabled={isProcessingPhotos}
            />
          </section>
        )}

        {/* 3. Inspector identity */}
        <section className="space-y-2 rounded-2xl border border-border/60 bg-card/95 p-4 shadow-sm">
          <Label htmlFor="inspector-name" className="text-base font-medium">
            Inspector Name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="inspector-name"
            ref={inspectorNameRef}
            value={inspectorName}
            onChange={(event) => setInspectorName(event.target.value)}
            onBlur={handleInspectorNameBlur}
            required
            autoComplete="name"
            aria-invalid={Boolean(error && !inspectorName.trim())}
            aria-describedby={error && !inspectorName.trim() ? 'quick-capture-error' : undefined}
            placeholder="Enter your name"
            className="min-h-[56px] text-base"
          />
        </section>

        {/* 4. School dropdown */}
        <section className="space-y-2 rounded-2xl border border-border/60 bg-card/95 p-4 shadow-sm">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-capture-accent" />
            <Label className="text-base font-medium">
              {instanceConfig.schoolLabel} <span className="text-destructive">*</span>
            </Label>
          </div>
          <Select value={school} onValueChange={handleSchoolChange}>
            <SelectTrigger
              ref={schoolTriggerRef}
              className="min-h-[56px] text-base bg-background"
              aria-label={`Select ${instanceConfig.schoolLabel.toLowerCase()}`}
              aria-invalid={Boolean(error && !school)}
              aria-describedby={error && !school ? 'quick-capture-error' : undefined}
            >
              <SelectValue placeholder={`Select ${instanceConfig.schoolLabel.toLowerCase()}...`} />
            </SelectTrigger>
            <SelectContent>
              {SCHOOL_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value} className="min-h-[48px]">
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </section>

        {/* 5. Location preset grid (no free-text) */}
        <section className="space-y-2 rounded-2xl border border-border/60 bg-card/95 p-4 shadow-sm">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-capture-accent" />
            <Label className="text-base font-medium">
              Location <span className="text-destructive">*</span>
            </Label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {locationOptions.map((preset, index) => {
              const isScheduledLocation = preset === scheduledLocation;

              return (
              <button
                key={preset}
                ref={index === 0 ? captureLocationRef : undefined}
                type="button"
                onClick={() => setCaptureLocation(captureLocation === preset ? '' : preset)}
                aria-pressed={captureLocation === preset}
                aria-label={isScheduledLocation ? `Scheduled location: ${preset}` : preset}
                className={cn(
                  'px-3 py-3 text-sm rounded-2xl border-2 font-semibold',
                  'min-h-[48px] transition-all duration-200 touch-manipulation',
                  captureLocation === preset
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background border-muted-foreground/20 text-foreground hover:border-primary/50',
                )}
              >
                {isScheduledLocation ? `Scheduled location: ${preset}` : preset}
              </button>
              );
            })}
          </div>
        </section>
      </main>

      {/* 5. Fixed save button */}
      <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-0 right-0 z-40 bg-card/95 border-t-2 border-capture-accent/25 p-4 shadow-2xl backdrop-blur md:bottom-0">
        <div className="max-w-2xl mx-auto">
          <Button
            onClick={handleSubmit}
            disabled={isSubmitting || isProcessingPhotos || !canSave}
            className={cn(
              'w-full min-h-[64px] text-lg font-semibold',
              'shadow-lg hover:shadow-xl transition-all duration-200',
              'disabled:opacity-50 disabled:cursor-not-allowed',
            )}
            size="lg"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-6 h-6 mr-2 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="w-6 h-6 mr-2" />
                Save Quick Capture
              </>
            )}
          </Button>
          <p className="text-center text-xs text-muted-foreground mt-2">
            {isOnline
              ? 'Photos will be saved with pending_review status'
              : 'Offline: photos are not saved. Reconnect before submitting.'}
          </p>
        </div>
      </div>
    </div>
  );
}
