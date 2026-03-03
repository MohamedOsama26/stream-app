import { useEffect } from 'react';
import { UPLOADS_URL } from '../../config';

export default function DeviceModal({ info, onClose }) {
  useEffect(() => {
    const onKey = e => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!info) return null;

  const imgSrc = info.image_url
    ? (info.image_url.startsWith('http') ? info.image_url : `${UPLOADS_URL}/${info.image_url}`)
    : null;

  return (
    <div className="detector-modal" role="dialog" aria-modal="true">
      <div className="detector-modal__backdrop" onClick={onClose} />
      <div className="detector-modal__card">
        <button className="detector-modal__close" onClick={onClose} aria-label="Close">×</button>
        {imgSrc && <img className="detector-modal__img" src={imgSrc} alt={info.name} />}
        <span className="detector-modal__category">{info.category}</span>
        <h2 className="detector-modal__name">{info.name}</h2>
        <p className="detector-modal__desc">{info.description}</p>
        {info.uses?.length > 0 && (
          <div className="detector-modal__uses">
            <h3>Common Uses</h3>
            <ul>
              {info.uses.map((u, i) => <li key={i}>{u}</li>)}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
