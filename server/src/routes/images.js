const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const https = require('https');
const http = require('http');
const TrainingImage = require('../models/TrainingImage');
const Annotation = require('../models/Annotation');
const verifyToken = require('../middleware/auth');

const UPLOADS_DIR = path.join(__dirname, '..', '..', 'uploads');

// Dynamic multer storage: saves to uploads/<deviceLabel>/
const storage = multer.diskStorage({
  destination(req, file, cb) {
    const dir = path.join(UPLOADS_DIR, req.params.label);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename(req, file, cb) {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB
  fileFilter(req, file, cb) {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are accepted'));
  },
});

// GET /api/images/:label — list images for a device with annotation counts
router.get('/:label', verifyToken, async (req, res) => {
  try {
    const images = await TrainingImage.find({
      deviceLabel: req.params.label.toLowerCase(),
    }).sort({ createdAt: -1 });

    // Attach annotation count to each image
    const ids = images.map(i => i._id);
    const counts = await Annotation.aggregate([
      { $match: { imageId: { $in: ids } } },
      { $group: { _id: '$imageId', count: { $sum: 1 } } },
    ]);
    const countMap = Object.fromEntries(counts.map(c => [c._id.toString(), c.count]));

    const result = images.map(img => ({
      ...img.toObject(),
      annotationCount: countMap[img._id.toString()] || 0,
    }));
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/images/:label — upload one or more images (admin)
router.post('/:label', verifyToken, upload.array('images', 50), async (req, res) => {
  try {
    const label = req.params.label.toLowerCase();
    const saved = [];

    for (const file of req.files) {
      // Try to get image dimensions (best-effort)
      let w = 0, h = 0;
      try { ({ w, h } = await getImageSize(file.path)); } catch {}

      const doc = new TrainingImage({
        deviceLabel: label,
        filename: file.filename,
        filepath: file.path,
        width: w,
        height: h,
      });
      await doc.save();
      saved.push(doc);
    }
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/images/:label/from-url — download image from URL and save as training image
router.post('/:label/from-url', verifyToken, async (req, res) => {
  try {
    const label = req.params.label.toLowerCase();
    const { url } = req.body;
    if (!url) return res.status(400).json({ error: 'url is required' });

    const dir = path.join(UPLOADS_DIR, label);
    fs.mkdirSync(dir, { recursive: true });

    const ext      = (url.match(/\.(jpe?g|png|webp|gif)/i) || ['.jpg'])[0];
    const filename = `${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;
    const filepath = path.join(dir, filename);

    await downloadFile(url, filepath);

    let w = 0, h = 0;
    try { ({ w, h } = await getImageSize(filepath)); } catch {}

    const doc = new TrainingImage({ deviceLabel: label, filename, filepath, width: w, height: h });
    await doc.save();
    res.status(201).json(doc);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/images/:label/capture — upload a single JPEG blob from camera capture
const captureUpload = multer({
  storage: multer.diskStorage({
    destination(req, file, cb) {
      const dir = path.join(UPLOADS_DIR, req.params.label);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename(req, file, cb) {
      cb(null, `cap-${Date.now()}-${Math.round(Math.random() * 1e6)}.jpg`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    cb(null, file.mimetype.startsWith('image/'));
  },
});

router.post('/:label/capture', verifyToken, captureUpload.single('frame'), async (req, res) => {
  try {
    const label = req.params.label.toLowerCase();
    const file  = req.file;
    if (!file) return res.status(400).json({ error: 'No frame received' });

    let w = 0, h = 0;
    try { ({ w, h } = await getImageSize(file.path)); } catch {}

    const doc = new TrainingImage({
      deviceLabel: label, filename: file.filename,
      filepath: file.path, width: w, height: h,
    });
    await doc.save();
    res.status(201).json(doc);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/images/:id — delete image + its annotations (admin)
router.delete('/:id', verifyToken, async (req, res) => {
  try {
    const img = await TrainingImage.findById(req.params.id);
    if (!img) return res.status(404).json({ error: 'Image not found' });

    try { fs.unlinkSync(img.filepath); } catch {}
    await Annotation.deleteMany({ imageId: img._id });
    await img.deleteOne();
    res.json({ message: 'Image deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Download file from URL (http or https) ─────────────────────────────────
function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const proto = url.startsWith('https') ? https : http;
    const file  = fs.createWriteStream(dest);
    proto.get(url, res => {
      if (res.statusCode !== 200) {
        file.close();
        fs.unlink(dest, () => {});
        return reject(new Error(`HTTP ${res.statusCode} downloading image`));
      }
      res.pipe(file);
      file.on('finish', () => file.close(resolve));
    }).on('error', err => {
      fs.unlink(dest, () => {});
      reject(err);
    });
  });
}

// ── Tiny helper: read image dimensions without sharp ──────────────────────
async function getImageSize(filepath) {
  const buf = fs.readFileSync(filepath);
  // JPEG: find SOF0 marker
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    for (let i = 2; i < buf.length - 8;) {
      if (buf[i] !== 0xff) break;
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7)) {
        return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
  }
  // PNG: width/height at bytes 16-24
  if (buf.slice(1, 4).toString() === 'PNG') {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  return { w: 0, h: 0 };
}

module.exports = router;
