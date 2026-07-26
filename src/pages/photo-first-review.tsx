import { useState, useEffect, useMemo, useCallback } from 'react';
import { useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, AlertCircle, Eye } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { usePendingInspections } from '@/hooks/usePendingInspections';
import { thumbnailUrlFor } from '@/utils/imageUrls';
import { PendingInspectionList } from '@/components/review/PendingInspectionList';
import { PhotoReviewPane } from '@/components/review/PhotoReviewPane';
import { InspectionCompletionForm } from '@/components/review/InspectionCompletionForm';
import { AdminLoginPanel } from '@/components/admin/AdminLoginPanel';
import { clearAdminToken, getAdminToken } from '@/utils/adminAuth';
import type { PendingInspection, CompleteInspectionData } from '@/hooks/usePendingInspections';
import type { ReviewPhoto } from '@/components/review/PhotoReviewPane';

// Convert inspection images to review photos
function inspectionToPhotos(inspection: PendingInspection): ReviewPhoto[] {
  if (!inspection.images || inspection.images.length === 0) {
    return [];
  }

  return inspection.images.map((imageUrl, index) => ({
    id: `${inspection.id}-${index}`,
    thumbnailUrl: thumbnailUrlFor(imageUrl),
    fullUrl: imageUrl,
    alt: `Photo ${index + 1} of ${inspection.locationDescription || 'inspection'}`,
    capturedAt: inspection.captureTimestamp || inspection.createdAt,
  }));
}

// Custom hook for URL search params
function useUrlSearchParams(): [URLSearchParams, (params: Record<string, string | null>) => void] {
  const [location, navigate] = useLocation();

  const searchParams = useMemo(() => {
    const url = new URL(window.location.href);
    return url.searchParams;
  }, [location]);

  const setSearchParams = useCallback((params: Record<string, string | null>) => {
    const url = new URL(window.location.href);

    Object.entries(params).forEach(([key, value]) => {
      if (value === null) {
        url.searchParams.delete(key);
      } else {
        url.searchParams.set(key, value);
      }
    });

    navigate(url.pathname + url.search);
  }, [navigate]);

  return [searchParams, setSearchParams];
}

export default function PhotoFirstReviewPage() {
  const [searchParams, setSearchParams] = useUrlSearchParams();
  const { toast } = useToast();
  const [adminToken, setAdminToken] = useState<string | null>(() => getAdminToken());

  // Get inspection ID from URL
  const inspectionId = searchParams.get('id');

  // State
  const [selectedInspection, setSelectedInspection] = useState<PendingInspection | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  // Fetch pending inspections
  const {
    inspections,
    isLoading,
    error,
    completeInspection,
    discardInspection,
    isCompleting,
    completeError,
    discardError,
    pagination,
    unauthorized,
  } = usePendingInspections({ limit: 100, adminToken });

  useEffect(() => {
    if (!unauthorized) return;

    clearAdminToken();
    setAdminToken(null);
    setSelectedInspection(null);
    setSearchParams({ id: null });
  }, [setSearchParams, unauthorized]);

  // Find selected inspection from list or URL
  useEffect(() => {
    if (inspectionId && inspections.length > 0) {
      const found = inspections.find(insp => insp.id === parseInt(inspectionId, 10));
      if (found) {
        setSelectedInspection(found);
        // Initialize tags from existing inspection
        setSelectedTags(found.tags || []);
      } else {
        // Inspection not found - it may have been completed/discarded
        toast({
          title: 'Inspection Not Found',
          description: 'This inspection may have already been completed or discarded.',
          variant: 'destructive',
        });
        setSearchParams({ id: null });
        setSelectedTags([]);
      }
    } else if (!inspectionId) {
      setSelectedInspection(null);
      setSelectedTags([]);
    }
  }, [inspectionId, inspections, setSearchParams, toast]);

  // Handle selecting an inspection
  const handleSelectInspection = (inspection: PendingInspection) => {
    setSelectedInspection(inspection);
    setSearchParams({ id: inspection.id.toString() });
  };

  // Handle completing an inspection
  const handleComplete = async (data: CompleteInspectionData) => {
    if (!selectedInspection) return;

    const completeData: CompleteInspectionData = {
      ...data,
      tags: selectedTags.length > 0 ? selectedTags : undefined,
    };

    const success = await completeInspection(selectedInspection.id, completeData);

    if (success) {
      setSelectedTags([]);
      setSelectedInspection(null);
      setSearchParams({ id: null });
    }
  };

  // Handle discarding an inspection
  const handleDiscard = async (id: number) => {
    const success = await discardInspection(id);

    if (success && selectedInspection?.id === id) {
      setSelectedInspection(null);
      setSearchParams({ id: null });
    }
  };

  // Handle going back to list
  const handleBack = () => {
    setSelectedInspection(null);
    setSearchParams({ id: null });
  };

  // Convert selected inspection photos
  const photos = useMemo(() => {
    return selectedInspection ? inspectionToPhotos(selectedInspection) : [];
  }, [selectedInspection]);

  if (!adminToken) {
    return (
      <AdminLoginPanel
        description="Photo Review contains inspection records and approval controls. Sign in to continue."
        onAuthenticated={setAdminToken}
      />
    );
  }

  // Review mode - split pane layout
  if (selectedInspection) {
    return (
      <div className="container mx-auto px-4 md:px-6 py-6 bg-[radial-gradient(circle_at_top_left,hsl(var(--review-bg)/0.36),transparent_30%)]">
        {/* Header */}
        <div className="mb-6 rounded-3xl border-2 border-review-accent/40 bg-card/95 p-4 shadow-xl">
          <Button
            variant="outline"
            onClick={handleBack}
            className="mb-4"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Pending List
          </Button>

          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold uppercase tracking-[0.18em] text-review-accent">Photo evidence workflow</div>
              <h1 className="text-page-title break-words text-foreground">Review Inspection</h1>
            </div>
            <Badge variant="secondary" className="max-w-full whitespace-normal break-words text-left">
              {selectedInspection.school}
            </Badge>
            <Badge variant="outline" className="max-w-full whitespace-normal break-words text-left">
              {selectedInspection.locationDescription}
            </Badge>
          </div>
        </div>

        {/* Split Pane Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[420px_1fr] gap-6 items-start">
          {/* Left Pane - Photos (Sticky) */}
          <div className="max-h-[55vh] overflow-y-auto overscroll-contain lg:sticky lg:top-24 lg:max-h-none lg:overflow-visible">
            <PhotoReviewPane
              photos={photos}
              className="h-full"
            />
          </div>

          {/* Right Pane - Form (Scrollable) */}
          <div className="min-w-0">
            {isLoading ? (
              <Card>
                <CardHeader>
                  <Skeleton className="h-6 w-1/3" />
                  <Skeleton className="h-4 w-1/2" />
                </CardHeader>
                <CardContent className="space-y-4">
                  {[1, 2, 3, 4, 5].map(i => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))}
                </CardContent>
              </Card>
            ) : (
              <InspectionCompletionForm
                inspection={selectedInspection}
                onComplete={handleComplete}
                isSubmitting={isCompleting}
                error={completeError}
                initialTags={selectedTags}
                onTagsChange={setSelectedTags}
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  // List mode - show pending inspections
  return (
    <div className="container mx-auto px-4 md:px-6 py-6 max-w-5xl bg-[radial-gradient(circle_at_top_left,hsl(var(--review-bg)/0.36),transparent_30%)]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-3xl border-2 border-review-accent/40 bg-card/95 px-4 md:px-6 py-4 md:py-6 shadow-xl mb-6">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.18em] text-review-accent">Review queue</div>
          <h1 className="text-page-title text-foreground">Photo-First Review</h1>
          <p className="text-muted-foreground mt-1">Complete full inspections using photos captured in the field. Select an inspection to review and rate all categories.</p>
          {pagination && pagination.totalCount > inspections.length && (
            <p className="mt-2 text-sm font-medium text-amber-700">
              Showing {inspections.length} of {pagination.totalCount} pending captures. Complete or discard visible items, then refresh to continue.
            </p>
          )}
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <Alert variant="destructive" className="mb-6">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Pending Inspections List */}
      <PendingInspectionList
        inspections={inspections}
        isLoading={isLoading}
        error={error}
        onReview={handleSelectInspection}
        onDiscard={handleDiscard}
        discardError={discardError}
      />

      {/* Info Card */}
      <Card variant="compact" className="mt-6 border-review-accent/30 bg-review-bg/15">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Eye className="h-4 w-4" />
            How Photo-First Review Works
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal list-inside space-y-2 text-sm text-muted-foreground">
            <li>Field staff capture quick photos during their walks</li>
            <li>Photos are automatically uploaded with location data</li>
            <li>Office staff review photos and complete full ratings</li>
            <li>Inspections are marked complete with both capture and completion timestamps</li>
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
