import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  fetchAvatarCatalog,
  selectAvatarFrame,
  selectBuiltInAvatar,
  type AvatarCatalog,
} from '../../entities/growth/api';
import { uploadAccountAvatar } from '../../entities/account/api';
import { createApiError } from '../../shared/api/http';
import { BottomSheet } from '../../shared/ui/BottomSheet';
import { UserAvatar } from '../../shared/ui/UserAvatar';
import './growth.css';

type AvatarStudioProps = {
  open: boolean;
  name: string;
  onClose: () => void;
  onChanged: () => void | Promise<void>;
};

type StudioTab = 'builtin' | 'upload' | 'frame';

const tabs: { key: StudioTab; label: string }[] = [
  { key: 'builtin', label: '内置头像' },
  { key: 'upload', label: '上传头像' },
  { key: 'frame', label: '头像框' },
];

export function AvatarStudio({ open, name, onClose, onChanged }: AvatarStudioProps) {
  const [tab, setTab] = useState<StudioTab>('builtin');
  const [catalog, setCatalog] = useState<AvatarCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [uploading, setUploading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError('');
    fetchAvatarCatalog()
      .then((data) => {
        if (active) setCatalog(data);
      })
      .catch((reason: unknown) => {
        if (active) setError(createApiError(reason).message || '装扮信息加载失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, refreshTick]);

  useEffect(() => {
    if (!open) {
      setTab('builtin');
      setNotice('');
      setError('');
      setBusyKey('');
      setUploading(false);
    }
  }, [open]);

  function refreshCatalog() {
    setRefreshTick((value) => value + 1);
    void onChanged();
  }

  async function handleBuiltIn(avatarKey: string) {
    if (busyKey) return;
    setBusyKey(avatarKey);
    setError('');
    setNotice('');
    try {
      await selectBuiltInAvatar(avatarKey);
      setNotice('内置头像已更新');
      refreshCatalog();
    } catch (reason: unknown) {
      setError(createApiError(reason).message || '头像切换失败');
    } finally {
      setBusyKey('');
    }
  }

  async function handleFrame(frameKey: string) {
    if (busyKey) return;
    setBusyKey(frameKey || 'default');
    setError('');
    setNotice('');
    try {
      await selectAvatarFrame(frameKey);
      setNotice(frameKey ? '头像框已更新' : '已恢复跟随等级的默认头像框');
      refreshCatalog();
    } catch (reason: unknown) {
      setError(createApiError(reason).message || '头像框切换失败');
    } finally {
      setBusyKey('');
    }
  }

  async function handleUpload(file: File) {
    if (uploading) return;
    setUploading(true);
    setError('');
    setNotice('');
    try {
      const result = await uploadAccountAvatar(file);
      setNotice(result.message || '头像已提交审核');
      refreshCatalog();
    } catch (reason: unknown) {
      setError(createApiError(reason).message || '头像上传失败');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const current = catalog?.current;
  const selectedFrame = current?.avatarFrameSelectedKey ?? '';
  const defaultFrameKey = current?.defaultAvatarFrameKey ?? 'normal-mist';
  const defaultFrameName = catalog?.frames.find((frame) => frame.key === defaultFrameKey)?.name ?? '默认';
  const anime = catalog?.builtIns.filter((avatar) => avatar.style === 'anime') ?? [];
  const pixel = catalog?.builtIns.filter((avatar) => avatar.style === 'pixel') ?? [];

  return (
    <BottomSheet open={open} onClose={onClose} title="头像与装扮" showClose>
      <div className="avatar-studio">
        <div className="avatar-studio__tabs" role="tablist" aria-label="头像与装扮分类">
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              className={tab === item.key ? 'avatar-studio__tab avatar-studio__tab--active' : 'avatar-studio__tab'}
              onClick={() => { setTab(item.key); setError(''); setNotice(''); }}
            >
              {item.label}
            </button>
          ))}
        </div>

        {loading && !catalog ? <p className="avatar-studio__state">装扮加载中...</p> : null}
        {error ? <p className="avatar-studio__error" role="alert">{error}</p> : null}
        {notice ? <p className="avatar-studio__notice" role="status">{notice}</p> : null}

        {catalog ? (
          <>
            {tab === 'builtin' ? (
              <div className="avatar-studio__panel" role="tabpanel" aria-label="内置头像">
                <div className="avatar-studio__summary">
                  <UserAvatar
                    name={name}
                    avatarUrl={current?.avatarUrl}
                    level={current?.level}
                    frameKey={current?.avatarFrameKey}
                    isVip={current?.isVip}
                  />
                  <div>
                    <strong>选择你的常驻形象</strong>
                    <p>16 款内置头像永久免费，选择后会立即替换当前头像。</p>
                  </div>
                </div>

                {[{ title: '动漫头像', items: anime }, { title: '像素头像', items: pixel }].map((group) => (
                  <section className="avatar-studio__group" key={group.title}>
                    <h3>{group.title}</h3>
                    <div className="avatar-studio__avatar-grid">
                      {group.items.map((avatar) => {
                        const active = current?.avatarType === 'BuiltIn' && current.avatarKey === avatar.key;
                        return (
                          <button
                            key={avatar.key}
                            type="button"
                            className={active ? 'avatar-studio__avatar avatar-studio__avatar--active' : 'avatar-studio__avatar'}
                            aria-pressed={active}
                            disabled={busyKey === avatar.key}
                            onClick={() => void handleBuiltIn(avatar.key)}
                          >
                            <img src={avatar.url} alt="" loading="lazy" />
                            <span>{avatar.name}</span>
                            {active ? <em>使用中</em> : null}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            ) : null}

            {tab === 'upload' ? (
              <div className="avatar-studio__panel" role="tabpanel" aria-label="上传头像">
                <div className="avatar-studio__upload">
                  <div className="avatar-studio__upload-preview">
                    <UserAvatar
                      name={name}
                      avatarUrl={current?.pendingAvatarUrl || current?.avatarUrl}
                      level={current?.level}
                      frameKey={current?.avatarFrameKey}
                      isVip={current?.isVip}
                    />
                    {current?.avatarReviewStatus === 'PendingReview' ? (
                      <span className="avatar-studio__pending">审核中</span>
                    ) : null}
                  </div>
                  <div className="avatar-studio__upload-copy">
                    <strong>上传自定义头像</strong>
                    <p>所有自定义头像都会进入人工审核，审核通过前其他人仍会看到原头像。</p>
                    <p className="avatar-studio__hint">支持 JPG、PNG、WebP，单张不超过 5MB、1200 万像素，系统会自动裁剪为正方形。</p>
                    {current?.avatarReviewStatus === 'PendingReview' && current.avatarReviewReason ? (
                      <p className="avatar-studio__hint">当前状态：{current.avatarReviewReason}</p>
                    ) : null}
                    <label className={uploading ? 'avatar-studio__upload-button avatar-studio__upload-button--busy' : 'avatar-studio__upload-button'}>
                      {uploading ? '上传中...' : '选择图片上传'}
                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={uploading}
                        onChange={(event) => {
                          const file = event.currentTarget.files?.[0];
                          if (file) void handleUpload(file);
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>
            ) : null}

            {tab === 'frame' ? (
              <div className="avatar-studio__panel" role="tabpanel" aria-label="头像框">
                <div className="avatar-studio__summary">
                  <UserAvatar
                    name={name}
                    avatarUrl={current?.avatarUrl}
                    level={current?.level}
                    frameKey={current?.avatarFrameKey}
                    isVip={current?.isVip}
                  />
                  <div>
                    <strong>头像框</strong>
                    <p>普通头像框随等级自动升级；VIP 专属头像框在会员有效期内可用，到期后自动回落到等级头像框。</p>
                  </div>
                </div>

                <section className="avatar-studio__group">
                  <h3>默认与等级</h3>
                  <div className="avatar-studio__frame-grid">
                    <button
                      type="button"
                      className={!selectedFrame ? 'avatar-studio__frame avatar-studio__frame--active' : 'avatar-studio__frame'}
                      aria-pressed={!selectedFrame}
                      disabled={busyKey === 'default'}
                      onClick={() => void handleFrame('')}
                    >
                      <UserAvatar
                        name={name}
                        avatarUrl={current?.avatarUrl}
                        level={current?.level}
                        frameKey={defaultFrameKey}
                        isVip={current?.isVip}
                        showLevel={false}
                      />
                      <span>跟随等级</span>
                      <small>{defaultFrameName}</small>
                    </button>
                  </div>
                </section>

                <section className="avatar-studio__group">
                  <h3>全部头像框</h3>
                  <div className="avatar-studio__frame-grid">
                    {(catalog.frames ?? []).map((frame) => {
                      const active = selectedFrame === frame.key;
                      const locked = !frame.available;
                      return (
                        <button
                          key={frame.key}
                          type="button"
                          className={[
                            'avatar-studio__frame',
                            active ? 'avatar-studio__frame--active' : '',
                            locked ? 'avatar-studio__frame--locked' : '',
                          ].filter(Boolean).join(' ')}
                          aria-pressed={active}
                          disabled={locked || busyKey === frame.key}
                          onClick={() => void handleFrame(frame.key)}
                        >
                          <UserAvatar
                            name={name}
                            avatarUrl={current?.avatarUrl}
                            level={current?.level}
                            frameKey={frame.key}
                            isVip={frame.vipOnly}
                            showLevel={false}
                          />
                          <span>{frame.name}</span>
                          <small>{frame.vipOnly ? 'VIP 专属' : '普通'}{locked ? ' · 未解锁' : ''}</small>
                        </button>
                      );
                    })}
                  </div>
                </section>
                {!current?.isVip ? (
                  <p className="avatar-studio__vip-hint">
                    VIP 专属头像框需要有效会员，<Link to="/vip">开通会员</Link>后即可自由切换。
                  </p>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </BottomSheet>
  );
}
