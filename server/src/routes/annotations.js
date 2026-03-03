const router = require('express').Router();
const Annotation = require('../models/Annotation');
const TrainingImage = require('../models/TrainingImage');
const verifyToken = require('../middleware/auth');

// GET /api/annotations/:imageId
router.get('/:imageId', verifyToken, async (req, res) => {
  try {
    const anns = await Annotation.find({ imageId: req.params.imageId });
    res.json(anns);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/annotations/:imageId — replace all annotations for this image
router.post('/:imageId', verifyToken, async (req, res) => {
  try {
    const { imageId } = req.params;
    const { annotations } = req.body; // array of {deviceLabel, x, y, width, height}

    // Replace all existing annotations
    await Annotation.deleteMany({ imageId });

    const docs = (annotations || []).map(a => ({
      imageId,
      deviceLabel: a.deviceLabel,
      x: a.x,
      y: a.y,
      width: a.width,
      height: a.height,
    }));

    const saved = docs.length > 0 ? await Annotation.insertMany(docs) : [];

    // Mark image as annotated if any annotations were saved
    await TrainingImage.findByIdAndUpdate(imageId, {
      isAnnotated: saved.length > 0,
    });

    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
