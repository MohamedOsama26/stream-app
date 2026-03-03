import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import AdminNav      from '../../components/admin/AdminNav';
import { API_URL }   from '../../config';
import { authHeader } from '../../hooks/useAuth';

const EMPTY_FORM = { label: '', name: '', category: 'Measurement', description: '', uses: '', image_url: '' };

export default function DashboardPage() {
  const [devices,     setDevices]     = useState([]);
  const [showForm,    setShowForm]    = useState(false);
  const [form,        setForm]        = useState(EMPTY_FORM);
  const [editLabel,   setEditLabel]   = useState(null);
  const [error,       setError]       = useState('');
  const [loading,     setLoading]     = useState(false);

  useEffect(() => { loadDevices(); }, []);

  async function loadDevices() {
    const { data } = await axios.get(`${API_URL}/api/devices`);
    setDevices(data);
  }

  function openAdd() { setForm(EMPTY_FORM); setEditLabel(null); setShowForm(true); setError(''); }
  function openEdit(dev) {
    setForm({ ...dev, uses: (dev.uses || []).join(', ') });
    setEditLabel(dev.label);
    setShowForm(true);
    setError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    const payload = { ...form, uses: form.uses.split(',').map(s => s.trim()).filter(Boolean) };
    try {
      if (editLabel) {
        await axios.put(`${API_URL}/api/devices/${editLabel}`, payload, { headers: authHeader() });
      } else {
        await axios.post(`${API_URL}/api/devices`, payload, { headers: authHeader() });
      }
      setShowForm(false);
      loadDevices();
    } catch (err) {
      setError(err.response?.data?.error || 'Error saving device');
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(label) {
    if (!confirm(`Delete "${label}" and all its training images?`)) return;
    await axios.delete(`${API_URL}/api/devices/${label}`, { headers: authHeader() });
    loadDevices();
  }

  return (
    <div className="admin-layout">
      <AdminNav />
      <div className="admin-content">
        <div className="flex-between" style={{ marginBottom: 24 }}>
          <h1>Devices</h1>
          <button className="btn btn-primary" onClick={openAdd}>+ Add Device</button>
        </div>

        {showForm && (
          <div className="card" style={{ marginBottom: 24 }}>
            <div className="flex-between" style={{ marginBottom: 16 }}>
              <h3>{editLabel ? 'Edit Device' : 'New Device'}</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowForm(false)}>Cancel</button>
            </div>
            <form onSubmit={handleSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 16px' }}>
                {!editLabel && (
                  <div className="field">
                    <label>Label (slug) *</label>
                    <input value={form.label} onChange={e => setForm({ ...form, label: e.target.value.toLowerCase().replace(/\s+/g, '_') })} placeholder="e.g. oscilloscope" required />
                  </div>
                )}
                <div className="field">
                  <label>Display Name *</label>
                  <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Oscilloscope" required />
                </div>
                <div className="field">
                  <label>Category</label>
                  <input value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} placeholder="e.g. Measurement" />
                </div>
              </div>
              <div className="field">
                <label>Description</label>
                <textarea rows={3} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
              </div>
              <div className="field">
                <label>Common Uses (comma-separated)</label>
                <input value={form.uses} onChange={e => setForm({ ...form, uses: e.target.value })} placeholder="Signal analysis, Circuit debugging" />
              </div>
              <div className="field">
                <label>Image URL (optional)</label>
                <input value={form.image_url} onChange={e => setForm({ ...form, image_url: e.target.value })} placeholder="https://..." />
              </div>
              {error && <p style={{ color: '#e86a6a', fontSize: 13, marginBottom: 12 }}>{error}</p>}
              <button className="btn btn-primary" type="submit" disabled={loading}>
                {loading ? 'Saving…' : editLabel ? 'Save Changes' : 'Create Device'}
              </button>
            </form>
          </div>
        )}

        {devices.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '48px 24px' }}>
            <p className="text-muted">No devices yet. Add your first device to get started.</p>
          </div>
        ) : (
          <div className="grid-3">
            {devices.map(dev => (
              <div className="card" key={dev.label}>
                <div className="flex-between" style={{ marginBottom: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', color: '#7eb8f7' }}>{dev.category}</span>
                  <code style={{ fontSize: 11, color: '#8fa8c0', background: 'rgba(255,255,255,0.06)', padding: '2px 6px', borderRadius: 4 }}>{dev.label}</code>
                </div>
                <h3 style={{ marginBottom: 8 }}>{dev.name}</h3>
                <p className="text-muted" style={{ fontSize: 13, marginBottom: 16, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {dev.description || 'No description.'}
                </p>
                <div className="flex-gap" style={{ flexWrap: 'wrap' }}>
                  <Link to={`/admin/device/${dev.label}`} className="btn btn-primary btn-sm">Manage Images</Link>
                  <button className="btn btn-ghost btn-sm" onClick={() => openEdit(dev)}>Edit</button>
                  <button className="btn btn-danger btn-sm" onClick={() => handleDelete(dev.label)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
