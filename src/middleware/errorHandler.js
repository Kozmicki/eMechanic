module.exports = (error, req, res, next) => {
  if (error.status && error.status < 500) return res.status(error.status).json({ message: error.message });
  if (error.name === 'VersionError') return res.status(409).json({ message: 'Podaci su u međuvremenu promijenjeni. Ponovno učitajte stranicu.' });
  if (error.status === 503) {
    console.error(error.message);
    return res.status(503).json({ message: error.message });
  }
  if (error.name === 'ValidationError') {
    if (Object.keys(error.errors).some((path) => path.startsWith('vehicles.') && path.endsWith('.vin'))) {
      return res.status(400).json({ message: 'Za svako vozilo potrebno je unijeti VIN broj.' });
    }
    return res.status(400).json({ message: 'Provjerite obvezna polja i unesene vrijednosti.' });
  }
  if (error.name === 'CastError') {
    return res.status(400).json({ message: 'Unesena vrijednost nije valjana.' });
  }
  if (error.code === 11000) {
    if (error.keyPattern?.vinKeys) return res.status(409).json({ message: 'Vozilo s tim VIN brojem već postoji.' });
    if (error.keyPattern?.serialNumber) return res.status(409).json({ message: 'Artikal s tim serijskim brojem već postoji.' });
    if (error.keyPattern?.name) return res.status(409).json({ message: 'Artikal s tim nazivom već postoji.' });
    if (error.keyPattern?.username) return res.status(409).json({ message: 'Korisničko ime već postoji.' });
    console.error(error);
    return res.status(409).json({ message: 'Zapis s tim podacima već postoji.' });
  }
  console.error(error);
  res.status(500).json({ message: 'Došlo je do pogreške na poslužitelju.' });
};
