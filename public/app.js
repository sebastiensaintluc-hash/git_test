const geoStatusEl = document.getElementById('geoStatus');
const cityFormEl = document.getElementById('cityForm');
const cityInputEl = document.getElementById('cityInput');

const todayEmptyEl = document.getElementById('todayEmpty');
const todayCardsEl = document.getElementById('todayCards');

const hourlyEmptyEl = document.getElementById('hourlyEmpty');
const hourlyTableWrapperEl = document.getElementById('hourlyTableWrapper');
const hourlyBodyEl = document.getElementById('hourlyBody');

const airEmptyEl = document.getElementById('airEmpty');
const airCardsEl = document.getElementById('airCards');

const webcamEmptyEl = document.getElementById('webcamEmpty');
const webcamGridEl = document.getElementById('webcamGrid');

let activeRequestId = 0;

function formatValue(value, suffix = '', fallback = '—') {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return fallback;
  }
  return `${value}${suffix}`;
}

function formatTime(dateIso, opts = { hour: '2-digit', minute: '2-digit' }) {
  const date = new Date(dateIso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat('fr-FR', opts).format(date);
}

function setLoadingState(message) {
  todayEmptyEl.textContent = message;
  hourlyEmptyEl.textContent = message;
  airEmptyEl.textContent = message;

  todayCardsEl.classList.add('hidden');
  hourlyTableWrapperEl.classList.add('hidden');
  airCardsEl.classList.add('hidden');
  webcamGridEl.classList.add('hidden');
}

function setErrorState(message) {
  todayEmptyEl.textContent = message;
  hourlyEmptyEl.textContent = message;
  airEmptyEl.textContent = message;

  todayCardsEl.classList.add('hidden');
  hourlyTableWrapperEl.classList.add('hidden');
  airCardsEl.classList.add('hidden');
  webcamGridEl.classList.add('hidden');
}

function createCard(label, value) {
  const card = document.createElement('article');
  card.className = 'card';

  const labelEl = document.createElement('span');
  labelEl.className = 'label';
  labelEl.textContent = label;

  const valueEl = document.createElement('span');
  valueEl.className = 'value';
  valueEl.textContent = value;

  card.append(labelEl, valueEl);
  return card;
}

function renderToday(payload) {
  const { current, today, units, location } = payload;

  todayCardsEl.innerHTML = '';
  const titleLocation = [location.name, location.admin1, location.country].filter(Boolean).join(', ');
  const labelSuffix = titleLocation ? ` (${titleLocation})` : '';

  const cards = [
    ['Date', today.date],
    [`Température${labelSuffix}`, formatValue(current.temperature, ` ${units.temperature}`)],
    ['Ressenti', formatValue(current.apparentTemperature, ` ${units.temperature}`)],
    ['Min / Max', `${formatValue(today.minTemperature, ` ${units.temperature}`)} / ${formatValue(today.maxTemperature, ` ${units.temperature}`)}`],
    ['Humidité', formatValue(current.humidity, ` ${units.humidity}`)],
    ['Pression', formatValue(current.pressure, ` ${units.pressure}`)],
    ['Couverture nuageuse', formatValue(current.cloudCover, ` ${units.cloudCover}`)],
    ['Vent', `${formatValue(current.windSpeed, ` ${units.windSpeed}`)} • ${formatValue(current.windDirection, ` ${units.windDirection}`)}`],
    ['Rafales', formatValue(current.windGusts, ` ${units.windSpeed}`)],
    ['Précipitations', formatValue(current.precipitation, ` ${units.precipitation}`)],
    ['UV max', formatValue(today.uvIndexMax)],
    ['Visibilité', formatValue(payload.hourly?.[0]?.visibility, ` ${units.visibility}`)],
    ['Lever du soleil', formatTime(today.sunrise)],
    ['Coucher du soleil', formatTime(today.sunset)],
    ['AQI (US)', formatValue(current.usAqi, ` ${units.airQualityIndex}`)]
  ];

  cards.forEach(([label, value]) => todayCardsEl.append(createCard(label, value)));

  todayEmptyEl.textContent = '';
  todayCardsEl.classList.remove('hidden');
}

function renderHourly(payload) {
  const { hourly, units } = payload;

  if (!hourly?.length) {
    hourlyEmptyEl.textContent = 'Aucune donnée horaire disponible pour aujourd’hui.';
    hourlyTableWrapperEl.classList.add('hidden');
    return;
  }

  hourlyBodyEl.innerHTML = '';
  hourly.forEach((entry) => {
    const row = document.createElement('tr');
    row.innerHTML = `
      <td>${formatTime(entry.time)}</td>
      <td>${formatValue(entry.temperature, ` ${units.temperature}`)}</td>
      <td>${formatValue(entry.apparentTemperature, ` ${units.temperature}`)}</td>
      <td>${formatValue(entry.humidity, ` ${units.humidity}`)}</td>
      <td>${formatValue(entry.precipitation, ` ${units.precipitation}`)}</td>
      <td>${formatValue(entry.windSpeed, ` ${units.windSpeed}`)} (${formatValue(entry.windDirection, ` ${units.windDirection}`)})</td>
      <td>${formatValue(entry.uvIndex)}</td>
      <td>${formatValue(entry.visibility, ` ${units.visibility}`)}</td>
    `;
    hourlyBodyEl.append(row);
  });

  hourlyEmptyEl.textContent = '';
  hourlyTableWrapperEl.classList.remove('hidden');
}

function renderAirQuality(payload) {
  const { airQuality, units } = payload;
  const current = airQuality?.current;

  if (!current) {
    airEmptyEl.textContent = 'Données AQI indisponibles pour aujourd’hui.';
    airCardsEl.classList.add('hidden');
    return;
  }

  airCardsEl.innerHTML = '';
  const cards = [
    ['AQI (US)', formatValue(current.usAqi, ` ${units.airQualityIndex}`)],
    ['PM2.5', formatValue(current.pm2_5, ` ${units.pm}`)],
    ['PM10', formatValue(current.pm10, ` ${units.pm}`)],
    ['NO₂', formatValue(current.nitrogenDioxide, ` ${units.gas}`)],
    ['O₃', formatValue(current.ozone, ` ${units.gas}`)]
  ];

  cards.forEach(([label, value]) => airCardsEl.append(createCard(label, value)));

  airEmptyEl.textContent = '';
  airCardsEl.classList.remove('hidden');
}

async function fetchWeather(url, loadingLabel) {
  const requestId = ++activeRequestId;
  setLoadingState(loadingLabel);

  try {
    const response = await fetch(url);
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload?.message || 'Erreur de récupération météo.');
    }

    if (requestId !== activeRequestId) {
      return;
    }

    renderToday(payload);
    renderHourly(payload);
    renderAirQuality(payload);

    const { latitude, longitude } = payload.location;
    fetchWebcams(latitude, longitude, requestId);
  } catch (error) {
    if (requestId !== activeRequestId) {
      return;
    }
    setErrorState(error.message || 'Erreur inattendue.');
  }
}

async function fetchWebcams(lat, lon, requestId) {
  webcamEmptyEl.textContent = 'Chargement des webcams…';
  webcamGridEl.classList.add('hidden');

  try {
    const response = await fetch(`/api/webcams?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
    const data = await response.json();

    if (requestId !== activeRequestId) return;

    if (data.message) {
      webcamEmptyEl.textContent = data.message;
      return;
    }

    renderWebcams(data.webcams || []);
  } catch {
    if (requestId !== activeRequestId) return;
    webcamEmptyEl.textContent = 'Impossible de charger les webcams.';
  }
}

function renderWebcams(webcams) {
  if (!webcams.length) {
    webcamEmptyEl.textContent = 'Aucune webcam disponible dans ce secteur.';
    webcamGridEl.classList.add('hidden');
    return;
  }

  webcamGridEl.innerHTML = '';
  webcams.forEach((cam) => {
    const card = document.createElement('article');
    card.className = 'webcam-card';

    const img = document.createElement('img');
    img.src = cam.preview || '';
    img.alt = cam.title || 'Webcam';
    img.loading = 'lazy';

    const info = document.createElement('div');
    info.className = 'webcam-info';

    const title = document.createElement('span');
    title.className = 'webcam-title';
    title.textContent = cam.title || 'Sans titre';

    info.append(title);

    if (cam.url) {
      const link = document.createElement('a');
      link.href = cam.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Voir en direct →';
      info.append(link);
    }

    card.append(img, info);
    webcamGridEl.append(card);
  });

  webcamEmptyEl.textContent = '';
  webcamGridEl.classList.remove('hidden');
}

function loadByCoords(lat, lon) {
  geoStatusEl.textContent = `Position détectée (${lat.toFixed(3)}, ${lon.toFixed(3)}).`;
  fetchWeather(`/api/weather?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`, 'Chargement météo pour votre position…');
}

function initGeolocation() {
  if (!navigator.geolocation) {
    geoStatusEl.textContent = 'Géolocalisation non supportée par ce navigateur.';
    return;
  }

  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      loadByCoords(coords.latitude, coords.longitude);
    },
    (error) => {
      if (error.code === error.PERMISSION_DENIED) {
        geoStatusEl.textContent = 'Géolocalisation refusée. Utilisez la recherche de ville.';
      } else {
        geoStatusEl.textContent = 'Géolocalisation indisponible. Utilisez la recherche de ville.';
      }
      setErrorState('Saisissez une ville pour charger la météo du jour.');
      cityInputEl.focus();
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
}

cityFormEl.addEventListener('submit', (event) => {
  event.preventDefault();
  const city = cityInputEl.value.trim();

  if (!city) {
    setErrorState('Veuillez saisir une ville.');
    return;
  }

  geoStatusEl.textContent = `Recherche météo pour “${city}”…`;
  fetchWeather(`/api/weather/by-city?city=${encodeURIComponent(city)}`, 'Chargement météo pour la ville…');
});

setLoadingState('En attente de position ou de recherche de ville…');
initGeolocation();
