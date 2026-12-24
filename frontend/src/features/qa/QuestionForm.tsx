import { type FormEvent, useState } from 'react';
import { http } from '../../shared/api/http';
import { Button } from '../../shared/ui/Button';
import { Card } from '../../shared/ui/Card';
import './QuestionForm.css';

type QuestionFormProps = {
  resourceId: number | string;
  onSubmitted?: () => void;
};

export function QuestionForm({ resourceId, onSubmitted }: QuestionFormProps) {
  const [content, setContent] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedContent = content.trim();
    if (!trimmedContent) {
      setErrorMessage('请输入提问内容');
      return;
    }

    setSubmitting(true);
    setErrorMessage('');

    try {
      await http.post(`/resources/${resourceId}/questions`, { content: trimmedContent });
      setContent('');
      onSubmitted?.();
    } catch {
      setErrorMessage('提问提交失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="question-form" as="article">
      <h2>向卖家提问</h2>
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="question-content">提问内容</label>
        <textarea
          id="question-content"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="例如：是否支持二次开发或商业授权？"
          rows={4}
          maxLength={2000}
        />
        {errorMessage ? <p className="question-form__error" role="alert">{errorMessage}</p> : null}
        <Button type="submit" disabled={submitting}>
          {submitting ? '提交中...' : '提交提问'}
        </Button>
      </form>
    </Card>
  );
}
