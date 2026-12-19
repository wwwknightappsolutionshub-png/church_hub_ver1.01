'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';

type ScrollableTabStripProps = {
  children: ReactNode;
  className?: string;
  scrollerClassName?: string;
  ariaLabel?: string;
  orientation?: 'horizontal' | 'vertical';
  tone?: 'default' | 'inverse';
};

export function ScrollableTabStrip({
  children,
  className,
  scrollerClassName,
  ariaLabel,
  orientation = 'horizontal',
  tone = 'default',
}: ScrollableTabStripProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canStart, setCanStart] = useState(false);
  const [canEnd, setCanEnd] = useState(false);
  const horizontal = orientation === 'horizontal';

  const update = useCallback(() => {
    const node = scrollerRef.current;
    if (!node) return;
    if (horizontal) {
      const max = node.scrollWidth - node.clientWidth;
      setCanStart(node.scrollLeft > 2);
      setCanEnd(max > 2 && node.scrollLeft < max - 2);
    } else {
      const max = node.scrollHeight - node.clientHeight;
      setCanStart(node.scrollTop > 2);
      setCanEnd(max > 2 && node.scrollTop < max - 2);
    }
  }, [horizontal]);

  useEffect(() => {
    const node = scrollerRef.current;
    if (!node) return;
    update();
    const onScroll = () => update();
    node.addEventListener('scroll', onScroll, { passive: true });
    const observer = new ResizeObserver(() => update());
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    window.addEventListener('resize', update);
    return () => {
      node.removeEventListener('scroll', onScroll);
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [update, children]);

  /** Vertical wheel over horizontal tab rows should scroll the page, not feel "stuck". */
  useEffect(() => {
    const node = scrollerRef.current;
    if (!node || !horizontal) return;

    const findVerticalScrollParent = (start: HTMLElement | null): HTMLElement | null => {
      let parent = start?.parentElement ?? null;
      while (parent) {
        const style = getComputedStyle(parent);
        const canScrollY =
          (style.overflowY === 'auto' ||
            style.overflowY === 'scroll' ||
            style.overflowY === 'overlay') &&
          parent.scrollHeight > parent.clientHeight + 1;
        if (canScrollY) return parent;
        if (parent.id === 'main-content') return parent;
        parent = parent.parentElement;
      }
      return document.getElementById('main-content');
    };

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const scrollParent = findVerticalScrollParent(node);
      if (!scrollParent) return;
      scrollParent.scrollTop += e.deltaY;
      e.preventDefault();
    };

    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [horizontal, children]);

  useEffect(() => {
    const node = scrollerRef.current;
    if (!node || horizontal) return;

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const maxY = node.scrollHeight - node.clientHeight;
      if (maxY <= 2) return;
      node.scrollTop += e.deltaY;
      e.preventDefault();
    };

    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [horizontal, children]);

  const scrollByDir = (dir: -1 | 1) => {
    const node = scrollerRef.current;
    if (!node) return;
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior: ScrollBehavior = reduceMotion ? 'auto' : 'smooth';
    if (horizontal) {
      node.scrollBy({ left: dir * Math.max(120, node.clientWidth * 0.6), behavior });
    } else {
      node.scrollBy({ top: dir * Math.max(80, node.clientHeight * 0.6), behavior });
    }
  };

  const overflow = canStart || canEnd;
  const chevronClass = cn(
    'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition',
    tone === 'inverse'
      ? 'text-white/80 hover:bg-white/10 hover:text-white disabled:text-white/25'
      : 'text-muted-foreground hover:bg-muted hover:text-foreground disabled:text-muted-foreground/30',
  );

  const StartIcon = horizontal ? ChevronLeft : ChevronUp;
  const EndIcon = horizontal ? ChevronRight : ChevronDown;

  return (
    <div
      className={cn(
        'flex min-w-0',
        horizontal ? 'items-center gap-1' : 'flex-col items-stretch gap-1',
        className,
      )}
    >
      {overflow ? (
        <button
          type="button"
          className={chevronClass}
          aria-label={horizontal ? 'Scroll tabs left' : 'Scroll tabs up'}
          disabled={!canStart}
          onClick={() => scrollByDir(-1)}
        >
          <StartIcon className="h-4 w-4" />
        </button>
      ) : null}
      <div
        ref={scrollerRef}
        className={cn(
          'tab-scroll-hide min-w-0 flex-1',
          horizontal
            ? 'tab-scroll-pan-x overflow-x-auto overflow-y-hidden'
            : 'tab-scroll-pan-y overflow-y-auto overflow-x-hidden',
          scrollerClassName,
        )}
        aria-label={ariaLabel}
      >
        {children}
      </div>
      {overflow ? (
        <button
          type="button"
          className={chevronClass}
          aria-label={horizontal ? 'Scroll tabs right' : 'Scroll tabs down'}
          disabled={!canEnd}
          onClick={() => scrollByDir(1)}
        >
          <EndIcon className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}
