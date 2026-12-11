'use client';

import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';

export type CalendarDayDetailItem = { name: string; event: string };

export function CalendarDayDetailInline({
  date,
  items,
  onClose,
  titleId = 'calendar-day-detail-title',
}: {
  date: string;
  items: CalendarDayDetailItem[];
  onClose: () => void;
  titleId?: string;
}) {
  const regionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    regionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [date]);

  return (
    <div
      ref={regionRef}
      className="mt-4 scroll-mt-4 rounded-xl border border-border bg-card p-4 shadow-sm"
      role="region"
      aria-labelledby={titleId}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={titleId} className="font-display text-lg">
          {date}
        </h2>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>
      <ul className="space-y-2 md:hidden">
        {items.length === 0 ? (
          <li className="py-4 text-sm text-muted-foreground">Nothing is scheduled on this day.</li>
        ) : (
          items.map((item, index) => (
            <li
              key={`${item.name}-${item.event}-${index}`}
              className="rounded-lg border border-border px-3 py-2 text-sm"
            >
              <p className="font-medium">{item.name}</p>
              <p className="mt-0.5 break-words text-muted-foreground">{item.event}</p>
            </li>
          ))
        )}
      </ul>
      <table className="hidden w-full text-left text-sm md:table">
        <thead>
          <tr className="border-b">
            <th className="py-2 font-medium">Name</th>
            <th className="py-2 font-medium">Event celebrated</th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 ? (
            <tr>
              <td className="py-4 text-muted-foreground" colSpan={2}>
                Nothing is scheduled on this day.
              </td>
            </tr>
          ) : (
            items.map((item, index) => (
              <tr key={`${item.name}-${item.event}-${index}`} className="border-b">
                <td className="py-2 pr-3">{item.name}</td>
                <td className="py-2">{item.event}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}