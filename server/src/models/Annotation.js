const mongoose = require('mongoose');

const annotationSchema = new mongoose.Schema(
  {
    imageId:     { type: mongoose.Schema.Types.ObjectId, ref: 'TrainingImage', required: true },
    deviceLabel: { type: String, required: true },
    x:           { type: Number, required: true },
    y:           { type: Number, required: true },
    width:       { type: Number, required: true },
    height:      { type: Number, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Annotation', annotationSchema);
