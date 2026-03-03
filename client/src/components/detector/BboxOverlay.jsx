import { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';
import { FRAME_WIDTH, FRAME_HEIGHT } from '../../config';

const BboxOverlay = forwardRef(function BboxOverlay({ videoRef }, ref) {
  const canvasRef = useRef(null);

  // Sync canvas size to video rendered size
  function syncSize() {
    const canvas = canvasRef.current;
    const video  = videoRef?.current;
    if (!canvas || !video) return;
    canvas.width  = video.clientWidth;
    canvas.height = video.clientHeight;
  }

  useEffect(() => {
    window.addEventListener('resize', syncSize);
    return () => window.removeEventListener('resize', syncSize);
  }, []);

  useImperativeHandle(ref, () => ({
    drawBox(bbox, label) {
      const canvas = canvasRef.current;
      const video  = videoRef?.current;
      if (!canvas || !video) return;
      syncSize();

      const ctx    = canvas.getContext('2d');
      const scaleX = canvas.width  / FRAME_WIDTH;
      const scaleY = canvas.height / FRAME_HEIGHT;

      const x = bbox.x * scaleX;
      const y = bbox.y * scaleY;
      const w = bbox.width  * scaleX;
      const h = bbox.height * scaleY;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Box
      ctx.strokeStyle = '#7eb8f7';
      ctx.lineWidth   = 2.5;
      ctx.strokeRect(x, y, w, h);

      // Label pill
      const fontSize  = Math.max(13, Math.min(18, canvas.width / 30));
      ctx.font        = `600 ${fontSize}px -apple-system, sans-serif`;
      const textW     = ctx.measureText(label).width;
      const pad       = 6;
      const pillH     = fontSize + pad * 2;
      const pillY     = y > pillH + 4 ? y - pillH - 2 : y + h + 2;

      ctx.fillStyle = '#7eb8f7';
      ctx.beginPath();
      ctx.roundRect(x - 1, pillY, textW + pad * 2 + 2, pillH, 5);
      ctx.fill();

      ctx.fillStyle = '#000';
      ctx.fillText(label, x + pad, pillY + pillH - pad - 1);
    },
    clear() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    },
  }));

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute', inset: 0,
        width: '100%', height: '100%',
        pointerEvents: 'none',
      }}
    />
  );
});

export default BboxOverlay;
