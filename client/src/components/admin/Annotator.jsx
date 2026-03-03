import { useRef, useEffect, useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import axios from 'axios';
import { API_URL, UPLOADS_URL } from '../../config';
import { authHeader } from '../../hooks/useAuth';

const COLORS = ['#7eb8f7','#f7c07e','#7ef7a0','#f77e7e','#c07ef7','#f7f07e'];

export default function Annotator({ image, deviceLabel, allLabels, onSaved, autoSave, onDirtyChange }) {
  const canvasRef   = useRef(null);
  const imgRef      = useRef(new Image());
  const [anns,      setAnns]      = useState([]);
  const [drawing,   setDrawing]   = useState(null);
  const [selected,  setSelected]  = useState(null);
  const [curLabel,  setCurLabel]  = useState(deviceLabel);
  const [saving,    setSaving]    = useState(false);
  const [loaded,    setLoaded]    = useState(false);
  const [isDirty,   setIsDirty]   = useState(false);

  // ── Save helper (also called by auto-save) ──────────────────
  const save = useCallback(async (currentAnns) => {
    if (!image) return;
    setSaving(true);
    try {
      await axios.post(`${API_URL}/api/annotations/${image._id}`, {
        annotations: currentAnns.map(a => ({
          deviceLabel: a.label,
          x: Math.round(a.x), y: Math.round(a.y),
          width: Math.round(a.w), height: Math.round(a.h),
        })),
      }, { headers: authHeader() });
      setIsDirty(false);
      onSaved?.();
    } finally {
      setSaving(false);
    }
  }, [image, onSaved]);

  // ── Load existing annotations when image changes ─────────────
  useEffect(() => {
    if (!image) return;
    setAnns([]);
    setSelected(null);
    setLoaded(false);
    setIsDirty(false);

    axios.get(`${API_URL}/api/annotations/${image._id}`, { headers: authHeader() })
      .then(({ data }) => setAnns(data.map(a => ({
        label: a.deviceLabel, x: a.x, y: a.y, w: a.width, h: a.height,
      }))))
      .catch(() => setAnns([]));

    const img = imgRef.current;
    img.onload = () => { setLoaded(true); redraw(); };
    img.src = `${UPLOADS_URL}/${image.deviceLabel}/${image.filename}`;
  }, [image]);

  // Notify parent whenever dirty state changes
  useEffect(() => { onDirtyChange?.(isDirty); }, [isDirty, onDirtyChange]);

  // ── Redraw whenever annotations, drawing preview, or loaded state changes ──
  useEffect(() => { redraw(); }, [anns, drawing, loaded, selected]);

  function redraw() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (loaded) {
      canvas.width  = imgRef.current.naturalWidth;
      canvas.height = imgRef.current.naturalHeight;
      ctx.drawImage(imgRef.current, 0, 0);
    }

    anns.forEach((ann, i) => {
      const color = COLORS[allLabels.indexOf(ann.label) % COLORS.length] || '#7eb8f7';
      ctx.strokeStyle = color;
      ctx.lineWidth   = selected === i ? 3 : 2;
      ctx.strokeRect(ann.x, ann.y, ann.w, ann.h);
      ctx.fillStyle = color + 'cc';
      ctx.fillRect(ann.x, ann.y, ann.w, 20);
      ctx.fillStyle = '#000';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(ann.label, ann.x + 4, ann.y + 14);

      if (selected === i) {
        ctx.fillStyle = '#e05252';
        ctx.fillRect(ann.x + ann.w - 18, ann.y - 18, 18, 18);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText('×', ann.x + ann.w - 13, ann.y - 4);
      }
    });

    if (drawing) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth   = 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(drawing.x, drawing.y, drawing.w, drawing.h);
      ctx.setLineDash([]);
    }
  }

  function canvasCoords(e) {
    const canvas = canvasRef.current;
    const rect   = canvas.getBoundingClientRect();
    const scaleX = canvas.width  / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top)  * scaleY,
    };
  }

  function hitTestAnns(cx, cy) {
    for (let i = anns.length - 1; i >= 0; i--) {
      const a = anns[i];
      if (cx >= a.x && cx <= a.x + a.w && cy >= a.y && cy <= a.y + a.h) return i;
    }
    return -1;
  }

  function hitTestDelete(cx, cy, idx) {
    const a = anns[idx];
    return cx >= a.x + a.w - 18 && cx <= a.x + a.w && cy >= a.y - 18 && cy <= a.y;
  }

  const onMouseDown = useCallback((e) => {
    const { x, y } = canvasCoords(e);

    if (selected !== null && hitTestDelete(x, y, selected)) {
      setAnns(prev => {
        const next = prev.filter((_, i) => i !== selected);
        setIsDirty(true);
        if (autoSave) save(next);
        return next;
      });
      setSelected(null);
      return;
    }

    const hit = hitTestAnns(x, y);
    if (hit !== -1) { setSelected(hit); return; }

    setSelected(null);
    setDrawing({ x, y, w: 0, h: 0, startX: x, startY: y });
  }, [anns, selected, autoSave, save]);

  const onMouseMove = useCallback((e) => {
    if (!drawing) return;
    const { x, y } = canvasCoords(e);
    setDrawing(prev => ({
      ...prev,
      x: Math.min(x, prev.startX),
      y: Math.min(y, prev.startY),
      w: Math.abs(x - prev.startX),
      h: Math.abs(y - prev.startY),
    }));
  }, [drawing]);

  const onMouseUp = useCallback(() => {
    if (!drawing) return;
    if (drawing.w > 8 && drawing.h > 8) {
      setAnns(prev => {
        const next = [...prev, { label: curLabel, x: drawing.x, y: drawing.y, w: drawing.w, h: drawing.h }];
        setIsDirty(true);
        if (autoSave) save(next);
        return next;
      });
    }
    setDrawing(null);
  }, [drawing, curLabel, autoSave, save]);

  if (!image) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 320, color: '#8fa8c0' }}>
        Select an image to annotate
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="flex-between flex-gap" style={{ flexWrap: 'wrap' }}>
        <div className="flex-gap">
          <label style={{ fontSize: 13, color: '#8fa8c0' }}>Drawing label:</label>
          <select
            className="field"
            style={{ margin: 0, padding: '4px 8px', borderRadius: 8 }}
            value={curLabel}
            onChange={e => setCurLabel(e.target.value)}
          >
            {allLabels.map(l => <option key={l} value={l}>{l}</option>)}
          </select>
        </div>
        <div className="flex-gap">
          {isDirty && !autoSave && (
            <span style={{ fontSize: 12, color: '#f7c07e' }}>● Unsaved</span>
          )}
          <span style={{ fontSize: 13, color: '#8fa8c0' }}>{anns.length} annotation{anns.length !== 1 ? 's' : ''}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => {
            setAnns([]);
            setSelected(null);
            setIsDirty(true);
            if (autoSave) save([]);
          }}>Clear all</button>
          {!autoSave && (
            <button className="btn btn-primary btn-sm" onClick={() => save(anns)} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          )}
          {autoSave && saving && (
            <span style={{ fontSize: 12, color: '#8fa8c0' }}>Saving…</span>
          )}
        </div>
      </div>

      <canvas
        ref={canvasRef}
        style={{ width: '100%', borderRadius: 12, cursor: 'crosshair', border: '1px solid rgba(255,255,255,0.1)' }}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseUp}
      />
      <p style={{ fontSize: 12, color: '#8fa8c0' }}>
        Click + drag to draw a bbox. Click an existing box to select it, then click the red × to delete.
        {autoSave ? ' Auto-save is on.' : ''}
      </p>
    </div>
  );
}

Annotator.propTypes = {
  image:         PropTypes.object,
  deviceLabel:   PropTypes.string.isRequired,
  allLabels:     PropTypes.arrayOf(PropTypes.string).isRequired,
  onSaved:       PropTypes.func,
  autoSave:      PropTypes.bool,
  onDirtyChange: PropTypes.func,
};
