/**
 * config.js — Edit this file to configure the app.
 *
 * WS_URL: Set this to your server's LAN IP address.
 *   - Local dev only:  'ws://localhost:8000/detect'
 *   - LAN / mobile:   'ws://192.168.1.100:8000/detect'  ← change IP here
 */
const CONFIG = {
  WS_URL: 'ws://192.168.1.2:8000/detect',

  // How often to capture and send a frame (milliseconds)
  FRAME_INTERVAL_MS: 500,

  // JPEG compression quality (0.0 – 1.0)
  JPEG_QUALITY: 0.7,

  // Frame resolution sent to the server (must match model input)
  FRAME_WIDTH: 640,
  FRAME_HEIGHT: 480,

  // Number of consecutive detections of the same device before
  // the popup card is shown (prevents flickering)
  DEBOUNCE_COUNT: 3,
};
