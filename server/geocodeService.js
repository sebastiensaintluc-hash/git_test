const GEOCODE_ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';
const REQUEST_TIMEOUT_MS = 10000;
const { getOrSet, parsePositiveInteger } = require('./cacheService');
const { normalizeCity } = require('./cacheKeyService');

const GEOCODE_TTL_SEC = parsePositiveInteger(process.env.CACHE_TTL_GEOCODE_SEC, 1800);

async function fetchJsonWithTimeout(url, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      const error = new Error(`Échec de la géocodification (${response.status}).`);
      error.status = 502;
      error.code = 'GEOCODE_HTTP_ERROR';
      throw error;
    }

    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutError = new Error('Délai dépassé lors de la recherche de ville.');
      timeoutError.status = 504;
      timeoutError.code = 'GEOCODE_TIMEOUT';
      throw timeoutError;
    }

    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function geocodeCity(query) {
  const normalizedCity = normalizeCity(query);
  const cacheKey = `geocode:${normalizedCity}`;
  const startedAt = Date.now();

  const { value, source } = await getOrSet({
    key: cacheKey,
    ttlSec: GEOCODE_TTL_SEC,
    fetcher: async () => {
      const params = new URLSearchParams({
        name: query,
        count: '1',
        language: 'fr',
        format: 'json'
      });

      const payload = await fetchJsonWithTimeout(`${GEOCODE_ENDPOINT}?${params.toString()}`);
      const result = payload?.results?.[0];

      if (!result) {
        const error = new Error('Ville introuvable.');
        error.status = 404;
        error.code = 'CITY_NOT_FOUND';
        throw error;
      }

      return {
        name: result.name,
        country: result.country || null,
        admin1: result.admin1 || null,
        latitude: result.latitude,
        longitude: result.longitude
      };
    }
  });

  console.info(`[geocodeService] source=${source} key=${cacheKey} durationMs=${Date.now() - startedAt}`);
  return value;
}

module.exports = {
  geocodeCity
};
