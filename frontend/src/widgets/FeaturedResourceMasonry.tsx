import type { ResourceCardData } from '../entities/resource/types';
import { ResourceCard } from './ResourceCard';
import './FeaturedResourceMasonry.css';

type FeaturedResourceMasonryProps = {
  resources: ResourceCardData[];
};

export function FeaturedResourceMasonry({ resources }: FeaturedResourceMasonryProps) {
  if (resources.length === 0) {
    return null;
  }

  return (
    <div className="featured-resource-grid" aria-label="精选资源">
      {resources.map((resource) => (
        <ResourceCard key={resource.id} resource={resource} />
      ))}
    </div>
  );
}
