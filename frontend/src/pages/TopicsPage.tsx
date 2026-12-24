import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchTopics, type TopicPage } from '../entities/content/topicApi';
import { Card } from '../shared/ui/Card';
import { useTopicsPageConfig } from '../entities/pageConfig/pageConfigHooks';
import './TopicsPage.css';
import '../shared/styles/market-pages.css';

type TopicsState = {
  topics: TopicPage[];
  loading: boolean;
  errorMessage: string;
};

export default function TopicsPage() {
  const config = useTopicsPageConfig();
  const [state, setState] = useState<TopicsState>({ topics: [], loading: true, errorMessage: '' });

  useEffect(() => {
    let active = true;

    fetchTopics()
      .then((topics) => {
        if (active) setState({ topics, loading: false, errorMessage: '' });
      })
      .catch(() => {
        if (active) setState({ topics: [], loading: false, errorMessage: config.errorText });
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="topics-page">
      <section className="topics-page__hero" aria-labelledby="topics-title">
        <p className="topics-page__eyebrow">{config.heroEyebrow}</p>
        <h1 id="topics-title">{config.heroTitle}</h1>
        <p>{config.heroDescription}</p>
      </section>

      {state.errorMessage ? <p className="topics-page__state" role="alert">{state.errorMessage}</p> : null}
      {state.loading ? <p className="topics-page__state">{config.loadingText}</p> : null}
      {!state.loading && !state.errorMessage && state.topics.length === 0 ? (
        <p className="topics-page__state">{config.emptyText}</p>
      ) : null}

      {!state.loading && !state.errorMessage && state.topics.length > 0 ? (
        <ul className="topics-page__list" aria-label="专题列表">
          {state.topics.map((topic) => (
            <li key={topic.id}>
              <Card as="article" className="topics-page__card">
                {topic.coverImage ? (
                  <img src={topic.coverImage} alt="" className="topics-page__cover" loading="lazy" decoding="async" />
                ) : null}
                <div className="topics-page__card-body">
                  <div className="topics-page__badges" aria-label="专题标签">
                    {topic.isFeatured ? <span className="topics-page__badge topics-page__badge--featured">Featured</span> : null}
                    {topic.badge ? <span className="topics-page__badge">{topic.badge}</span> : null}
                  </div>
                  <h2>
                    <Link to={`/topics/${encodeURIComponent(topic.slug)}`}>{topic.title}</Link>
                  </h2>
                  {topic.summary ? <p>{topic.summary}</p> : null}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
