import type { GrowthSummary } from '../../entities/growth/api';
import './growth.css';

type GrowthCardProps = {
  growth: GrowthSummary;
  isVip: boolean;
  checkingIn: boolean;
  notice?: string;
  error?: string;
  onCheckIn: () => void;
  onOpenStudio: () => void;
};

export function formatExperience(value: number) {
  if (!Number.isFinite(value)) return '0';
  return String(Math.round(value * 1000) / 1000);
}

function nextBonusHint(streak: number) {
  if (streak >= 30) return '已达 30 天里程碑，连续记录继续保持';
  if (streak < 7) return `再连签 ${7 - streak} 天，额外 +2 经验`;
  if (streak < 15) return `再连签 ${15 - streak} 天，额外 +5 经验`;
  return `再连签 ${30 - streak} 天，额外 +8 经验与 5 签到币`;
}

export function GrowthCard({
  growth,
  isVip,
  checkingIn,
  notice,
  error,
  onCheckIn,
  onOpenStudio,
}: GrowthCardProps) {
  const atMaxLevel = growth.level >= growth.maxLevel;
  const remaining = Math.max(0, growth.nextLevelCost - growth.xpIntoLevel);
  const progress = Math.max(0, Math.min(100, growth.progressPercent));

  return (
    <section className="growth-card" aria-label="成长等级">
      <div className="growth-card__head">
        <div className="growth-card__level" aria-label={`等级 ${growth.level}`}>
          <span>LV</span>
          <strong>{growth.level}</strong>
        </div>
        <div className="growth-card__meta">
          <div className="growth-card__title">
            <strong>{atMaxLevel ? '已满级' : `距离 Lv.${growth.level + 1} 还差 ${formatExperience(remaining)} 经验`}</strong>
            {isVip ? <span className="growth-card__vip">VIP 鎏金默认</span> : null}
          </div>
          <div
            className="growth-card__bar"
            role="progressbar"
            aria-label="当前等级经验进度"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
          >
            <span style={{ width: `${progress}%` }} />
          </div>
          <div className="growth-card__numbers">
            <span>{atMaxLevel ? 'MAX' : `${formatExperience(growth.xpIntoLevel)} / ${formatExperience(growth.nextLevelCost)} XP`}</span>
            <span>{formatExperience(growth.experience)} 总经验</span>
          </div>
        </div>
      </div>

      <div className="growth-card__streak">
        <div>
          <span className="growth-card__streak-label">连续签到</span>
          <strong>{growth.streak}<small> 天</small></strong>
        </div>
        <p>{nextBonusHint(growth.streak)}</p>
      </div>

      <div className="growth-card__milestones" aria-label="连续签到奖励">
        {[
          { day: 7, label: '+2 经验' },
          { day: 15, label: '+5 经验' },
          { day: 30, label: '+8 经验 · 5 签到币' },
        ].map((milestone) => (
          <span
            className={growth.streak >= milestone.day ? 'growth-card__milestone growth-card__milestone--done' : 'growth-card__milestone'}
            key={milestone.day}
          >
            <b>{milestone.day} 天</b>
            {milestone.label}
          </span>
        ))}
      </div>

      <div className="growth-card__actions">
        <button
          type="button"
          className="growth-card__checkin"
          disabled={checkingIn || growth.checkedInToday}
          onClick={onCheckIn}
        >
          {growth.checkedInToday
            ? `今日已签到 · +${growth.todayRewardStars} 签到币`
            : checkingIn
              ? '签到中...'
              : '签到领经验'}
        </button>
        <button type="button" className="growth-card__studio" onClick={onOpenStudio}>
          头像与装扮
        </button>
      </div>

      {growth.checkedInToday && growth.todayBonusStars > 0 ? (
        <p className="growth-card__note">已触发连续签到奖励，额外获得 {growth.todayBonusStars} 签到币。</p>
      ) : null}
      {notice ? <p className="growth-card__notice" role="status">{notice}</p> : null}
      {error ? <p className="growth-card__error" role="alert">{error}</p> : null}
    </section>
  );
}
