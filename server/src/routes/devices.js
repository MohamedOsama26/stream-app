const router = require('express').Router();
const Device = require('../models/Device');
const TrainingImage = require('../models/TrainingImage');
const Annotation = require('../models/Annotation');
const verifyToken = require('../middleware/auth');
const fs = require('fs');
const path = require('path');

const UPLOADS_DIR = path.join(__dirname, '..', '..', 'uploads');

// GET /api/devices — public
router.get('/', async (req, res) => {
  try {
    const devices = await Device.find().sort({ name: 1 });
    res.json(devices);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/devices/:label — public, single device
router.get('/:label', async (req, res) => {
  try {
    const device = await Device.findOne({ label: req.params.label.toLowerCase() });
    if (!device) return res.status(404).json({ error: 'Device not found' });
    res.json(device);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/devices — admin
router.post('/', verifyToken, async (req, res) => {
  try {
    const { label, name, category, description, uses, image_url } = req.body;
    const device = new Device({ label, name, category, description, uses, image_url });
    await device.save();
    res.status(201).json(device);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Label already exists' });
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/devices/:label — admin
router.put('/:label', verifyToken, async (req, res) => {
  try {
    const { name, category, description, uses, image_url } = req.body;
    const device = await Device.findOneAndUpdate(
      { label: req.params.label.toLowerCase() },
      { name, category, description, uses, image_url },
      { new: true, runValidators: true }
    );
    if (!device) return res.status(404).json({ error: 'Device not found' });
    res.json(device);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/devices/:label — admin, cascades to images + annotations
router.delete('/:label', verifyToken, async (req, res) => {
  try {
    const label = req.params.label.toLowerCase();

    // Delete all annotation docs for images of this device
    const images = await TrainingImage.find({ deviceLabel: label });
    const imageIds = images.map(img => img._id);
    await Annotation.deleteMany({ imageId: { $in: imageIds } });

    // Delete image files from disk
    for (const img of images) {
      try { fs.unlinkSync(img.filepath); } catch {}
    }
    await TrainingImage.deleteMany({ deviceLabel: label });

    // Delete the device folder
    const deviceDir = path.join(UPLOADS_DIR, label);
    if (fs.existsSync(deviceDir)) {
      fs.rmSync(deviceDir, { recursive: true, force: true });
    }

    await Device.deleteOne({ label });
    res.json({ message: 'Device deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
