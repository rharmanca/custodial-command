import { useState, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MonthlyFeedbackUploadForm } from '@/components/MonthlyFeedbackUploadForm';
import { MonthlyFeedbackCard } from '@/components/MonthlyFeedbackCard';
import { MonthlyFeedbackViewer } from '@/components/MonthlyFeedbackViewer';
import { useToast } from '@/hooks/use-toast';
import { classifyError } from '@/utils/errorMessages';
import { instanceConfig } from '@/config/instanceConfig';
import { getAdminToken } from '@/utils/adminAuth';
import { apiDelete } from '@/utils/api';
import { FileText, Search, Filter } from 'lucide-react';
import type { MonthlyFeedback } from '../../shared/schema';

const schoolOptions = instanceConfig.schools;
const months = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

interface MonthlyFeedbackPageProps {
  onBack?: () => void;
}

export default function MonthlyFeedbackPage({ onBack }: MonthlyFeedbackPageProps) {
  const { toast } = useToast();
  const [feedbackList, setFeedbackList] = useState<MonthlyFeedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedFeedback, setSelectedFeedback] = useState<MonthlyFeedback | null>(null);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  // Filters
  const [searchText, setSearchText] = useState('');
  const [filterSchool, setFilterSchool] = useState<string>('all');
  const [filterYear, setFilterYear] = useState<string>('all');
  const [filterMonth, setFilterMonth] = useState<string>('all');

  useEffect(() => {
    fetchFeedback();
    checkAdminStatus();
  }, []);

  const checkAdminStatus = () => {
    const sessionToken = getAdminToken();
    setIsAdmin(!!sessionToken);
  };

  const fetchFeedback = async () => {
    try {
      // Add timeout to prevent hanging (15 second timeout)
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const response = await fetch('/api/monthly-feedback', {
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        // API may return { data: [...] } wrapper or flat array
        const feedbackArray = Array.isArray(data) ? data
          : (data?.data && Array.isArray(data.data)) ? data.data
          : null;
        if (feedbackArray) {
          setFeedbackList(feedbackArray);
        } else {
          console.error('Invalid data format from API');
          toast({
            variant: "destructive",
            title: "Data Error",
            description: "Received invalid data format from server.",
            duration: 5000
          });
        }
      } else {
        const errorData = await response.json().catch(() => ({ message: 'Unknown error' }));
        throw new Error(errorData.message || 'Failed to fetch feedback');
      }
    } catch (error) {
      console.error('Error fetching feedback:', error);

      const classified = classifyError(error, 'loading feedback');

      toast({
        variant: "destructive",
        title: classified.title,
        description: classified.description,
        duration: 5000
      });
    } finally {
      setLoading(false);
    }
  };

  // Filtered feedback with data validation
  const filteredFeedback = useMemo(() => {
    if (!Array.isArray(feedbackList)) return [];
    
    return feedbackList.filter(feedback => {
      // Validate feedback object
      if (!feedback || typeof feedback !== 'object') return false;
      
      // School filter
      if (filterSchool !== 'all' && feedback.school !== filterSchool) return false;
      
      // Year filter
      if (filterYear !== 'all' && feedback.year !== parseInt(filterYear)) return false;
      
      // Month filter
      if (filterMonth !== 'all' && feedback.month !== filterMonth) return false;
      
      // Search filter
      if (searchText) {
        const searchLower = searchText.toLowerCase();
        const matchesSearch = 
          feedback.school?.toLowerCase().includes(searchLower) ||
          feedback.month?.toLowerCase().includes(searchLower) ||
          feedback.year?.toString().includes(searchLower) ||
          feedback.extractedText?.toLowerCase().includes(searchLower) ||
          feedback.notes?.toLowerCase().includes(searchLower);
        
        if (!matchesSearch) return false;
      }
      
      return true;
    });
  }, [feedbackList, filterSchool, filterYear, filterMonth, searchText]);

  // Clear all filters
  const clearFilters = () => {
    setSearchText('');
    setFilterSchool('all');
    setFilterYear('all');
    setFilterMonth('all');
  };


  // Get unique years from feedback
  const availableYears = useMemo(() => {
    if (!Array.isArray(feedbackList)) return [];
    const years = feedbackList
      .map(f => f.year)
      .filter((year): year is number => typeof year === 'number')
      .sort((a, b) => b - a);
    return Array.from(new Set(years));
  }, [feedbackList]);

  const handleView = (feedback: MonthlyFeedback) => {
    setSelectedFeedback(feedback);
    setIsViewerOpen(true);
  };

  const handleDownload = (feedback: MonthlyFeedback) => {
    const link = document.createElement('a');
    link.href = feedback.pdfUrl;
    link.download = feedback.pdfFileName || `feedback-${feedback.month}-${feedback.year}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDelete = async (id: number) => {
    try {
      await apiDelete(`/api/monthly-feedback/${id}`);
      toast({
        title: "Deleted Successfully",
        description: "Monthly feedback has been deleted."
      });
      setIsViewerOpen(false);
      fetchFeedback();
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Delete Failed",
        description: "Failed to delete feedback. Please try again."
      });
    }
  };

  const handleUploadSuccess = () => {
    fetchFeedback();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-6 pt-6 pb-32 md:pb-8 space-y-6 bg-[radial-gradient(circle_at_top,hsl(var(--review-bg)/0.3),transparent_30%)]">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-3xl border-2 border-review-accent/40 bg-card/95 px-4 md:px-6 py-4 md:py-6 shadow-xl mb-6">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.18em] text-review-accent">Monthly feedback library</div>
          <h1 className="text-page-title text-foreground">Monthly Feedback Reports</h1>
          <p className="text-muted-foreground mt-1">Upload and manage monthly custodial feedback emails</p>
        </div>
        {onBack && (
          <Button onClick={onBack} variant="outline" aria-label="Go back">
            ← Back to Home
          </Button>
        )}
      </div>

      <Tabs defaultValue="browse" className="w-full">
        <TabsList className="grid w-full grid-cols-2 h-auto rounded-2xl border border-review-accent/25 bg-card/95 p-2 shadow-sm">
          <TabsTrigger value="browse">
            <FileText className="w-4 h-4 mr-2" />
            Browse Feedback
          </TabsTrigger>
          <TabsTrigger value="upload">Upload New Feedback</TabsTrigger>
        </TabsList>

        <TabsContent value="browse" className="space-y-6">
          {/* Filters */}
          <div className="space-y-4" role="search">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="space-y-2">
                <Input
                  placeholder="Search by title, uploader, notes or month…"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  className="w-full"
                  aria-label="Search feedback by title, uploader, notes or month"
                />
              </div>

            <Select value={filterSchool} onValueChange={setFilterSchool}>
              <SelectTrigger aria-label={`Filter by ${instanceConfig.schoolLabel.toLowerCase()}`}>
                <SelectValue placeholder={`All ${instanceConfig.schoolLabel}s`} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All {instanceConfig.schoolLabel}s</SelectItem>
                {schoolOptions.map(school => (
                  <SelectItem key={school.value} value={school.value} title={school.label}>
                    {school.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterYear} onValueChange={setFilterYear}>
              <SelectTrigger aria-label="Filter by year">
                <SelectValue placeholder="All Years" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Years</SelectItem>
                {availableYears.map(year => (
                  <SelectItem key={year} value={year.toString()}>{year}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterMonth} onValueChange={setFilterMonth}>
              <SelectTrigger aria-label="Filter by month">
                <SelectValue placeholder="All Months" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Months</SelectItem>
                {months.map(month => (
                  <SelectItem key={month} value={month}>{month}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            </div>
            
            {/* Clear Filters Button */}
            <div className="flex justify-end">
              <Button 
                onClick={clearFilters} 
                variant="outline" 
                size="sm"
                className="flex items-center gap-2"
              >
                <Filter className="w-4 h-4" />
                Clear Filters
              </Button>
            </div>
          </div>

          {/* Results */}
          {loading ? (
            <div className="text-center py-12">
              <p className="text-muted-foreground">Loading feedback...</p>
            </div>
          ) : filteredFeedback.length === 0 ? (
            <div className="text-center py-12">
              <FileText className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-medium mb-2">No Feedback Found</h3>
              <p className="text-muted-foreground">
                {feedbackList.length === 0 
                  ? "No monthly feedback has been uploaded yet."
                  : "No feedback matches your search criteria."}
              </p>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                Showing {filteredFeedback.length} of {feedbackList.length} feedback report{feedbackList.length !== 1 ? 's' : ''}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredFeedback.map(feedback => (
                  <MonthlyFeedbackCard
                    key={feedback.id}
                    feedback={feedback}
                    onView={handleView}
                    onDownload={handleDownload}
                  />
                ))}
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="upload">
          <MonthlyFeedbackUploadForm onUploadSuccess={handleUploadSuccess} />
        </TabsContent>
      </Tabs>

      <MonthlyFeedbackViewer
        feedback={selectedFeedback}
        isOpen={isViewerOpen}
        onClose={() => setIsViewerOpen(false)}
        onDelete={handleDelete}
        isAdmin={isAdmin}
      />
    </div>
  );
}
