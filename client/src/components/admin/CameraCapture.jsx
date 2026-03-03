import { useEffect, useRef, useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import axios from 'axios';
import { API_URL } from '../../config';
import { authHeader } from '../../hooks/useAuth';

export default function CameraCapture({ deviceLabel, onCaptured }) {
  const videoRef      = useRef(null);
  const streamRef     = useRef(null);
  const autoTimerRef  = useRef(null);
  const [active,       setActive]       = useState(false);
  const [autoMode,     setAutoMode]     = useState(false);
  const [captureCount, setCaptureCount] = useState(0);
  const [status,       setStatus]       = useState('');

  // Attach stream to <video> once both the element is mounted and the stream exists.
  // This runs after the re-render that makes the video element visible.
  useEffect(() => {
    if (active && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [active]);

  // Start camera: obtain stream then set active (triggering the useEffect above)
  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCaptureCount(0);
      setStatus('');
      setActive(true); // re-render → <video> becomes visible → useEffect attaches stream
    } catch {
      setStatus('Camera access denied. Allow camera permissions and try again.');
    }
  }

  // Stop camera + auto mode
  function stop() {
    clearInterval(autoTimerRef.current);
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setActive(false);
    setAutoMode(false);
  }

  useEffect(() => () => stop(), []);

  // Capture one frame → upload
  const capture = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < video.HAVE_CURRENT_DATA) return;

    const canvas = document.createElement('canvas');
    canvas.width  = video.videoWidth  || 640;
    canvas.height = video.videoHeight || 480;
    canvas.getContext('2d').drawImage(video, 0, 0);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const formData = new FormData();
      formData.append('frame', blob, 'capture.jpg');
      try {
        await axios.post(`${API_URL}/api/images/${deviceLabel}/capture`, formData, {
          headers: { ...authHeader(), 'Content-Type': 'multipart/form-data' },
        });
        setCaptureCount(c => c + 1);
        onCaptured?.();
      } catch {
        setStatus('Upload failed. Check server connection.');
      }
    }, 'image/jpeg', 0.85);
  }, [deviceLabel, onCaptured]);

  // Toggle auto-capture every 1.5 s
  function toggleAuto() {
    if (autoMode) {
      clearInterval(autoTimerRef.current);
      setAutoMode(false);
    } else {
      setAutoMode(true);
      capture();
      autoTimerRef.current = setInterval(capture, 1500);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Inactive state: show Open Camera button */}
      {active ? null : (
        <div style={{ textAlign: 'center', padding: '24px 0' }}>
          <p className="text-muted" style={{ marginBottom: 16 }}>
            Open on a mobile device and point at the scientific instrument to capture training photos directly.
          </p>
          <button className="btn btn-primary" onClick={start}>Open Camera</button>
          {status && <p style={{ color: '#e86a6a', marginTop: 12, fontSize: 13 }}>{status}</p>}
        </div>
      )}

      {/* Video element is always rendered — display:none when inactive so the ref stays valid */}
      <div style={{ display: active ? 'block' : 'none' }}>
        <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', background: '#000' }}>
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            style={{ width: '100%', display: 'block', maxHeight: 400, objectFit: 'cover' }}
          />
          {/* Capture count badge */}
          <div style={{
            position: 'absolute', top: 10, right: 10,
            background: 'rgba(0,0,0,0.65)', borderRadius: 20,
            padding: '4px 12px', fontSize: 13, fontWeight: 700, color: '#7eb8f7',
          }}>
            {captureCount} captured
          </div>
          {/* Auto mode pulse indicator */}
          {autoMode && (
            <div style={{
              position: 'absolute', top: 10, left: 10,
              background: '#e05252', borderRadius: '50%',
              width: 14, height: 14, animation: 'pulse 1s infinite',
            }} />
          )}
        </div>

        {/* Controls */}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 10 }}>
          <button
            className="btn btn-primary"
            onClick={capture}
            disabled={autoMode}
            style={{ minWidth: 120 }}
          >
            📷 Capture
          </button>
          <button
            className="btn"
            style={{ minWidth: 140, background: autoMode ? '#e05252' : 'rgba(255,255,255,0.1)', color: '#fff' }}
            onClick={toggleAuto}
          >
            {autoMode ? '⏹ Stop Auto' : '⏺ Auto (1.5s)'}
          </button>
          <button className="btn btn-ghost" onClick={stop}>Close Camera</button>
        </div>

        {status && <p style={{ color: '#e86a6a', fontSize: 13, textAlign: 'center', marginTop: 6 }}>{status}</p>}

        <p className="text-muted" style={{ fontSize: 12, textAlign: 'center', marginTop: 6 }}>
          Tap <strong>Capture</strong> for single shots, or <strong>Auto</strong> to capture every 1.5 s.
          Aim from different angles for better model accuracy.
        </p>
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50%       { opacity: 0.5; transform: scale(1.3); }
        }
      `}</style>
    </div>
  );
}

CameraCapture.propTypes = {
  deviceLabel: PropTypes.string.isRequired,
  onCaptured:  PropTypes.func,
};
