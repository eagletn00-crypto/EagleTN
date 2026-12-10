import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface Coord {
  lat: number;
  lng: number;
}

interface DriverMiniMapProps {
  driverCoord: Coord | null;
  pickupCoord: Coord | null;
  dropoffCoord: Coord | null;
}

const makePin = (emoji: string, bg: string) =>
  L.divIcon({
    className: 'eagle-driver-pin',
    html: `<div style="width:34px;height:34px;border-radius:12px;background:${bg};border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:16px;box-shadow:0 4px 12px rgba(0,0,0,0.25)">${emoji}</div>`,
    iconSize: L.point(34, 34),
    iconAnchor: L.point(17, 17),
  });

const driverPin = makePin(`<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>`, '#1C1917');
const partnerPin = makePin(`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z"/><line x1="6" y1="17" x2="18" y2="17"/></svg>`, '#9A742D');
const clientPin = makePin(`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`, '#15803D');

export const DriverMiniMap: React.FC<DriverMiniMapProps> = ({ driverCoord, pickupCoord, dropoffCoord }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const origin = driverCoord || pickupCoord || { lat: 36.8188, lng: 10.1658 };
  const dest = dropoffCoord || pickupCoord || { lat: 36.825, lng: 10.155 };
  const navUrl = `https://google.com{dest.lat},${dest.lng}&travelmode=driving`;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [origin.lat, origin.lng],
      zoom: 14,
      zoomControl: false,
      attributionControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      subdomains: ['a', 'b', 'c'],
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(el);
    setTimeout(() => map.invalidateSize({ animate: false }), 200);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const pts: Coord[] = [];

    if (driverCoord && Number.isFinite(driverCoord.lat) && Number.isFinite(driverCoord.lng)) {
      L.marker([driverCoord.lat, driverCoord.lng], { icon: driverPin }).addTo(group);
      pts.push(driverCoord);
    }
    if (pickupCoord && Number.isFinite(pickupCoord.lat) && Number.isFinite(pickupCoord.lng)) {
      L.marker([pickupCoord.lat, pickupCoord.lng], { icon: partnerPin }).addTo(group);
      pts.push(pickupCoord);
    }
    if (dropoffCoord && Number.isFinite(dropoffCoord.lat) && Number.isFinite(dropoffCoord.lng)) {
      L.marker([dropoffCoord.lat, dropoffCoord.lng], { icon: clientPin }).addTo(group);
      pts.push(dropoffCoord);
    }

    if (pts.length >= 2) {
      map.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng])), { padding: L.point(35, 35), maxZoom: 15 });
    } else if (pts.length === 1) {
      map.setView([pts[0].lat, pts[0].lng], 15);
    }

    // رسم خط مسار ذهبي فوري ثم ترقيته لمسار الطرق الحقيقي OSRM
    const fallbackLine = L.polyline(
      [[origin.lat, origin.lng], [dest.lat, dest.lng]],
      { color: '#9A742D', weight: 4, opacity: 0.75, dashArray: '8, 8' }
    ).addTo(group);

    const ctrl = new AbortController();
    fetch(
      `https://project-osrm.org{origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson`,
      { signal: ctrl.signal }
    )
      .then((r) => r.json())
      .then((d) => {
        if (!layerGroupRef.current) return;
        const coords = d?.routes?.[0]?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length > 0) {
          fallbackLine.remove();
          const latLngs: [number, number][] = coords.map(([lng, lat]: [number, number]) => [lat, lng]);
          L.polyline(latLngs, { color: '#9A742D', weight: 4.5, opacity: 0.95 }).addTo(layerGroupRef.current);
        }
      })
      .catch(() => {});

    return () => ctrl.abort();
  }, [driverCoord?.lat, driverCoord?.lng, pickupCoord?.lat, pickupCoord?.lng, dropoffCoord?.lat, dropoffCoord?.lng]);

  return (
    <div className="relative w-full h-[190px] rounded-2xl overflow-hidden border border-[#D4AF37]/35 shadow-inner bg-[#FAF8F5]">
      <style>{`.leaflet-tile { visibility: visible !important; opacity: 1 !important; }`}</style>
      <div ref={containerRef} style={{ height: '190px', width: '100%' }} className="z-0" />
      <a
        href={navUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="absolute bottom-2.5 right-2.5 z-[400] px-3 py-1.5 rounded-xl bg-[#1C1917]/95 text-[#D4AF37] text-[11px] font-extrabold shadow-md border border-[#D4AF37]/40 flex items-center gap-1.5"
      >
        <span>🧭</span>
        <span>Itinéraire GPS</span>
      </a>
    </div>
  );
};
