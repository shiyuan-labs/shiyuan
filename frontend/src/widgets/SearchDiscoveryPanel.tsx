export function SearchDiscoveryPanel() {
  return (
    <aside className="search-discovery-panel" aria-label="联合探索">
      <section className="search-discovery-panel__card" aria-labelledby="topic-discovery-title">
        <p className="search-discovery-panel__eyebrow">Secondary panel</p>
        <h2 id="topic-discovery-title">专题探索</h2>
        <p>按场景继续探索热门源码专题、行业模板专题与实战教程专题。</p>
      </section>

      <section className="search-discovery-panel__card" aria-labelledby="bundle-discovery-title">
        <p className="search-discovery-panel__eyebrow">Bundle discovery</p>
        <h2 id="bundle-discovery-title">组合包推荐</h2>
        <p>将相关资源打包承接，优先推荐适合快速落地的组合包。</p>
      </section>
    </aside>
  );
}
