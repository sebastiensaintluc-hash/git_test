const FORECAST_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const AIR_QUALITY_ENDPOINT = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const REQUEST_TIMEOUT_MS = 10000;
const { getOrSet, parsePositiveInteger } = require('./cacheService');
const { buildLatLonKey } = require('./cacheKeyService');

const WEATHER_TTL_SEC = parsePositiveInteger(process.env.CACHE_TTL_WEATHER_SEC, 300);

async function fetchJsonWithTimeout(url, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      const error = new Error(`Appel API échoué (${response.status}).`);
      error.status = 502;
      error.code = 'UPSTREAM_HTTP_ERROR';
      throw error;
    }

    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutError = new Error('Délai dépassé lors de la récupération des données météo.');
      timeoutError.status = 504;
      timeoutError.code = 'UPSTREAM_TIMEOUT';
      throw timeoutError;
    }

    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

function getDatePart(value) {
  return String(value).split('T')[0];
}

function buildHourlyEntries(times = [], dataset = {}) {
  return times.map((time, index) => ({
    time,
    temperature: dataset.temperature_2m?.[index] ?? null,
    apparentTemperature: dataset.apparent_temperature?.[index] ?? null,
    humidity: dataset.relative_humidity_2m?.[index] ?? null,
    precipitation: dataset.precipitation?.[index] ?? null,
    rain: dataset.rain?.[index] ?? null,
    showers: dataset.showers?.[index] ?? null,
    snowfall: dataset.snowfall?.[index] ?? null,
    cloudCover: dataset.cloud_cover?.[index] ?? null,
    windSpeed: dataset.wind_speed_10m?.[index] ?? null,
    windDirection: dataset.wind_direction_10m?.[index] ?? null,
    windGusts: dataset.wind_gusts_10m?.[index] ?? null,
    pressure: dataset.surface_pressure?.[index] ?? null,
    uvIndex: dataset.uv_index?.[index] ?? null,
    visibility: dataset.visibility?.[index] ?? null
  }));
}

function buildAqiHourlyEntries(times = [], dataset = {}) {
  return times.map((time, index) => ({
    time,
    usAqi: dataset.us_aqi?.[index] ?? null,
    pm10: dataset.pm10?.[index] ?? null,
    pm2_5: dataset.pm2_5?.[index] ?? null,
    nitrogenDioxide: dataset.nitrogen_dioxide?.[index] ?? null,
    ozone: dataset.ozone?.[index] ?? null
  }));
}

function getCurrentAqiEntry(aqiHourly = [], currentTime = '') {
  if (!aqiHourly.length) {
    return null;
  }

  const exactMatch = aqiHourly.find((entry) => entry.time === currentTime);
  if (exactMatch) {
    return exactMatch;
  }

  const currentMs = new Date(currentTime).getTime();
  if (!Number.isFinite(currentMs)) {
    return aqiHourly[0];
  }

  return aqiHourly.reduce((closest, entry) => {
    const distance = Math.abs(new Date(entry.time).getTime() - currentMs);
    const closestDistance = Math.abs(new Date(closest.time).getTime() - currentMs);
    return distance < closestDistance ? entry : closest;
  }, aqiHourly[0]);
}

async function fetchWeatherByCoords(lat, lon, locationOverride) {
  const cacheKey = `weather:${buildLatLonKey(lat, lon)}`;
  const startedAt = Date.now();

  const { value, source } = await getOrSet({
    key: cacheKey,
    ttlSec: WEATHER_TTL_SEC,
    fetcher: async () => {
      const forecastParams = new URLSearchParams({
        latitude: String(lat),
        longitude: String(lon),
        timezone: 'auto',
        current: [
          'temperature_2m',
          'apparent_temperature',
          'relative_humidity_2m',
          'surface_pressure',
          'cloud_cover',
          'wind_speed_10m',
          'wind_direction_10m',
          'wind_gusts_10m',
          'precipitation',
          'rain',
          'showers',
          'snowfall'
        ].join(','),
        hourly: [
          'temperature_2m',
          'apparent_temperature',
          'relative_humidity_2m',
          'precipitation',
          'rain',
          'showers',
          'snowfall',
          'cloud_cover',
          'wind_speed_10m',
          'wind_direction_10m',
          'wind_gusts_10m',
          'surface_pressure',
          'uv_index',
          'visibility'
        ].join(','),
        daily: [
          'temperature_2m_max',
          'temperature_2m_min',
          'sunrise',
          'sunset',
          'uv_index_max',
          'precipitation_sum',
          'wind_speed_10m_max',
          'wind_gusts_10m_max'
        ].join(',')
      });

      const airQualityParams = new URLSearchParams({
        latitude: String(lat),
        longitude: String(lon),
        timezone: 'auto',
        hourly: ['us_aqi', 'pm10', 'pm2_5', 'nitrogen_dioxide', 'ozone'].join(',')
      });

      const [forecast, airQuality] = await Promise.all([
        fetchJsonWithTimeout(`${FORECAST_ENDPOINT}?${forecastParams.toString()}`),
        fetchJsonWithTimeout(`${AIR_QUALITY_ENDPOINT}?${airQualityParams.toString()}`)
      ]);

      if (!forecast?.current || !forecast?.hourly || !forecast?.daily) {
        const error = new Error('Données météo incomplètes reçues depuis le fournisseur.');
        error.status = 502;
        error.code = 'INCOMPLETE_WEATHER_DATA';
        throw error;
      }

      const today = getDatePart(forecast.current.time);
      const hourlyEntries = buildHourlyEntries(forecast.hourly.time, forecast.hourly);
      const hourlyToday = hourlyEntries.filter((entry) => getDatePart(entry.time) === today);

      const aqiHourlyEntries = buildAqiHourlyEntries(airQuality?.hourly?.time || [], airQuality?.hourly || {});
      const aqiToday = aqiHourlyEntries.filter((entry) => getDatePart(entry.time) === today);
      const currentAqi = getCurrentAqiEntry(aqiToday, forecast.current.time);

      const dailyIndex = (forecast.daily.time || []).findIndex((day) => day === today);

      return {
        location: {
          latitude: forecast.latitude,
          longitude: forecast.longitude,
          timezone: forecast.timezone,
          timezoneAbbreviation: forecast.timezone_abbreviation,
          elevation: forecast.elevation,
          name: null,
          country: null,
          admin1: null
        },
        units: {
          temperature: forecast.current_units?.temperature_2m || '°C',
          windSpeed: forecast.current_units?.wind_speed_10m || 'km/h',
          windDirection: forecast.current_units?.wind_direction_10m || '°',
          pressure: forecast.current_units?.surface_pressure || 'hPa',
          precipitation: forecast.current_units?.precipitation || 'mm',
          humidity: forecast.current_units?.relative_humidity_2m || '%',
          cloudCover: forecast.current_units?.cloud_cover || '%',
          uvIndex: forecast.hourly_units?.uv_index || 'index',
          visibility: forecast.hourly_units?.visibility || 'm',
          airQualityIndex: airQuality?.hourly_units?.us_aqi || 'AQI',
          pm: airQuality?.hourly_units?.pm2_5 || 'µg/m³',
          gas: airQuality?.hourly_units?.ozone || 'µg/m³'
        },
        current: {
          time: forecast.current.time,
          temperature: forecast.current.temperature_2m,
          apparentTemperature: forecast.current.apparent_temperature,
          humidity: forecast.current.relative_humidity_2m,
          pressure: forecast.current.surface_pressure,
          cloudCover: forecast.current.cloud_cover,
          windSpeed: forecast.current.wind_speed_10m,
          windDirection: forecast.current.wind_direction_10m,
          windGusts: forecast.current.wind_gusts_10m,
          precipitation: forecast.current.precipitation,
          rain: forecast.current.rain,
          showers: forecast.current.showers,
          snowfall: forecast.current.snowfall,
          usAqi: currentAqi?.usAqi ?? null
        },
        today: {
          date: today,
          maxTemperature: dailyIndex >= 0 ? forecast.daily.temperature_2m_max?.[dailyIndex] ?? null : null,
          minTemperature: dailyIndex >= 0 ? forecast.daily.temperature_2m_min?.[dailyIndex] ?? null : null,
          sunrise: dailyIndex >= 0 ? forecast.daily.sunrise?.[dailyIndex] ?? null : null,
          sunset: dailyIndex >= 0 ? forecast.daily.sunset?.[dailyIndex] ?? null : null,
          uvIndexMax: dailyIndex >= 0 ? forecast.daily.uv_index_max?.[dailyIndex] ?? null : null,
          precipitationSum: dailyIndex >= 0 ? forecast.daily.precipitation_sum?.[dailyIndex] ?? null : null,
          windSpeedMax: dailyIndex >= 0 ? forecast.daily.wind_speed_10m_max?.[dailyIndex] ?? null : null,
          windGustsMax: dailyIndex >= 0 ? forecast.daily.wind_gusts_10m_max?.[dailyIndex] ?? null : null
        },
        hourly: hourlyToday,
        airQuality: {
          current: currentAqi,
          hourly: aqiToday
        }
      };
    }
  });

  console.info(`[weatherService] source=${source} key=${cacheKey} durationMs=${Date.now() - startedAt}`);

  if (!locationOverride) {
    return value;
  }

  return {
    ...value,
    location: {
      ...value.location,
      name: locationOverride.name || null,
      country: locationOverride.country || null,
      admin1: locationOverride.admin1 || null
    }
  };
}

module.exports = {
  fetchWeatherByCoords
};