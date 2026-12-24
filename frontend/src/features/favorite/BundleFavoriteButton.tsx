import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toggleBundleFavorite } from '../../entities/bundle/api';
import { hasUserSession } from '../auth/authStore';
import { Button } from '../../shared/ui/Button';
import '../favorite/FavoriteButton.css';

type BundleFavoriteButtonProps = {
  bundleId: number;
  initiallyFavorited?: boolean;
};

export function BundleFavoriteButton({ bundleId, initiallyFavorited = false }: BundleFavoriteButtonProps) {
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
      const result = await toggleBundleFavorite(bundleId);
      setFavorited(result.favorited);
    } catch {
      setErrorMessage('收藏失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="favorite-button">
      <Button
        type="button"
        variant="secondary"
        onClick={handleFavorite}
        disabled={submitting}
        aria-pressed={favorited}
      >
        {submitting ? '处理中...' : favorited ? '已收藏组合包' : '收藏组合包'}
      </Button>
      {errorMessage ? <p className="favorite-button__error" role="alert">{errorMessage}</p> : null}
    </div>
  );
}
