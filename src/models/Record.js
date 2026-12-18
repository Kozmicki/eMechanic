const mongoose = require('mongoose');

const clientSnapshot = new mongoose.Schema({
  firstName: String,
  lastName: String,
  company: String,
  phone: String,
  address: String,
  note: String,
  vehicles: [{ _id: false, name: String, registration: String, vin: String, powerKw: Number, engineCc: Number, productionYear: Number, serviceTypes: [String], serviceDate: String,
    majorService: { _id: false, kilometers: Number, date: String }, minorService: { _id: false, kilometers: Number, date: String },
    oilAndFilters: { _id: false, kilometers: Number, date: String }, otherFilters: { _id: false, kilometers: Number, date: String },
    frontBrakes: { _id: false, kilometers: Number, date: String }, rearBrakes: { _id: false, kilometers: Number, date: String } }]
}, { _id: false });

const itemSnapshot = new mongoose.Schema({
  articleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Article' },
  serialNumber: String,
  name: String,
  manufacturer: String,
  model: String,
  quantity: Number,
  price: Number,
  oeNumbers: [String],
  note: String
}, { _id: false });

const recordSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client' },
  client: { type: clientSnapshot, required: true },
  items: { type: [itemSnapshot], required: true },
  date: { type: String, required: true, index: true },
  note: { type: String, maxlength: 2000, default: '' },
  stockApplied: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = mongoose.model('Record', recordSchema);
