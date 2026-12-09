'use client';

import Link from 'next/link';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { userSafeErrorMessage } from '@/lib/security/user-safe-error';

type Props = {
  panelTitle: string;
  children: ReactNode;
};

type State = { error: Error | null };

export class WorkforceReportPanelErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[WorkforceReportPanel:${this.props.panelTitle}]`, error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-5 text-sm"
          role="alert"
        >
          <p className="font-medium text-foreground">This section could not be displayed</p>
          <p className="mt-1 text-muted-foreground">
            {userSafeErrorMessage(
              this.state.error,
              'An unexpected error occurred while loading this report.',
            )}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => this.setState({ error: null })}
            >
              Try again
            </Button>
            <Button type="button" size="sm" variant="secondary" asChild>
              <Link href="/dashboard/analytics">Back to analytics</Link>
            </Button>
            <Button type="button" size="sm" variant="ghost" asChild>
              <Link href="/dashboard">Dashboard home</Link>
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}