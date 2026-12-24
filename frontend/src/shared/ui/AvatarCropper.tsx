import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import './AvatarCropper.css';

type AvatarCropperProps = {
  open: boolean;
  file: File | null;
  onCrop: (blob: Blob) => void;
  onClose: () => void;
};

export function AvatarCropper({ open, file, onCrop, onClose }: AvatarCropperProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [scale, setScale] = useState(1);
  const [processing, setProcessing] = useState(false);
  const dragRef = useRef<{ lastX: number; lastY: number } | null>(null);
  const pinchRef = useRef<{ initialDistance: number; baseScale: number } | null>(null);
  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  // Load image from file
  useEffect(() => {
    if (!open || !file) {
      setImage(null);
      setPosition({ x: 0, y: 0 });
      setScale(1);
      return;
    }

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImage(img);
      // Start centered
      setPosition({ x: 0, y: 0 });
      setScale(1);
    };
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [open, file]);

  // Draw image on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = Math.min(canvas.width, canvas.height, 300);
    canvas.width = size;
    canvas.height = size;

    ctx.clearRect(0, 0, size, size);

    // Compute proportional dimensions preserving original aspect ratio
    const naturalWidth = image.naturalWidth || size;
    const naturalHeight = image.naturalHeight || size;
    const imgAspect = naturalWidth / naturalHeight;
    let drawWidth: number;
    let drawHeight: number;
    if (imgAspect >= 1) {
      drawWidth = size * scale;
      drawHeight = drawWidth / imgAspect;
    } else {
      drawHeight = size * scale;
      drawWidth = drawHeight * imgAspect;
    }

    const cx = size / 2 + position.x;
    const cy = size / 2 + position.y;

    ctx.drawImage(image, cx - drawWidth / 2, cy - drawHeight / 2, drawWidth, drawHeight);

    // Draw crop frame overlay
    const frameSize = size * 0.75;
    const frameX = (size - frameSize) / 2;
    const frameY = (size - frameSize) / 2;

    // Darken outside crop area
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.fillRect(0, 0, size, frameY);                      // top
    ctx.fillRect(0, frameY + frameSize, size, size - frameY - frameSize); // bottom
    ctx.fillRect(0, frameY, frameX, frameSize);             // left
    ctx.fillRect(frameX + frameSize, frameY, size - frameX - frameSize, frameSize); // right

    // Draw circular crop border
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, frameSize / 2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }, [image, position, scale]);

  // Touch handlers
  function getTouchPos(e: React.TouchEvent | React.MouseEvent, canvas: HTMLCanvasElement) {
    const rect = canvas.getBoundingClientRect();
    let clientX: number;
    let clientY: number;
    if ('touches' in e) {
      const te = e as unknown as React.TouchEvent;
      clientX = te.touches[0]?.clientX ?? 0;
      clientY = te.touches[0]?.clientY ?? 0;
    } else {
      const me = e as unknown as React.MouseEvent;
      clientX = me.clientX;
      clientY = me.clientY;
    }
    return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
  }

  function getPinchDistance(touches: React.TouchList): number {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  const handleDragStart = useCallback((e: React.TouchEvent | React.MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pos = getTouchPos(e, canvas);
    dragRef.current = { lastX: pos.x - position.x, lastY: pos.y - position.y };
  }, [position]);

  const handleDragMove = useCallback((e: React.TouchEvent | React.MouseEvent) => {
    if (!dragRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pos = getTouchPos(e, canvas);
    setPosition({ x: pos.x - dragRef.current.lastX, y: pos.y - dragRef.current.lastY });
  }, []);

  const handleDragEnd = useCallback(() => {
    dragRef.current = null;
  }, []);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchRef.current = {
        initialDistance: getPinchDistance(e.touches),
        baseScale: scaleRef.current,
      };
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pos = getTouchPos(e, canvas);
    dragRef.current = { lastX: pos.x - position.x, lastY: pos.y - position.y };
  }, [position]);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const currentDistance = getPinchDistance(e.touches);
      const ratio = currentDistance / pinchRef.current.initialDistance;
      const newScale = Math.max(0.3, Math.min(4, pinchRef.current.baseScale * ratio));
      setScale(newScale);
      return;
    }
    if (!dragRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pos = getTouchPos(e, canvas);
    setPosition({ x: pos.x - dragRef.current.lastX, y: pos.y - dragRef.current.lastY });
  }, []);

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 0) {
      dragRef.current = null;
      pinchRef.current = null;
    }
  }, []);

  // Zoom buttons
  function zoomIn() {
    setScale((s) => Math.min(4, +(s * 1.2).toFixed(2)));
  }

  function zoomOut() {
    setScale((s) => Math.max(0.3, +(s / 1.2).toFixed(2)));
  }

  // Crop and output
  function handleConfirm() {
    if (!image || processing) return;
    setProcessing(true);

    const canvas = canvasRef.current;
    if (!canvas) { setProcessing(false); return; }

    const size = canvas.width || 300;
    const cropSize = size * 0.75;
    const cropX = (size - cropSize) / 2;
    const cropY = (size - cropSize) / 2;

    try {
      const outCanvas = document.createElement('canvas');
      const outSize = Math.min(cropSize, 256);
      outCanvas.width = outSize;
      outCanvas.height = outSize;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) throw new Error('no 2d context');

      // Compute proportional dimensions matching the display effect
      const naturalWidth = image.naturalWidth || size;
      const naturalHeight = image.naturalHeight || size;
      const imgAspect = naturalWidth / naturalHeight;
      let drawWidth: number;
      let drawHeight: number;
      if (imgAspect >= 1) {
        drawWidth = size * scale;
        drawHeight = drawWidth / imgAspect;
      } else {
        drawHeight = size * scale;
        drawWidth = drawHeight * imgAspect;
      }

      const cx = size / 2 + position.x;
      const cy = size / 2 + position.y;

      // Map crop frame (in canvas-display space) back to source image coordinates
      const srcX = (cropX - (cx - drawWidth / 2)) / drawWidth * naturalWidth;
      const srcY = (cropY - (cy - drawHeight / 2)) / drawHeight * naturalHeight;
      const srcW = cropSize / drawWidth * naturalWidth;
      const srcH = cropSize / drawHeight * naturalHeight;

      outCtx.drawImage(image, srcX, srcY, srcW, srcH, 0, 0, outSize, outSize);

      if (typeof outCanvas.toBlob === 'function') {
        outCanvas.toBlob((blob) => {
          setProcessing(false);
          onCrop(blob || file!);
        }, 'image/jpeg', 0.9);
      } else {
        setProcessing(false);
        onCrop(file!);
      }
    } catch {
      // canvas not supported: pass original file
      setProcessing(false);
      onCrop(file!);
    }
  }

  if (!open) return null;

  return (
    <div className="avatar-cropper-overlay" onClick={onClose}>
      <div className="avatar-cropper-card" onClick={(e) => e.stopPropagation()}>
        <div className="avatar-cropper-header">
          <h3>裁切头像</h3>
          <button onClick={onClose} aria-label="关闭">
            <Icon name="close" size={20} />
          </button>
        </div>
        <div className="avatar-cropper-canvas-wrap">
          <canvas
            ref={canvasRef}
            width={300}
            height={300}
            onMouseDown={handleDragStart}
            onMouseMove={handleDragMove}
            onMouseUp={handleDragEnd}
            onMouseLeave={handleDragEnd}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          />
        </div>
        <p className="avatar-cropper-hint">拖拽移动 · 双指缩放 · 按钮缩放</p>
        <div className="avatar-cropper-zoom">
          <button type="button" className="btn-zoom" onClick={zoomOut} aria-label="缩小图片">−</button>
          <button type="button" className="btn-zoom" onClick={zoomIn} aria-label="放大图片">+</button>
        </div>
        <div className="avatar-cropper-actions">
          <button className="btn-cancel" onClick={onClose}>取消</button>
          <button className="btn-confirm" onClick={handleConfirm} disabled={processing || !image}>
            {processing ? '处理中...' : '确认'}
          </button>
        </div>
      </div>
    </div>
  );
}
