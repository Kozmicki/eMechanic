const detailedServices = {
  majorService: 'Veliki servis', minorService: 'Mali servis', oilAndFilters: 'Ulje i filteri',
  otherFilters: 'Ostali filteri', frontBrakes: 'Kočnice naprijed', rearBrakes: 'Kočnice nazad'
};
const vehicleServices = Object.values(detailedServices);

module.exports = { vehicleServices, detailedServices };
