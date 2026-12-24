import { Link } from 'react-router-dom';
import { BRAND } from '../shared/config/brand';
import './HomeHero.css';

type HomeHeroProps = {
  title?: string;
  subtitle?: string;
};

export function HomeHero({
  title = BRAND.tagline,
  subtitle = `${BRAND.seller}，${BRAND.delivery}。付款后拿到链接和提取码。`,
}: HomeHeroProps) {
  return (
    <section className="home-hero" aria-labelledby="home-hero-title">
      <p className="home-hero__brand">
        <strong>{BRAND.name}</strong>
        <span>{BRAND.domain}</span>
      </p>

      <h1 id="home-hero-title" className="home-hero__title">
        {title}
      </h1>
      <p className="home-hero__subtitle">{subtitle}</p>

      <div className="home-hero__actions">
        <Link to="/resources" className="home-hero__cta">
          看全部货源
        </Link>
        <Link to="/vip" className="home-hero__link">
          会员价
        </Link>
      </div>
      <p className="home-hero__note">单买价、会员价分开标</p>
    </section>
  );
}
