import { Button } from '../../shared/ui/Button';

type SearchInputPanelProps = {
  value: string;
  recentSearches: string[];
  onChange: (keyword: string) => void;
  onSubmit: (keyword: string) => void;
  placeholder?: string;
};

export function SearchInputPanel({ value, recentSearches, onChange, onSubmit, placeholder = '搜索源码、模板、插件' }: SearchInputPanelProps) {
  function submitKeyword(nextKeyword: string) {
    const normalizedKeyword = nextKeyword.trim();
    if (!normalizedKeyword) {
      return;
    }

    onSubmit(normalizedKeyword);
  }

  return (
    <section className="search-input-panel" aria-labelledby="search-input-title">
      <h2 id="search-input-title">输入关键词</h2>
      <form
        className="search-input-panel__form"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          submitKeyword(value);
        }}
      >
        <label className="search-input-panel__label" htmlFor="search-keyword">
          搜索关键词
        </label>
        <input
          id="search-keyword"
          className="search-input-panel__input"
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
        />
        <Button type="submit">搜索</Button>
      </form>

      {!value.trim() && recentSearches.length > 0 ? (
        <div className="search-input-panel__recent" aria-label="最近搜索">
          <h3>最近搜索</h3>
          <div className="search-input-panel__chips">
            {recentSearches.map((search) => (
              <button
                type="button"
                className="search-input-panel__chip"
                key={search}
                onClick={() => submitKeyword(search)}
              >
                {search}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
