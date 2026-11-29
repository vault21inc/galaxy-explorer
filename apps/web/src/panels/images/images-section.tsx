import { isHidden, spoilerKeys } from '@ge/domain';
import { lazy, Suspense, useState } from 'react';
import type { ImageRead } from '@/api/assets.ts';
import { useSpoilerContext } from '@/richtext/spoiler-context.tsx';
import { useEditor } from '@/state/editor.ts';
import type { SectionProps } from '../types.ts';
import { ImageFigure } from './image-figure.tsx';
import { ImageViewer } from './image-viewer.tsx';

// The editor (and its picker) only in edit mode.
const ImagesEditor = lazy(() => import('./images-editor.tsx'));

/**
 * The Images section (M3-T7): the cover across the panel, then the gallery two to a row, each
 * with its credit. When reading it sits under the name, above the text, so it needs no
 * heading. A click on a picture opens it over the whole window (D-64). In edit mode, the
 * editor: add, caption, credit, cover, spoiler, remove.
 */
export function ImagesSection(props: SectionProps) {
  const editing = useEditor((state) => state.editing);
  if (editing) {
    return (
      <Suspense fallback={null}>
        <ImagesEditor {...props} />
      </Suspense>
    );
  }
  // Keyed by the entity, so a new selection never opens on the last one's picture.
  return <ImagesView key={props.entity.id} {...props} />;
}

function ImagesView({ entity }: SectionProps) {
  const { policy } = useSpoilerContext();
  // Which of `viewable` is open over the window, or null.
  const [open, setOpen] = useState<number | null>(null);
  // The picture's button that opened it, to give the focus back to.
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);
  const images = entity.images ?? [];
  // Redacted images arrive without their asset (spoilers=exclude); there's nothing to draw.
  const drawable = images.filter((image) => 'asset' in image);
  if (drawable.length === 0) return null;
  const cover = drawable.find((image) => image.role === 'cover');
  const gallery = drawable.filter((image) => image.role === 'gallery');
  // The viewer goes through the cover, then the gallery, leaving out hidden spoilers.
  const viewable = [...(cover ? [cover] : []), ...gallery].filter(
    (image) =>
      !isHidden(image.isSpoiler, spoilerKeys.image(entity.id, image.assetId, image.role), policy),
  );
  const opener = (image: ImageRead) => (trigger: HTMLElement) => {
    const at = viewable.indexOf(image);
    if (at < 0) return;
    setTrigger(trigger);
    setOpen(at);
  };
  return (
    <section aria-label="Images" data-tour="images">
      <div className="flex flex-col gap-3">
        {cover && <ImageFigure entityId={entity.id} image={cover} large onOpen={opener(cover)} />}
        {gallery.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {gallery.map((image) => (
              <ImageFigure
                key={`${image.assetId}/${image.role}`}
                entityId={entity.id}
                image={image}
                onOpen={opener(image)}
              />
            ))}
          </div>
        )}
      </div>
      <ImageViewer
        entityId={entity.id}
        images={viewable}
        // A spoiler hidden again, or an image removed, while it's open shortens the list.
        index={open !== null && open < viewable.length ? open : null}
        onIndexChange={setOpen}
        returnFocusTo={trigger}
        onClose={() => {
          setOpen(null);
        }}
      />
    </section>
  );
}
