import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import AdminNav       from '../../components/admin/AdminNav';
import { API_URL }    from '../../config';
import { authHeader } from '../../hooks/useAuth';

const METRIC_INFO = {
  map50:     { desc: 'Measures overall detection accuracy by combining precision and recall across all classes at a 50% overlap threshold.', better: 'Higher is better', best: '100%' },
  map50_95:  { desc: 'Stricter version of mAP — averages precision over IoU thresholds from 50% to 95%. Better measure of how precisely boxes are drawn.', better: 'Higher is better', best: '100%' },
  precision: { desc: 'Of all objects the model detected, how many were actually correct? High precision means fewer false alarms.', better: 'Higher is better', best: '100%' },
  recall:    { desc: 'Of all real objects in the images, how many did the model find? High recall means fewer missed detections.', better: 'Higher is better', best: '100%' },
  f1:        { desc: 'Harmonic mean of Precision and Recall. Balances both: a high F1 means few false alarms AND few missed detections at the same time.', better: 'Higher is better', best: '100%' },
  box_loss:  { desc: 'How accurately the model draws bounding boxes around detected objects. Decreases as boxes become tighter and more precise.', better: 'Lower is better', best: '~0' },
  cls_loss:  { desc: 'How well the model identifies the type of each detected object. Decreases as classification becomes more accurate.', better: 'Lower is better', best: '~0' },
  dfl_loss:  { desc: 'Distribution Focal Loss — how well the model predicts exact box edges using probability distributions. Lower means sharper, more confident box boundaries.', better: 'Lower is better', best: '~0' },
  lr:        { desc: 'Current learning rate. The optimizer takes smaller steps as training progresses. Very low LR near the end is normal — the model is fine-tuning.', better: 'Decreasing is normal', best: 'Scheduler-dependent' },
};

const RESULT_IMAGE_META = {
  'results.png':                      { label: 'Training Summary',       desc: 'All losses and metrics plotted across every epoch — the complete training history at a glance.' },
  'confusion_matrix_normalized.png':  { label: 'Confusion Matrix',       desc: 'Shows how often each class is correctly identified vs confused with another class. Diagonal = correct.' },
  'PR_curve.png':                     { label: 'Precision-Recall Curve', desc: 'Trade-off between precision and recall. Larger area under the curve means better overall performance.' },
  'F1_curve.png':                     { label: 'F1-Confidence Curve',    desc: 'F1 score at different confidence thresholds. The peak shows the best threshold to use for detection.' },
  'labels.jpg':                       { label: 'Dataset Distribution',   desc: 'Size and position distribution of bounding boxes in the training dataset. Helps spot annotation bias.' },
};

function Tooltip({ metricKey }) {
  const info = METRIC_INFO[metricKey];
  if (!info) return null;
  const isHigh = info.better.startsWith('Higher');
  return (
    <span className="tooltip-wrap">
      <span className="tooltip-icon">?</span>
      <span className="tooltip-box">
        <span className="tooltip-desc">{info.desc}</span>
        <span className="tooltip-footer">
          <span className={isHigh ? 'tooltip-better--high' : 'tooltip-better--low'}>
            {isHigh ? '↑' : '↓'} {info.better}
          </span>
          <span className="tooltip-best">Best: {info.best}</span>
        </span>
      </span>
    </span>
  );
}

function LineChart({ series, bestIdx = -1, height = 120 }) {
  if (!series?.length || !series[0]?.values?.length) return null;
  const n = series[0].values.length;
  if (n < 2) return null;

  const allVals = series.flatMap(s => s.values.filter(v => v != null));
  const minV = Math.min(...allVals);
  const maxV = Math.max(...allVals);
  const rangeV = maxV - minV || 0.001;

  const W = 500, H = height, PX = 36, PY = 10;
  const x = i => PX + (i / (n - 1)) * (W - PX - 8);
  const y = v => PY + (1 - (v - minV) / rangeV) * (H - 2 * PY);

  const fmtY = v => v >= 0.01 ? v.toFixed(2) : v.toFixed(4);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={height} style={{ display: 'block' }}>
      {/* Y-axis labels */}
      <text x={PX - 4} y={y(maxV) + 4} textAnchor="end" fontSize="9" fill="rgba(255,255,255,0.3)">{fmtY(maxV)}</text>
      <text x={PX - 4} y={y(minV) + 4} textAnchor="end" fontSize="9" fill="rgba(255,255,255,0.3)">{fmtY(minV)}</text>
      {/* Grid */}
      {[0, 0.5, 1].map(f => (
        <line key={f} x1={PX} x2={W - 8} y1={y(minV + f * rangeV)} y2={y(minV + f * rangeV)}
          stroke="rgba(255,255,255,0.07)" strokeWidth="1" />
      ))}
      {/* Best epoch vertical marker */}
      {bestIdx >= 0 && (
        <line x1={x(bestIdx)} x2={x(bestIdx)} y1={PY} y2={H - PY}
          stroke="rgba(0,200,100,0.55)" strokeWidth="1.5" strokeDasharray="4,3" />
      )}
      {/* Series lines */}
      {series.map((s, si) => (
        <polyline key={si}
          points={s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}
          fill="none" stroke={s.color} strokeWidth={s.dashed ? 1.5 : 2}
          strokeDasharray={s.dashed ? '6,3' : undefined}
          strokeLinejoin="round" strokeLinecap="round"
          opacity={s.dashed ? 0.6 : 1}
        />
      ))}
      {/* Best epoch dot on primary series */}
      {bestIdx >= 0 && series[0] && (
        <circle cx={x(bestIdx)} cy={y(series[0].values[bestIdx])}
          r={4} fill={series[0].color} stroke="#0d0d14" strokeWidth={2} />
      )}
    </svg>
  );
}

function isOverfitting(history) {
  if (history.length < 6) return false;
  const tail = history.slice(-5);
  const valUp    = tail.at(-1).box_loss       > tail[0].box_loss * 1.04;
  const trainDown = tail.at(-1).train_box_loss < tail[0].train_box_loss * 0.99;
  const mapDown  = tail.at(-1).map50           < tail[0].map50 * 0.98;
  return (valUp && trainDown) || (valUp && mapDown);
}

const PHASES = [
  { key: 'dataset',  label: 'Prepare Dataset' },
  { key: 'training', label: 'Train Model'     },
  { key: 'saving',   label: 'Save & Reload'   },
];
const PHASE_ORDER = ['dataset', 'training', 'saving', 'done'];

export default function TrainingPage() {
  const [epochs,       setEpochs]       = useState(50);
  const [batch,        setBatch]        = useState(16);
  const [status,       setStatus]       = useState('idle');
  const [logLines,     setLogLines]     = useState([]);
  const [bestMap,      setBestMap]      = useState(null);
  const [error,        setError]        = useState('');
  const [phase,        setPhase]        = useState('idle');
  const [currentEpoch, setCurrentEpoch] = useState(0);
  const [totalEpochs,  setTotalEpochs]  = useState(0);
  const [liveMetrics,  setLiveMetrics]  = useState(null);
  const [epochHistory, setEpochHistory] = useState([]);
  const [logOpen,      setLogOpen]      = useState(false);
  const [resultImages, setResultImages] = useState([]);
  const logRef = useRef(null);
  const esRef  = useRef(null);

  useEffect(() => {
    fetchStatus();
    return () => esRef.current?.close();
  }, []);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logLines]);

  async function fetchResultImages() {
    try {
      const { data } = await axios.get(`${API_URL}/api/training/result-images`);
      setResultImages(data.images || []);
    } catch {}
  }

  async function fetchStatus() {
    try {
      const { data } = await axios.get(`${API_URL}/api/training/status`);
      setStatus(data.status || 'idle');
      if (data.best_map    != null) setBestMap(data.best_map);
      if (data.current_epoch)       setCurrentEpoch(data.current_epoch);
      if (data.total_epochs)        setTotalEpochs(data.total_epochs);
      if (data.status === 'running') subscribeSSE();
      if (data.status === 'completed') fetchResultImages();
    } catch {}
  }

  function subscribeSSE() {
    esRef.current?.close();
    const es = new EventSource(`${API_URL}/api/training/progress`);
    esRef.current = es;

    es.onmessage = (e) => {
      const data = JSON.parse(e.data);

      // Plain log line (old format or new typed log)
      if (data.line && !data.type) setLogLines(prev => [...prev, data.line]);
      if (data.type === 'log')     setLogLines(prev => [...prev, data.line]);

      // Phase change
      if (data.type === 'phase') setPhase(data.phase);

      // Epoch metrics
      if (data.type === 'epoch') {
        setCurrentEpoch(data.epoch);
        setTotalEpochs(data.total);
        setLiveMetrics(data);
        if (data.map50) setBestMap(data.map50);
        setEpochHistory(prev => [...prev, data]);
      }

      // Done
      if (data.done) {
        setStatus(data.status || 'completed');
        if (data.status === 'completed') { setPhase('done'); fetchResultImages(); }
        es.close();
      }
    };

    es.onerror = () => {
      es.close();
      setStatus(prev => prev === 'running' ? 'failed' : prev);
    };
  }

  async function handleReset() {
    setError('');
    try {
      await axios.post(`${API_URL}/api/training/reset`, {}, { headers: authHeader() });
      setStatus('idle');
      setPhase('idle');
      setCurrentEpoch(0);
      setTotalEpochs(0);
      setLiveMetrics(null);
      setEpochHistory([]);
      setResultImages([]);
      esRef.current?.close();
    } catch (err) {
      const d = err.response?.data;
      setError(d?.error || d?.detail || 'Reset failed');
    }
  }

  async function handleStart() {
    setError('');
    setLogLines([]);
    setBestMap(null);
    setPhase('idle');
    setCurrentEpoch(0);
    setTotalEpochs(0);
    setLiveMetrics(null);
    setEpochHistory([]);
    setResultImages([]);
    try {
      await axios.post(
        `${API_URL}/api/training/start`,
        { epochs: Number(epochs), batch: Number(batch) },
        { headers: authHeader() }
      );
      setStatus('running');
      subscribeSSE();
    } catch (err) {
      const d = err.response?.data;
      setError(d?.error || d?.detail || 'Failed to start training');
    }
  }

  function phaseState(phaseKey) {
    const currentIdx = PHASE_ORDER.indexOf(phase);
    const thisIdx    = PHASE_ORDER.indexOf(phaseKey);
    if (phase === 'done' || currentIdx > thisIdx) return 'done';
    if (currentIdx === thisIdx)                    return 'active';
    return 'pending';
  }

  const badgeClass = {
    idle:      'badge badge-idle',
    running:   'badge badge-running',
    completed: 'badge badge-completed',
    failed:    'badge badge-failed',
    pending:   'badge badge-connecting',
  }[status] || 'badge badge-idle';

  const pct = totalEpochs > 0 ? Math.round((currentEpoch / totalEpochs) * 100) : 0;

  const bestIdx      = epochHistory.length > 0
    ? epochHistory.reduce((bi, e, i, arr) => e.map50 > arr[bi].map50 ? i : bi, 0)
    : -1;
  const bestEpochNum  = bestIdx >= 0 ? epochHistory[bestIdx].epoch : null;
  const overfitting   = isOverfitting(epochHistory);
  const hasTrainLoss  = epochHistory.some(e => e.train_box_loss > 0);

  return (
    <div className="admin-layout">
      <AdminNav />
      <div className="admin-content">
        <div className="flex-between" style={{ marginBottom: 24 }}>
          <h1>Model Training</h1>
          <span className={badgeClass}>{status}</span>
        </div>

        {/* Row 1: Config + Phase Stepper */}
        <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 20, alignItems: 'start', marginBottom: 20 }}>

          {/* Config panel */}
          <div className="card">
            <h3 style={{ marginBottom: 16 }}>Configuration</h3>
            <div className="field">
              <label>Epochs</label>
              <input type="number" min={1} max={500} value={epochs} onChange={e => setEpochs(e.target.value)} />
            </div>
            <div className="field">
              <label>Batch Size</label>
              <input type="number" min={1} max={128} value={batch} onChange={e => setBatch(e.target.value)} />
            </div>

            {error && <p style={{ color: '#e86a6a', fontSize: 13, marginBottom: 12 }}>{error}</p>}

            <button
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={handleStart}
              disabled={status === 'running'}
            >
              {status === 'running' ? 'Training in progress…' : 'Start Training'}
            </button>

            {(status === 'running' || status === 'failed') && (
              <button
                className="btn btn-ghost btn-sm"
                style={{ width: '100%', marginTop: 8, color: '#e86a6a' }}
                onClick={handleReset}
              >
                Force Reset Status
              </button>
            )}

            {bestMap != null && (
              <div style={{ marginTop: 16, padding: 12, background: 'rgba(0,200,100,0.1)', borderRadius: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 11, color: '#8fa8c0', textTransform: 'uppercase', letterSpacing: '0.6px' }}>Best mAP50</div>
                <div style={{ fontSize: 28, fontWeight: 700, color: '#00c864' }}>{(bestMap * 100).toFixed(1)}%</div>
              </div>
            )}

            <div style={{ marginTop: 16 }}>
              <p className="text-muted" style={{ marginBottom: 8, fontSize: 12 }}>
                Training uses images annotated in the Device pages. Make sure all devices have annotated images before starting.
              </p>
              <p className="text-muted" style={{ fontSize: 12 }}>
                After training completes the new model loads automatically — no server restart needed.
              </p>
            </div>
          </div>

          {/* Phase Stepper */}
          <div className="card">
            <h3 style={{ marginBottom: 24 }}>Training Phases</h3>
            <div className="phase-stepper">
              {PHASES.map((p, i) => {
                const state = phaseState(p.key);
                return (
                  <div key={p.key} className={`phase-step phase-step--${state}`}>
                    <div className="phase-step__dot">
                      {state === 'done'    && <span>&#10003;</span>}
                      {state === 'active'  && <span className="phase-step__spinner" />}
                      {state === 'pending' && <span>{i + 1}</span>}
                    </div>
                    <div className="phase-step__label">{p.label}</div>
                    {i < PHASES.length - 1 && <div className="phase-step__line" />}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Row 2: Epoch Progress Bar */}
        {totalEpochs > 0 && (
          <div className="card" style={{ marginBottom: 20 }}>
            <div className="flex-between" style={{ marginBottom: 10 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>
                Epoch {currentEpoch} / {totalEpochs}
              </span>
              <span style={{ fontSize: 13, color: '#8fa8c0' }}>{pct}%</span>
            </div>
            <div className="epoch-bar">
              <div className="epoch-bar__fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        {/* Row 3: Live Metric Cards */}
        {liveMetrics && (() => {
          const p = liveMetrics.precision, r = liveMetrics.recall;
          const f1 = (p + r) > 0 ? (2 * p * r) / (p + r) : 0;
          return (
            <>
              {/* Row 3a: Detection quality — 5 cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 16, marginBottom: 12 }}>
                {[
                  { key: 'map50',     label: 'mAP50',     value: liveMetrics.map50,     color: '#00c864', fmt: v => (v * 100).toFixed(1) + '%' },
                  { key: 'map50_95',  label: 'mAP50-95',  value: liveMetrics.map50_95,  color: '#00c864', fmt: v => (v * 100).toFixed(1) + '%' },
                  { key: 'precision', label: 'Precision',  value: p,                     color: '#7eb8f7', fmt: v => (v * 100).toFixed(1) + '%' },
                  { key: 'recall',    label: 'Recall',     value: r,                     color: '#7eb8f7', fmt: v => (v * 100).toFixed(1) + '%' },
                  { key: 'f1',        label: 'F1 Score',   value: f1,                    color: '#a78bfa', fmt: v => (v * 100).toFixed(1) + '%' },
                ].map(({ key, label, value, color, fmt }) => (
                  <div key={key} className="card metric-card">
                    <div className="metric-card__label">{label}<Tooltip metricKey={key} /></div>
                    <div className="metric-card__value" style={{ color }}>{fmt(value)}</div>
                  </div>
                ))}
              </div>
              {/* Row 3b: Loss + LR — 4 cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 20 }}>
                {[
                  { key: 'box_loss', label: 'Box Loss',       value: liveMetrics.box_loss,  color: '#e86a6a', fmt: v => v.toFixed(4) },
                  { key: 'cls_loss', label: 'Cls Loss',        value: liveMetrics.cls_loss,  color: '#e86a6a', fmt: v => v.toFixed(4) },
                  { key: 'dfl_loss', label: 'DFL Loss',        value: liveMetrics.dfl_loss,  color: '#f97316', fmt: v => v.toFixed(4) },
                  { key: 'lr',       label: 'Learning Rate',   value: liveMetrics.lr,        color: '#8fa8c0', fmt: v => v.toExponential(2) },
                ].map(({ key, label, value, color, fmt }) => (
                  <div key={key} className="card metric-card">
                    <div className="metric-card__label">{label}<Tooltip metricKey={key} /></div>
                    <div className="metric-card__value" style={{ color }}>{fmt(value)}</div>
                  </div>
                ))}
              </div>
            </>
          );
        })()}

        {/* Row 4: Training Curves */}
        {epochHistory.length >= 2 && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>

            {/* Chart 1 — Detection Quality (mAP50) */}
            <div className="card">
              <div className="flex-between" style={{ marginBottom: 10 }}>
                <h3 style={{ fontSize: 14 }}>Detection Quality</h3>
                {bestEpochNum != null && (
                  <span style={{ fontSize: 11, color: '#00c864', background: 'rgba(0,200,100,0.1)', padding: '2px 8px', borderRadius: 10 }}>
                    Best: Epoch {bestEpochNum}
                  </span>
                )}
              </div>
              <LineChart
                series={[{ values: epochHistory.map(e => e.map50), color: '#00c864' }]}
                bestIdx={bestIdx}
                height={120}
              />
              <div className="chart-legend">
                <span><svg width="16" height="2"><line x1="0" y1="1" x2="16" y2="1" stroke="#00c864" strokeWidth="2"/></svg> mAP50</span>
                <span><svg width="16" height="2"><line x1="0" y1="1" x2="16" y2="1" stroke="#00c864" strokeWidth="1.5" strokeDasharray="4,2"/></svg> Best epoch</span>
              </div>
            </div>

            {/* Chart 2 — Loss Monitor (overfitting) */}
            <div className="card">
              <div className="flex-between" style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h3 style={{ fontSize: 14 }}>Loss Monitor</h3>
                  <span className="tooltip-wrap" style={{ fontSize: 12 }}>
                    <span className="tooltip-icon">?</span>
                    <span className="tooltip-box">
                      <span className="tooltip-desc">
                        Compares validation loss (solid) vs training loss (dashed).<br/><br/>
                        <strong style={{ color: '#00c864' }}>Normal:</strong> both lines fall together.<br/>
                        <strong style={{ color: '#f5a623' }}>Overfitting:</strong> val loss rises while train loss keeps falling — the model memorised training data and lost generalisation.<br/><br/>
                        Stop training at the epoch where val loss is lowest.
                      </span>
                    </span>
                  </span>
                </div>
                {overfitting && (
                  <span style={{ fontSize: 11, color: '#f5a623', background: 'rgba(245,166,35,0.1)', padding: '2px 8px', borderRadius: 10 }}>
                    ⚠ Possible overfitting
                  </span>
                )}
              </div>
              <LineChart
                series={[
                  { values: epochHistory.map(e => e.box_loss),                            color: '#7eb8f7' },
                  ...(hasTrainLoss ? [{ values: epochHistory.map(e => e.train_box_loss), color: '#7eb8f7', dashed: true }] : []),
                ]}
                height={120}
              />
              <div className="chart-legend">
                <span><svg width="16" height="2"><line x1="0" y1="1" x2="16" y2="1" stroke="#7eb8f7" strokeWidth="2"/></svg> Val Loss</span>
                {hasTrainLoss && <span><svg width="16" height="2"><line x1="0" y1="1" x2="16" y2="1" stroke="#7eb8f7" strokeWidth="1.5" strokeDasharray="4,2" opacity="0.6"/></svg> Train Loss</span>}
              </div>
            </div>

          </div>
        )}

        {/* Row 5: Epoch History Table */}
        {epochHistory.length > 0 && (
          <div className="card" style={{ marginBottom: 20 }}>
            <h3 style={{ marginBottom: 14 }}>Epoch History (last 10)</h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="epoch-table">
                <thead>
                  <tr>
                    <th>Epoch</th>
                    <th>mAP50 <Tooltip metricKey="map50" /></th>
                    <th>mAP50-95 <Tooltip metricKey="map50_95" /></th>
                    <th>F1 <Tooltip metricKey="f1" /></th>
                    <th>Precision <Tooltip metricKey="precision" /></th>
                    <th>Recall <Tooltip metricKey="recall" /></th>
                    <th>Box Loss <Tooltip metricKey="box_loss" /></th>
                    <th>DFL Loss <Tooltip metricKey="dfl_loss" /></th>
                    <th>LR <Tooltip metricKey="lr" /></th>
                  </tr>
                </thead>
                <tbody>
                  {[...epochHistory].reverse().slice(0, 10).map(row => {
                    const rowF1 = (row.precision + row.recall) > 0
                      ? (2 * row.precision * row.recall) / (row.precision + row.recall) : 0;
                    return (
                    <tr key={row.epoch}>
                      <td>{row.epoch}</td>
                      <td style={{ color: '#00c864' }}>{(row.map50 * 100).toFixed(1)}%</td>
                      <td style={{ color: '#00c864' }}>{(row.map50_95 * 100).toFixed(1)}%</td>
                      <td style={{ color: '#a78bfa' }}>{(rowF1 * 100).toFixed(1)}%</td>
                      <td>{(row.precision * 100).toFixed(1)}%</td>
                      <td>{(row.recall * 100).toFixed(1)}%</td>
                      <td style={{ color: '#e86a6a' }}>{row.box_loss.toFixed(4)}</td>
                      <td style={{ color: '#f97316' }}>{row.dfl_loss.toFixed(4)}</td>
                      <td style={{ color: '#8fa8c0' }}>{row.lr?.toExponential(2) ?? '—'}</td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Row 5: Post-training Results Gallery */}
        {resultImages.length > 0 && (
          <div className="card" style={{ marginBottom: 20 }}>
            <h3 style={{ marginBottom: 6 }}>Training Results</h3>
            <p className="text-muted" style={{ marginBottom: 16, fontSize: 12 }}>
              Generated by YOLO after training completed. Use these to evaluate model quality and decide next steps.
            </p>
            <div className="results-grid">
              {resultImages.map(file => {
                const meta = RESULT_IMAGE_META[file] || { label: file, desc: '' };
                return (
                  <div key={file} className="result-card">
                    <img
                      src={`${API_URL}/training-results/run/${file}`}
                      alt={meta.label}
                      style={{ width: '100%', borderRadius: 8, display: 'block', marginBottom: 10 }}
                    />
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{meta.label}</div>
                    <div style={{ fontSize: 12, color: '#8fa8c0', lineHeight: 1.5 }}>{meta.desc}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Row 6: Collapsible Raw Log */}
        <div className="card">
          <button className="log-toggle" onClick={() => setLogOpen(o => !o)}>
            <span>Raw Log</span>
            <span className="log-toggle__count">{logLines.length} lines</span>
            <span className="log-toggle__arrow">{logOpen ? '▲' : '▼'}</span>
          </button>
          {logOpen && (
            <>
              <div className="flex-between" style={{ marginTop: 12, marginBottom: 8 }}>
                <span />
                <button className="btn btn-ghost btn-sm" onClick={() => setLogLines([])}>Clear</button>
              </div>
              <pre
                ref={logRef}
                style={{
                  background: '#0a0a10',
                  borderRadius: 10,
                  padding: 14,
                  height: 320,
                  overflowY: 'auto',
                  fontSize: 12,
                  lineHeight: 1.6,
                  color: '#c8d8e8',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-all',
                }}
              >
                {logLines.length === 0
                  ? <span style={{ color: '#555' }}>Log output will appear here when training starts…</span>
                  : logLines.join('\n')}
              </pre>
            </>
          )}
        </div>

      </div>
    </div>
  );
}
