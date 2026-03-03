import { useEffect, useRef, useState, useCallback } from 'react';
import { WS_URL } from '../config';

export function useDetectorWS() {
  const [lastDetection, setLastDetection] = useState(null);
  const [wsStatus, setWsStatus] = useState('connecting'); // connecting | connected | error
  const wsRef = useRef(null);
  const reconnectTimer = useRef(null);

  const connect = useCallback(() => {
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    setWsStatus('connecting');

    const ws = new WebSocket(`${WS_URL}/detect`);
    ws.binaryType = 'arraybuffer';
    wsRef.current = ws;

    ws.onopen = () => setWsStatus('connected');

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        setLastDetection(data);
      } catch {}
    };

    ws.onclose = () => {
      setWsStatus('error');
      wsRef.current = null;
      reconnectTimer.current = setTimeout(connect, 1500);
    };

    ws.onerror = () => {
      // onclose fires next
    };
  }, []);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, [connect]);

  const sendFrame = useCallback(async (blob) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const buffer = await blob.arrayBuffer();
    ws.send(buffer);
  }, []);

  return { sendFrame, lastDetection, wsStatus };
}
