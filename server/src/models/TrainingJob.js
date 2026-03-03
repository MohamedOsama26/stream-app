const mongoose = require('mongoose');

const trainingJobSchema = new mongoose.Schema(
  {
    status:      { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    epochs:      { type: Number, default: 50 },
    progressLog: { type: [String], default: [] },
    bestMap:     { type: Number, default: null },
    startedAt:   { type: Date, default: null },
    finishedAt:  { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('TrainingJob', trainingJobSchema);
