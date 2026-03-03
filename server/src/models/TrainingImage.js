const mongoose = require('mongoose');

const trainingImageSchema = new mongoose.Schema(
  {
    deviceLabel:  { type: String, required: true },
    filename:     { type: String, required: true },
    filepath:     { type: String, required: true },
    width:        { type: Number, default: 0 },
    height:       { type: Number, default: 0 },
    isAnnotated:  { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('TrainingImage', trainingImageSchema);
