require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const path = require('path');
const fetch = require('node-fetch');

const authRoutes        = require('./routes/auth');
const devicesRoutes     = require('./routes/devices');
const imagesRoutes      = require('./routes/images');
const annotationsRoutes = require('./routes/annotations');
const trainingRoutes    = require('./routes/training');

const Device        = require('./models/Device');
const TrainingImage = require('./models/TrainingImage');

const app = express();

// ── Middleware ─────────────────────────────────────────────
app.use(cors());
app.use(express.json());

// Serve uploaded images as static files
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

// ── Routes ─────────────────────────────────────────────────
app.use('/api/auth',        authRoutes);
app.use('/api/devices',     devicesRoutes);
app.use('/api/images',      imagesRoutes);
app.use('/api/annotations', annotationsRoutes);
app.use('/api/training',    trainingRoutes);

// ── Root status page ───────────────────────────────────────
app.get('/', async (_req, res) => {
  const PYTHON_URL = process.env.PYTHON_URL || 'http://localhost:8000';
  const dbConnected = mongoose.connection.readyState === 1;

  const [devices, images, annotated, aiStatus] = await Promise.all([
    dbConnected ? Device.countDocuments()                              : Promise.resolve(null),
    dbConnected ? TrainingImage.countDocuments()                       : Promise.resolve(null),
    dbConnected ? TrainingImage.countDocuments({ isAnnotated: true })  : Promise.resolve(null),
    fetch(`${PYTHON_URL}/`).then(r => r.json()).catch(() => null),
  ]);

  res.json({
    service: 'Scientific Device Detector — REST API',
    database: {
      connected: dbConnected,
      devices,
      images,
      annotated_images: annotated,
    },
    ai_backend: aiStatus ?? { error: `Cannot reach ${PYTHON_URL}` },
    endpoints: {
      auth:        'POST /api/auth/login',
      devices:     'GET  /api/devices',
      images:      'GET  /api/images/:label',
      annotations: 'GET  /api/annotations/:imageId',
      training:    'POST /api/training/start  |  GET /api/training/status',
      health:      'GET  /api/health',
    },
  });
});

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

// ── MongoDB + Start ────────────────────────────────────────
const PORT = process.env.PORT || 3001;

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log('[MongoDB] Connected');
    app.listen(PORT, () => console.log(`[Express] Server running on port ${PORT}`));
  })
  .catch(err => {
    console.error('[MongoDB] Connection failed:', err.message);
    process.exit(1);
  });
