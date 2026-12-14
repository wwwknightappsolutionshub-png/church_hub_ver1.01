'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LifeBuoy, Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { searchHelpMe } from '@/lib/help-me-index';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

export function HelpMeLauncher({ className }: { className?: string }) {
  const { isChurchStaff } = useModuleAccess();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [requestOpen, setRequestOpen] = useState(false);
  const [topic, setTopic] = useState('');
  const [helpNeeded, setHelpNeeded] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const results = useMemo(() => searchHelpMe(query), [query]);

  const openSearch = () => {
    setQuery('');
    setOpen(true);
  };

  const submitRequest = async () => {
    const t = topic.trim();
    const body = helpNeeded.trim();
    if (t.length < 3 || body.length < 10) {
      toast.error('Add a topic (3+ characters) and describe what you need (10+ characters).');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/help/requests', { topic: t, helpNeeded: body });
      setRequestOpen(false);
      setOpen(false);
      setTopic('');
      setHelpNeeded('');
      toast.success('Request submitted, expect a feedback as soon as possible');
    } catch (err: unknown) {
      const msg =
        err &&
        typeof err === 'object' &&
        'response' in err &&
        err.response &&
        typeof err.response === 'object' &&
        'data' in err.response &&
        err.response.data &&
        typeof err.response.data === 'object' &&
        'message' in err.response.data &&
        typeof (err.response.data as { message?: string }).message === 'string'
          ? (err.response.data as { message: string }).message
          : 'Could not send your request. Try again shortly.';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn('hidden h-9 gap-1.5 font-semibold sm:inline-flex', className)}
        onClick={openSearch}
      >
        <LifeBuoy className="h-4 w-4 text-primary" aria-hidden />
        Help Me!
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn('h-9 w-9 sm:hidden', className)}
        aria-label="Help Me"
        onClick={openSearch}
      >
        <LifeBuoy className="h-5 w-5 text-primary" />
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[min(90dvh,32rem)] overflow-hidden sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Help Me!</DialogTitle>
            <DialogDescription>
              Search guides and pages. If nothing matches, send a request to the platform team.
            </DialogDescription>
          </DialogHeader>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. outreach capture, cell map, membership import…"
              className="pl-9"
              autoFocus
            />
          </div>
          <ul className="max-h-52 space-y-1 overflow-y-auto pr-1">
            {results.length === 0 ? (
              <li className="rounded-md border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
                No guides match. Send a request below.
              </li>
            ) : (
              results.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className="w-full rounded-md px-3 py-2 text-left hover:bg-muted"
                    onClick={() => {
                      setOpen(false);
                      router.push(r.href);
                    }}
                  >
                    <p className="text-sm font-medium">{r.title}</p>
                    <p className="line-clamp-2 text-xs text-muted-foreground">{r.description}</p>
                  </button>
                </li>
              ))
            )}
          </ul>
          <div className="border-t border-border pt-3">
            <Button type="button" variant="secondary" className="w-full" onClick={() => setRequestOpen(true)}>
              Can&apos;t find it? Request help
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={requestOpen} onOpenChange={setRequestOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Request help</DialogTitle>
            <DialogDescription>
              We&apos;ll email the platform team and notify operators in-app.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="help-topic">Topic</Label>
              <Input
                id="help-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                maxLength={120}
              />
            </div>
            <div>
              <Label htmlFor="help-body">Help needed</Label>
              <Textarea
                id="help-body"
                value={helpNeeded}
                onChange={(e) => setHelpNeeded(e.target.value)}
                rows={4}
                maxLength={4000}
              />
            </div>
            <Button type="button" className="w-full gap-2" disabled={submitting} onClick={() => void submitRequest()}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              Submit
            </Button>
            {isChurchStaff ? (
              <p className="text-center text-xs text-muted-foreground">
                Church leaders can also open Support from the sidebar.
              </p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}