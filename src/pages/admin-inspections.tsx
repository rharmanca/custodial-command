
import { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Edit, Trash2, Plus, LogOut, Settings } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';
import { useToast } from '@/hooks/use-toast';
import { inspectionCategories } from '../../shared/custodial-criteria';
import { LoadingState } from '@/components/ui/loading-spinner';
import { clearCsrfToken } from '@/utils/csrf';
import { instanceConfig } from '@/config/instanceConfig';
import { getAdminToken, setAdminToken, clearAdminToken } from '@/utils/adminAuth';
import { apiPut } from '@/utils/api';

interface AdminInspectionsPageProps {
  onBack?: () => void;
}

export default function AdminInspectionsPage({ onBack }: AdminInspectionsPageProps) {
  const { isMobile } = useIsMobile();
  const { toast } = useToast();
  const [inspections, setInspections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingInspection, setEditingInspection] = useState<any>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [loginError, setLoginError] = useState('');
  const [activeTab, setActiveTab] = useState('inspections');
  const [editingCriteria, setEditingCriteria] = useState<any>(null);
  const [criteriaForm, setCriteriaForm] = useState({});
  const [isCriteriaDialogOpen, setIsCriteriaDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState<number | null>(null);

  // School options
  const schoolOptions = instanceConfig.schools;

  const [editForm, setEditForm] = useState({
    inspectorName: '',
    school: '',
    date: '',
    inspectionType: '',
    locationDescription: '',
    roomNumber: '',
    locationCategory: '',
    floors: null as number | null,
    verticalHorizontalSurfaces: null as number | null,
    ceiling: null as number | null,
    restrooms: null as number | null,
    customerSatisfaction: null as number | null,
    trash: null as number | null,
    projectCleaning: null as number | null,
    activitySupport: null as number | null,
    safetyCompliance: null as number | null,
    equipment: null as number | null,
    monitoring: null as number | null,
    notes: '',
    isCompleted: false
  });

  useEffect(() => {
    // Check if already authenticated
    const sessionToken = getAdminToken();
    if (sessionToken) {
      setIsAuthenticated(true);
      loadInspections();
    } else {
      setLoading(false);
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: loginForm.username,
          password: loginForm.password
        })
      });

      const data = await response.json();
      
      if (data.success) {
        setIsAuthenticated(true);
        setAdminToken(data.sessionToken);
        loadInspections();
      } else {
        setLoginError(data.message || 'Invalid username or password');
      }
    } catch (error) {
      console.error('Login error:', error);
      setLoginError('Network error. Please try again.');
    }
  };

  const handleLogout = async () => {
    const sessionToken = getAdminToken();
    if (sessionToken) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${sessionToken}`,
          },
        });
      } catch (error) {
        // Network error is acceptable — still clear client state
        console.warn('Logout API call failed:', error);
      }
    }
    setIsAuthenticated(false);
    clearAdminToken();
    setLoginForm({ username: '', password: '' });
    clearCsrfToken();
  };

  const handleEditCriteria = (category: any) => {
    setEditingCriteria(category);
    setCriteriaForm({
      label: category.label,
      criteria: { ...category.criteria }
    });
    setIsCriteriaDialogOpen(true);
  };

  const handleSaveCriteria = () => {
    // Criteria editing is preview-only until a durable settings endpoint is planned.
    toast({
      title: "Preview Only",
      description: "Criteria changes are not persisted yet. No production rating criteria were changed."
    });
    setIsCriteriaDialogOpen(false);
    setEditingCriteria(null);
  };

  const loadInspections = async () => {
    try {
      const sessionToken = getAdminToken();
      if (!sessionToken) {
        setIsAuthenticated(false);
        return;
      }

      const allInspections = [];
      let lastResponseStatus = 200;

      for (let page = 1; page <= 25; page += 1) {
        const response = await fetch(`/api/admin/inspections?page=${page}&limit=100`, {
          headers: {
            'Authorization': `Bearer ${sessionToken}`
          }
        });
        lastResponseStatus = response.status;

        if (!response.ok) {
          if (response.status === 401) break;
          throw new Error(`Failed to fetch inspections page ${page}: ${response.status}`);
        }

        const data = await response.json();
        const pageInspections = Array.isArray(data) ? data : data.data || [];
        allInspections.push(...pageInspections);

        const totalPages = typeof data.pagination?.totalPages === 'number' ? data.pagination.totalPages : page;
        if (page >= totalPages) break;
      }
      
      if (lastResponseStatus === 200) {
        setInspections(allInspections);
      } else if (lastResponseStatus === 401) {
        // Session expired
        setIsAuthenticated(false);
        clearAdminToken();
        setLoginError('Session expired. Please login again.');
      } else {
        console.error('Failed to fetch inspections');
      }
    } catch (error) {
      console.error('Error fetching inspections:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const sessionToken = getAdminToken();
      if (!sessionToken) {
        setIsAuthenticated(false);
        return;
      }

      const response = await fetch(`/api/admin/inspections/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${sessionToken}`
        }
      });
      
      if (response.ok) {
        setInspections(prev => prev.filter(inspection => inspection.id !== id));
        toast({
          title: "✅ Inspection Deleted",
          description: "Inspection deleted successfully"
        });
      } else if (response.status === 401) {
        // Session expired
        setIsAuthenticated(false);
        clearAdminToken();
        setLoginError('Session expired. Please login again.');
      } else {
        toast({
          variant: "destructive",
          title: "Deletion Failed",
          description: "Failed to delete inspection"
        });
      }
    } catch (error) {
      console.error('Error deleting inspection:', error);
      toast({
        variant: "destructive",
        title: "Network Error",
        description: "Error deleting inspection. Please check your connection and try again."
      });
    }
  };

  const handleEdit = (inspection: any) => {
    setEditingInspection(inspection);
    setEditForm({
      inspectorName: inspection.inspectorName || '',
      school: inspection.school,
      date: inspection.date,
      inspectionType: inspection.inspectionType,
      locationDescription: inspection.locationDescription,
      roomNumber: inspection.roomNumber || '',
      locationCategory: inspection.locationCategory || '',
      floors: inspection.floors,
      verticalHorizontalSurfaces: inspection.verticalHorizontalSurfaces,
      ceiling: inspection.ceiling,
      restrooms: inspection.restrooms,
      customerSatisfaction: inspection.customerSatisfaction,
      trash: inspection.trash,
      projectCleaning: inspection.projectCleaning,
      activitySupport: inspection.activitySupport,
      safetyCompliance: inspection.safetyCompliance,
      equipment: inspection.equipment,
      monitoring: inspection.monitoring,
      notes: inspection.notes || '',
      isCompleted: inspection.isCompleted || false
    });
    setIsEditDialogOpen(true);
  };

  const handleCloseEditDialog = () => {
    setIsEditDialogOpen(false);
    setEditingInspection(null);
  };

  const handleSaveEdit = async () => {
    if (!editingInspection) return;

    try {
      const updatedInspection = await apiPut<any>(`/api/inspections/${editingInspection.id}`, editForm);
      setInspections(prev =>
        prev.map(inspection =>
          inspection.id === editingInspection.id ? updatedInspection : inspection
        )
      );
      handleCloseEditDialog();
      toast({
        title: "✅ Inspection Updated",
        description: "Inspection updated successfully"
      });
    } catch (error) {
      console.error('Error updating inspection:', error);
      alert(error instanceof Error ? error.message : 'Error updating inspection');
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString();
  };

  const getRatingColor = (rating: number | null) => {
    if (rating === null) return 'bg-muted/50 text-foreground';
    if (rating <= 2) return 'bg-red-100 text-red-800';
    if (rating <= 3) return 'bg-yellow-100 text-yellow-800';
    return 'bg-green-100 text-green-800';
  };

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col items-center justify-start min-h-[60vh] pt-12 pb-36 md:pb-12 px-4 bg-[radial-gradient(circle_at_top,hsl(var(--muted)/0.75),transparent_32%)]">
        <div className="w-full max-w-md relative">
          {/* Decorative background element */}
          <div className="absolute -inset-1 bg-gradient-to-r from-muted to-primary/10 rounded-[2rem] blur-xl opacity-70" />
          
          <Card className="relative border-2 shadow-xl rounded-3xl">
            <CardHeader className="space-y-1 pb-6">
              <div className="w-14 h-14 bg-muted rounded-2xl flex items-center justify-center mx-auto mb-4 border border-border">
                <Settings className="w-6 h-6 text-primary" />
              </div>
              <CardTitle className="text-2xl text-center font-bold">Admin Access</CardTitle>
              <CardDescription className="text-center text-base">
                Enter your credentials to manage inspections
              </CardDescription>
            </CardHeader>
            <CardContent className="pb-8 px-8">
              <form onSubmit={handleLogin} className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="username">Username</Label>
                  <Input
                    id="username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    value={loginForm.username}
                    onChange={(e) => setLoginForm(prev => ({ ...prev, username: e.target.value }))}
                    placeholder="Enter username"
                    required
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    value={loginForm.password}
                    onChange={(e) => setLoginForm(prev => ({ ...prev, password: e.target.value }))}
                    placeholder="Enter password"
                    required
                    className="h-11"
                  />
                </div>
                {loginError && (
                  <div role="alert" className="p-3 text-sm text-red-600 bg-red-50 border border-red-100 rounded-md text-center font-medium animate-in fade-in slide-in-from-top-1">
                    {loginError}
                  </div>
                )}
                <div className="flex gap-3 pt-2">
                  {onBack && (
                    <Button type="button" variant="outline" onClick={onBack} className="flex-1 h-11">
                      Back
                    </Button>
                  )}
                  <Button type="submit" className="flex-1 h-11 modern-button">
                    Login
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <LoadingState text="Loading inspections..." />
    );
  }

  return (
    <div className="container mx-auto px-4 md:px-6 pt-6 pb-32 md:pb-8 max-w-6xl space-y-6 bg-[radial-gradient(circle_at_top,hsl(var(--muted)/0.75),transparent_30%)]">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-6 rounded-3xl border-2 border-border bg-card/95 p-4 md:p-6 shadow-xl">
        {onBack && (
          <Button variant="outline" onClick={onBack} className="flex-shrink-0">
            ← Back
          </Button>
        )}
        <div className="flex-1">
          <div className="text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground">Admin workspace</div>
          <h1 className="text-page-title text-foreground">Admin Panel</h1>
          <p className="text-muted-foreground mt-2">Manage inspections and criteria</p>
        </div>
        <Button
          variant="outline"
          onClick={handleLogout}
          className="flex items-center gap-2 flex-shrink-0"
        >
          <LogOut className="w-4 h-4" />
          Logout
        </Button>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-2 h-auto rounded-2xl border border-border bg-card/95 p-2 shadow-sm">
          <TabsTrigger value="inspections">Manage Inspections</TabsTrigger>
          <TabsTrigger value="criteria">Edit Criteria</TabsTrigger>
        </TabsList>
        
        <TabsContent value="inspections" className="space-y-4 mt-6">

      <div className="grid gap-4">
          {inspections.length === 0 ? (
            <Card>
              <CardContent className="pt-6">
                <div className="text-center text-muted-foreground">No inspections found</div>
              </CardContent>
            </Card>
          ) : (
            inspections.map((inspection) => (
            <Card key={inspection.id} className="overflow-hidden">
              <CardHeader className="pb-4">
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle className="text-lg">
                      {inspection.school} - {inspection.locationDescription}
                    </CardTitle>
                    <div className="text-sm text-muted-foreground">
                      <div className="space-y-1">
                        <div>Date: {formatDate(inspection.date)}</div>
                        {inspection.inspectorName && (
                          <div>Inspector: {inspection.inspectorName}</div>
                        )}
                        <div className="flex items-center gap-2">
                          <Badge variant="outline">{inspection.inspectionType}</Badge>
                          {inspection.isCompleted && (
                            <Badge variant="default">Completed</Badge>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Dialog open={isEditDialogOpen && editingInspection?.id === inspection.id} onOpenChange={(open) => {
                      if (!open) handleCloseEditDialog();
                    }}>
                      <DialogTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleEdit(inspection)}
                          aria-label={`Edit inspection for ${inspection.school || 'inspection'}`}
                        >
                          <Edit className="w-4 h-4" aria-hidden="true" />
                        </Button>
                      </DialogTrigger>
                      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
                        <DialogHeader>
                          <DialogTitle>Edit Inspection</DialogTitle>
                          <DialogDescription>
                            Make changes to the inspection details
                          </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <Label htmlFor="edit-inspector">Inspector Name</Label>
                              <Input
                                id="edit-inspector"
                                value={editForm.inspectorName}
                                onChange={(e) => setEditForm(prev => ({ ...prev, inspectorName: e.target.value }))}
                              />
                            </div>
                            <div>
                              <Label htmlFor="edit-school">{instanceConfig.schoolLabel}</Label>
                              <Select
                                value={editForm.school}
                                onValueChange={(value) => setEditForm(prev => ({ ...prev, school: value }))}
                              >
                                <SelectTrigger aria-label={`Select ${instanceConfig.schoolLabel.toLowerCase()}`}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {schoolOptions.map((school) => (
                                    <SelectItem key={school.value} value={school.value}>
                                      {school.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <Label htmlFor="edit-date">Date</Label>
                              <Input
                                id="edit-date"
                                type="date"
                                value={editForm.date}
                                onChange={(e) => setEditForm(prev => ({ ...prev, date: e.target.value }))}
                              />
                            </div>
                            <div>
                              <Label htmlFor="edit-type">Inspection Type</Label>
                              <Select
                                value={editForm.inspectionType}
                                onValueChange={(value) => setEditForm(prev => ({ ...prev, inspectionType: value }))}
                              >
                                <SelectTrigger aria-label="Select inspection type">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="single_room">Single Room</SelectItem>
                                  <SelectItem value="whole_building">Whole Building</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <Label htmlFor="edit-location">Location Description</Label>
                              <Input
                                id="edit-location"
                                value={editForm.locationDescription}
                                onChange={(e) => setEditForm(prev => ({ ...prev, locationDescription: e.target.value }))}
                              />
                            </div>
                            <div>
                              <Label htmlFor="edit-room">Room Number</Label>
                              <Input
                                id="edit-room"
                                value={editForm.roomNumber}
                                onChange={(e) => setEditForm(prev => ({ ...prev, roomNumber: e.target.value }))}
                              />
                            </div>
                          </div>
                          
                          {editForm.inspectionType === 'single_room' && (
                            <div className="space-y-4">
                              <h4 className="font-medium">Rating Categories (1-5, or leave empty for no rating)</h4>
                              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                {[
                                  { key: 'floors', label: 'Floors' },
                                  { key: 'verticalHorizontalSurfaces', label: 'Surfaces' },
                                  { key: 'ceiling', label: 'Ceiling' },
                                  { key: 'restrooms', label: 'Restrooms' },
                                  { key: 'customerSatisfaction', label: 'Customer Satisfaction' },
                                  { key: 'trash', label: 'Trash' },
                                  { key: 'projectCleaning', label: 'Project Cleaning' },
                                  { key: 'activitySupport', label: 'Activity Support' },
                                  { key: 'safetyCompliance', label: 'Safety Compliance' },
                                  { key: 'equipment', label: 'Equipment' },
                                  { key: 'monitoring', label: 'Monitoring' }
                                ].map(({ key, label }) => (
                                  <div key={key}>
                                    <Label htmlFor={`edit-${key}`}>{label}</Label>
                                    <Input
                                      id={`edit-${key}`}
                                      type="number"
                                      min="1"
                                      max="5"
                                      className="min-h-[44px]"
                                      value={editForm[key as keyof typeof editForm] as number || ''}
                                      onChange={(e) => setEditForm(prev => ({
                                        ...prev,
                                        [key]: e.target.value ? parseInt(e.target.value) : null
                                      }))}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <div>
                            <Label htmlFor="edit-notes">Notes</Label>
                            <Textarea
                              id="edit-notes"
                              value={editForm.notes}
                              onChange={(e) => setEditForm(prev => ({ ...prev, notes: e.target.value }))}
                              rows={3}
                            />
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="outline"
                            onClick={handleCloseEditDialog}
                          >
                            Cancel
                          </Button>
                          <Button onClick={handleSaveEdit}>
                            Save Changes
                          </Button>
                        </div>
                      </DialogContent>
                    </Dialog>

                    <AlertDialog open={deleteDialogOpen === inspection.id} onOpenChange={(open) => {
                      if (open) {
                        setDeleteDialogOpen(inspection.id);
                      } else {
                        setDeleteDialogOpen(null);
                      }
                    }}>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-red-600 hover:text-red-700"
                          aria-label={`Delete inspection for ${inspection.school || 'inspection'}`}
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete Inspection</AlertDialogTitle>
                          <AlertDialogDescription>
                            Are you sure you want to delete this inspection? This action cannot be undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel onClick={() => setDeleteDialogOpen(null)}>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => {
                              handleDelete(inspection.id);
                              setDeleteDialogOpen(null);
                            }}
                            className="bg-red-600 hover:bg-red-700"
                          >
                            Delete
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {inspection.inspectionType === 'single_room' && (
                  <div className="space-y-3">
                    <h4 className="font-medium text-sm">Ratings:</h4>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                      {[
                        { key: 'floors', label: 'Floors' },
                        { key: 'verticalHorizontalSurfaces', label: 'Surfaces' },
                        { key: 'ceiling', label: 'Ceiling' },
                        { key: 'restrooms', label: 'Restrooms' },
                        { key: 'customerSatisfaction', label: 'Customer Satisfaction' },
                        { key: 'trash', label: 'Trash' },
                        { key: 'projectCleaning', label: 'Project Cleaning' },
                        { key: 'activitySupport', label: 'Activity Support' },
                        { key: 'safetyCompliance', label: 'Safety Compliance' },
                        { key: 'equipment', label: 'Equipment' },
                        { key: 'monitoring', label: 'Monitoring' }
                      ].map(({ key, label }) => {
                        const rating = inspection[key];
                        return (
                          <div key={key} className="text-xs">
                            <div className="font-medium text-muted-foreground">{label}</div>
                            <Badge 
                              variant="secondary" 
                              className={`text-xs ${getRatingColor(rating)}`}
                            >
                              {rating || 'N/A'}
                            </Badge>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                {inspection.notes && (
                  <div className="mt-3 pt-3 border-t">
                    <h4 className="font-medium text-sm mb-1">Notes:</h4>
                    <p className="text-sm text-muted-foreground">{inspection.notes}</p>
                  </div>
                )}
              </CardContent>
              </Card>
            ))
          )}
        </div>
        </TabsContent>

        <TabsContent value="criteria" className="space-y-4 mt-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="w-5 h-5" />
                Inspection Criteria Management
              </CardTitle>
              <CardDescription>
                View and edit the criteria used for rating inspections. Each category has specific criteria for ratings 1-5.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {inspectionCategories.map((category) => (
                <Card key={category.key} className="border-l-4 border-l-primary">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-lg">{category.label}</CardTitle>
                        <CardDescription className="mt-1">
                          {Object.keys(category.criteria).length} rating levels defined
                        </CardDescription>
                      </div>
                      <Dialog open={isCriteriaDialogOpen && editingCriteria?.key === category.key} onOpenChange={setIsCriteriaDialogOpen}>
                        <DialogTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleEditCriteria(category)}
                          >
                            <Edit className="w-4 h-4" />
                            Edit
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
                          <DialogHeader>
                            <DialogTitle>Edit Criteria: {category.label}</DialogTitle>
                            <DialogDescription>
                              Modify the criteria descriptions for each rating level (1-5 stars)
                            </DialogDescription>
                          </DialogHeader>
                          <div className="space-y-6">
                            <div>
                              <Label htmlFor="criteria-label">Category Label</Label>
                              <Input
                                id="criteria-label"
                                value={(criteriaForm as any).label || ''}
                                onChange={(e) => setCriteriaForm(prev => ({ ...prev, label: e.target.value }))}
                                className="mt-1"
                              />
                            </div>
                            <div className="space-y-4">
                              <h4 className="font-medium">Rating Criteria</h4>
                              {[5, 4, 3, 2, 1].map((rating) => (
                                <div key={rating} className="space-y-2">
                                  <Label className="flex items-center gap-2">
                                    <span className="font-medium">Rating {rating}:</span>
                                    <div className="flex">
                                      {Array.from({ length: rating }, (_, i) => (
                                        <span key={i} className="text-yellow-400">★</span>
                                      ))}
                                      {Array.from({ length: 5 - rating }, (_, i) => (
                                        <span key={i} className="text-muted-foreground/40">★</span>
                                      ))}
                                    </div>
                                  </Label>
                                  <Textarea
                                    value={((criteriaForm as any).criteria?.[rating]) || ''}
                                    onChange={(e) => setCriteriaForm(prev => ({
                                      ...prev,
                                      criteria: {
                                        ...(prev as any).criteria,
                                        [rating]: e.target.value
                                      }
                                    }))}
                                    rows={3}
                                    className="text-sm"
                                    placeholder={`Enter criteria description for ${rating} star rating...`}
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                          <div className="flex justify-end gap-2 pt-4">
                            <Button
                              variant="outline"
                              onClick={() => setIsCriteriaDialogOpen(false)}
                            >
                              Cancel
                            </Button>
                            <Button onClick={handleSaveCriteria}>
                              Save Changes
                            </Button>
                          </div>
                        </DialogContent>
                      </Dialog>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      {Object.entries(category.criteria).map(([rating, description]) => (
                        <div key={rating} className="flex items-start gap-3 p-3 bg-muted/30 rounded-lg">
                          <div className="flex items-center gap-1">
                            {Array.from({ length: parseInt(rating) }, (_, i) => (
                              <span key={i} className="text-yellow-400 text-sm">★</span>
                            ))}
                            {Array.from({ length: 5 - parseInt(rating) }, (_, i) => (
                              <span key={i} className="text-muted-foreground/40 text-sm">★</span>
                            ))}
                          </div>
                          <div className="flex-1 text-sm text-muted-foreground">
                            {description as string}
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
