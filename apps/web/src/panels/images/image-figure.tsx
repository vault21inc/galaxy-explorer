import { isHidden, spoilerKeys } from '@ge/domain';
import { EyeOff, Pause, Play } from 'lucide-react';
import { useState } from 'react';
import type { ImageRead } from '@/api/assets.ts';
import { cn } from '@/lib/utils.ts';
import { RichTextView } from '@/richtext/rich-text-view.tsx';
import { useSpoilerContext } from '@/richtext/spoiler-context.tsx';
import { useReducedMotion } from '@/state/quality.ts';

/**
 * One displayed image (ux.md §6, A5): the picture, its caption, and its credit, which is shown
 * wherever an image appears. A hidden spoiler image is blurred heavily under a "Spoiler" chip,
 * without caption or credit (the server's redaction drops them too); clicking it reveals that
 * image only.
 *
 * An animated GIF or WebP (D-54) plays as the cover, and stays still in the gallery, where
 * several at once would be a lot; a button over it plays or pauses it. A reader who asks
 * their system for reduced motion gets the still until they press play. Pausing shows the
 * still first frame, the `display` file, so playing again starts from the beginning.
 */
export function ImageFigure({
  entityId,
  image,
  large = false,
  onOpen,
}: {
  entityId: string;
  image: ImageRead;
  /** The cover: the display size across the panel. Gallery images use the thumbnail. */
  large?: boolean;
  /** Opens it over the whole window (D-64). Not offered while it's a hidden spoiler. */
  onOpen?: (trigger: HTMLElement) => void;
}) {
  const { policy, reveal, marked } = useSpoilerContext();
  const key = spoilerKeys.image(entityId, image.assetId, image.role);
  const hidden = isHidden(image.isSpoiler, key, policy);
  const { asset } = image;
  const reducedMotion = useReducedMotion();
  // null until the reader presses the button: then it's their choice, whatever the default.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const moving = asset.urls.animated;
  const playing = moving !== undefined && !hidden && (chosen ?? (large && !reducedMotion));
  const still = large ? asset.urls.display : asset.urls.thumb;
  return (
    <figure
      className={cn(
        'flex flex-col gap-1',
        image.isSpoiler && marked && 'spoiler-marked rounded p-1',
      )}
      data-spoiler-marked={image.isSpoiler && marked ? '' : undefined}
    >
      <div className="relative overflow-hidden rounded-md bg-muted">
        <img
          src={playing ? moving : still}
          alt={hidden ? '' : (asset.altText ?? '')}
          width={asset.width}
          height={asset.height}
          loading="lazy"
          className={cn('h-auto w-full object-cover', hidden && 'scale-110 blur-2xl')}
          data-spoiler-hidden={hidden ? '' : undefined}
          data-animation={moving === undefined ? undefined : playing ? 'playing' : 'paused'}
        />
        {onOpen && !hidden && (
          // Over the picture rather than around it, so the play button can sit on top of it
          // without being a button inside a button.
          <button
            type="button"
            className="absolute inset-0 cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
            aria-label={asset.altText ? `View full size: ${asset.altText}` : 'View full size'}
            title="View full size"
            onClick={(event) => {
              onOpen(event.currentTarget);
            }}
          />
        )}
        {moving !== undefined && !hidden && (
          <button
            type="button"
            className="absolute bottom-1.5 left-1.5 flex size-7 items-center justify-center rounded-full bg-background/80 text-foreground hover:bg-background"
            aria-label={playing ? 'Pause the animation' : 'Play the animation'}
            title={playing ? 'Pause' : 'Play'}
            onClick={() => {
              setChosen(!playing);
            }}
          >
            {playing ? (
              <Pause aria-hidden className="size-3.5" />
            ) : (
              <Play aria-hidden className="size-3.5" />
            )}
          </button>
        )}
        {hidden && (
          <button
            type="button"
            className="absolute inset-0 flex items-center justify-center"
            title="Potential spoiler: click to reveal"
            aria-label="Potential spoiler image, hidden. Reveal it"
            onClick={() => {
              reveal(key);
            }}
          >
            <span className="flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5 text-xs">
              <EyeOff aria-hidden className="size-3" />
              Spoiler
            </span>
          </button>
        )}
      </div>
      {!hidden && image.caption && image.caption.source.trim() !== '' && (
        <figcaption className="text-xs">
          <RichTextView value={image.caption} fieldKey={`${key}/caption`} inline />
        </figcaption>
      )}
      {!hidden && asset.credit && (
        <Credit credit={asset.credit} sourceUrl={asset.sourceUrl} license={asset.license} />
      )}
    </figure>
  );
}

/** "© Ana · CC BY 4.0", linking to the source when there is one. */
export function Credit({
  credit,
  sourceUrl,
  license,
}: {
  credit: string;
  sourceUrl: string | null;
  license: string | null;
}) {
  const text = license ? `${credit} · ${license}` : credit;
  return (
    <p className="text-[11px] leading-tight text-muted-foreground" data-image-credit="">
      {sourceUrl ? (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer nofollow ugc"
          className="underline-offset-2 hover:underline"
        >
          {text}
        </a>
      ) : (
        text
      )}
    </p>
  );
}
