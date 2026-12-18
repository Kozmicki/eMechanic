const Client = require('../models/Client');
const { httpError, isDate } = require('../utils/validation');
const { normalizeVin } = require('../utils/clientVins');
const { ownerScope, creationOwner } = require('../utils/ownership');
const { vehicleServices, detailedServices } = require('../utils/vehicleServices');

const fields = ['firstName', 'lastName', 'company', 'phone', 'address', 'note', 'vehicles'];
const dataFrom = (body) => {
  if (body.vehicles !== undefined && (!Array.isArray(body.vehicles) || body.vehicles.length > 100 ||
      body.vehicles.some((vehicle) => !vehicle || typeof vehicle.name !== 'string' || typeof vehicle.registration !== 'string' ||
        typeof vehicle.vin !== 'string' || !vehicle.vin.trim()))) {
    throw httpError(400, 'Unesite najviše 100 vozila s nazivom, registracijom i VIN brojem.');
  }
  const data = Object.fromEntries(fields.map((field) => [field, body[field]]));
  if (body.vehicles !== undefined) {
    for (const vehicle of body.vehicles) {
      if (typeof vehicle.powerKw !== 'number' || !Number.isFinite(vehicle.powerKw) || vehicle.powerKw < 0 ||
          !Number.isSafeInteger(vehicle.engineCc) || vehicle.engineCc < 0 ||
          !Number.isSafeInteger(vehicle.productionYear) || vehicle.productionYear < 1 || vehicle.productionYear > 9999) {
        throw httpError(400, 'Za svako vozilo obvezno unesite valjanu snagu, obujam motora i godinu proizvodnje.');
      }
      if (vehicle.serviceTypes !== undefined && (!Array.isArray(vehicle.serviceTypes) ||
          vehicle.serviceTypes.some((type) => !vehicleServices.includes(type)) ||
          new Set(vehicle.serviceTypes).size !== vehicle.serviceTypes.length)) {
        throw httpError(400, 'Odaberite valjane vrste servisa bez ponavljanja.');
      }
      if (vehicle.serviceDate !== undefined && vehicle.serviceDate !== '' && !isDate(vehicle.serviceDate)) {
        throw httpError(400, 'Datum servisa nije valjan.');
      }
      for (const [field, type] of Object.entries(detailedServices)) {
        const detail = vehicle[field];
        if (vehicle.serviceTypes?.includes(type)) {
          if (!detail || typeof detail !== 'object' || Array.isArray(detail) ||
              !Number.isSafeInteger(detail.kilometers) || detail.kilometers < 0 || !isDate(detail.date)) {
            throw httpError(400, `Za ${type.toLocaleLowerCase('hr')} unesite valjane kilometre i datum.`);
          }
        } else if (detail != null) {
          throw httpError(400, `Za unesene podatke označite ${type.toLocaleLowerCase('hr')}.`);
        }
      }
    }
    const vins = body.vehicles.map((vehicle) => normalizeVin(vehicle.vin));
    if (new Set(vins).size !== vins.length) throw httpError(409, 'Isti VIN broj ne može se unijeti više puta.');
    data.vehicles = body.vehicles.map((vehicle, index) => ({ ...vehicle, vin: vins[index] }));
    data.vinKeys = vins;
  }
  return data;
};

exports.list = async (req, res) => {
  res.json(await Client.find(ownerScope(req.user)).sort({ lastName: 1, firstName: 1 }).lean());
};

exports.create = async (req, res) => {
  const data = dataFrom(req.body || {});
  if (data.vehicles?.some((vehicle) => vehicle.serviceDate)) {
    throw httpError(400, 'Zajednički datum više se ne unosi; unesite datum za svaki rad.');
  }
  const client = await Client.create({ ...data, owner: await creationOwner(req) });
  res.status(201).json(client);
};

exports.update = async (req, res) => {
  if (Object.hasOwn(req.body || {}, 'owner')) {
    throw httpError(req.user.role === 'admin' ? 400 : 403, 'Vlasništvo može promijeniti samo administrator putem prijenosa.');
  }
  const client = await Client.findOne({ _id: req.params.id, ...ownerScope(req.user) });
  if (!client) throw httpError(404, 'Klijent nije pronađen.');
  const data = dataFrom(req.body || {});
  if (!Object.hasOwn(req.body || {}, 'note')) delete data.note;
  if (!Object.hasOwn(req.body || {}, 'vehicles')) delete data.vehicles;
  for (const vehicle of data.vehicles || []) {
    const previous = client.vehicles.find((entry) => typeof entry.vin === 'string' && normalizeVin(entry.vin) === vehicle.vin);
    if ((previous?.serviceDate || '') !== (vehicle.serviceDate || '') &&
        (previous || !client.vehicles.some((entry) => entry.serviceDate && entry.serviceDate === vehicle.serviceDate))) {
      throw httpError(400, 'Ranije spremljeni zajednički datum nije moguće mijenjati.');
    }
  }
  if (data.vehicles?.some((vehicle) => !Object.hasOwn(vehicle, 'serviceTypes') || !Object.hasOwn(vehicle, 'serviceDate')) &&
      client.vehicles.some((vehicle) => vehicle.serviceTypes?.length || vehicle.serviceDate)) {
    throw httpError(409, 'Ponovno učitajte stranicu prije spremanja podataka o servisima.');
  }
  if (data.vehicles?.some((vehicle) => Object.keys(detailedServices).some((field) => !Object.hasOwn(vehicle, field))) &&
      client.vehicles.some((vehicle) => Object.keys(detailedServices).some((field) => vehicle[field] != null))) {
    throw httpError(409, 'Ponovno učitajte stranicu prije spremanja podataka o servisima.');
  }
  client.set(data);
  await client.save();
  res.json(client);
};

exports.remove = async (req, res) => {
  if (!await Client.findOneAndDelete({ _id: req.params.id, ...ownerScope(req.user) })) throw httpError(404, 'Klijent nije pronađen.');
  res.status(204).end();
};
