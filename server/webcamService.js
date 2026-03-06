const WINDY_WEBCAMS_ENDPOINT = 'https://api.windy.com/webcams/api/v3/webcams';
const REQUEST_TIMEOUT_MS = 8000;
const SEARCH_RADIUS_KM = 50;
const { getOrSet, parsePositiveInteger } = require('./cacheService');
const { buildLatLonKey } = require('./cacheKeyService');

const WEBCAM_TTL_SEC = parsePositiveInteger(process.env.CACHE_TTL_WEBCAM_SEC, 120);

async function fetchWebcamsByCoords(lat, lon) {
  const apiKey = process.env.WINDY_API_KEY;
  if (!apiKey) {
    return { webcams: [], message: 'Clé API Windy non configurée (WINDY_API_KEY).' };
  }

  const cacheKey = `webcams:${buildLatLonKey(lat, lon)}`;
  const startedAt = Date.now();

  const { value, source } = await getOrSet({
    key: cacheKey,
    ttlSec: WEBCAM_TTL_SEC,
    fetcher: async () => {
      const params = new URLSearchParams({
        nearby: `${lat},${lon},${SEARCH_RADIUS_KM}`,
        limit: '12',
        include: 'images,urls'
      });

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      try {
        const response = await fetch(`${WINDY_WEBCAMS_ENDPOINT}?${params.toString()}`, {
          signal: controller.signal,
          headers: { 'x-windy-api-key': apiKey }
        });

        if (!response.ok) {
          const error = new Error(`Windy Webcams API a retourné ${response.status}.`);
          error.status = 502;
          error.code = 'WEBCAM_UPSTREAM_ERROR';
          throw error;
        }

        const data = await response.json();
        const webcams = (data.webcams || []).map((cam) => ({
          id: cam.webcamId,
          title: cam.title,
          status: cam.status,
          preview: cam.images?.current?.preview || null,
          url: cam.urls?.detail || null
        }));

        return { webcams };
      } catch (error) {
        if (error.name === 'AbortError') {
          const timeoutError = new Error('Délai dépassé lors de la récupération des webcams.');
          timeoutError.status = 504;
          timeoutError.code = 'WEBCAM_TIMEOUT';
          throw timeoutError;
        }
        throw error;
      } finally {
        clearTimeout(timeoutId);
      }
    }
  });

  console.info(`[webcamService] source=${source} key=${cacheKey} durationMs=${Date.now() - startedAt}`);
  return value;
}

module.exports = { fetchWebcamsByCoords };
