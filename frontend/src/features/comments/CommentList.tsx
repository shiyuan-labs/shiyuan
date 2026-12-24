import { useEffect, useState } from 'react';
import { http } from '../../shared/api/http';
import { Card } from '../../shared/ui/Card';
import { UserAvatar } from '../../shared/ui/UserAvatar';
import { VipBadge } from '../../shared/ui/VipBadge';
import { formatDateTime } from '../../shared/format/date';
import { getUserSession } from '../auth/authStore';
import './CommentList.css';

type Comment = {
  id: number | string;
  content: string;
  rating?: number | null;
  verifiedPurchase?: boolean;
  authorName?: string;
  authorAvatarUrl?: string;
  authorLevel?: number;
  authorAvatarFrameKey?: string;
  authorAvatarType?: string;
  authorAvatarKey?: string;
  authorIsVip?: boolean;
  isMine?: boolean;
  followUpContent?: string;
  followUpAt?: string | null;
  createdAt?: string;
  moderationReason?: string;
  pendingReview?: boolean;
};

type CommentListProps = {
  resourceId: number | string;
  /** Increment this to re-fetch (e.g., after submitting a new comment) */
  refreshKey?: number;
};

export function CommentList({ resourceId, refreshKey = 0 }: CommentListProps) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const [followUpFor, setFollowUpFor] = useState<number | string | null>(null);
  const [followUpContent, setFollowUpContent] = useState('');
  const [followUpSubmitting, setFollowUpSubmitting] = useState(false);
  const [followUpError, setFollowUpError] = useState('');
  const [deletingId, setDeletingId] = useState<number | string | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const loggedIn = Boolean(getUserSession());

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    http
      .get<Comment[]>(`/resources/${resourceId}/comments`)
      .then((res) => {
        if (active) {
          setComments(Array.isArray(res.data) ? res.data : []);
        }
      })
      .catch(() => {
        if (active) {
          setError('评论加载失败');
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [resourceId, refreshKey, refreshTick]);

  async function deleteComment(comment: Comment) {
    if (deletingId !== null || !window.confirm('确认删除这条评论？')) return;
    setDeletingId(comment.id);
    setDeleteError('');
    try {
      await http.delete(`/resources/${resourceId}/comments/${comment.id}`);
      setComments((current) => current.filter((item) => item.id !== comment.id));
    } catch {
      setDeleteError('删除评论失败，请稍后重试');
    } finally {
      setDeletingId(null);
    }
  }

  async function submitFollowUp(comment: Comment) {
    const content = followUpContent.trim();
    if (!content) {
      setFollowUpError('请输入追评内容');
      return;
    }

    setFollowUpSubmitting(true);
    setFollowUpError('');
    try {
      await http.post(`/resources/${resourceId}/comments/${comment.id}/follow-up`, { content });
      setFollowUpFor(null);
      setFollowUpContent('');
      setRefreshTick((value) => value + 1);
    } catch {
      setFollowUpError('追评提交失败，请稍后重试');
    } finally {
      setFollowUpSubmitting(false);
    }
  }

  if (loading) {
    return (
      <Card className="comment-list" as="article">
        <h2>用户评论</h2>
        <p className="comment-list__muted">加载中...</p>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="comment-list" as="article">
        <h2>用户评论</h2>
        <p className="comment-list__muted" role="alert">
          {error}
        </p>
      </Card>
    );
  }

  return (
    <Card className="comment-list" as="article">
      <h2>用户评论</h2>
      {comments.length === 0 ? (
        <p className="comment-list__muted">暂无评论，成为第一个评论者吧。</p>
      ) : (
        <ul className="comment-list__items">
          {comments.map((comment) => (
            <li key={comment.id} className={comment.pendingReview ? 'comment-list__item comment-list__item--pending' : 'comment-list__item'}>
              <div className="comment-list__item-header">
                <div className="comment-list__author">
                  <UserAvatar
                    name={comment.authorName || '匿名用户'}
                    avatarUrl={comment.authorAvatarUrl}
                    level={comment.authorLevel}
                    frameKey={comment.authorAvatarFrameKey}
                    isVip={comment.authorIsVip}
                  />
                  <strong>{comment.authorName || '匿名用户'}</strong>
                  {comment.authorLevel ? <span className="comment-list__level">Lv.{comment.authorLevel}</span> : null}
                  {comment.authorIsVip ? <VipBadge /> : null}
                  {comment.verifiedPurchase ? <span className="comment-list__verified">已验证购买</span> : null}
                  {comment.pendingReview ? (
                    <span className="comment-list__pending" title={comment.moderationReason || '审核通过后展示给其他用户'}>
                      审核中
                    </span>
                  ) : null}
                </div>
                {comment.createdAt ? (
                  <time dateTime={comment.createdAt}>{formatDateTime(comment.createdAt)}</time>
                ) : null}
              </div>
              {comment.rating ? <p className="comment-list__rating" aria-label={`${comment.rating} 星评分`}>{'★'.repeat(comment.rating)}{'☆'.repeat(5 - comment.rating)}</p> : null}
              <p className="comment-list__item-content">{comment.content}</p>
              {comment.followUpContent ? (
                <div className="comment-list__follow-up">
                  <strong>追评</strong>
                  {comment.followUpAt ? <time dateTime={comment.followUpAt}>{formatDateTime(comment.followUpAt)}</time> : null}
                  <p>{comment.followUpContent}</p>
                </div>
              ) : null}
              {loggedIn && comment.isMine && !comment.followUpContent && !comment.pendingReview ? (
                followUpFor === comment.id ? (
                  <div className="comment-list__follow-up-form">
                    <textarea
                      aria-label="追评内容"
                      rows={3}
                      maxLength={1000}
                      value={followUpContent}
                      onChange={(event) => setFollowUpContent(event.target.value)}
                      placeholder="补充使用体验或后续情况"
                    />
                    {followUpError ? <p className="comment-list__follow-up-error" role="alert">{followUpError}</p> : null}
                    <div>
                      <button type="button" disabled={followUpSubmitting} onClick={() => void submitFollowUp(comment)}>
                        {followUpSubmitting ? '提交中...' : '提交追评'}
                      </button>
                      <button type="button" disabled={followUpSubmitting} onClick={() => { setFollowUpFor(null); setFollowUpContent(''); setFollowUpError(''); }}>
                        取消
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="comment-list__owner-actions">
                    <button type="button" className="comment-list__follow-up-action" onClick={() => { setFollowUpFor(comment.id); setFollowUpContent(''); setFollowUpError(''); }}>
                      追评
                    </button>
                    <button
                      type="button"
                      className="comment-list__delete-action"
                      disabled={deletingId === comment.id}
                      onClick={() => void deleteComment(comment)}
                    >
                      {deletingId === comment.id ? '删除中...' : '删除'}
                    </button>
                  </div>
                )
              ) : loggedIn && comment.isMine ? (
                <div className="comment-list__owner-actions">
                  <button
                    type="button"
                    className="comment-list__delete-action"
                    disabled={deletingId === comment.id}
                    onClick={() => void deleteComment(comment)}
                  >
                    {deletingId === comment.id ? '删除中...' : '删除'}
                  </button>
                </div>
              ) : null}
              {deleteError ? <p className="comment-list__follow-up-error" role="alert">{deleteError}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
