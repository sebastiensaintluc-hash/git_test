require('dotenv').config();
const express = require('express');
const path = require('path');
const { fetchWeatherByCoords } = require('./weatherService');
const { geocodeCity } = require('./geocodeService');
const { fetchWebcamsByCoords } = require('./webcamService');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

function parseCoordinate(value, type) {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) {
    const error = new Error(`Paramètre '${type}' invalide.`);
    error.status = 400;
    throw error;
  }

  if (type === 'lat' && (parsed < -90 || parsed > 90)) {
    const error = new Error("'lat' doit être compris entre -90 et 90.");
    error.status = 400;
    throw error;
  }

  if (type === 'lon' && (parsed < -180 || parsed > 180)) {
    const error = new Error("'lon' doit être compris entre -180 et 180.");
    error.status = 400;
    throw error;
  }

  return parsed;
}

app.get('/api/weather', async (req, res) => {
  try {
    const lat = parseCoordinate(req.query.lat, 'lat');
    const lon = parseCoordinate(req.query.lon, 'lon');

    const data = await fetchWeatherByCoords(lat, lon);
    res.json(data);
  } catch (error) {
    const status = error.status || 502;
    res.status(status).json({
      error: true,
      message: error.message || 'Impossible de récupérer la météo.',
      code: error.code || 'WEATHER_FETCH_FAILED'
    });
  }
});

app.get('/api/weather/by-city', async (req, res) => {
  try {
    const city = (req.query.city || '').trim();
    if (!city) {
      return res.status(400).json({
        error: true,
        message: "Le paramètre 'city' est requis.",
        code: 'CITY_REQUIRED'
      });
    }

    const location = await geocodeCity(city);
    const data = await fetchWeatherByCoords(location.latitude, location.longitude, location);
    return res.json(data);
  } catch (error) {
    const status = error.status || 502;
    return res.status(status).json({
      error: true,
      message: error.message || 'Impossible de récupérer la météo pour cette ville.',
      code: error.code || 'CITY_WEATHER_FAILED'
    });
  }
});

app.get('/api/webcams', async (req, res) => {
  try {
    const lat = parseCoordinate(req.query.lat, 'lat');
    const lon = parseCoordinate(req.query.lon, 'lon');

    const data = await fetchWebcamsByCoords(lat, lon);
    res.json(data);
  } catch (error) {
    const status = error.status || 502;
    res.status(status).json({
      error: true,
      message: error.message || 'Impossible de récupérer les webcams.',
      code: error.code || 'WEBCAM_FETCH_FAILED'
    });
  }
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Serveur démarré sur http://localhost:${PORT}`);
});
