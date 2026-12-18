const mongoose = require('mongoose');

const articleSchema = new mongoose.Schema({
  serialNumber: { type: String, required: true, trim: true, maxlength: 100 },
  name: { type: String, required: true, trim: true, maxlength: 200 },
  manufacturer: { type: String, required: true, trim: true, maxlength: 200 },
  model: { type: String, required: true, trim: true, maxlength: 200 },
  quantity: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  price: { type: Number, required: true, min: 0, validate: Number.isFinite },
  note: { type: String, trim: true, maxlength: 2000, default: '' }
}, { timestamps: true });

articleSchema.index({ serialNumber: 1 }, { unique: true, collation: { locale: 'hr', strength: 2 } });
articleSchema.index({ name: 1 }, { unique: true, collation: { locale: 'hr', strength: 2 } });

module.exports = mongoose.model('Article', articleSchema);
