import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { http } from '../../shared/api/http';
import { hasUserSession } from '../auth/authStore';
import { Button } from '../../shared/ui/Button';
import './FavoriteButton.css';

type FavoriteButtonProps = {
  resourceId: number | string;
  initiallyFavorited?: boolean;
  onFavorited?: () => void;
};

export function FavoriteButton({ resourceId, initiallyFavorited = false, onFavorited }: FavoriteButtonProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [favorited, setFavorited] = useState(initiallyFavorited);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  async function handleFavorite() {
    if (!hasUserSession()) {
      navigate(`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }

    setSubmitting(true);
    setErrorMessage('');

    try {
      await http.post(`/resources/${resourceId}/favorite`);
      setFavorited(true);
      onFavorited?.();
    } catch {
      setErrorMessage('收藏失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="favorite-button">
      <Button type="button" variant="secondary" onClick={handleFavorite} disabled={submitting || favorited}>
        {favorited ? '已收藏' : submitting ? '收藏中...' : '收藏'}
      </Button>
      {errorMessage ? <p className="favorite-button__error" role="alert">{errorMessage}</p> : null}
    </div>
  );
}
