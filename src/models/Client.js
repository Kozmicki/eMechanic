const mongoose = require('mongoose');

const clientSchema = new mongoose.Schema({
  firstName: { type: String, required: true, trim: true, maxlength: 100 },
  lastName: { type: String, required: true, trim: true, maxlength: 100 },
  company: { type: String, trim: true, maxlength: 200, default: '' },
  phone: { type: String, required: true, trim: true, maxlength: 100 },
  address: { type: String, required: true, trim: true, maxlength: 300 },
  note: { type: String, trim: true, maxlength: 2000, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('Client', clientSchema);
