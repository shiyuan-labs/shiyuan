import type { ReactNode } from 'react';
import './ui.css';

type PageStateVariant = 'loading' | 'empty' | 'error';

type PageStateProps = {
  variant: PageStateVariant;
  title: string;
  description?: string;
  action?: ReactNode;
};

export function PageState({ variant, title, description, action }: PageStateProps) {
  return (
    <section className={`ui-page-state ui-page-state--${variant}`} aria-live="polite">
      {variant === 'loading' ? (
        <div className="ui-page-state__loading" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      ) : null}
      <h2 className="ui-page-state__title">{title}</h2>
      {description ? <p className="ui-page-state__description">{description}</p> : null}
      {action ? <div className="ui-page-state__action">{action}</div> : null}
    </section>
  );
}
