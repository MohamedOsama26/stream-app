import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import axios from 'axios';
import AdminNav      from '../../components/admin/AdminNav';
import Annotator     from '../../components/admin/Annotator';
import CameraCapture from '../../components/admin/CameraCapture';
import { API_URL, UPLOADS_URL } from '../../config';
import { authHeader } from '../../hooks/useAuth';

const ADD_TABS = ['Upload', 'From URL', 'Camera'];

export default function DevicePage() {
  const { label }       = useParams();
  const [device,        setDevice]       = useState(null);
  const [images,        setImages]       = useState([]);
  const [allLabels,     setAllLabels]    = useState([label]);
  const [selectedImg,   setSelectedImg]  = useState(null);
  const [selectedIdx,   setSelectedIdx]  = useState(0);
  const [uploading,     setUploading]    = useState(false);
  const [addTab,        setAddTab]       = useState('Upload');
  const [urlInput,      setUrlInput]     = useState('');
  const [urlError,      setUrlError]     = useState('');
  const [urlLoading,    setUrlLoading]   = useState(false);
  const [autoSave,      setAutoSave]     = useState(false);
  const fileInputRef    = useRef(null);

  // Annotator reports dirty state so DevicePage can guard navigation
  const isDirtyRef      = useRef(false);
  const onAnnotatorDirty = useCallback((dirty) => { isDirtyRef.current = dirty; }, []);

  // Ask user before discarding unsaved changes. Returns true = safe to navigate.
  function confirmNavigation() {
    if (!isDirtyRef.current || autoSave) return true;
    return window.confirm('You have unsaved annotations. Discard changes and continue?');
  }

  useEffect(() => {
    axios.get(`${API_URL}/api/devices/${label}`).then(r => setDevice(r.data)).catch(() => {});
    axios.get(`${API_URL}/api/devices`).then(r => setAllLabels(r.data.map(d => d.label))).catch(() => {});
    loadImages();
  }, [label]);

  async function loadImages() {
    try {
      const { data } = await axios.get(`${API_URL}/api/images/${label}`, { headers: authHeader() });
      setImages(data);
      if (data.length > 0 && !selectedImg) { setSelectedImg(data[0]); setSelectedIdx(0); }
    } catch {}
  }

  // ── Upload from device ──────────────────────────────────
  async function handleUpload(e) {
    const files = e.target.files;
    if (!files.length) return;
    setUploading(true);
    const formData = new FormData();
    for (const f of files) formData.append('images', f);
    try {
      await axios.post(`${API_URL}/api/images/${label}`, formData, {
        headers: { ...authHeader(), 'Content-Type': 'multipart/form-data' },
      });
    } finally {
      setUploading(false);
      e.target.value = '';
      loadImages();
    }
  }

  // ── Import from URL ─────────────────────────────────────
  async function handleFromUrl(e) {
    e.preventDefault();
    setUrlError('');
    if (!urlInput.trim()) return;
    setUrlLoading(true);
    try {
      await axios.post(
        `${API_URL}/api/images/${label}/from-url`,
        { url: urlInput.trim() },
        { headers: authHeader() }
      );
      setUrlInput('');
      loadImages();
    } catch (err) {
      setUrlError(err.response?.data?.error || 'Failed to download image');
    } finally {
      setUrlLoading(false);
    }
  }

  // ── Delete ──────────────────────────────────────────────
  async function handleDeleteImage(id, e) {
    e.stopPropagation();
    if (!confirm('Delete this image and its annotations?')) return;
    await axios.delete(`${API_URL}/api/images/${id}`, { headers: authHeader() });
    loadImages();
  }

  // ── Annotator navigation (guard unsaved changes) ────────
  function navigateAnnotator(dir) {
    if (!confirmNavigation()) return;
    const idx = selectedIdx + dir;
    if (idx < 0 || idx >= images.length) return;
    isDirtyRef.current = false;
    setSelectedIdx(idx);
    setSelectedImg(images[idx]);
  }

  function selectImage(img, i) {
    if (!confirmNavigation()) return;
    isDirtyRef.current = false;
    setSelectedImg(img);
    setSelectedIdx(i);
  }

  // Annotator calls onSaved after each save; use that to clear dirty flag
  function handleAnnotatorSaved() {
    isDirtyRef.current = false;
    loadImages();
  }

  return (
    <div className="admin-layout">
      <AdminNav />
      <div className="admin-content">
        {/* Breadcrumb */}
        <div className="flex-gap" style={{ marginBottom: 20, fontSize: 14, color: '#8fa8c0' }}>
          <Link to="/admin/dashboard" style={{ color: '#7eb8f7', textDecoration: 'none' }}>Devices</Link>
          <span>/</span>
          <span style={{ color: '#fff' }}>{device?.name || label}</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: 20, alignItems: 'start' }}>

          {/* ── Left panel ─────────────────────────────────── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

            {/* Add images card */}
            <div className="card" style={{ padding: 16 }}>
              <h3 style={{ marginBottom: 12 }}>Add Images</h3>

              {/* Tabs */}
              <div style={{ display: 'flex', gap: 4, marginBottom: 14, background: 'rgba(255,255,255,0.05)', borderRadius: 10, padding: 4 }}>
                {ADD_TABS.map(tab => (
                  <button
                    key={tab}
                    onClick={() => setAddTab(tab)}
                    className="btn btn-sm"
                    style={{
                      flex: 1, fontSize: 12,
                      background: addTab === tab ? '#7eb8f7' : 'transparent',
                      color: addTab === tab ? '#000' : '#c8d8ea',
                    }}
                  >{tab}</button>
                ))}
              </div>

              {/* Upload tab */}
              {addTab === 'Upload' && (
                <div style={{ textAlign: 'center' }}>
                  <button
                    className="btn btn-primary"
                    style={{ width: '100%' }}
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                  >
                    {uploading ? 'Uploading…' : '📁 Select Files'}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    style={{ display: 'none' }}
                    onChange={handleUpload}
                  />
                  <p className="text-muted" style={{ marginTop: 10, fontSize: 12 }}>
                    JPG, PNG, WebP accepted. Select multiple at once.
                  </p>
                </div>
              )}

              {/* From URL tab */}
              {addTab === 'From URL' && (
                <form onSubmit={handleFromUrl}>
                  <div className="field" style={{ marginBottom: 10 }}>
                    <label>Image URL</label>
                    <input
                      type="url"
                      value={urlInput}
                      onChange={e => setUrlInput(e.target.value)}
                      placeholder="https://example.com/image.jpg"
                      required
                    />
                  </div>
                  {urlError && <p style={{ color: '#e86a6a', fontSize: 12, marginBottom: 8 }}>{urlError}</p>}
                  <button className="btn btn-primary" style={{ width: '100%' }} type="submit" disabled={urlLoading}>
                    {urlLoading ? 'Downloading…' : '⬇ Import'}
                  </button>
                  <p className="text-muted" style={{ marginTop: 10, fontSize: 12 }}>
                    Server downloads the image directly — no browser restrictions.
                  </p>
                </form>
              )}

              {/* Camera tab */}
              {addTab === 'Camera' && (
                <CameraCapture deviceLabel={label} onCaptured={loadImages} />
              )}
            </div>

            {/* Image grid card */}
            <div className="card" style={{ padding: 16 }}>
              <h3 style={{ marginBottom: 12 }}>Images ({images.length})</h3>
              {images.length === 0 ? (
                <p className="text-muted" style={{ textAlign: 'center', padding: '16px 0', fontSize: 13 }}>
                  No images yet — add some above.
                </p>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 5, maxHeight: 380, overflowY: 'auto' }}>
                  {images.map((img, i) => (
                    <div
                      key={img._id}
                      onClick={() => selectImage(img, i)}
                      style={{
                        position: 'relative',
                        borderRadius: 7,
                        overflow: 'hidden',
                        cursor: 'pointer',
                        border: selectedImg?._id === img._id ? '2px solid #7eb8f7' : '2px solid transparent',
                        aspectRatio: '1',
                      }}
                    >
                      <img
                        src={`${UPLOADS_URL}/${img.deviceLabel}/${img.filename}`}
                        alt=""
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      {/* Annotated indicator */}
                      <span style={{
                        position: 'absolute', bottom: 3, left: 3,
                        background: img.isAnnotated ? '#00c864' : '#555',
                        borderRadius: '50%', width: 8, height: 8, display: 'block',
                      }} title={img.isAnnotated ? 'Annotated' : 'Not annotated'} />
                      {/* Delete */}
                      <button
                        onClick={e => handleDeleteImage(img._id, e)}
                        style={{
                          position: 'absolute', top: 2, right: 2,
                          background: 'rgba(0,0,0,0.65)', border: 'none', color: '#fff',
                          borderRadius: '50%', width: 18, height: 18,
                          cursor: 'pointer', fontSize: 11,
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}
                      >×</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* ── Right: annotator ───────────────────────────── */}
          <div className="card">
            <div className="flex-between" style={{ marginBottom: 14 }}>
              <h3>Annotator</h3>
              <div className="flex-gap">
                {/* Auto-save toggle */}
                <label style={{ fontSize: 13, color: '#8fa8c0', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={autoSave}
                    onChange={e => setAutoSave(e.target.checked)}
                    style={{ accentColor: '#7eb8f7' }}
                  />
                  Auto-save
                </label>
                {images.length > 0 && (
                  <>
                    <button className="btn btn-ghost btn-sm" onClick={() => navigateAnnotator(-1)} disabled={selectedIdx === 0}>← Prev</button>
                    <span style={{ fontSize: 13, color: '#8fa8c0' }}>{selectedIdx + 1} / {images.length}</span>
                    <button className="btn btn-ghost btn-sm" onClick={() => navigateAnnotator(1)} disabled={selectedIdx === images.length - 1}>Next →</button>
                  </>
                )}
              </div>
            </div>
            <Annotator
              image={selectedImg}
              deviceLabel={label}
              allLabels={allLabels}
              onSaved={handleAnnotatorSaved}
              autoSave={autoSave}
              onDirtyChange={onAnnotatorDirty}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
