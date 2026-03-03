import { useEffect, useRef, useState, useCallback } from 'react';
import { useDetectorWS }  from '../hooks/useDetectorWS';
import BboxOverlay        from '../components/detector/BboxOverlay';
import DevicePopup        from '../components/detector/DevicePopup';
import DeviceModal        from '../components/detector/DeviceModal';
import { FRAME_INTERVAL_MS, JPEG_QUALITY, FRAME_WIDTH, FRAME_HEIGHT, DEBOUNCE_COUNT } from '../config';
import './DetectorPage.css';

export default function DetectorPage() {
  const videoRef    = useRef(null);
  const overlayRef  = useRef(null);
  const captureRef  = useRef(null);   // offscreen canvas

  const { sendFrame, lastDetection, wsStatus } = useDetectorWS();

  const [popupInfo,  setPopupInfo]  = useState(null);
  const [modalInfo,  setModalInfo]  = useState(null);
  const [showPopup,  setShowPopup]  = useState(false);

  const debounce = useRef({ count: 0, label: null });

  // ── Camera init ───────────────────────────────────────────
  useEffect(() => {
    let stream = null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
      } catch {
        alert('Camera access denied. Please allow camera permissions and reload.\n(Requires HTTPS or localhost.)');
      }
    })();
    return () => stream?.getTracks().forEach(t => t.stop());
  }, []);

  // ── Frame capture ─────────────────────────────────────────
  useEffect(() => {
    if (!captureRef.current) {
      captureRef.current = document.createElement('canvas');
      captureRef.current.width  = FRAME_WIDTH;
      captureRef.current.height = FRAME_HEIGHT;
    }
    const ctx = captureRef.current.getContext('2d');

    const interval = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < video.HAVE_CURRENT_DATA) return;
      ctx.drawImage(video, 0, 0, FRAME_WIDTH, FRAME_HEIGHT);
      captureRef.current.toBlob(blob => blob && sendFrame(blob), 'image/jpeg', JPEG_QUALITY);
    }, FRAME_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [sendFrame]);

  // ── Handle detections ─────────────────────────────────────
  useEffect(() => {
    if (!lastDetection) return;

    if (!lastDetection.detected) {
      debounce.current = { count: 0, label: null };
      overlayRef.current?.clear();
      setShowPopup(false);
      return;
    }

    overlayRef.current?.drawBox(lastDetection.bbox, lastDetection.label);

    if (lastDetection.label === debounce.current.label) {
      debounce.current.count++;
    } else {
      debounce.current = { count: 1, label: lastDetection.label };
    }

    if (debounce.current.count >= DEBOUNCE_COUNT) {
      setPopupInfo(lastDetection.info);
      setShowPopup(true);
    }
  }, [lastDetection]);

  const handleOpenModal = useCallback(() => {
    setModalInfo(popupInfo);
  }, [popupInfo]);

  const handleCloseModal = useCallback(() => setModalInfo(null), []);

  const badgeClass = wsStatus === 'connected' ? 'badge badge-connected'
    : wsStatus === 'error' ? 'badge badge-error'
    : 'badge badge-connecting';

  const badgeText = wsStatus === 'connected' ? 'Connected'
    : wsStatus === 'error' ? 'Disconnected'
    : 'Connecting…';

  return (
    <div className="detector-page">
      <div className="detector-video-container">
        <video ref={videoRef} className="detector-video" autoPlay muted playsInline />
        <BboxOverlay ref={overlayRef} videoRef={videoRef} />
        <span className={badgeClass} style={{ position: 'absolute', top: 14, left: 14, zIndex: 5 }}>
          {badgeText}
        </span>
        <a href="/admin" className="detector-admin-link">Admin</a>
      </div>

      <div className={`detector-popup-wrap${showPopup ? ' visible' : ''}`}>
        <DevicePopup info={popupInfo} onOpen={handleOpenModal} />
      </div>

      {modalInfo && <DeviceModal info={modalInfo} onClose={handleCloseModal} />}
    </div>
  );
}
