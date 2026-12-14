import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Check, LocateFixed, Maximize, Minus, Plus, X} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type {Row} from './lib';
import {coordinate} from './storeMedia';
import './DailyRouteMap.css';

type Props = {
  entries: {store: Row; number: number}[];
  variant?: 'daily' | 'weekly';
  completed?: Set<string>;
  skipped?: Set<string>;
  selected: string | null;
  nextId?: string | null;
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
  skipped: boolean;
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

type Group = {point: L.LatLng; ids: string[]};
type RenderedPin = {marker: L.Marker; style: string};
const pinSize = 44;
const noLegs: Props['legs'] = [];

// A grid cell can hold at most one pin center. Only its eight neighbors can
// overlap a 44px tap target. Recheck the centroid when merging close groups.
function groupPins(map: L.Map, pins: Pin[]): Group[] {
  type Cell = {center: L.Point; ids: string[]};
  const grid = new Map<string, Cell>();
  for (const pin of pins) {
    let center = map.project(pin.point), ids = [pin.id];
    while (true) {
      const x = Math.floor(center.x / pinSize), y = Math.floor(center.y / pinSize);
      let match: Cell | undefined;
      for (let i = x - 1; i <= x + 1 && !match; i++) {
        for (let j = y - 1; j <= y + 1; j++) {
          const key = i + ':' + j;
          const cell = grid.get(key);
          if (cell && Math.abs(center.x - cell.center.x) < pinSize && Math.abs(center.y - cell.center.y) < pinSize) {
            match = cell;
            grid.delete(key);
            break;
          }
        }
      }
      if (!match) {
        grid.set(x + ':' + y, {center, ids});
        break;
      }
      const count = ids.length + match.ids.length;
      center = center.multiplyBy(ids.length).add(match.center.multiplyBy(match.ids.length)).divideBy(count);
      // Append the smaller list, including when many stores share one point.
      if (match.ids.length > ids.length) {
        match.ids.push(...ids);
        ids = match.ids;
      } else ids.push(...match.ids);
    }
  }
  return Array.from(grid.values(), ({center, ids}) => ({point: map.unproject(center), ids}));
}

function drawPins(map: L.Map, rendered: Map<string, RenderedPin>, groups: Group[], pins: Pin[],
  weekly: boolean, choose: (ids: string[]) => void) {
  const byId = new Map(pins.map(pin => [pin.id, pin]));
  const remaining = new Set(rendered.keys());
  for (const {point, ids} of groups) {
    const stops = ids.map(id => byId.get(id)!).sort((a, b) => a.number - b.number);
    const first = stops.find(p => p.selected) || stops.find(p => p.next) || stops[0];
    const many = stops.length > 1;
    const done = stops.every(p => p.done);
    const next = stops.some(p => p.next);
    const skippedCount = stops.reduce((count, pin) => pin.skipped ? count + 1 : count, 0);
    const status = weekly ? '' : first.done ? ' · Selesai' : first.skipped ? ' · Dilewati' : first.next ? ' · Berikutnya' : ' · Belum dikunjungi';
    const title = many ? 'Pilih dari ' + stops.length + ' toko berdekatan' + (skippedCount ? ' · ' + skippedCount + ' dilewati' : '')
      : first.number + '. ' + first.name + status;
    const classes = ['day-pin', done && 'is-done', next && 'is-next', first.selected && 'is-selected', many && 'is-group',
      first.skipped && 'is-skipped', many && skippedCount > 0 && 'has-skipped'];
    const className = classes.filter(Boolean).join(' ');
    const key = ids.join('|');
    const style = first.number + ' ' + className + ' ' + title;
    remaining.delete(key);
    const current = rendered.get(key);
    if (current && current.style === style && current.marker.getLatLng().equals(point)) continue;
    current?.marker.remove();
    const badge = document.createElement('span');
    badge.textContent = String(first.number);
    if (many) {
      const extra = document.createElement('small');
      extra.textContent = '+' + (stops.length - 1);
      badge.appendChild(extra);
    }
    const icon = L.divIcon({className, iconSize: [pinSize, pinSize], html: badge});
    const marker = L.marker(point, {icon, title, zIndexOffset: first.selected ? 1000 : next ? 500 : 0}).addTo(map);
    marker.getElement()?.setAttribute('aria-label', title);
    const open = () => choose(ids);
    marker.on('click', open);
    marker.on('keydown', e => {
      if (e.originalEvent.key === 'Enter' || e.originalEvent.key === ' ') {
        e.originalEvent.preventDefault();
        open();
      }
    });
    rendered.set(key, {marker, style});
  }
  for (const key of remaining) {
    rendered.get(key)?.marker.remove();
    rendered.delete(key);
  }
}

export default function DailyRouteMap({
  entries, completed, skipped, selected, nextId, onSelect, legs: paths, provider, focusKey, onFail, viewRef, variant = 'daily'
}: Props) {
  const weekly = variant === 'weekly';
  const legs = paths.length ? paths : noLegs;
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const dot = useRef<L.CircleMarker | null>(null);
  const lastFocus = useRef(focusKey);
  const [choices, setChoices] = useState<string[]>([]);
  const [gps, setGps] = useState<'idle' | 'loading' | 'failed'>('idle');
  const {pins, pinKey, layoutKey, stops, pathKey} = useMemo(() => {
    const stops = entries.map(({store, number}): Pin | null => {
      const point = coordinate(store.latitude, store.longitude);
      if (!point) return null;
      const done = !weekly && !!completed?.has(store.id);
      const isSkipped = !weekly && !done && !!skipped?.has(store.id);
      return {id: store.id, name: store.name, number, point: [point.lat, point.lng], done, skipped: isSkipped,
        next: !weekly && !done && !isSkipped && store.id === nextId, selected: store.id === selected};
    });
    const pins = stops.filter((stop): stop is Pin => stop !== null);
    const pinKey = JSON.stringify(pins);
    // Ordering only changes the labels and the path. The tap targets stay put.
    const layoutKey = JSON.stringify(pins.map(pin => pin.id + ':' + pin.point.join(',')).sort());
    const pathKey = JSON.stringify(stops.map(stop => stop && [stop.number, stop.point, stop.done]));
    return {pins, pinKey, layoutKey, stops, pathKey};
  }, [entries, completed, skipped, selected, nextId, weekly]);
  const active = pins.length > 0;
  const choiceIds = new Set(choices);
  const options = choices.length ? pins.filter(pin => choiceIds.has(pin.id)) : [];
  const rendered = useRef(new Map<string, RenderedPin>());
  const layout = useRef<{key: string; zoom: number; groups: Group[]} | null>(null);
  // Keep handlers current without replacing the Leaflet instance on a data refresh.
  const latest = useRef({pins, stops, legs, onSelect, onFail, viewRef});
  useLayoutEffect(() => { latest.current = {pins, stops, legs, onSelect, onFail, viewRef}; });

  useEffect(() => {
    if (!active) {
      latest.current.viewRef.current = null;
      setChoices([]);
      setGps('idle');
      return;
    }
    if (!box.current) return;
    const m = L.map(box.current, {
      zoomControl: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false,
      dragging: !window.matchMedia('(pointer: coarse)').matches, touchZoom: true, maxZoom: 19,
      zoomSnap: .25, fadeAnimation: false
    });
    map.current = m;
    m.attributionControl.setPrefix(false);
    const rememberView = () => {
      if (map.current !== m) return;
      const {lat, lng} = m.getCenter();
      latest.current.viewRef.current = {lat, lng, zoom: m.getZoom()};
    };
    m.on('moveend', rememberView);
    const initial = latest.current;
    const saved = initial.viewRef.current;
    if (saved) m.setView([saved.lat, saved.lng], saved.zoom);
    else fitRoute(m, initial.pins, initial.legs);
    let loaded = false, failed = false;
    L.tileLayer(tiles, {
      maxZoom: 19, attribution: osmCredit, updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 1
    })
      .on('tileload', () => { loaded = true; })
      .on('tileerror', () => { failed = true; })
      .on('load', () => {
        if (map.current === m && failed && !loaded) latest.current.onFail();
      }).addTo(m);
    let width = box.current.clientWidth;
    const observer = new ResizeObserver(() => {
      if (map.current !== m) return;
      m.invalidateSize({animate: false});
      if (box.current && width !== box.current.clientWidth) {
        width = box.current.clientWidth;
        fitRoute(m, latest.current.pins, latest.current.legs);
      }
    });
    observer.observe(box.current);
    return () => {
      observer.disconnect();
      m.off('moveend', rememberView);
      map.current = null;
      dot.current = null;
      rendered.current.clear();
      layout.current = null;
      m.remove();
    };
  }, [active]);

  useEffect(() => {
    const m = map.current;
    if (!m || provider !== 'ors') return;
    m.attributionControl.addAttribution(orsCredit);
    return () => { m.attributionControl.removeAttribution(orsCredit); };
  }, [provider, active]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (layout.current && layout.current.key !== layoutKey) {
      setChoices([]);
      const size = m.getSize();
      const outside = latest.current.pins.some(pin => {
        const {x, y} = m.latLngToContainerPoint(pin.point);
        return x < 24 || y < 24 || x > size.x - 24 || y > size.y - 38 ||
          (y < 72 && x < 72) || (x > size.x - 72 && y < 160);
      });
      if (outside) fitRoute(m, latest.current.pins, latest.current.legs);
    }
    const redraw = () => {
      const zoom = m.getZoom();
      if (layout.current?.key !== layoutKey || layout.current.zoom !== zoom) {
        layout.current = {key: layoutKey, zoom, groups: groupPins(m, latest.current.pins)};
      }
      drawPins(m, rendered.current, layout.current.groups, latest.current.pins, weekly, ids => {
        if (ids.length === 1) latest.current.onSelect(ids[0]);
        else setChoices(ids);
      });
    };
    redraw();
    m.on('zoomend', redraw);
    return () => { m.off('zoomend', redraw); };
  }, [pinKey, layoutKey, weekly]);

  // Preserve empty slots so a missing coordinate never joins two non-adjacent stops.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const route = latest.current.stops;
    const paths = (color: string) => ({color, roads: [] as L.LatLngTuple[][], gaps: [] as L.LatLngTuple[][]});
    const pending = paths('#a33650'), visited = paths('#147350');
    for (let i = 0; i < route.length - 1; i++) {
      const from = route[i], to = route[i + 1], leg = legs[i];
      if (!from || !to || from.number + 1 !== to.number) continue;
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
    if (m && !weekly) m.setView(pin.point, Math.max(17, m.getZoom()), {animate: false});
    onSelect(pin.id);
  }

  if (!active) return null;
  return <div className={weekly ? 'daily-route-map is-weekly' : 'daily-route-map'}>
    <div ref={box} className="day-canvas" role="region" aria-label={weekly ? 'Peta rute mingguan' : 'Peta rute hari ini'} inert={!!options.length} />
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
          <b className={pin.done ? 'is-done' : pin.skipped ? 'is-skipped' : ''}>{pin.number}</b><span>{pin.name}</span>
          {pin.done ? <Check aria-label="Selesai"/> : pin.skipped ? <small className="is-skipped">Dilewati</small> : pin.next && <small>Berikutnya</small>}
        </button>)}
      </section>
    </div>}
  </div>;
}
