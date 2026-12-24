import { useEffect, useState } from 'react';
import { fetchLeaderboard, type LeaderboardResponse } from '../../entities/growth/api';
import { createApiError } from '../../shared/api/http';
import { BottomSheet } from '../../shared/ui/BottomSheet';
import { UserAvatar } from '../../shared/ui/UserAvatar';
import { VipBadge } from '../../shared/ui/VipBadge';
import './growth.css';

type LeaderboardModalProps = {
  open: boolean;
  currentUserId: number;
  onClose: () => void;
};

export function LeaderboardModal({ open, currentUserId, onClose }: LeaderboardModalProps) {
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError('');
    fetchLeaderboard()
      .then((response) => {
        if (active) setData(response);
      })
      .catch((reason: unknown) => {
        if (active) setError(createApiError(reason).message || '排行榜加载失败，请稍后重试');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  return (
    <BottomSheet open={open} onClose={onClose} title="等级排行榜" showClose>
      <div className="leaderboard">
        {loading && !data ? <p className="leaderboard__state">排行榜加载中...</p> : null}
        {error ? <p className="leaderboard__error" role="alert">{error}</p> : null}
        {data ? (
          <>
            <div className="leaderboard__me" aria-label="我的排名">
              <div>
                <span>我的排名</span>
                <strong>{data.myRank > 0 ? `第 ${data.myRank} 名` : '暂未上榜'}</strong>
              </div>
              <small>按经验值排序 · 共 {data.totalUsers} 位用户</small>
            </div>
            {data.items.length === 0 ? (
              <p className="leaderboard__state">暂无上榜用户</p>
            ) : (
              <ol className="leaderboard__list">
                {data.items.map((entry) => (
                  <li
                    key={entry.id}
                    className={entry.id === currentUserId ? 'leaderboard__item leaderboard__item--me' : 'leaderboard__item'}
                  >
                    <span className={`leaderboard__rank${entry.rank <= 3 ? ` leaderboard__rank--top-${entry.rank}` : ''}`}>
                      {entry.rank}
                    </span>
                    <UserAvatar
                      name={entry.name}
                      avatarUrl={entry.avatarUrl}
                      level={entry.level}
                      frameKey={entry.avatarFrameKey}
                      isVip={entry.isVip}
                      showLevel={false}
                    />
                    <span className="leaderboard__user">
                      <span className="leaderboard__name-row">
                        <strong>{entry.name}</strong>
                        {entry.isVip ? <VipBadge /> : null}
                      </span>
                      <small>Lv.{entry.level} · {entry.experience} 经验</small>
                    </span>
                    {entry.id === currentUserId ? <em className="leaderboard__self">我</em> : null}
                  </li>
                ))}
              </ol>
            )}
          </>
        ) : null}
      </div>
    </BottomSheet>
  );
}
