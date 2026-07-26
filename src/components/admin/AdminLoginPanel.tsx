import { useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { setAdminToken } from '@/utils/adminAuth';

interface AdminLoginPanelProps {
  description: string;
  onAuthenticated: (sessionToken: string) => void;
}

export function AdminLoginPanel({
  description,
  onAuthenticated,
}: AdminLoginPanelProps) {
  const [credentials, setCredentials] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);

    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok || result.success !== true || typeof result.sessionToken !== 'string') {
        setError(result.message || 'Invalid username or password');
        return;
      }

      setAdminToken(result.sessionToken);
      onAuthenticated(result.sessionToken);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="container mx-auto flex min-h-[60vh] max-w-lg items-center px-4 py-8">
      <Card className="w-full border-review-accent/40 shadow-xl">
        <CardHeader className="text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-review-accent" aria-hidden="true" />
          <CardTitle>Administrator Login</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="photo-review-username">Username</Label>
              <Input
                id="photo-review-username"
                name="username"
                autoComplete="username"
                value={credentials.username}
                onChange={event =>
                  setCredentials(current => ({ ...current, username: event.target.value }))
                }
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="photo-review-password">Password</Label>
              <Input
                id="photo-review-password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={credentials.password}
                onChange={event =>
                  setCredentials(current => ({ ...current, password: event.target.value }))
                }
                required
              />
            </div>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" className="min-h-12 w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in…' : 'Sign in to Photo Review'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
