/**
 * ui.js — Manages popup card, full detail modal, and debounce logic.
 *
 * Popup shows only after DEBOUNCE_COUNT consecutive detections of the same
 * device label, preventing flicker when confidence fluctuates.
 */

const UI = (() => {
  const popup          = document.getElementById('popup');
  const popupImg       = document.getElementById('popup-img');
  const popupCategory  = document.getElementById('popup-category');
  const popupName      = document.getElementById('popup-name');
  const popupDesc      = document.getElementById('popup-description');

  const modal          = document.getElementById('modal');
  const modalClose     = document.getElementById('modal-close');
  const modalImg       = document.getElementById('modal-img');
  const modalCategory  = document.getElementById('modal-category');
  const modalName      = document.getElementById('modal-name');
  const modalDesc      = document.getElementById('modal-description');
  const modalUsesList  = document.getElementById('modal-uses-list');
  const backdrop       = modal.querySelector('.modal__backdrop');

  const statusBadge    = document.getElementById('status-badge');

  let consecutiveCount = 0;
  let lastLabel        = null;
  let currentInfo      = null;

  // ── Debounce + detection handler ──────────────────────────

  function handleDetection(data) {
    if (!data.detected) {
      consecutiveCount = 0;
      lastLabel = null;
      Overlay.clearOverlay();
      hidePopup();
      return;
    }

    Overlay.drawBox(data.bbox, data.label);

    if (data.label === lastLabel) {
      consecutiveCount++;
    } else {
      consecutiveCount = 1;
      lastLabel = data.label;
    }

    if (consecutiveCount >= CONFIG.DEBOUNCE_COUNT) {
      showPopup(data.info);
    }
  }

  // ── Popup ──────────────────────────────────────────────────

  function showPopup(info) {
    currentInfo = info;

    popupCategory.textContent = info.category || '';
    popupName.textContent = info.name || '';
    popupDesc.textContent = info.description || '';

    if (info.image_url) {
      popupImg.src = info.image_url;
      popupImg.style.display = 'block';
    } else {
      popupImg.style.display = 'none';
    }

    popup.classList.remove('hidden');
  }

  function hidePopup() {
    popup.classList.add('hidden');
    currentInfo = null;
  }

  // ── Modal ──────────────────────────────────────────────────

  function openModal(info) {
    if (!info) return;

    modalCategory.textContent = info.category || '';
    modalName.textContent = info.name || '';
    modalDesc.textContent = info.description || '';

    if (info.image_url) {
      modalImg.src = info.image_url;
      modalImg.style.display = 'block';
    } else {
      modalImg.src = '';
      modalImg.style.display = 'none';
    }

    modalUsesList.innerHTML = '';
    (info.uses || []).forEach(use => {
      const li = document.createElement('li');
      li.textContent = use;
      modalUsesList.appendChild(li);
    });

    modal.classList.remove('hidden');
  }

  function closeModal() {
    modal.classList.add('hidden');
  }

  // ── Status badge ───────────────────────────────────────────

  function setStatus(state) {
    statusBadge.className = 'badge';
    if (state === 'connected') {
      statusBadge.classList.add('badge--connected');
      statusBadge.textContent = 'Connected';
    } else if (state === 'error') {
      statusBadge.classList.add('badge--error');
      statusBadge.textContent = 'Disconnected';
    } else {
      statusBadge.classList.add('badge--connecting');
      statusBadge.textContent = 'Connecting...';
    }
  }

  // ── Event listeners ────────────────────────────────────────

  popup.addEventListener('click', () => openModal(currentInfo));
  popup.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') openModal(currentInfo);
  });

  modalClose.addEventListener('click', closeModal);
  backdrop.addEventListener('click', closeModal);

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
  });

  return { handleDetection, setStatus };
})();
