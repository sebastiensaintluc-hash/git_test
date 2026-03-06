function normalizeCity(city) {
  return String(city || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function normalizeCoordinate(value) {
  return Number.parseFloat(value).toFixed(3);
}

function buildLatLonKey(lat, lon) {
  return `${normalizeCoordinate(lat)},${normalizeCoordinate(lon)}`;
}

module.exports = {
  normalizeCity,
  buildLatLonKey
};
