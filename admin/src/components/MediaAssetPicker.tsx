import { Button, Input, Modal, Space } from 'antd';
import { useState } from 'react';
import { FileMediaLibrary } from './FileMediaLibrary';

type MediaAssetPickerProps = {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  purpose?: 'resource' | 'banner' | 'article' | 'general';
};

export function MediaAssetPicker({ value, onChange, placeholder = 'https://… 或从素材库选择' }: MediaAssetPickerProps) {
  const [open, setOpen] = useState(false);

  function choose(url: string) {
    onChange?.(url);
    setOpen(false);
  }

  return (
    <Space.Compact block>
      <Input value={value} onChange={(event) => onChange?.(event.target.value)} placeholder={placeholder} />
      <Button onClick={() => setOpen(true)}>素材库</Button>
      <Modal
        open={open}
        title="从文件素材库选择图片"
        footer={null}
        width={920}
        onCancel={() => setOpen(false)}
      >
        <FileMediaLibrary mode="select" onSelect={choose} />
      </Modal>
    </Space.Compact>
  );
}
