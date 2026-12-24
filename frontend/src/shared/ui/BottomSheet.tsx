import { useEffect, useRef, type PropsWithChildren, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { useBodyScrollLock } from './useBodyScrollLock';
import './ui.css';

type BottomSheetProps = PropsWithChildren<{
  open: boolean;
  onClose: () => void;
  title?: string;
  full?: boolean;
  showClose?: boolean;
  footer?: ReactNode;
}>;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function BottomSheet({ open, onClose, title, full = false, showClose = false, footer, children }: BottomSheetProps) {
  const panelRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;

    const previousFocus = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab' || !panelRef.current) return;

      const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (nodes.length === 0) {
        event.preventDefault();
        return;
      }

      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus?.();
    };
  }, [open]);

  if (!open) {
    return null;
  }

  return createPortal(
    <div className="ui-bottom-sheet" role="presentation">
      <button className="ui-bottom-sheet__backdrop" type="button" aria-label="关闭弹层" onClick={onClose} />
      <section
        ref={panelRef}
        className={`ui-bottom-sheet__panel${full ? ' ui-bottom-sheet__panel--full' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title ?? '底部弹层'}
        tabIndex={-1}
      >
        <div className="ui-bottom-sheet__handle" aria-hidden="true" />
        {title ? (
          <div className="ui-bottom-sheet__header">
            <h2 className="ui-bottom-sheet__title">{title}</h2>
            {full || showClose ? (
              <button type="button" className="ui-bottom-sheet__close" onClick={onClose} aria-label="关闭">
                <Icon name="close" size={20} />
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="ui-bottom-sheet__content">{children}</div>
        {footer ? <div className="ui-bottom-sheet__footer">{footer}</div> : null}
      </section>
    </div>,
    document.body,
  );
}
