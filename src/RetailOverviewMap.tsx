import {useEffect,useRef} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type {Row} from './lib';
import {coordinate} from './storeMedia';
export default function RetailOverviewMap({stores}:{stores:Row[]}){
 const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!box.current)return;
  const map=L.map(box.current,{scrollWheelZoom:false}).setView([-2.5,118],4);
  L.tileLayer(import.meta.env.VITE_MAP_TILE_URL||'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
  const points:L.LatLngTuple[]=[];
  for(const store of stores){const p=coordinate(store.latitude,store.longitude);if(!p)continue;const pos:L.LatLngTuple=[p.lat,p.lng];points.push(pos);const label=document.createElement('div');const name=document.createElement('strong');name.textContent=store.name;label.append(name);const address=document.createElement('div');address.textContent=store.address||'';label.append(address);L.circleMarker(pos,{radius:6,color:store.active?'#922e42':'#687180',fillOpacity:.75,weight:2}).addTo(map).bindPopup(label)}
  if(points.length)map.fitBounds(L.latLngBounds(points),{padding:[24,24],maxZoom:16});
  const resize=new ResizeObserver(()=>map.invalidateSize());resize.observe(box.current);return()=>{resize.disconnect();map.remove()};
 },[stores]);
 const valid=stores.filter(s=>coordinate(s.latitude,s.longitude)).length;
 return <section className="panel"><div className="section-title"><h2>Peta semua toko retail</h2><small>{valid} titik · termasuk toko tanpa transaksi</small></div><div ref={box} style={{height:260,borderRadius:8,zIndex:0}} role="region" aria-label="Peta koordinat semua toko retail"/>{stores.length>valid&&<p className="hint">{stores.length-valid} toko belum memiliki koordinat valid.</p>}<p className="hint">Ketuk titik untuk melihat toko. Titik abu-abu adalah toko nonaktif.</p></section>;
}
