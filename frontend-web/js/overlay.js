/**
 * overlay.js — Draws bounding boxes on the canvas layer over the video.
 *
 * The server returns bbox coordinates relative to a 640×480 frame.
 * This module scales them to match the actual video display size.
 */

const Overlay = (() => {
  const canvas = document.getElementById('overlay');
  const ctx = canvas.getContext('2d');

  /** Resize the canvas to match the video element's rendered size. */
  function syncSize() {
    const video = document.getElementById('video');
    canvas.width = video.clientWidth;
    canvas.height = video.clientHeight;
  }

  window.addEventListener('resize', syncSize);

  /**
   * Draw a bounding box and label onto the canvas.
   *
   * @param {Object} bbox  - {x, y, width, height} relative to 640×480
   * @param {string} label - Device label text
   */
  function drawBox(bbox, label) {
    const video = document.getElementById('video');
    syncSize();

    const scaleX = canvas.width / CONFIG.FRAME_WIDTH;
    const scaleY = canvas.height / CONFIG.FRAME_HEIGHT;

    const x = bbox.x * scaleX;
    const y = bbox.y * scaleY;
    const w = bbox.width * scaleX;
    const h = bbox.height * scaleY;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Box stroke
    ctx.strokeStyle = '#7eb8f7';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, w, h);

    // Label background
    const fontSize = Math.max(13, Math.min(18, canvas.width / 30));
    ctx.font = `600 ${fontSize}px -apple-system, sans-serif`;
    const textWidth = ctx.measureText(label).width;
    const padding = 6;
    const labelH = fontSize + padding * 2;
    const labelY = y > labelH + 4 ? y - labelH - 2 : y + h + 2;

    ctx.fillStyle = '#7eb8f7';
    ctx.beginPath();
    ctx.roundRect(x - 1, labelY, textWidth + padding * 2 + 2, labelH, 5);
    ctx.fill();

    // Label text
    ctx.fillStyle = '#000';
    ctx.fillText(label, x + padding, labelY + labelH - padding - 1);
  }

  /** Clear the canvas. */
  function clearOverlay() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  return { drawBox, clearOverlay };
})();
