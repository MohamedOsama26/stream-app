const router = require('express').Router();
const fetch = require('node-fetch');
const verifyToken = require('../middleware/auth');
const Device = require('../models/Device');
const TrainingImage = require('../models/TrainingImage');
const Annotation = require('../models/Annotation');

const PYTHON_URL = () => process.env.PYTHON_URL || 'http://localhost:8000';

// POST /api/training/start — collect all data from MongoDB, send to Python
router.post('/start', verifyToken, async (req, res) => {
  try {
    const { epochs = 50, batch = 16 } = req.body;

    // Class list from MongoDB
    const devices = await Device.find().sort({ label: 1 });
    const class_names = devices.map(d => d.label);
    if (class_names.length === 0) {
      return res.status(400).json({ error: 'No devices defined. Add at least one device first.' });
    }

    // Collect all annotated images with their annotations
    const allImages = await TrainingImage.find({ isAnnotated: true });
    if (allImages.length === 0) {
      return res.status(400).json({ error: 'No annotated images found. Annotate at least some images first.' });
    }

    const imageIds = allImages.map(img => img._id);
    const allAnnotations = await Annotation.find({ imageId: { $in: imageIds } });

    // Group annotations by imageId
    const annByImage = {};
    for (const ann of allAnnotations) {
      const key = ann.imageId.toString();
      if (!annByImage[key]) annByImage[key] = [];
      annByImage[key].push({
        label:   ann.deviceLabel,
        x:       ann.x,
        y:       ann.y,
        width:   ann.width,
        height:  ann.height,
        img_w:   0,   // Python will read from file
        img_h:   0,
      });
    }

    // Build image list with filepath + annotations
    const images = allImages.map(img => ({
      filepath:    img.filepath,
      width:       img.width,
      height:      img.height,
      annotations: annByImage[img._id.toString()] || [],
    }));

    const response = await fetch(`${PYTHON_URL()}/training/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ epochs, batch, class_names, images }),
    });

    const data = await response.json();
    if (!response.ok) return res.status(response.status).json(data);
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: `Could not reach Python server: ${err.message}` });
  }
});

// GET /api/training/status — proxy to Python
router.get('/status', async (_req, res) => {
  try {
    const response = await fetch(`${PYTHON_URL()}/training/status`);
    const data = await response.json();
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: `Could not reach Python server: ${err.message}` });
  }
});

// POST /api/training/reset — un-stick a stale "running" status
router.post('/reset', verifyToken, async (req, res) => {
  try {
    const response = await fetch(`${PYTHON_URL()}/training/reset`, { method: 'POST' });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json(data);
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: `Could not reach Python server: ${err.message}` });
  }
});

// GET /api/training/progress — SSE passthrough from Python
router.get('/progress', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  fetch(`${PYTHON_URL()}/training/progress`)
    .then(upstream => {
      upstream.body.pipe(res);
      req.on('close', () => upstream.body.destroy());
    })
    .catch(err => {
      res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
      res.end();
    });
});

module.exports = router;
