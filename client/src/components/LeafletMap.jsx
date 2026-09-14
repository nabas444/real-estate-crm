import { useEffect, useRef } from 'react';
import L from 'leaflet';

// A purple teardrop pin as a divIcon (avoids Leaflet's broken default-image issue).
function pinIcon(active, color) {
  const bg = color || (active ? '#4E32C4' : '#6E4CF0');
  return L.divIcon({
    className: 'hv-pin',
    html: `<div style="
      width:26px;height:26px;border-radius:50% 50% 50% 0;
      background:${bg};
      transform:rotate(-45deg);border:2.5px solid #fff;
      box-shadow:0 4px 10px -2px rgba(78,50,196,.6);"></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 26],
    popupAnchor: [0, -26],
  });
}

export default function LeafletMap({
  markers = [],
  center,
  zoom = 12,
  height = 480,
  className = 'map-box',
  onMarkerClick,
}) {
  const elRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);

  useEffect(() => {
    if (mapRef.current || !elRef.current) return;
    const first = markers[0];
    const c = center || (first && first.lat != null ? [first.lat, first.lng] : [38.9072, -77.0369]);
    const map = L.map(elRef.current, { scrollWheelZoom: false }).setView(c, zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update center when explicitly changed
  useEffect(() => {
    const map = mapRef.current;
    if (map && center && center[0] != null && center[1] != null) {
      map.flyTo(center, zoom, { duration: 1 });
    }
  }, [center, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerRef.current;
    if (!map || !group) return;
    group.clearLayers();
    const pts = [];
    markers.forEach((m) => {
      if (m.lat == null || m.lng == null) return;
      const marker = L.marker([m.lat, m.lng], { icon: pinIcon(m.active, m.color) });
      if (m.title) {
        marker.bindPopup(
          `<div class="map-popup"><div class="mp-title" style="font-weight:800;font-size:13px;margin-bottom:2px;">${m.title}</div>${
            m.price ? `<div class="mp-price" style="color:#6E4CF0;font-weight:800;font-size:12px;">${m.price}</div>` : ''
          }${m.sub ? `<div style="font-size:11px;color:#777;margin-top:2px;">${m.sub}</div>` : ''}</div>`
        );
      }
      if (onMarkerClick) marker.on('click', () => onMarkerClick(m));
      marker.addTo(group);
      pts.push([m.lat, m.lng]);
    });
    if (!center && pts.length > 1) {
      try {
        map.fitBounds(pts, { padding: [35, 35], maxZoom: 15 });
      } catch {
        /* noop */
      }
    } else if (!center && pts.length === 1) {
      map.setView(pts[0], zoom);
    }
    setTimeout(() => map.invalidateSize(), 100);
  }, [markers, zoom, center, onMarkerClick]);

  return <div ref={elRef} className={className} style={{ height, borderRadius: 16, overflow: 'hidden' }} />;
}
