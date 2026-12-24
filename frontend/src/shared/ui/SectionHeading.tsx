import type { ReactNode } from 'react';
import './SectionHeading.css';

type SectionHeadingProps = {
  title: string;
  meta?: string;
  action?: ReactNode;
  className?: string;
  id?: string;
};

export function SectionHeading({ title, meta, action, className = '', id }: SectionHeadingProps) {
  return (
    <div className={`section-heading ${className}`.trim()}>
      <div className="section-heading__main">
        <h2 id={id} className="section-heading__title">{title}</h2>
        {meta ? <span className="section-heading__meta">{meta}</span> : null}
      </div>
      {action ? <div className="section-heading__action">{action}</div> : null}
    </div>
  );
}
