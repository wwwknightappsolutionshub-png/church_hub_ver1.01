'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, Loader2, MoreHorizontal, Plus, StickyNote, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { CreateProvinceModal } from '@/components/ministry-cells/CreateProvinceModal';
import { ProvinceDetailPanel } from '@/components/ministry-cells/ProvinceDetailPanel';
import { ProvinceEditPanel } from '@/components/ministry-cells/ProvinceEditPanel';
import type { CellProvinceRow } from '@/components/ministry-cells/types';
import { Button } from '@/components/ui/button';
import { ScrollableTabStrip } from '@/components/ui/scrollable-tab-strip';
import { cn } from '@/lib/utils';

export function ProvincesSetupPanel({
  onChanged,
  selectedProvinceId = null,
  onSelectProvince,
  variant = 'bar',
  createOpen,
  onCreateOpenChange,
  hideCreateChip = false,
}: {
  onChanged: () => void;
  selectedProvinceId?: string | null;
  onSelectProvince?: (province: { id: string; name: string } | null) => void;
  /** Horizontal coverage chips (default) or legacy vertical rail */
  variant?: 'bar' | 'rail';
  /** Controlled create-modal open (optional) */
  createOpen?: boolean;
  onCreateOpenChange?: (open: boolean) => void;
  /** Hide inline + Province chip (create is triggered from parent actions) */
  hideCreateChip?: boolean;
}) {
  const { data: provinces = [], isLoading } = useApiQuery<CellProvinceRow[]>(
    ['ministry-cells', 'provinces'],
    '/ministry-cells/provinces',
  );
  const [internalCreate, setInternalCreate] = useState(false);
  const [viewProvince, setViewProvince] = useState<CellProvinceRow | null>(null);
  const [editProvince, setEditProvince] = useState<CellProvinceRow | null>(null);
  const [menuProvinceId, setMenuProvinceId] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuProvinceId) return;
    const close = (event: Event) => {
      const target = event.target as Node | null;
      if (menuRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[data-province-menu-trigger]')) return;
      setMenuProvinceId(null);
      setMenuPos(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuProvinceId(null);
        setMenuPos(null);
      }
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuProvinceId]);

  const showCreate = createOpen ?? internalCreate;
  const setShowCreate = (open: boolean) => {
    onCreateOpenChange?.(open);
    if (createOpen === undefined) setInternalCreate(open);
  };

  const openCreate = () => setShowCreate(true);

  const remove = async (id: string, label: string) => {
    if (!confirm(`Delete province "${label}"? Cells will be unmapped.`)) return;
    try {
      await api.delete(`/ministry-cells/provinces/${id}`);
      toast.success('Province deleted');
      if (selectedProvinceId === id) onSelectProvince?.(null);
      onChanged();
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err, 'Failed to delete province'));
    }
  };

  const createModal = (
    <CreateProvinceModal
      open={showCreate}
      onClose={() => setShowCreate(false)}
      onCreated={onChanged}
    />
  );

  const panels = (
    <>
      {createModal}
      {viewProvince ? (
        <ProvinceDetailPanel province={viewProvince} onClose={() => setViewProvince(null)} />
      ) : null}
      {editProvince ? (
        <ProvinceEditPanel
          province={editProvince}
          onClose={() => setEditProvince(null)}
          onSaved={onChanged}
        />
      ) : null}
    </>
  );

  if (variant === 'bar') {
    return (
      <div className="min-w-0">
        <div className="flex items-center gap-3">
          <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
            Coverage
          </span>
          <ScrollableTabStrip
            className="min-w-0 flex-1"
            scrollerClassName="flex items-center gap-1.5 pb-0.5"
            ariaLabel="Coverage areas"
          >
            {onSelectProvince ? (
              <button
                type="button"
                className={cn(
                  'shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition',
                  !selectedProvinceId
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80',
                )}
                onClick={() => onSelectProvince(null)}
                aria-pressed={!selectedProvinceId}
              >
                All areas
              </button>
            ) : null}

            {isLoading ? (
              <Loader2 className="ml-2 h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
            ) : null}

            {provinces.map((p) => {
              const selected = selectedProvinceId === p.id;
              const menuOpen = menuProvinceId === p.id;
              return (
                <div key={p.id} className="relative shrink-0">
                  <div
                    className={cn(
                      'flex items-center gap-0.5 rounded-full pl-3 transition',
                      selected
                        ? 'bg-[hsl(215,45%,22%)] text-white'
                        : 'bg-slate-100 text-slate-800 hover:bg-slate-200/80',
                    )}
                  >
                    <button
                      type="button"
                      className="max-w-[11rem] truncate py-1.5 pr-1 text-left text-xs font-medium"
                      onClick={() =>
                        onSelectProvince?.(selected ? null : { id: p.id, name: p.name })
                      }
                      aria-pressed={selected}
                      title={`${p.name} · ${p.leader.name} · ${p.branchCount} cells`}
                    >
                      {p.name}
                      <span
                        className={cn(
                          'ml-1.5 tabular-nums',
                          selected ? 'text-white/70' : 'text-slate-500',
                        )}
                      >
                        {p.branchCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      className={cn(
                        'mr-1 rounded-full p-1 transition',
                        selected ? 'hover:bg-white/15' : 'hover:bg-slate-300/50',
                      )}
                      aria-label={`${p.name} actions`}
                      aria-expanded={menuOpen}
                      data-province-menu-trigger=""
                      onClick={(event) => {
                        if (menuOpen) {
                          setMenuProvinceId(null);
                          setMenuPos(null);
                          return;
                        }
                        const rect = event.currentTarget.getBoundingClientRect();
                        const menuW = 152;
                        const menuH = 118;
                        const margin = 8;
                        let left = Math.max(margin, Math.min(rect.left, window.innerWidth - menuW - margin));
                        let top = rect.bottom + 4;
                        if (top + menuH > window.innerHeight - margin) {
                          top = Math.max(margin, rect.top - menuH - 4);
                        }
                        setMenuProvinceId(p.id);
                        setMenuPos({ top, left });
                      }}
                    >
                      <MoreHorizontal className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {menuOpen && menuPos && typeof document !== 'undefined'
                    ? createPortal(
                        <div
                          ref={menuRef}
                          className="fixed z-[140] min-w-[9.5rem] overflow-hidden rounded-lg border border-border/80 bg-background py-1 shadow-lg"
                          style={{ top: menuPos.top, left: menuPos.left }}
                          role="menu"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-muted"
                            onClick={() => {
                              setMenuProvinceId(null);
                              setMenuPos(null);
                              setViewProvince(p);
                            }}
                          >
                            <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                            View
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-muted"
                            onClick={() => {
                              setMenuProvinceId(null);
                              setMenuPos(null);
                              setEditProvince(p);
                            }}
                          >
                            <StickyNote className="h-3.5 w-3.5 text-muted-foreground" />
                            Edit
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-destructive hover:bg-muted"
                            onClick={() => {
                              setMenuProvinceId(null);
                              setMenuPos(null);
                              void remove(p.id, p.name);
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        </div>,
                        document.body,
                      )
                    : null}
                </div>
              );
            })}

            {!hideCreateChip ? (
              <button
                type="button"
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-slate-400 hover:bg-slate-50 hover:text-slate-900"
                onClick={openCreate}
              >
                <Plus className="h-3.5 w-3.5" />
                Province
              </button>
            ) : null}
          </ScrollableTabStrip>
        </div>
        {panels}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border/80 pb-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold tracking-tight text-slate-900">Provinces</h3>
          <p className="text-[11px] text-muted-foreground">
            {provinces.length} region{provinces.length === 1 ? '' : 's'} · click to filter
          </p>
        </div>
        <Button type="button" size="sm" className="h-8 shrink-0" onClick={openCreate}>
          <Plus className="mr-1 h-3.5 w-3.5" />
          Create province
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto py-2">
        {onSelectProvince ? (
          <button
            type="button"
            className={cn(
              'flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm transition',
              !selectedProvinceId
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-muted/70',
            )}
            onClick={() => onSelectProvince(null)}
            aria-pressed={!selectedProvinceId}
          >
            <span className="font-medium">All cells</span>
          </button>
        ) : null}

        {isLoading && (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        )}

        {provinces.map((p) => {
          const selected = selectedProvinceId === p.id;
          return (
            <div
              key={p.id}
              className={cn(
                'group rounded-md px-1 py-0.5 transition',
                selected ? 'bg-primary/8' : 'hover:bg-muted/50',
              )}
            >
              <div className="flex items-start gap-1">
                <button
                  type="button"
                  className="min-w-0 flex-1 rounded-md px-1.5 py-2 text-left"
                  onClick={() =>
                    onSelectProvince?.(selected ? null : { id: p.id, name: p.name })
                  }
                  aria-pressed={selected}
                >
                  <p
                    className={cn(
                      'truncate text-sm font-medium',
                      selected ? 'text-primary' : 'text-slate-900',
                    )}
                  >
                    {p.name}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {p.leader.name} · {p.branchCount} cell{p.branchCount === 1 ? '' : 's'}
                  </p>
                  <p className="mt-0.5 line-clamp-1 text-[10px] text-muted-foreground/90">
                    {p.postcodes.join(', ') || 'No postcodes'}
                  </p>
                </button>
                <div className="flex shrink-0 items-center gap-0.5 pt-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-muted-foreground"
                    aria-label={`View ${p.name}`}
                    onClick={() => setViewProvince(p)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-muted-foreground"
                    aria-label={`Edit ${p.name}`}
                    onClick={() => setEditProvince(p)}
                  >
                    <StickyNote className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-destructive"
                    aria-label={`Delete ${p.name}`}
                    onClick={() => void remove(p.id, p.name)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          );
        })}

        {!isLoading && provinces.length === 0 && (
          <p className="px-2 py-6 text-sm text-muted-foreground">
            No provinces yet. Create one to organize cells by area.
          </p>
        )}
      </div>
      {panels}
    </div>
  );
}
