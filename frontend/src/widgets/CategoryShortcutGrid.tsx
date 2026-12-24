import { Link } from 'react-router-dom';
import { Icon } from '../shared/ui/Icon';
import './CategoryShortcutGrid.css';

type Category = {
  id: number | string;
  name: string;
  slug: string;
};

type CategoryShortcutGridProps = {
  categories: Category[];
};

export function CategoryShortcutGrid({ categories }: CategoryShortcutGridProps) {
  if (categories.length === 0) {
    return null;
  }

  return (
    <nav className="category-index" aria-label="分类快捷入口">
      {categories.map((category) => (
        <Link
          key={category.id}
          className="category-index__item"
          to={`/resources?category=${encodeURIComponent(category.slug)}`}
        >
          <span>{category.name}</span>
          <Icon name="arrow-right" size={16} />
        </Link>
      ))}
    </nav>
  );
}
