import { UPLOADS_URL } from '../../config';

export default function DevicePopup({ info, onOpen }) {
  if (!info) return null;

  return (
    <div
      className="detector-popup"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onOpen()}
      aria-label="View device details"
    >
      <div className="detector-popup__header">
        {info.image_url && (
          <img
            className="detector-popup__img"
            src={info.image_url.startsWith('http') ? info.image_url : `${UPLOADS_URL}/${info.image_url}`}
            alt={info.name}
          />
        )}
        <div className="detector-popup__title-group">
          <span className="detector-popup__category">{info.category}</span>
          <h2 className="detector-popup__name">{info.name}</h2>
        </div>
        <span className="detector-popup__arrow">›</span>
      </div>
      <p className="detector-popup__desc">{info.description}</p>
    </div>
  );
}
