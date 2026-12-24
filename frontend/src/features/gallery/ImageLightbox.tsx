import { useEffect, useRef } from 'react';
import { useSwipeNavigation } from '../../shared/hooks/useSwipeNavigation';
import './ImageLightbox.css';

type ImageLightboxProps = {
  images: string[];
  index: number;
  title?: string;
  onIndexChange: (index: number) => void;
  onClose: () => void;
};

export function ImageLightbox({ images, index, title, onIndexChange, onClose }: ImageLightboxProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  const previous = () => {
    if (images.length === 0) return;
    onIndexChange((index - 1 + images.length) % images.length);
  };
  const next = () => {
    if (images.length === 0) return;
    onIndexChange((index + 1) % images.length);
  };
  const swipe = useSwipeNavigation({
    onPrevious: previous,
    onNext: next,
    disabled: images.length <= 1,
  });

  useEffect(() => {
    restoreFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        previous();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        next();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      restoreFocusRef.current?.focus();
    };
  }, [index, onClose]);

  if (index < 0 || index >= images.length) return null;

  const image = images[index];
  const multiple = images.length > 1;

  return (
    <div
      className="image-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={title ? `${title} 预览图` : '图片预览'}
      onClick={onClose}
    >
      <div
        className={`image-lightbox__stage${swipe.dragging ? ' is-dragging' : ''}`}
        onClick={(event) => {
          event.stopPropagation();
          // The stage fills the viewport, so a click on empty space (rather
          // than the image or a control) is the backdrop click.
          if (event.target === event.currentTarget) {
            onClose();
          }
        }}
        {...swipe.handlers}
      >
        <img
          className="image-lightbox__image"
          src={image}
          alt={title ? `${title} 预览图 ${index + 1}` : `预览图 ${index + 1}`}
          draggable={false}
        />

        <button
          ref={closeButtonRef}
          type="button"
          className="image-lightbox__close"
          aria-label="关闭预览"
          onClick={(event) => {
            event.stopPropagation();
            onClose();
          }}
        >
          ×
        </button>

        {multiple ? (
          <>
            <button
              type="button"
              className="image-lightbox__nav image-lightbox__nav--prev"
              aria-label="上一张"
              onClick={(event) => {
                event.stopPropagation();
                previous();
              }}
            >
              ‹
            </button>
            <button
              type="button"
              className="image-lightbox__nav image-lightbox__nav--next"
              aria-label="下一张"
              onClick={(event) => {
                event.stopPropagation();
                next();
              }}
            >
              ›
            </button>
            <span className="image-lightbox__counter" aria-live="polite">
              {index + 1} / {images.length}
            </span>
            <span className="image-lightbox__hint">左右滑动切换</span>
          </>
        ) : null}
      </div>
    </div>
  );
}
