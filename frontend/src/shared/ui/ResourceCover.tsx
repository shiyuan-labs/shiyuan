import { useEffect, useState } from 'react';
import './ResourceCover.css';

type ResourceCoverProps = {
  title: string;
  category?: string;
  size?: 'grid' | 'row' | 'lead' | 'tile' | 'market' | 'feature';
  tone?: 0 | 1 | 2 | 3;
  className?: string;
  imageUrl?: string;
  priority?: boolean;
};

export function coverFallback(category?: string) {
  if (!category) return '/covers/bundle.jpg';
  if (category.includes('手游')) return '/covers/mobile.jpg';
  if (category.includes('端游')) return '/covers/pc.jpg';
  if (category.includes('源码') || category.includes('网站')) return '/covers/web.jpg';
  if (category.includes('教程')) return '/covers/guide.jpg';
  return '/covers/bundle.jpg';
}

function categoryGlyph(category?: string) {
  if (!category) return '源';
  if (category.includes('手游')) return '手';
  if (category.includes('端游')) return '端';
  if (category.includes('源码') || category.includes('网站')) return '源';
  if (category.includes('教程')) return '学';
  return category.slice(0, 1);
}

export function ResourceCover({
  title,
  category,
  size = 'grid',
  tone = 0,
  className = '',
  imageUrl,
  priority = false,
}: ResourceCoverProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const shortTitle = title.replace(/\s+/g, '').slice(0, 6);
  const label = size === 'tile' ? shortTitle : category || '货源';
  const hasImage = Boolean(imageUrl);

  useEffect(() => {
    setImageFailed(false);
  }, [imageUrl]);

  return (
    <div
      className={`resource-cover resource-cover--${size} resource-cover--tone-${tone}${hasImage ? ' resource-cover--photo' : ''} ${className}`.trim()}
      style={hasImage ? { backgroundImage: `url(${coverFallback(category)})` } : undefined}
    >
      {hasImage ? (
        <>
          {!imageFailed ? (
            <img
              className="resource-cover__image"
              src={imageUrl}
              alt=""
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
              onError={() => setImageFailed(true)}
            />
          ) : null}
          <span className="resource-cover__category">{category || '货源'}</span>
        </>
      ) : (
        <>
          <span className="resource-cover__brand">拾源</span>
          <span className="resource-cover__glyph" aria-hidden="true">{categoryGlyph(category)}</span>
          <span className="resource-cover__label">{label}</span>
          <span className="resource-cover__meta">{category || '货源'}</span>
          <span className="resource-cover__title">{title}</span>
        </>
      )}
    </div>
  );
}
