const mongoose = require('mongoose');
const { validSerialNumbers } = require('../utils/serialNumbers');

const articleSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  serialNumber: {
    type: [{ type: String, required: true, trim: true, maxlength: 100 }],
    required: true, default: undefined, validate: validSerialNumbers
  },
  oeNumbers: {
    type: [{ type: String, required: true, trim: true, maxlength: 100 }],
    default: [], validate: (numbers) => Array.isArray(numbers) && (numbers.length === 0 || validSerialNumbers(numbers))
  },
  name: { type: String, required: true, trim: true, maxlength: 200 },
  manufacturer: { type: String, required: true, trim: true, maxlength: 200 },
  model: { type: String, required: true, trim: true, maxlength: 200 },
  quantity: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  price: { type: Number, min: 0, default: null, validate: (value) => value === null || Number.isFinite(value) },
  note: { type: String, trim: true, maxlength: 2000, default: '' }
}, { timestamps: true });

articleSchema.index({ owner: 1, serialNumber: 1 }, { unique: true, collation: { locale: 'hr', strength: 2 } });
articleSchema.index({ owner: 1, name: 1 }, { unique: true, collation: { locale: 'hr', strength: 2 } });

module.exports = mongoose.model('Article', articleSchema);
