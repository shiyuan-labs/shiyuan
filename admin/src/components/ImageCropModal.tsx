import { App, Button, Modal, Segmented, Slider, Space, Typography } from 'antd';
import { useState } from 'react';
import Cropper, { type Area, type Point } from 'react-easy-crop';
import 'react-easy-crop/react-easy-crop.css';
import { apiRequest } from '../api/client';
import type { AdminMediaAsset } from '../api/types';
import './ImageCropModal.css';

type ImageCropModalProps = {
  open: boolean;
  asset: AdminMediaAsset | null;
  onClose: () => void;
  onSaved: (asset: AdminMediaAsset) => void;
};

type AspectMode = 'natural' | '1:1' | '4:3' | '16:9' | '9:16';

const aspectOptions: Array<{ value: AspectMode; label: string }> = [
  { value: 'natural', label: '原始比例' },
  { value: '1:1', label: '1:1' },
  { value: '4:3', label: '4:3' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
];

export function ImageCropModal({ open, asset, onClose, onSaved }: ImageCropModalProps) {
  const { message } = App.useApp();
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [aspectMode, setAspectMode] = useState<AspectMode>('natural');
  const [naturalRatio, setNaturalRatio] = useState(4 / 3);
  const [saving, setSaving] = useState(false);

  function close() {
    if (saving) return;
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setArea(null);
    setAspectMode('natural');
    onClose();
  }

  async function save() {
    if (!asset || !area || saving) return;
    setSaving(true);
    try {
      const updated = await apiRequest<AdminMediaAsset>(`/admin/media-assets/${asset.id}/crop`, {
        method: 'POST',
        body: JSON.stringify({
          x: Math.round(area.x),
          y: Math.round(area.y),
          width: Math.round(area.width),
          height: Math.round(area.height),
        }),
      });
      message.success('裁剪已保存，原图已加入历史版本');
      onSaved(updated);
      close();
    } catch (error) {
      message.error(error instanceof Error ? error.message : '裁剪保存失败');
    } finally {
      setSaving(false);
    }
  }

  const aspect = aspectMode === 'natural'
    ? naturalRatio
    : aspectMode === '1:1' ? 1
      : aspectMode === '4:3' ? 4 / 3
        : aspectMode === '16:9' ? 16 / 9
          : 9 / 16;

  return (
    <Modal
      open={open}
      title={`裁剪图片 · ${asset?.name ?? ''}`}
      width={760}
      footer={null}
      onCancel={close}
      destroyOnHidden
    >
      <div className="image-crop">
        <div className="image-crop__stage">
          {asset ? (
            <Cropper
              image={asset.fileUrl}
              crop={crop}
              zoom={zoom}
              aspect={aspect}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_, pixels) => setArea(pixels)}
              onMediaLoaded={(media) => setNaturalRatio(media.naturalWidth / media.naturalHeight)}
              showGrid
            />
          ) : null}
        </div>
        <div className="image-crop__controls">
          <div>
            <Typography.Text type="secondary">裁剪比例</Typography.Text>
            <Segmented
              value={aspectMode}
              options={aspectOptions}
              onChange={(value) => { setAspectMode(value as AspectMode); setZoom(1); setCrop({ x: 0, y: 0 }); }}
            />
          </div>
          <div className="image-crop__zoom">
            <Typography.Text type="secondary">缩放</Typography.Text>
            <Slider min={1} max={3} step={0.05} value={zoom} onChange={setZoom} />
          </div>
        </div>
        <Space className="image-crop__actions">
          <Button onClick={close} disabled={saving}>取消</Button>
          <Button type="primary" onClick={() => void save()} loading={saving} disabled={!area}>保存裁剪</Button>
        </Space>
        <Typography.Text type="secondary" className="image-crop__hint">
          保存后会压缩为 WebP 并生成新缩略图，裁剪前的图片会保存为历史版本，可随时回退。
        </Typography.Text>
      </div>
    </Modal>
  );
}
