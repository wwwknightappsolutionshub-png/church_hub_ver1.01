/** Elements that participate in tab-strip wheel chaining (see TabStripWheelChain). */
export const TAB_STRIP_HORIZONTAL_SELECTOR = '.tab-scroll-pan-x, [data-tab-strip-scroll="horizontal"]';
export const TAB_STRIP_VERTICAL_SELECTOR = '.tab-scroll-pan-y, [data-tab-strip-scroll="vertical"]';

export function isTabStripWheelTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof HTMLElement)) return null;
  return (
    node.closest(TAB_STRIP_HORIZONTAL_SELECTOR) ??
    node.closest(TAB_STRIP_VERTICAL_SELECTOR)
  );
}

export function findVerticalScrollParent(
  start: HTMLElement | null,
  mainContentId = 'main-content',
): HTMLElement | null {
  let parent = start?.parentElement ?? null;
  while (parent) {
    const style = getComputedStyle(parent);
    const canScrollY =
      (style.overflowY === 'auto' ||
        style.overflowY === 'scroll' ||
        style.overflowY === 'overlay') &&
      parent.scrollHeight > parent.clientHeight + 1;
    if (canScrollY) return parent;
    if (parent.id === mainContentId) {
      return parent.scrollHeight > parent.clientHeight + 1 ? parent : null;
    }
    parent = parent.parentElement;
  }
  const main =
    typeof document !== 'undefined' ? document.getElementById(mainContentId) : null;
  if (main && main.scrollHeight > main.clientHeight + 1) return main;
  return null;
}

/** Apply wheel delta; returns whether scroll position changed. */
export function applyVerticalWheelScroll(el: HTMLElement, deltaY: number): boolean {
  if (!deltaY) return false;
  const max = el.scrollHeight - el.clientHeight;
  if (max <= 1) return false;
  const before = el.scrollTop;
  el.scrollTop = before + deltaY;
  return el.scrollTop !== before;
}

function chainVerticalWheelFrom(
  start: HTMLElement | null,
  deltaY: number,
  mainContentId: string,
): boolean {
  let node: HTMLElement | null = start;
  const visited = new Set<HTMLElement>();
  while (node && !visited.has(node)) {
    visited.add(node);
    if (applyVerticalWheelScroll(node, deltaY)) return true;
    if (node.id === mainContentId) break;
    node = findVerticalScrollParent(node.parentElement, mainContentId);
  }
  return false;
}

export function handleTabStripWheel(event: WheelEvent, mainContentId = 'main-content'): boolean {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;

  const horizontal = target.closest(TAB_STRIP_HORIZONTAL_SELECTOR) as HTMLElement | null;
  const vertical = horizontal
    ? null
    : (target.closest(TAB_STRIP_VERTICAL_SELECTOR) as HTMLElement | null);

  const absY = Math.abs(event.deltaY);
  const absX = Math.abs(event.deltaX);

  if (horizontal) {
    if (absX > absY) {
      const maxX = horizontal.scrollWidth - horizontal.clientWidth;
      if (maxX > 2) {
        const before = horizontal.scrollLeft;
        horizontal.scrollLeft += event.deltaX;
        if (horizontal.scrollLeft !== before) {
          event.preventDefault();
          return true;
        }
      }
      return false;
    }
    if (absY > absX) {
      const scrolled = chainVerticalWheelFrom(
        findVerticalScrollParent(horizontal.parentElement, mainContentId),
        event.deltaY,
        mainContentId,
      );
      if (scrolled) {
        event.preventDefault();
        return true;
      }
    }
    return false;
  }

  if (vertical && absY > absX) {
    if (applyVerticalWheelScroll(vertical, event.deltaY)) {
      event.preventDefault();
      return true;
    }
    const main =
      typeof document !== 'undefined' ? document.getElementById(mainContentId) : null;
    if (main && applyVerticalWheelScroll(main, event.deltaY)) {
      event.preventDefault();
      return true;
    }
    return false;
  }

  return false;
}