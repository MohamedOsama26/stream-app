const mongoose = require('mongoose');

const deviceSchema = new mongoose.Schema(
  {
    label:       { type: String, required: true, unique: true, trim: true, lowercase: true },
    name:        { type: String, required: true, trim: true },
    category:    { type: String, default: 'General' },
    description: { type: String, default: '' },
    uses:        { type: [String], default: [] },
    image_url:   { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Device', deviceSchema);
