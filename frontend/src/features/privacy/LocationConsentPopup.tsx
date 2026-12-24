import { Icon } from '../../shared/ui/Icon';
import './LocationConsentPopup.css';

type LocationConsentDialogProps = {
  open: boolean;
  onAccept: () => void;
  onReject: () => void;
};

export function LocationConsentDialog({ open, onAccept, onReject }: LocationConsentDialogProps) {
  if (!open) return null;

  return (
    <div className="location-consent-popup" role="dialog" aria-modal="true" aria-label="位置信息授权">
      <div className="location-consent-popup__backdrop" />
      <section className="location-consent-popup__card">
        <span className="location-consent-popup__icon"><Icon name="map-pin" size={22} /></span>
        <h2>是否允许共享位置信息？</h2>
        <p>
          为了在交付异常、订单纠纷或售后排查时更快定位问题，我们希望在您同意后记录本单的大致位置信息。
        </p>
        <div className="location-consent-popup__promise">
          <strong>隐私承诺</strong>
          <span>位置信息仅用于本单风控与售后排查，不会向第三方泄露，也不会用于公开展示。</span>
        </div>
        <div className="location-consent-popup__actions">
          <button type="button" className="location-consent-popup__reject" onClick={onReject}>拒绝并继续下单</button>
          <button type="button" className="location-consent-popup__accept" onClick={onAccept}>同意并继续</button>
        </div>
        <small>选择会保存在当前浏览器；清除浏览器数据后会重新询问。</small>
      </section>
    </div>
  );
}
