import { Geolocation } from '@capacitor/geolocation';
import { Capacitor } from '@capacitor/core';
import { DeliveryCoords } from '../store/useCartStore';

export async function capturePreciseGPS(): Promise<DeliveryCoords> {
  if (Capacitor.isNativePlatform()) {
    const perm = await Geolocation.checkPermissions();
    if (perm.location !== 'granted') {
      const req = await Geolocation.requestPermissions();
      if (req.location !== 'granted') {
        throw new Error('PERMISSION_DENIED');
      }
    }
  }

  try {
    const position = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 8000,
      maximumAge: 5000,
    });

    return {
      lat: Number(position.coords.latitude.toFixed(6)),
      lng: Number(position.coords.longitude.toFixed(6)),
      accuracy: typeof position.coords.accuracy === 'number' ? Math.round(position.coords.accuracy) : undefined,
    };
  } catch {
    // Fallback to cell/Wi-Fi positioning if high-accuracy GPS times out indoors in Tunisia
    const fallbackPos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: false,
      timeout: 10000,
      maximumAge: 30000,
    });

    return {
      lat: Number(fallbackPos.coords.latitude.toFixed(6)),
      lng: Number(fallbackPos.coords.longitude.toFixed(6)),
      accuracy: typeof fallbackPos.coords.accuracy === 'number' ? Math.round(fallbackPos.coords.accuracy) : undefined,
    };
  }
}
