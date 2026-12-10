const geoCache = new Map<string, string>();

export async function formatCoordsToAddress(lat: number, lng: number): Promise<string> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return 'Tunis, Tunisie';
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = geoCache.get(key);
  if (cached) return cached;

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&accept-language=fr`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'EagleTN-FieldApp/1.0' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return 'Grand Tunis, Tunisie';
    const data = await res.json();
    const addr = data?.address || {};
    const area =
      addr.suburb ||
      addr.neighbourhood ||
      addr.quarter ||
      addr.city_district ||
      addr.road ||
      addr.town ||
      addr.city ||
      'Grand Tunis';
    const city = addr.city || addr.state || 'Tunis';
    const formatted =
      String(area).toLowerCase() === String(city).toLowerCase()
        ? `${city}, Tunisie`
        : `${area}, ${city}`;
    geoCache.set(key, formatted);
    return formatted;
  } catch {
    return 'Grand Tunis, Tunisie';
  }
}
