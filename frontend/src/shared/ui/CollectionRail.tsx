import './CollectionRail.css';

export type CollectionRailChild = {
  key: string;
  label: string;
  count: number;
};

export type CollectionRailGroup = {
  key: string;
  label: string;
  count: number;
  children?: CollectionRailChild[];
};

type CollectionRailProps = {
  groups: CollectionRailGroup[];
  activeKey: string;
  onSelect: (key: string) => void;
  label?: string;
};

export function CollectionRail({ groups, activeKey, onSelect, label = '分类' }: CollectionRailProps) {
  return (
    <aside className="collection-rail" aria-label={label}>
      {groups.map((group) => {
        const groupActive = activeKey === group.key;
        const childActive = group.children?.some((child) => child.key === activeKey) ?? false;
        return (
          <div className="collection-rail__group" key={group.key}>
            <button
              type="button"
              className={[
                'collection-rail__item',
                groupActive ? 'collection-rail__item--active' : '',
                childActive ? 'collection-rail__item--group-active' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-pressed={groupActive}
              onClick={() => onSelect(group.key)}
            >
              <span>{group.label}</span>
              <span className="collection-rail__count">{group.count}</span>
            </button>

            {group.children?.length ? (
              <div className="collection-rail__children">
                {group.children.map((child) => (
                  <button
                    type="button"
                    key={child.key}
                    className={`collection-rail__child${
                      activeKey === child.key ? ' collection-rail__child--active' : ''
                    }`}
                    aria-pressed={activeKey === child.key}
                    onClick={() => onSelect(child.key)}
                  >
                    <span>{child.label}</span>
                    <span className="collection-rail__count">{child.count}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </aside>
  );
}
