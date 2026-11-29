import { spoilerKeys } from '@ge/domain';
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { ImageRead } from '@/api/assets.ts';
import { cn } from '@/lib/utils.ts';
import { RichTextView } from '@/richtext/rich-text-view.tsx';
import { useReducedMotion } from '@/state/quality.ts';
import { Credit } from './image-figure.tsx';

/** How far a finger must travel sideways, more than up or down, to go to the next image. */
const SWIPE_MIN_PX = 50;

/**
 * An object's pictures over the whole window (D-64): the one clicked, fitted to the screen,
 * with its caption and credit under it. The arrow keys, the side buttons or a swipe go through
 * the others; Escape, the close button or a click on the dark backdrop closes it, and the
 * panel and the camera are as they were. A click (or tap) on a picture bigger than the screen
 * shows it at its full size, to scroll around; another click fits it again.
 *
 * `images` holds only what the reader may see: a hidden spoiler is left out, so the arrows
 * never lead to one. While this is open the 3D view renders on demand as always, so nothing
 * moves under it and the GPU stays idle (rendering.md §2).
 */
export function ImageViewer({
  entityId,
  images,
  index,
  onIndexChange,
  onClose,
  returnFocusTo,
}: {
  entityId: string;
  images: readonly ImageRead[];
  /** The button that opened it, focused again on closing. */
  returnFocusTo?: HTMLElement | null;
  /** The image shown, or null while closed. */
  index: number | null;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const image = index === null ? undefined : images[index];
  const count = images.length;
  const step = (by: number) => {
    if (index === null || count < 2) return;
    onIndexChange((index + by + count) % count);
  };
  return (
    <DialogPrimitive.Root
      open={image !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/90 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // No Radix trigger opens it, so focus goes back by hand to the picture that did.
          onCloseAutoFocus={(event) => {
            if (!returnFocusTo?.isConnected) return;
            event.preventDefault();
            returnFocusTo.focus();
          }}
          className="fixed inset-0 z-50 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0"
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') step(-1);
            else if (event.key === 'ArrowRight') step(1);
            else return;
            event.preventDefault();
          }}
          data-testid="image-viewer"
        >
          {image !== undefined && index !== null && (
            <>
              <DialogPrimitive.Title className="sr-only">
                {count > 1 ? `Image ${String(index + 1)} of ${String(count)}` : 'Image'}
              </DialogPrimitive.Title>
              <div className="flex h-12 shrink-0 items-center justify-between px-3">
                <span className="text-sm text-white/70" aria-hidden>
                  {count > 1 ? `${String(index + 1)} / ${String(count)}` : ''}
                </span>
                <DialogPrimitive.Close
                  className="flex size-10 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
                  aria-label="Close"
                  title="Close (Esc)"
                >
                  <X aria-hidden className="size-5" />
                </DialogPrimitive.Close>
              </div>
              {/* Keyed by the image, so its zoom and its play choice start afresh. */}
              <Stage
                key={`${image.assetId}/${image.role}`}
                image={image}
                onStep={count > 1 ? step : undefined}
                onClose={onClose}
              />
              <Caption entityId={entityId} image={image} />
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** The picture, between the previous and next buttons, fitted or at full size. */
function Stage({
  image,
  onStep,
  onClose,
}: {
  image: ImageRead;
  onStep: ((by: number) => void) | undefined;
  onClose: () => void;
}) {
  const { asset } = image;
  const reducedMotion = useReducedMotion();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const moving = asset.urls.animated;
  // An animation plays here, as the cover does (D-54), unless the reader asked for less motion.
  const playing = moving !== undefined && (chosen ?? !reducedMotion);
  const [zoomed, setZoomed] = useState(false);
  // Whether the fitted picture is smaller than its file: only then does a click zoom it.
  const [canZoom, setCanZoom] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  // Where the click landed, as a fraction of the picture, so zooming keeps that spot in view.
  const focus = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const measure = () => {
    const element = picture.current;
    if (!element || zoomed) return;
    setCanZoom(
      element.naturalWidth > element.clientWidth + 1 ||
        element.naturalHeight > element.clientHeight + 1,
    );
  };

  // Turning a phone or resizing the window changes whether the fitted picture is shrunk.
  useEffect(() => {
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
    };
  });

  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box || !zoomed) return;
    // Scroll so the spot that was clicked sits in the middle of the window.
    box.scrollLeft = focus.current.x * box.scrollWidth - box.clientWidth / 2;
    box.scrollTop = focus.current.y * box.scrollHeight - box.clientHeight / 2;
  }, [zoomed]);

  const onPointerDown = (event: PointerEvent) => {
    swipe.current =
      event.pointerType === 'touch' && !zoomed ? { x: event.clientX, y: event.clientY } : null;
  };
  const onPointerUp = (event: PointerEvent) => {
    const start = swipe.current;
    swipe.current = null;
    if (!start || !onStep) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy)) onStep(dx < 0 ? 1 : -1);
  };

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scroller}
        className={cn(
          'absolute inset-0 flex',
          zoomed ? 'overflow-auto' : 'touch-none items-center justify-center overflow-hidden p-2',
        )}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          swipe.current = null;
        }}
        onClick={(event) => {
          // The dark space around the picture closes, as the backdrop does.
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <img
          ref={picture}
          src={playing ? moving : asset.urls.display}
          alt={asset.altText ?? ''}
          width={asset.width}
          height={asset.height}
          onLoad={measure}
          className={cn(
            'select-none',
            zoomed
              ? 'm-auto max-w-none cursor-zoom-out'
              : 'h-auto max-h-full w-auto max-w-full object-contain',
            !zoomed && canZoom && 'cursor-zoom-in',
          )}
          draggable={false}
          data-zoomed={zoomed ? '' : undefined}
          data-animation={moving === undefined ? undefined : playing ? 'playing' : 'paused'}
          onClick={(event) => {
            if (!zoomed && !canZoom) return;
            const rect = event.currentTarget.getBoundingClientRect();
            focus.current = {
              x: (event.clientX - rect.left) / rect.width,
              y: (event.clientY - rect.top) / rect.height,
            };
            setZoomed(!zoomed);
          }}
        />
      </div>
      {onStep && (
        <>
          <SideButton
            side="left"
            onClick={() => {
              onStep(-1);
            }}
          />
          <SideButton
            side="right"
            onClick={() => {
              onStep(1);
            }}
          />
        </>
      )}
      {moving !== undefined && (
        <button
          type="button"
          className="absolute bottom-3 left-3 flex size-9 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
          aria-label={playing ? 'Pause the animation' : 'Play the animation'}
          title={playing ? 'Pause' : 'Play'}
          onClick={() => {
            setChosen(!playing);
          }}
        >
          {playing ? (
            <Pause aria-hidden className="size-4" />
          ) : (
            <Play aria-hidden className="size-4" />
          )}
        </button>
      )}
    </div>
  );
}

function SideButton({ side, onClick }: { side: 'left' | 'right'; onClick: () => void }) {
  const Icon = side === 'left' ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      className={cn(
        'absolute top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white/80 hover:bg-black/80 hover:text-white',
        side === 'left' ? 'left-2' : 'right-2',
      )}
      aria-label={side === 'left' ? 'Previous image' : 'Next image'}
      title={side === 'left' ? 'Previous (←)' : 'Next (→)'}
      onClick={onClick}
    >
      <Icon aria-hidden className="size-6" />
    </button>
  );
}

/** The caption and credit, under the picture; a long caption scrolls on its own. */
function Caption({ entityId, image }: { entityId: string; image: ImageRead }) {
  const key = spoilerKeys.image(entityId, image.assetId, image.role);
  const { asset } = image;
  const caption = image.caption && image.caption.source.trim() !== '' ? image.caption : null;
  if (!caption && !asset.credit) return null;
  return (
    <div className="mx-auto flex max-h-[25vh] w-full max-w-3xl shrink-0 flex-col gap-1 overflow-y-auto px-4 py-3 text-center text-sm [&_[data-image-credit]]:text-white/60">
      {caption && <RichTextView value={caption} fieldKey={`${key}/caption`} inline />}
      {asset.credit && (
        <Credit credit={asset.credit} sourceUrl={asset.sourceUrl} license={asset.license} />
      )}
    </div>
  );
}
