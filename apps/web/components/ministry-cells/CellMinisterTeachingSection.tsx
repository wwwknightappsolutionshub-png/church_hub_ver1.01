'use client';

import { Loader2 } from 'lucide-react';
import { useApiQuery } from '@/lib/hooks/use-api-query';

type TeachingRow = {
  id: string;
  title: string;
  description: string | null;
  content: string | null;
  fileUrl: string | null;
};

export function CellMinisterTeachingSection() {
  const { data: teaching = [], isLoading } = useApiQuery<TeachingRow[]>(
    ['ministry-cells', 'teaching', 'church-wide'],
    '/ministry-cells/teaching',
  );

  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Teaching outlines are published church-wide by your pastor or admin. Contact them if you
        need a new manual added.
      </p>
      <ul className="space-y-2">
        {teaching.length === 0 ? (
          <li className="text-sm text-muted-foreground">No outline published yet.</li>
        ) : null}
        {teaching.map((row) => (
          <li key={row.id} className="rounded-xl border px-3 py-2 text-sm">
            <p className="font-medium">{row.title}</p>
            {row.description ? (
              <p className="mt-1 text-muted-foreground">{row.description}</p>
            ) : null}
            {row.content ? (
              <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{row.content}</p>
            ) : null}
            {row.fileUrl ? (
              <a
                className="mt-1 inline-block text-primary underline"
                href={row.fileUrl}
                target="_blank"
                rel="noreferrer"
              >
                Open file
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}