const DEFAULT_MAX_ENTRIES = 1000;

const entries = new Map();
const inFlight = new Map();

function parsePositiveInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const MAX_ENTRIES = parsePositiveInteger(process.env.CACHE_MAX_ENTRIES, DEFAULT_MAX_ENTRIES);

function evictOldestEntry() {
  const oldestKey = entries.keys().next().value;
  if (oldestKey !== undefined) {
    entries.delete(oldestKey);
  }
}

function getCachedValue(key) {
  const entry = entries.get(key);
  if (!entry) {
    return null;
  }

  if (Date.now() >= entry.expiresAt) {
    entries.delete(key);
    return null;
  }

  return entry.value;
}

function setCachedValue(key, value, ttlSec) {
  if (!Number.isFinite(ttlSec) || ttlSec <= 0) {
    return;
  }

  if (entries.size >= MAX_ENTRIES && !entries.has(key)) {
    evictOldestEntry();
  }

  entries.set(key, {
    value,
    expiresAt: Date.now() + ttlSec * 1000
  });
}

async function getOrSet({ key, ttlSec, fetcher }) {
  const cachedValue = getCachedValue(key);
  if (cachedValue !== null) {
    return { value: cachedValue, source: 'cache' };
  }

  const pending = inFlight.get(key);
  if (pending) {
    const value = await pending;
    return { value, source: 'cache' };
  }

  const promise = (async () => {
    const value = await fetcher();
    setCachedValue(key, value, ttlSec);
    return value;
  })();

  inFlight.set(key, promise);

  try {
    const value = await promise;
    return { value, source: 'upstream' };
  } finally {
    inFlight.delete(key);
  }
}

module.exports = {
  getOrSet,
  parsePositiveInteger
};
