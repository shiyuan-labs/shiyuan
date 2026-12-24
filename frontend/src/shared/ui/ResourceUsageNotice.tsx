import { Link } from 'react-router-dom';
import './ResourceUsageNotice.css';

type ResourceUsageNoticeProps = {
  className?: string;
};

export function ResourceUsageNotice({ className = '' }: ResourceUsageNoticeProps) {
  return (
    <section
      className={`resource-usage-notice${className ? ` ${className}` : ''}`}
      aria-label="资源使用提醒"
    >
      <strong>资源使用提醒</strong>
      <p>
        本站资源来自网络公开信息整理或由资源提供方提供。请在遵守资源授权范围和所在地法律法规的前提下使用，并在下载后 24 小时内删除，勿用于传播、转售或其他侵犯他人权利的用途。
      </p>
      <p>
        请务必遵守您所在地法律法规和资源授权范围。本站已通过商品页说明、订单提醒和侵权投诉机制，提醒用户遵守法律法规。因用户违反法律法规或授权范围使用资源产生的责任，由用户自行承担；本站不提供破解、私服搭建、外挂等技术支持。
      </p>
      <p>
        如权利人认为内容侵权，请通过
        <Link to="/legal/copyright">侵权投诉</Link>
        渠道联系我们，我们将依法处理。
      </p>
    </section>
  );
}
