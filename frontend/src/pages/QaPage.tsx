import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  createPublicQuestion,
  fetchQuestions,
  searchQuestionResources,
  type PublicQuestion,
  type QuestionResourceOption,
} from '../entities/qa/api';
import { hasUserSession } from '../features/auth/authStore';
import { useQaPageConfig } from '../entities/pageConfig/pageConfigHooks';
import { Button } from '../shared/ui/Button';
import { Card } from '../shared/ui/Card';
import './QaPage.css';
import '../shared/styles/market-pages.css';
import { formatDateTime } from '../shared/format/date';

type QaState = {
  questions: PublicQuestion[];
  loading: boolean;
  errorMessage: string;
};

function isLoginRequiredError(error: unknown) {
  return typeof error === 'object' && error !== null && (error as { status?: number }).status === 401;
}

export default function QaPage() {
  const config = useQaPageConfig();
  const [state, setState] = useState<QaState>({ questions: [], loading: true, errorMessage: '' });
  const [resourceSearch, setResourceSearch] = useState('');
  const [resourceOptions, setResourceOptions] = useState<QuestionResourceOption[]>([]);
  const [resourceLoading, setResourceLoading] = useState(false);
  const [resourcePickerOpen, setResourcePickerOpen] = useState(false);
  const [selectedResource, setSelectedResource] = useState<QuestionResourceOption | null>(null);
  const [content, setContent] = useState('');
  const [formError, setFormError] = useState('');
  const [submitMessage, setSubmitMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const fetchSequenceRef = useRef(0);
  const resourceRequestRef = useRef(0);
  const submitInFlightRef = useRef(false);

  const runFetchQuestions = useCallback(async ({ clearQuestions = false }: { clearQuestions?: boolean } = {}) => {
    const requestSequence = fetchSequenceRef.current + 1;
    fetchSequenceRef.current = requestSequence;
    setState((current) => ({
      ...current,
      questions: clearQuestions ? [] : current.questions,
      loading: true,
      errorMessage: '',
    }));

    try {
      const questions = await fetchQuestions();
      if (fetchSequenceRef.current !== requestSequence) return false;
      const safeQuestions = Array.isArray(questions) ? questions : [];
      setState((current) => ({ ...current, questions: safeQuestions, loading: false, errorMessage: '' }));
      return true;
    } catch {
      if (fetchSequenceRef.current !== requestSequence) return false;
      setState({
        questions: [],
        loading: false,
        errorMessage: config.errorText,
      });
      return false;
    }
  }, [config.errorText]);

  useEffect(() => {
    queueMicrotask(() => {
      void runFetchQuestions();
    });
  }, [runFetchQuestions]);

  useEffect(() => {
    if (!resourcePickerOpen) return;
    const requestSequence = resourceRequestRef.current + 1;
    resourceRequestRef.current = requestSequence;
    setResourceLoading(true);
    const timer = window.setTimeout(() => {
      searchQuestionResources(resourceSearch)
        .then((options) => {
          if (resourceRequestRef.current === requestSequence) {
            setResourceOptions(options);
          }
        })
        .catch(() => {
          if (resourceRequestRef.current === requestSequence) {
            setResourceOptions([]);
          }
        })
        .finally(() => {
          if (resourceRequestRef.current === requestSequence) {
            setResourceLoading(false);
          }
        });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [resourceSearch, resourcePickerOpen]);

  async function refreshQuestionsAfterSubmit() {
    return runFetchQuestions({ clearQuestions: true });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitInFlightRef.current) return;

    const trimmedContent = content.trim();
    if (!trimmedContent) {
      setFormError(config.errorContentRequired);
      setSubmitMessage('');
      return;
    }

    if (!hasUserSession()) {
      setFormError(config.errorLoginRequired);
      setSubmitMessage('');
      return;
    }

    submitInFlightRef.current = true;
    setSubmitting(true);
    setFormError('');
    setSubmitMessage('');

    try {
      const result = await createPublicQuestion({ resourceId: selectedResource?.id, content: trimmedContent });
      setContent('');
      setSelectedResource(null);
      setResourceSearch('');
      const refreshed = await refreshQuestionsAfterSubmit();
      setSubmitMessage(refreshed ? (result.message || config.successSubmitMessage) : config.successSubmitRefreshFailed);
    } catch (error) {
      setFormError(isLoginRequiredError(error) ? config.errorLoginRequired : config.errorSubmitFailed);
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  }

  function chooseResource(resource: QuestionResourceOption) {
    setSelectedResource(resource);
    setResourceSearch('');
    setResourcePickerOpen(false);
    setFormError('');
  }

  return (
    <main className="qa-page">
      <section className="qa-page__hero" aria-labelledby="qa-title">
        <p className="qa-page__eyebrow">{config.heroEyebrow}</p>
        <h1 id="qa-title">{config.heroTitle}</h1>
        <p>{config.heroDescription}</p>
      </section>

      <div className="qa-page__body">
      <Card className="qa-page__form-card" as="article">
        <h2>{config.formTitle}</h2>
        {config.formDescription && <p>{config.formDescription}</p>}
        <form className="qa-page__form" onSubmit={handleSubmit} noValidate>
          <label htmlFor="qa-resource-search">{config.resourceIdLabel}</label>
          {selectedResource ? (
            <div className="qa-page__resource-selected">
              <span>{selectedResource.title}</span>
              <button
                type="button"
                onClick={() => {
                  setSelectedResource(null);
                  setResourcePickerOpen(true);
                }}
                disabled={submitting}
              >
                更换
              </button>
            </div>
          ) : (
            <div className="qa-page__resource-picker">
              <input
                id="qa-resource-search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={resourcePickerOpen}
                aria-controls="qa-resource-options"
                value={resourceSearch}
                onChange={(event) => {
                  setResourceSearch(event.target.value);
                  setResourcePickerOpen(true);
                }}
                onFocus={() => setResourcePickerOpen(true)}
                onBlur={() => window.setTimeout(() => setResourcePickerOpen(false), 150)}
                placeholder={config.resourceIdPlaceholder}
                autoComplete="off"
                disabled={submitting}
              />
              {resourcePickerOpen ? (
                <ul id="qa-resource-options" role="listbox" aria-label="关联资源">
                  {resourceLoading ? (
                    <li className="qa-page__resource-state">搜索中...</li>
                  ) : resourceOptions.length > 0 ? (
                    resourceOptions.map((resource) => (
                      <li key={resource.id}>
                        <button
                          type="button"
                          role="option"
                          aria-selected="false"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => chooseResource(resource)}
                        >
                          <strong>{resource.title}</strong>
                          <small>{resource.slug}</small>
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="qa-page__resource-state">未找到匹配资源</li>
                  )}
                </ul>
              ) : null}
            </div>
          )}
          <small className="qa-page__resource-hint">选填；支持按资源标题、简介和标签检索</small>

          <label htmlFor="qa-content">{config.contentLabel}</label>
          <textarea
            id="qa-content"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder={config.contentPlaceholder}
            rows={4}
            maxLength={2000}
            disabled={submitting}
          />

          {formError ? <p className="qa-page__form-error" role="alert">{formError}</p> : null}
          {submitMessage ? <p className="qa-page__form-success" role="status">{submitMessage}</p> : null}

          <Button type="submit" disabled={submitting}>
            {submitting ? config.submittingText : config.submitButtonText}
          </Button>
        </form>
      </Card>

      <div className="qa-page__feed">
      {state.errorMessage ? <p className="qa-page__state" role="alert">{state.errorMessage}</p> : null}
      {state.loading ? <p className="qa-page__state">{config.loadingText}</p> : null}
      {!state.loading && !state.errorMessage && state.questions.length === 0 ? (
        <p className="qa-page__state">{config.emptyText}</p>
      ) : null}

      {!state.loading && !state.errorMessage && state.questions.length > 0 ? (
        <ul className="qa-page__list" aria-label="公开问答列表">
          {state.questions.map((question) => {
            const answered = Boolean(question.reply.trim());
            return (
              <li key={question.id}>
                <Card className="qa-page__question" as="article">
                  <div className="qa-page__question-meta">
                    <span className={`qa-page__badge${answered ? ' qa-page__badge--answered' : ''}`}>
                      {answered ? config.badgeAnswered : config.badgePending}
                    </span>
                    {question.resourceTitle ? (
                      <span>{config.labelResource}：{question.resourceTitle}</span>
                    ) : question.resourceId ? (
                      <span>{config.labelResource} #{question.resourceId}</span>
                    ) : (
                      <span>{config.labelPublicQuestion}</span>
                    )}
                    <span>{question.userName}</span>
                    <time dateTime={question.createdAt}>{formatDateTime(question.createdAt, '近期提问')}</time>
                  </div>
                  <h2>{question.content}</h2>
                  {answered ? (
                    <p className="qa-page__reply"><strong>{config.replyLabel}</strong>{question.reply}</p>
                  ) : (
                    <p className="qa-page__pending">{config.pendingMessage}</p>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      ) : null}
      </div>
      </div>
    </main>
  );
}
