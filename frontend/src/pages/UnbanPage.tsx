import { type FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchUnbanStatus, submitUnbanAppeal, type UnbanStatus } from '../entities/account/unban';
import { createApiError } from '../shared/api/http';
import { Button } from '../shared/ui/Button';
import { PageState } from '../shared/ui/PageState';
import { useSeo } from '../shared/seo/seoStore';
import './UnbanPage.css';

const WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
const CHECK_CODES = '10X98765432';

function validateIdCard(value: string) {
  const id = value.trim().toUpperCase();
  if (!/^\d{17}[\dX]$/.test(id)) return '身份证号需为 18 位，最后一位可以是数字或 X';
  const dateText = id.slice(6, 14);
  const date = new Date(`${dateText.slice(0, 4)}-${dateText.slice(4, 6)}-${dateText.slice(6, 8)}T00:00:00`);
  if (Number.isNaN(date.getTime()) || date > new Date()) return '身份证号中的出生日期无效';
  let sum = 0;
  for (let i = 0; i < 17; i += 1) sum += Number(id[i]) * WEIGHTS[i];
  if (CHECK_CODES[sum % 11] !== id[17]) return '身份证号校验位不正确';
  return '';
}

export default function UnbanPage() {
  const [status, setStatus] = useState<UnbanStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [realName, setRealName] = useState('');
  const [idCardNumber, setIdCardNumber] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  useSeo({ title: '账号解封申请', description: '提交实名保证协议与解封申请', canonicalPath: '/account/unban' });

  useEffect(() => {
    let active = true;
    fetchUnbanStatus()
      .then((data) => { if (active) setStatus(data); })
      .catch(() => { if (active) setLoadError('解封状态加载失败，请稍后重试'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setSuccess('');

    const name = realName.trim();
    if (name.length < 2 || name.length > 30) {
      setError('请输入 2-30 个字的真实姓名');
      return;
    }
    const idError = validateIdCard(idCardNumber);
    if (idError) {
      setError(idError);
      return;
    }
    if (!accepted) {
      setError('请先阅读并同意解封保证协议');
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitUnbanAppeal({ realName: name, idCardNumber: idCardNumber.trim(), acceptedAgreement: true });
      setSuccess(result.message);
      setStatus((current) => current ? {
        ...current,
        canAppeal: false,
        appeal: { id: result.id ?? 0, status: result.status, realName: name, idCardMasked: result.idCardMasked },
      } : current);
    } catch (submitError: unknown) {
      setError(createApiError(submitError).message || '解封申请提交失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <PageState variant="loading" title="解封状态加载中" description="正在读取账号处罚与申请记录。" />;
  if (loadError || !status) return <PageState variant="error" title="暂时无法打开解封申请" description={loadError || '请稍后重试'} />;

  return (
    <section className="unban-page">
      <Link to="/dashboard" className="unban-page__back">← 返回个人中心</Link>
      <header className="unban-page__hero">
        <p className="page-eyebrow">账号处罚</p>
        <h1>解封申请</h1>
        <p>每个封禁账号仅支持提交一次解封申请。请如实填写信息并阅读保证协议。</p>
      </header>

      {!status.banned ? (
        <div className="unban-page__card">
          <h2>当前账号正常</h2>
          <p>你的账号没有被封禁，无需提交解封申请。</p>
          <Link to="/dashboard" className="unban-page__link">返回个人中心</Link>
        </div>
      ) : status.appeal ? (
        <div className="unban-page__card">
          <h2>解封申请已提交</h2>
          <dl className="unban-page__status">
            <div><dt>状态</dt><dd>{status.appeal.status === 'Pending' ? '待审核' : status.appeal.status === 'Approved' ? '已通过' : '已驳回'}</dd></div>
            <div><dt>真实姓名</dt><dd>{status.appeal.realName}</dd></div>
            <div><dt>身份证号</dt><dd>{status.appeal.idCardMasked}</dd></div>
            {status.appeal.reviewNote ? <div><dt>审核备注</dt><dd>{status.appeal.reviewNote}</dd></div> : null}
          </dl>
          <p className="unban-page__hint">每个账号仅支持一次申请，请等待人工审核结果。</p>
          <Link to="/dashboard" className="unban-page__link">返回个人中心</Link>
        </div>
      ) : (
        <>
          <div className="unban-page__card unban-page__warning">
            <h2>账号已被封禁</h2>
            <p>{status.banReason || '因内容违规，账号当前仅可浏览。'}</p>
            <p>累计违规：{status.violationCount} 次。封禁期间已购买资源不可访问，也不能继续购买资源。</p>
          </div>

          <form className="unban-page__card unban-page__form" onSubmit={handleSubmit} noValidate>
            <h2>实名保证协议</h2>
            <div className="unban-page__agreement">
              <p>本人保证：已阅读并同意《用户协议》中的内容审核、违规处罚与账号解封规则；提交的姓名和身份证号真实有效；解封后将遵守法律法规与平台规则，不再发布违规头像、评论或其他内容。</p>
              <p>如再次违规，平台有权再次封禁账号，并可能不再接受解封申请。</p>
            </div>
            <label htmlFor="unban-real-name">真实姓名</label>
            <input id="unban-real-name" value={realName} onChange={(event) => setRealName(event.target.value)} placeholder="请输入与身份证一致的姓名" autoComplete="name" />
            <label htmlFor="unban-id-card">身份证号</label>
            <input id="unban-id-card" value={idCardNumber} onChange={(event) => setIdCardNumber(event.target.value)} placeholder="18 位身份证号" inputMode="text" autoComplete="off" />
            <label className="unban-page__consent">
              <input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} />
              <span>我已阅读并同意<Link to="/legal/terms" target="_blank">《用户协议》</Link>中的解封与内容规范</span>
            </label>
            {error ? <p className="unban-page__error" role="alert">{error}</p> : null}
            {success ? <p className="unban-page__success" role="status">{success}</p> : null}
            <Button type="submit" disabled={submitting}>{submitting ? '提交中...' : '提交解封申请'}</Button>
          </form>
        </>
      )}
    </section>
  );
}
