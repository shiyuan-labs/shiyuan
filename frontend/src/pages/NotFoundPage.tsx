import { Link } from 'react-router-dom';
import { useSeo } from '../shared/seo/seoStore';
import './LegalPage.css';

export default function NotFoundPage() {
  useSeo({
    title: '页面不存在',
    description: '你访问的页面不存在或已移动。',
    robots: 'noindex,nofollow',
  });

  return (
    <main className="legal-page">
      <header className="legal-page__head">
        <p className="legal-page__eyebrow">404</p>
        <h1>页面不存在</h1>
        <p className="legal-page__intro">链接可能已失效，或者资源已下架。</p>
      </header>
      <div className="legal-page__body">
        <section>
          <h2>下一步</h2>
          <p><Link to="/">返回首页</Link>，或去 <Link to="/resources">资源商城</Link> 看看。</p>
        </section>
      </div>
    </main>
  );
}
