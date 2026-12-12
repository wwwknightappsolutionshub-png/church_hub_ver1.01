import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-background px-6 py-16 text-center text-foreground">
      <Link href="/" className="mb-8 font-heading text-lg font-bold tracking-tight text-primary">
        Church_Hub
      </Link>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-secondary">404</p>
      <h1 className="mt-3 font-heading text-3xl font-bold sm:text-4xl">This page is not available</h1>
      <p className="mt-3 max-w-md text-sm text-muted-foreground">
        This link is missing or out of date.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/dashboard"
          className="inline-flex h-11 items-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground"
        >
          Back to dashboard
        </Link>
        <Link
          href="/"
          className="inline-flex h-11 items-center rounded-md border border-border bg-background px-5 text-sm font-medium"
        >
          Church_Hub home
        </Link>
      </div>
    </main>
  );
}
