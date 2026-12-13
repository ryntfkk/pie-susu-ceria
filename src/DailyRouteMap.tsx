import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {Check, LocateFixed, Maximize, Minus, Plus, X} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type {Row} from './lib';
import {coordinate} from './storeMedia';
import './DailyRouteMap.css';

type Props = {
  entries: {store: Row; number: number}[];
  completed: Set<string>;
  selected: string | null;
  nextId: string | null;
  onSelect: (id: string) => void;
  legs: (L.LatLngTuple[] | null)[];
  provider?: 'ors' | 'osrm';
  focusKey: number;
  onFail: () => void;
  viewRef: {current: {lat: number; lng: number; zoom: number} | null};
};

type Pin = {
  id: string;
  name: string;
  number: number;
  point: L.LatLngTuple;
  done: boolean;
  next: boolean;
  selected: boolean;
};

const tiles = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const osmCredit = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
const orsCredit = '&copy; <a href="https://openrouteservice.org" target="_blank" rel="noreferrer">openrouteservice.org</a> by HeiGIT';

function fitRoute(map: L.Map, pins: Pin[], legs: Props['legs']) {
  if (!pins.length) return;
  const bounds = L.latLngBounds(pins.map(pin => pin.point));
  for (const leg of legs) if (leg?.length) bounds.extend(L.latLngBounds(leg));
  map.fitBounds(bounds, {paddingTopLeft: [54, 36], paddingBottomRight: [66, 48], maxZoom: 16, animate: false});
}

// Recompute collisions only on zoom or when pins change. Panning moves the entire layer.
function groupPins(map: L.Map, pins: Pin[]) {
  const groups: {center: L.Point; pins: Pin[]}[] = [];
  for (const pin of pins) {
    const group = {center: map.project(pin.point), pins: [pin]};
    let overlap;
    while ((overlap = groups.findIndex(({center}) =>
      Math.abs(center.x - group.center.x) < 44 && Math.abs(center.y - group.center.y) < 44
    )) !== -1) {
      const [nearby] = groups.splice(overlap, 1);
      group.center = group.center.multiplyBy(group.pins.length)
        .add(nearby.center.multiplyBy(nearby.pins.length))
        .divideBy(group.pins.length + nearby.pins.length);
      group.pins.push(...nearby.pins);
    }
    groups.push(group);
  }
  return groups;
}

function drawPins(map: L.Map, layer: L.LayerGroup, pins: Pin[], choose: (ids: string[]) => void) {
  layer.clearLayers();
  for (const group of groupPins(map, pins)) {
    const stops = group.pins.sort((a, b) => a.number - b.number);
    const first = stops.find(p => p.selected) || stops.find(p => p.next) || stops[0];
    const many = stops.length > 1;
    const done = stops.every(p => p.done);
    const next = stops.some(p => p.next);
    const status = first.done ? 'Selesai' : first.next ? 'Berikutnya' : 'Belum dikunjungi';
    const title = many ? 'Pilih dari ' + stops.length + ' toko berdekatan' : first.number + '. ' + first.name + ' · ' + status;
    const badge = document.createElement('span');
    badge.textContent = String(first.number);
    if (many) {
      const extra = document.createElement('small');
      extra.textContent = '+' + (stops.length - 1);
      badge.appendChild(extra);
    }
    const classes = ['day-pin', done && 'is-done', next && 'is-next', first.selected && 'is-selected', many && 'is-group'];
    const icon = L.divIcon({className: classes.filter(Boolean).join(' '), iconSize: [44, 44], html: badge});
    const marker = L.marker(map.unproject(group.center), {icon, title, zIndexOffset: first.selected ? 1000 : next ? 500 : 0}).addTo(layer);
    marker.getElement()?.setAttribute('aria-label', title);
    const open = () => choose(stops.map(p => p.id));
    marker.on('click', open);
    marker.on('keydown', e => {
      if (e.originalEvent.key === 'Enter' || e.originalEvent.key === ' ') {
        e.originalEvent.preventDefault();
        open();
      }
    });
  }
}

export default function DailyRouteMap({entries, completed, selected, nextId, onSelect, legs, provider, focusKey, onFail, viewRef}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const dot = useRef<L.CircleMarker | null>(null);
  const lastFocus = useRef(focusKey);
  const [choices, setChoices] = useState<string[]>([]);
  const [gps, setGps] = useState<'idle' | 'loading' | 'failed'>('idle');
  const stops = entries.map(({store, number}): Pin | null => {
    const point = coordinate(store.latitude, store.longitude);
    if (!point) return null;
    return {id: store.id, name: store.name, number, point: [point.lat, point.lng],
      done: completed.has(store.id), next: store.id === nextId, selected: store.id === selected};
  });
  const pins = stops.filter((stop): stop is Pin => stop !== null);
  const options = pins.filter(pin => choices.includes(pin.id));
  // Keep handlers current without replacing the Leaflet instance on a data refresh.
  const latest = useRef({pins, stops, legs, onSelect, onFail, viewRef});
  useLayoutEffect(() => { latest.current = {pins, stops, legs, onSelect, onFail, viewRef}; });

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, {
      zoomControl: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false,
      dragging: !window.matchMedia('(pointer: coarse)').matches, touchZoom: true, maxZoom: 19,
      zoomSnap: .25, fadeAnimation: false
    });
    map.current = m;
    m.attributionControl.setPrefix(false);
    m.on('moveend', () => {
      const {lat, lng} = m.getCenter();
      latest.current.viewRef.current = {lat, lng, zoom: m.getZoom()};
    });
    const initial = latest.current;
    const saved = initial.viewRef.current;
    if (saved) m.setView([saved.lat, saved.lng], saved.zoom);
    else if (initial.pins.length) fitRoute(m, initial.pins, initial.legs);
    else m.setView([-2.5, 118], 4);
    let loaded = false, failed = false;
    L.tileLayer(tiles, {maxZoom: 19, attribution: osmCredit})
      .on('tileload', () => { loaded = true; })
      .on('tileerror', () => { failed = true; })
      .on('load', () => {
        if (map.current === m && failed && !loaded) latest.current.onFail();
      }).addTo(m);
    let width = box.current.clientWidth;
    const observer = new ResizeObserver(() => {
      m.invalidateSize({animate: false});
      if (box.current && width !== box.current.clientWidth) {
        width = box.current.clientWidth;
        fitRoute(m, latest.current.pins, latest.current.legs);
      }
    });
    observer.observe(box.current);
    return () => {
      observer.disconnect();
      map.current = null;
      dot.current = null;
      m.remove();
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || provider !== 'ors') return;
    m.attributionControl.addAttribution(orsCredit);
    return () => { m.attributionControl.removeAttribution(orsCredit); };
  }, [provider]);

  const pinKey = JSON.stringify(pins);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const layer = L.layerGroup().addTo(m);
    const redraw = () => drawPins(m, layer, latest.current.pins, ids => {
      if (ids.length === 1) latest.current.onSelect(ids[0]);
      else setChoices(ids);
    });
    redraw();
    m.on('zoomend', redraw);
    return () => { m.off('zoomend', redraw); layer.remove(); };
  }, [pinKey]);

  // Preserve empty slots so a missing coordinate never joins two non-adjacent stops.
  const pathKey = JSON.stringify(stops.map(stop => stop && [stop.point, stop.done]));
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const route = latest.current.stops;
    const paths = (color: string) => ({color, roads: [] as L.LatLngTuple[][], gaps: [] as L.LatLngTuple[][]});
    const pending = paths('#a33650'), visited = paths('#147350');
    for (let i = 0; i < route.length - 1; i++) {
      const from = route[i], to = route[i + 1], leg = legs[i];
      if (!from || !to) continue;
      const path = from.done && to.done ? visited : pending;
      if (leg && leg.length >= 2) path.roads.push(leg);
      else path.gaps.push([from.point, to.point]);
    }
    const layer = L.layerGroup().addTo(m);
    const dashed = pending.gaps.concat(visited.gaps);
    if (dashed.length) L.polyline(dashed, {interactive: false, color: '#fff', opacity: .92, weight: 7, dashArray: '5 8'}).addTo(layer);
    const outline = pending.roads.concat(visited.roads);
    if (outline.length) L.polyline(outline, {interactive: false, color: '#fff', opacity: .95, weight: 7}).addTo(layer);
    for (const {color, roads, gaps} of [pending, visited]) {
      if (gaps.length) L.polyline(gaps, {interactive: false, color, opacity: 1, weight: 3.75, dashArray: '5 8'}).addTo(layer);
      if (roads.length) L.polyline(roads, {interactive: false, color, opacity: .92, weight: 4}).addTo(layer);
    }
    return () => { layer.remove(); };
  }, [pathKey, legs]);

  useEffect(() => {
    if (lastFocus.current === focusKey) return;
    lastFocus.current = focusKey;
    setChoices([]);
    const m = map.current;
    const pin = latest.current.pins.find(p => p.id === selected);
    if (m && pin) m.panInside(pin.point, {
      paddingTopLeft: [60, 44], paddingBottomRight: [74, 48], animate: false
    });
  }, [focusKey, selected]);

  useEffect(() => {
    if (gps !== 'failed') return;
    const timer = window.setTimeout(() => setGps('idle'), 3500);
    return () => window.clearTimeout(timer);
  }, [gps]);

  function locate() {
    const m = map.current;
    if (!m || gps === 'loading') return;
    setGps('loading');
    const fail = () => { if (map.current === m) setGps('failed'); };
    const found = ({coords}: GeolocationPosition) => {
      if (map.current !== m) return;
      const point: L.LatLngTuple = [coords.latitude, coords.longitude];
      dot.current?.remove();
      dot.current = L.circleMarker(point, {radius: 7, weight: 3, color: '#fff', fillColor: '#196edb', fillOpacity: 1, interactive: false}).addTo(m);
      m.setView(point, Math.max(15, m.getZoom()), {animate: false});
      setGps('idle');
    };
    try {
      if (!navigator.geolocation) return fail();
      navigator.geolocation.getCurrentPosition(found, fail, {timeout: 10000, maximumAge: 30000});
    } catch {
      fail();
    }
  }

  function pick(pin: Pin) {
    setChoices([]);
    const m = map.current;
    if (m) m.setView(pin.point, Math.max(17, m.getZoom()), {animate: false});
    onSelect(pin.id);
  }

  return <div className="daily-route-map">
    <div ref={box} className="day-canvas" role="region" aria-label="Peta rute hari ini" inert={!!options.length} />
    <div className="day-map-tools" role="group" aria-label="Kontrol peta" inert={!!options.length}>
      <button type="button" aria-label="Tampilkan semua toko di rute" title="Lihat seluruh rute" onClick={() => map.current && fitRoute(map.current, pins, legs)}><Maximize/></button>
      <button type="button" aria-label="Perbesar peta" onClick={() => map.current?.zoomIn(1, {animate: false})}><Plus/></button>
      <button type="button" aria-label="Perkecil peta" onClick={() => map.current?.zoomOut(1, {animate: false})}><Minus/></button>
    </div>
    <div className="day-map-tools day-gps" inert={!!options.length}>
      <button type="button" aria-label="Tampilkan lokasi saya" title="Lokasi saya" disabled={gps === 'loading'} onClick={locate}><LocateFixed/></button>
      {gps !== 'idle' && <span role="status">{gps === 'loading' ? 'Mencari lokasi…' : 'Lokasi tidak tersedia'}</span>}
    </div>
    {!!options.length && <div className="day-choices" role="group" aria-label="Pilih toko" onKeyDown={e => { if (e.key === 'Escape') setChoices([]); }}>
      <div><b>{options.length} toko berdekatan</b><button autoFocus type="button" aria-label="Tutup pilihan toko" onClick={() => setChoices([])}><X/></button></div>
      <section>
        {options.map(pin => <button type="button" key={pin.id} aria-pressed={pin.selected} onClick={() => pick(pin)}>
          <b className={pin.done ? 'is-done' : ''}>{pin.number}</b><span>{pin.name}</span>
          {pin.done ? <Check aria-label="Selesai"/> : pin.next && <small>Berikutnya</small>}
        </button>)}
      </section>
    </div>}
  </div>;
}
