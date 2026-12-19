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
    if (parent.id === mainContentId) return parent;
    parent = parent.parentElement;
  }
  return typeof document !== 'undefined' ? document.getElementById(mainContentId) : null;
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
        horizontal.scrollLeft += event.deltaX;
        event.preventDefault();
        return true;
      }
      return false;
    }
    if (absY > absX) {
      const scrollParent = findVerticalScrollParent(horizontal, mainContentId);
      if (scrollParent) {
        scrollParent.scrollTop += event.deltaY;
        event.preventDefault();
        return true;
      }
    }
    return false;
  }

  if (vertical && absY > absX) {
    const maxY = vertical.scrollHeight - vertical.clientHeight;
    if (maxY > 2) {
      vertical.scrollTop += event.deltaY;
      event.preventDefault();
      return true;
    }
  }

  return false;
}