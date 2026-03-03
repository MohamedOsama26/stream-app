/**
 * app.js — Entry point. Initialises the WebSocket connection and camera.
 */

document.addEventListener('DOMContentLoaded', () => {
  WS.connect();
  Camera.init();
});
