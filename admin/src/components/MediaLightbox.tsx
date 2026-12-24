import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from 'antd';
import { CloseOutlined, DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import './MediaLightbox.css';

export type PreviewMedia = {
  url: string;
  type?: string;
  title?: string;
  contentType?: string;
};

type MediaLightboxProps = {
  media: PreviewMedia | null;
  onClose: () => void;
};

const SPEEDS = [0.5, 1, 1.25, 1.5, 2];

function isVideo(media: PreviewMedia) {
  return media.type === 'Video' || media.contentType?.startsWith('video/') || /\.(mp4|webm|ogg)(\?|$)/i.test(media.url);
}

function isImage(media: PreviewMedia) {
  return media.type === 'Image' || media.contentType?.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(media.url);
}

export function MediaLightbox({ media, onClose }: MediaLightboxProps) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [speed, setSpeed] = useState(1);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);

  useEffect(() => {
    if (!media) return;
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setSpeed(1);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (isImage(media) && (event.key === '+' || event.key === '=')) setScale((value) => Math.min(4, value + 0.25));
      if (isImage(media) && event.key === '-') setScale((value) => {
        const next = Math.max(1, value - 0.25);
        if (next === 1) setOffset({ x: 0, y: 0 });
        return next;
      });
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [media, onClose]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed, media]);

  if (!media) return null;

  const video = isVideo(media);
  const image = isImage(media);

  return createPortal(
    <div className="media-lightbox" role="dialog" aria-modal="true" aria-label={media.title || '素材预览'} onClick={onClose}>
      <div className="media-lightbox__panel" onClick={(event) => event.stopPropagation()}>
        <header className="media-lightbox__header">
          <div>
            <strong>{media.title || '素材预览'}</strong>
            <span>{video ? '视频' : image ? '图片' : '文件'}</span>
          </div>
          <Button type="text" icon={<CloseOutlined />} onClick={onClose} aria-label="关闭预览" />
        </header>

        {image ? (
          <>
            <div
              className={`media-lightbox__viewport${dragging ? ' media-lightbox__viewport--dragging' : ''}`}
              onWheel={(event) => {
                event.preventDefault();
                const next = Math.min(4, Math.max(1, scale + (event.deltaY < 0 ? 0.15 : -0.15)));
                setScale(next);
                if (next === 1) setOffset({ x: 0, y: 0 });
              }}
              onDoubleClick={() => { setScale(1); setOffset({ x: 0, y: 0 }); }}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                // Stop native image drag/text selection so the browser never shows
                // its own "no-drop"/copy cursor while we pan the image.
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                dragRef.current = {
                  pointerId: event.pointerId,
                  startX: event.clientX,
                  startY: event.clientY,
                  originX: offset.x,
                  originY: offset.y,
                };
                setDragging(true);
              }}
              onPointerMove={(event) => {
                const drag = dragRef.current;
                if (!drag || drag.pointerId !== event.pointerId) return;
                setOffset({
                  x: drag.originX + event.clientX - drag.startX,
                  y: drag.originY + event.clientY - drag.startY,
                });
              }}
              onPointerUp={(event) => {
                if (dragRef.current?.pointerId !== event.pointerId) return;
                dragRef.current = null;
                setDragging(false);
                event.currentTarget.releasePointerCapture?.(event.pointerId);
              }}
              onPointerCancel={() => {
                dragRef.current = null;
                setDragging(false);
              }}
              onDragStart={(event) => event.preventDefault()}
              onDrop={(event) => event.preventDefault()}
              onContextMenu={(event) => event.preventDefault()}
            >
              <img
                src={media.url}
                alt={media.title || '素材图片'}
                draggable={false}
                onDragStart={(event) => event.preventDefault()}
                style={{
                  transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
                  transition: dragging ? 'none' : undefined,
                }}
              />
            </div>
            <div className="media-lightbox__toolbar">
              <Button onClick={() => { const next = Math.max(1, scale - 0.25); setScale(next); if (next === 1) setOffset({ x: 0, y: 0 }); }} disabled={scale <= 1} aria-label="缩小图片">−</Button>
              <span>{Math.round(scale * 100)}%</span>
              <Button onClick={() => setScale((value) => Math.min(4, value + 0.25))} disabled={scale >= 4} aria-label="放大图片">+</Button>
              <Button icon={<ReloadOutlined />} onClick={() => { setScale(1); setOffset({ x: 0, y: 0 }); }} aria-label="重置缩放" />
              <a href={media.url} target="_blank" rel="noreferrer"><DownloadOutlined /> 打开原图</a>
            </div>
          </>
        ) : video ? (
          <div className="media-lightbox__video">
            <video ref={videoRef} src={media.url} controls playsInline preload="metadata" />
            <div className="media-lightbox__speed" aria-label="播放速度">
              <span>倍速</span>
              {SPEEDS.map((value) => (
                <Button key={value} size="small" type={speed === value ? 'primary' : 'default'} onClick={() => setSpeed(value)}>
                  {value}x
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="media-lightbox__fallback">
            <p>该文件类型不支持在线预览。</p>
            <a href={media.url} target="_blank" rel="noreferrer"><DownloadOutlined /> 打开或下载文件</a>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
