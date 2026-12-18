const Client = require('../models/Client');
const { httpError } = require('../utils/validation');

const fields = ['firstName', 'lastName', 'company', 'phone', 'address', 'note', 'vehicles'];
const dataFrom = (body) => {
  if (body.vehicles !== undefined && (!Array.isArray(body.vehicles) || body.vehicles.length > 100 ||
      body.vehicles.some((vehicle) => !vehicle || typeof vehicle.name !== 'string' || typeof vehicle.registration !== 'string' ||
        (vehicle.vin !== undefined && typeof vehicle.vin !== 'string')))) {
    throw httpError(400, 'Unesite najviše 100 vozila s nazivom i registracijom.');
  }
  return Object.fromEntries(fields.map((field) => [field, body[field]]));
};

exports.list = async (req, res) => {
  res.json(await Client.find().sort({ lastName: 1, firstName: 1 }).lean());
};

exports.create = async (req, res) => {
  const client = await Client.create(dataFrom(req.body || {}));
  res.status(201).json(client);
};

exports.update = async (req, res) => {
  const client = await Client.findById(req.params.id);
  if (!client) throw httpError(404, 'Klijent nije pronađen.');
  const data = dataFrom(req.body || {});
  if (!Object.hasOwn(req.body || {}, 'note')) delete data.note;
  if (!Object.hasOwn(req.body || {}, 'vehicles')) delete data.vehicles;
  if (data.vehicles?.some((vehicle) => vehicle.vin === undefined) && client.vehicles.some((vehicle) => vehicle.vin)) {
    throw httpError(409, 'Ponovno učitajte stranicu prije spremanja vozila s VIN brojem.');
  }
  client.set(data);
  await client.save();
  res.json(client);
};

exports.remove = async (req, res) => {
  if (!await Client.findByIdAndDelete(req.params.id)) throw httpError(404, 'Klijent nije pronađen.');
  res.status(204).end();
};
