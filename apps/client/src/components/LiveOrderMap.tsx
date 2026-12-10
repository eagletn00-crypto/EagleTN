import React, { useEffect, useState, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { supabase } from '../lib/supabase';

export interface Coordinate {
  lat: number;
  lng: number;
}

export interface LiveOrderMapProps {
  partnerLoc: Coordinate;
  clientLoc: Coordinate;
  driverLoc?: Coordinate | null;
  driverId?: string | null;
  status?: string;
}

const createCinematicIcon = (emoji: string, variant: 'client' | 'partner' | 'driver') => {
  const styles = {
    client:
      'bg-gradient-to-r from-[#8A652D] to-[#B8893D] border-[2px] border-white text-white shadow-[0_4px_12px_rgba(163,120,54,0.35)]',
    partner:
      'bg-white border-[2px] border-[#E7E5E4] text-[#1C1917] shadow-md',
    driver:
      'bg-[#1C1917] border-[2.5px] border-[#D4AF37] text-white shadow-[0_6px_16px_rgba(0,0,0,0.35)]',
  };

  return L.divIcon({
    className: 'custom-leaflet-marker',
    html: `
      <div class="relative flex items-center justify-center w-11 h-11 rounded-2xl ${styles[variant]} text-xl z-20 transition-all duration-500">
        ${emoji}
      </div>
    `,
    iconSize: L.point(44, 44),
    iconAnchor: L.point(22, 22),
    popupAnchor: [0, -24],
  });
};

const partnerIcon = createCinematicIcon(`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z"/><line x1="6" y1="17" x2="18" y2="17"/></svg>`, 'partner');
const clientIcon = createCinematicIcon(`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`, 'client');
const driverIcon = createCinematicIcon(`<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>`, 'driver');

const MapBoundsController: React.FC<{
  points: Coordinate[];
  recenterKey: number;
}> = ({ points, recenterKey }) => {
  const map = useMap();

  useEffect(() => {
    setTimeout(() => map.invalidateSize(), 300);
    const valid = points.filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (valid.length >= 2) {
      const bounds = L.latLngBounds(valid.map((p) => [p.lat, p.lng]));
      map.fitBounds(bounds, {
        padding: L.point(75, 75),
        maxZoom: 16,
        animate: true,
        duration: 1.2,
      });
    }
  }, [points.length, recenterKey, map]);

  return null;
};

export const LiveOrderMap: React.FC<LiveOrderMapProps> = ({
  partnerLoc,
  clientLoc,
  driverLoc: externalDriverLoc = null,
  driverId = null,
  status = 'preparing',
}) => {
  const [liveDriverLoc, setLiveDriverLoc] = useState<Coordinate | null>(externalDriverLoc);
  const [routeCoords, setRouteCoords] = useState<[number, number][]>([]);
  const [etaMinutes, setEtaMinutes] = useState<number | null>(null);
  const [recenterKey, setRecenterKey] = useState(0);
  const lastFetchRef = useRef<number>(0);

  useEffect(() => {
    if (externalDriverLoc?.lat && externalDriverLoc?.lng) {
      setLiveDriverLoc(externalDriverLoc);
    }
  }, [externalDriverLoc?.lat, externalDriverLoc?.lng]);

  useEffect(() => {
    if (!driverId) return;

    const loadInitialDriver = async () => {
      const { data } = await supabase
        .from('driver_locations')
        .select('latitude, longitude')
        .eq('driver_id', driverId)
        .maybeSingle();

      if (data?.latitude && data?.longitude) {
        setLiveDriverLoc({ lat: Number(data.latitude), lng: Number(data.longitude) });
      }
    };

    loadInitialDriver();

    const channel = supabase
      .channel(`live-driver-${driverId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'driver_locations',
          filter: `driver_id=eq.${driverId}`,
        },
        (payload: any) => {
          const row = payload.new;
          if (row?.latitude && row?.longitude) {
            setLiveDriverLoc({ lat: Number(row.latitude), lng: Number(row.longitude) });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [driverId]);

  useEffect(() => {
    const origin = liveDriverLoc || partnerLoc;
    if (!origin?.lat || !clientLoc?.lat) return;

    const now = Date.now();
    if (now - lastFetchRef.current < 8000 && routeCoords.length > 0) return;
    lastFetchRef.current = now;

    const controller = new AbortController();
    const url = `https://project-osrm.org{origin.lng},${origin.lat};${clientLoc.lng},${clientLoc.lat}?overview=full&geometries=geojson`;

    fetch(url, { signal: controller.signal })
      .then((r) => r.json())
      .then((json) => {
        const route = json?.routes?.[0];
        if (route?.geometry?.coordinates) {
          const coords: [number, number][] = route.geometry.coordinates.map(
            ([lng, lat]: [number, number]) => [lat, lng]
          );
          setRouteCoords(coords);
          setEtaMinutes(Math.max(1, Math.round(route.duration / 60)));
        }
      })
      .catch(() => {
        setRouteCoords([
          [origin.lat, origin.lng],
          [clientLoc.lat, clientLoc.lng],
        ]);
      });

    return () => controller.abort();
  }, [
    liveDriverLoc?.lat,
    liveDriverLoc?.lng,
    partnerLoc.lat,
    partnerLoc.lng,
    clientLoc.lat,
    clientLoc.lng,
  ]);

  const centerLat = (partnerLoc.lat + clientLoc.lat) / 2 || 36.8188;
  const centerLng = (partnerLoc.lng + clientLoc.lng) / 2 || 10.1658;
  const activePoints = [partnerLoc, clientLoc, ...(liveDriverLoc ? [liveDriverLoc] : [])];
  const isFinished = status === 'delivered' || status === 'cancelled';

  return (
    <div style={{ height: '360px', width: '100%' }}
      className="relative w-full h-[360px] isolate">
      <style>{`
        .leaflet-control-attribution { display: none !important; }
        .custom-leaflet-marker { background: transparent !important; border: none !important; }
        .leaflet-container { background: #FAF9F6 !important; font-family: inherit; }
      `}</style>

      {etaMinutes !== null && !isFinished && (
        <div className="absolute bottom-7 left-4 z-[10] flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1C1917]/95 text-white shadow-lg border border-white/10 backdrop-blur-md">
          <span className="w-2 h-2 rounded-full bg-[#D4AF37] animate-ping" />
          <span className="text-[11px] font-black tracking-wide text-[#FAF8F5]">
            Arrivée estimée : <span className="text-[#D4AF37]">~{etaMinutes} min</span>
          </span>
        </div>
      )}

      <button
        type="button"
        onClick={() => setRecenterKey((k) => k + 1)}
        aria-label="Recentrer la carte"
        className="absolute bottom-7 right-4 z-[10] w-9 h-9 rounded-full bg-white/95 backdrop-blur-md shadow-md border border-[#E7E5E4] flex items-center justify-center text-sm active:scale-95 transition-transform"
      >
        🎯
      </button>

      <MapContainer
        center={[centerLat, centerLng]}
        zoom={14}
        scrollWheelZoom={false}
        zoomControl={false}
        style={{ height: '100%', width: '100%', minHeight: '340px' }}
        whenReady={((e: any) => setTimeout(() => e?.target?.invalidateSize?.(), 150)) as any}
        className="w-full h-full z-0"
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />

        <Marker position={[partnerLoc.lat, partnerLoc.lng]} icon={partnerIcon}>
          <Popup className="font-sans font-black text-[#1C1917]">Établissement</Popup>
        </Marker>

        <Marker position={[clientLoc.lat, clientLoc.lng]} icon={clientIcon}>
          <Popup className="font-sans font-black text-[#8A652D]">Destination</Popup>
        </Marker>

        {liveDriverLoc && (
          <Marker position={[liveDriverLoc.lat, liveDriverLoc.lng]} icon={driverIcon}>
            <Popup className="font-sans font-black text-[#1C1917]">Livreur en direct</Popup>
          </Marker>
        )}

        {routeCoords.length > 0 && (
          <Polyline
            positions={routeCoords}
            pathOptions={{
              color: '#8A652D',
              weight: 4.5,
              opacity: 0.9,
              lineCap: 'round',
              lineJoin: 'round',
            }}
          />
        )}

        <MapBoundsController points={activePoints} recenterKey={recenterKey} />
      </MapContainer>
    </div>
  );
};

export default LiveOrderMap;
