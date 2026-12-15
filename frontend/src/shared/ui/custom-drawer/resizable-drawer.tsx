import React from 'react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@shared/ui';
import { cn } from '@shared/lib/utils';

const DEFAULT_WIDTH = 480;
const MIN_WIDTH = 384;
const MAX_VIEWPORT_RATIO = 0.9;
const KEYBOARD_STEP = 24;
const STORAGE_PREFIX = 'resizable-drawer-width:';

type ResizableDrawerProps = {
  drawerTitle?: string;
  drawerDescription?: string;
  handleOpen?: (open: boolean) => void;
  isOpen?: boolean;
  children?: React.ReactNode;
  /** The drawer slides in from the left or the right edge. */
  direction?: 'left' | 'right';
  /** Width in pixels when the user has not resized it yet (and after a double click). */
  defaultWidth?: number;
  minWidth?: number;
  /**
   * Remembers the chosen width in the browser under this key, so each drawer
   * keeps its own size. Without a key the width resets every time it opens.
   */
  storageKey?: string;
};

const maxAllowedWidth = (minWidth: number) =>
  Math.max(minWidth, Math.floor(window.innerWidth * MAX_VIEWPORT_RATIO));

const clampWidth = (width: number, minWidth: number) =>
  Math.min(Math.max(width, minWidth), maxAllowedWidth(minWidth));

const readStoredWidth = (storageKey?: string): number | null => {
  if (!storageKey) return null;
  try {
    const stored = Number(window.localStorage.getItem(STORAGE_PREFIX + storageKey));
    return Number.isFinite(stored) && stored > 0 ? stored : null;
  } catch {
    return null;
  }
};

const storeWidth = (storageKey: string | undefined, width: number) => {
  if (!storageKey) return;
  try {
    window.localStorage.setItem(STORAGE_PREFIX + storageKey, String(Math.round(width)));
  } catch {
    // Private mode or full storage: the size is simply not remembered.
  }
};

/**
 * Same look as CustomDrawer, with a handle on its inner edge: drag it (or use
 * the arrow keys once focused) to resize, double click to go back to the
 * default width.
 */
const ResizableDrawer: React.FC<ResizableDrawerProps> = ({
  drawerTitle,
  drawerDescription,
  children,
  isOpen,
  handleOpen,
  direction = 'right',
  defaultWidth = DEFAULT_WIDTH,
  minWidth = MIN_WIDTH,
  storageKey,
}) => {
  const [width, setWidth] = React.useState(() =>
    clampWidth(readStoredWidth(storageKey) ?? defaultWidth, minWidth),
  );
  const [isDragging, setIsDragging] = React.useState(false);
  const widthRef = React.useRef(width);
  widthRef.current = width;

  // A window that shrank while the drawer was closed must not leave it wider than the screen.
  React.useEffect(() => {
    if (!isOpen) return;
    const keepInside = () => setWidth((current) => clampWidth(current, minWidth));
    keepInside();
    window.addEventListener('resize', keepInside);
    return () => window.removeEventListener('resize', keepInside);
  }, [isOpen, minWidth]);

  const resizeTo = (next: number) => setWidth(clampWidth(next, minWidth));

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    resizeTo(direction === 'right' ? window.innerWidth - event.clientX : event.clientX);
  };

  const stopDragging = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setIsDragging(false);
    storeWidth(storageKey, widthRef.current);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    // Arrow towards the screen centre widens the drawer, away from it narrows it.
    const towardsCentre = (event.key === 'ArrowLeft') === (direction === 'right');
    const next = widthRef.current + (towardsCentre ? KEYBOARD_STEP : -KEYBOARD_STEP);
    const clamped = clampWidth(next, minWidth);
    setWidth(clamped);
    storeWidth(storageKey, clamped);
  };

  const handleDoubleClick = () => {
    const reset = clampWidth(defaultWidth, minWidth);
    setWidth(reset);
    storeWidth(storageKey, reset);
  };

  return (
    <Sheet open={isOpen} onOpenChange={handleOpen}>
      <SheetContent
        className={cn(
          'z-50 bg-white border-l border-gray-100 shadow-2xl rounded-l-2xl',
          // The base sheet caps its width at max-w-sm: lift the cap, the width comes from the style.
          'data-[side=left]:sm:max-w-none data-[side=right]:sm:max-w-none',
          direction === 'left' && 'rounded-l-none rounded-r-2xl border-l-0 border-r',
        )}
        side={direction}
        style={{
          width,
          maxWidth: '100vw',
          boxShadow:
            direction === 'right'
              ? '-4px 0 24px rgba(23, 85, 236, 0.08)'
              : '4px 0 24px rgba(23, 85, 236, 0.08)',
        }}
      >
        <div
          role="separator"
          aria-orientation="vertical"
          aria-valuenow={width}
          aria-valuemin={minWidth}
          aria-valuemax={maxAllowedWidth(minWidth)}
          tabIndex={0}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={stopDragging}
          onPointerCancel={stopDragging}
          onKeyDown={handleKeyDown}
          onDoubleClick={handleDoubleClick}
          className={cn(
            'group absolute inset-y-0 z-10 flex w-3 touch-none select-none items-center justify-center outline-none',
            'cursor-col-resize',
            direction === 'right' ? '-left-1.5' : '-right-1.5',
          )}
        >
          <span
            className={cn(
              'h-12 w-1 rounded-full bg-gray-300 transition-colors',
              'group-hover:bg-[#1755EC] group-focus-visible:bg-[#1755EC]',
              isDragging && 'bg-[#1755EC]',
            )}
          />
        </div>

        <SheetHeader className="pb-4 border-b border-gray-100">
          <SheetTitle className="text-xl font-semibold text-gray-900">{drawerTitle}</SheetTitle>
          <SheetDescription className="text-sm text-gray-500 mt-1">
            {drawerDescription}
          </SheetDescription>
        </SheetHeader>
        <div
          // While dragging, an iframe (PDF preview) under the cursor would swallow the pointer events.
          className={cn('overflow-y-auto flex-1 px-4 py-4', isDragging && 'pointer-events-none')}
        >
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default ResizableDrawer;
