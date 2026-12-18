const mongoose = require('mongoose');
const { isDate } = require('../utils/validation');
const { vehicleServices } = require('../utils/vehicleServices');

const serviceDetailsSchema = new mongoose.Schema({
  kilometers: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  date: { type: String, required: true, validate: isDate }
}, { _id: false });

const vehicleSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 150 },
  registration: { type: String, required: true, trim: true, maxlength: 40 },
  vin: { type: String, required: true, trim: true, uppercase: true, maxlength: 100 },
  powerKw: { type: Number, min: 0, default: null, validate: (value) => value === null || Number.isFinite(value) },
  engineCc: { type: Number, min: 0, default: null, validate: (value) => value === null || Number.isSafeInteger(value) },
  productionYear: { type: Number, min: 1, max: 9999, default: null, validate: (value) => value === null || Number.isSafeInteger(value) },
  serviceTypes: { type: [{ type: String, enum: vehicleServices }], default: [], validate: (values) => Array.isArray(values) && new Set(values).size === values.length },
  serviceDate: { type: String, default: '', validate: (value) => value === '' || isDate(value) },
  majorService: { type: serviceDetailsSchema, default: null },
  minorService: { type: serviceDetailsSchema, default: null },
  oilAndFilters: { type: serviceDetailsSchema, default: null },
  otherFilters: { type: serviceDetailsSchema, default: null },
  frontBrakes: { type: serviceDetailsSchema, default: null },
  rearBrakes: { type: serviceDetailsSchema, default: null }
}, { _id: false });

const clientSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  firstName: { type: String, required: true, trim: true, maxlength: 100 },
  lastName: { type: String, required: true, trim: true, maxlength: 100 },
  company: { type: String, trim: true, maxlength: 200, default: '' },
  phone: { type: String, required: true, trim: true, maxlength: 100 },
  address: { type: String, required: true, trim: true, maxlength: 300 },
  note: { type: String, trim: true, maxlength: 2000, default: '' },
  vehicles: { type: [vehicleSchema], default: [], validate: (vehicles) => vehicles.length <= 100 },
  vinKeys: { type: [String], default: [], select: false }
}, { timestamps: true, optimisticConcurrency: true });

clientSchema.index({ owner: 1, vinKeys: 1 }, { unique: true, partialFilterExpression: { vinKeys: { $type: 'string' } } });

module.exports = mongoose.model('Client', clientSchema);
