/**
 * camera.js — Camera access, video rendering, and frame capture.
 *
 * Opens the device camera (preferring the rear camera on mobile),
 * renders the live feed to the <video> element, and sends compressed
 * frames to the WebSocket server every FRAME_INTERVAL_MS milliseconds.
 */

const Camera = (() => {
  const video = document.getElementById('video');

  // Offscreen canvas used for frame capture and resizing
  const captureCanvas = document.createElement('canvas');
  captureCanvas.width = CONFIG.FRAME_WIDTH;
  captureCanvas.height = CONFIG.FRAME_HEIGHT;
  const captureCtx = captureCanvas.getContext('2d');

  let captureInterval = null;

  async function init() {
    const constraints = {
      video: {
        facingMode: { ideal: 'environment' }, // rear camera on mobile
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      video.srcObject = stream;

      await new Promise((resolve) => {
        video.onloadedmetadata = () => resolve();
      });

      await video.play();
      startCapture();
      console.log('[Camera] Live feed started.');
    } catch (err) {
      console.error('[Camera] Failed to access camera:', err);
      UI.setStatus('error');
      alert(
        'Camera access denied or unavailable.\n' +
        'Please allow camera permissions and reload the page.\n\n' +
        '(Note: camera requires HTTPS or localhost.)'
      );
    }
  }

  function startCapture() {
    if (captureInterval) clearInterval(captureInterval);

    captureInterval = setInterval(() => {
      if (video.readyState < video.HAVE_CURRENT_DATA) return;

      // Draw the current video frame into the 640×480 offscreen canvas
      captureCtx.drawImage(video, 0, 0, CONFIG.FRAME_WIDTH, CONFIG.FRAME_HEIGHT);

      // Compress to JPEG and send
      captureCanvas.toBlob(
        (blob) => {
          if (blob) WS.sendFrame(blob);
        },
        'image/jpeg',
        CONFIG.JPEG_QUALITY
      );
    }, CONFIG.FRAME_INTERVAL_MS);
  }

  return { init };
})();
