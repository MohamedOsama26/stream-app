/**
 * websocket.js — Persistent WebSocket connection to the detection server.
 *
 * Exposes sendFrame(blob) to camera.js and passes detection results
 * to UI.handleDetection().
 */

const WS = (() => {
  let socket = null;
  let reconnectTimer = null;

  function connect() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    UI.setStatus('connecting');
    socket = new WebSocket(CONFIG.WS_URL);
    socket.binaryType = 'arraybuffer';

    socket.onopen = () => {
      console.log('[WS] Connected to', CONFIG.WS_URL);
      UI.setStatus('connected');
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        UI.handleDetection(data);
      } catch (e) {
        console.warn('[WS] Failed to parse server message:', e);
      }
    };

    socket.onclose = (event) => {
      console.warn('[WS] Connection closed. Reconnecting in 1s...', event.code);
      UI.setStatus('error');
      socket = null;
      reconnectTimer = setTimeout(connect, 1000);
    };

    socket.onerror = (err) => {
      console.error('[WS] Error:', err);
      // onclose will fire next and trigger reconnect
    };
  }

  /**
   * Send a video frame Blob to the server.
   * @param {Blob} blob - JPEG compressed frame
   */
  async function sendFrame(blob) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    const buffer = await blob.arrayBuffer();
    socket.send(buffer);
  }

  return { connect, sendFrame };
})();
