function normalizeVin(vin) {
  return vin.trim().toUpperCase();
}

async function prepareClientVinIndex(Client) {
  await Client.init();
  const cursor = Client.collection.find({}, { projection: { vehicles: 1, vinKeys: 1 } });
  for await (const client of cursor) {
    const vins = (client.vehicles || []).map((vehicle) => {
      if (vehicle.vin === undefined || vehicle.vin === null) return '';
      if (typeof vehicle.vin !== 'string') throw new Error('Baza sadrži nevaljan VIN broj. Ispravite podatke klijenata prije pokretanja.');
      return normalizeVin(vehicle.vin);
    }).filter(Boolean);
    if (new Set(vins).size !== vins.length) {
      throw new Error('Baza sadrži ponovljen VIN broj kod istog klijenta. Ispravite podatke prije pokretanja.');
    }
    if (Array.isArray(client.vinKeys) && client.vinKeys.length === vins.length &&
        client.vinKeys.every((vin, index) => vin === vins[index])) continue;
    try {
      const filter = { _id: client._id, vehicles: client.vehicles === undefined ? { $exists: false } : client.vehicles };
      const result = await Client.collection.updateOne(filter, { $set: { vinKeys: vins } });
      if (!result.matchedCount) throw new Error('Podaci vozila promijenjeni su tijekom pokretanja. Pokušajte ponovno.');
    } catch (error) {
      if (error.code === 11000) throw new Error('Baza sadrži isti VIN broj kod više klijenata istog korisnika. Ispravite podatke prije pokretanja.');
      throw error;
    }
  }
}

module.exports = { normalizeVin, prepareClientVinIndex };
