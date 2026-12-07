'use client';

import { WorkforceReports } from '@/components/oversight/WorkforceReports';

export function AdminWorkforceReporting() {
  return (
    <div className="space-y-10">
      <section>
        <h2 className="mb-2 font-display text-lg">Service unit analytics</h2>
        <p className="mb-4 text-sm text-muted-foreground">Church-wide Sunday attendance, reports, growth, and insights.</p>
        <WorkforceReports section="analytics" apiPrefix="admin" />
      </section>
      <section>
        <h2 className="mb-2 font-display text-lg">Sunday attendance</h2>
        <WorkforceReports section="attendance" apiPrefix="admin" />
      </section>
      <section>
        <h2 className="mb-2 font-display text-lg">Unit meeting reports</h2>
        <p className="mb-4 text-sm text-muted-foreground">Weekly reports submitted from service unit hubs.</p>
        <WorkforceReports section="meeting-reports" apiPrefix="admin" />
      </section>
    </div>
  );
}