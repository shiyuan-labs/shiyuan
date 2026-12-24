import { type FormEvent, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { http } from '../../shared/api/http';
import { hasUserSession } from '../auth/authStore';
import { Button } from '../../shared/ui/Button';
import { Card } from '../../shared/ui/Card';
import './CommentForm.css';

type CommentFormProps = {
  resourceId: number | string;
  onSubmitted?: () => void;
  canRate?: boolean;
};

export function CommentForm({ resourceId, onSubmitted, canRate = false }: CommentFormProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const loggedIn = hasUserSession();

  const [content, setContent] = useState('');
  const [rating, setRating] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedContent = content.trim();
    if (!trimmedContent) {
      setErrorMessage('请输入评论内容');
      return;
    }

    setSubmitting(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const response = await http.post<{ message?: string; moderationStatus?: string }>(`/resources/${resourceId}/comments`, {
        content: trimmedContent,
        ...(canRate && rating > 0 ? { rating } : {}),
      });
      setContent('');
      setRating(0);
      setSuccessMessage(response.data?.message ?? '评论已发布');
      if (response.data?.moderationStatus === 'Approved') onSubmitted?.();
    } catch (error) {
      setErrorMessage((error as { response?: { data?: { message?: string } } })?.response?.data?.message || '评论提交失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  const loginRedirectPath = `${location.pathname}${location.search}`;

  function handleLoginClick() {
    navigate(`/login?redirect=${encodeURIComponent(loginRedirectPath)}`);
  }

  if (!loggedIn) {
    return (
      <Card className="comment-form comment-form--login-gate" as="article">
        <h2>发表评论</h2>
        <p className="comment-form__login-prompt">
          登录后即可发表评论，分享你的使用体验或建议。
        </p>
        <Button type="button" onClick={handleLoginClick}>
          登录后发表评论
        </Button>
      </Card>
    );
  }

  return (
    <Card className="comment-form" as="article">
      <h2>发表评论</h2>
      <form onSubmit={handleSubmit} noValidate>
        {canRate ? (
          <div className="comment-form__rating">
            <span>评分（可选）</span>
            <div role="group" aria-label="评分">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  type="button"
                  key={star}
                  className={rating >= star ? 'comment-form__star comment-form__star--active' : 'comment-form__star'}
                  aria-label={`${star} 星`}
                  aria-pressed={rating === star}
                  onClick={() => setRating(star)}
                >
                  ★
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p className="comment-form__hint">购买该资源后可以评分。</p>
        )}
        <label htmlFor="comment-content">评论内容</label>
        <textarea
          id="comment-content"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="写下你的使用体验或建议"
          rows={4}
          maxLength={1000}
        />
        {errorMessage ? <p className="comment-form__error" role="alert">{errorMessage}</p> : null}
        {successMessage ? <p className="comment-form__success" role="status">{successMessage}</p> : null}
        <Button type="submit" disabled={submitting}>
          {submitting ? '提交中...' : '发表评论'}
        </Button>
      </form>
    </Card>
  );
}
