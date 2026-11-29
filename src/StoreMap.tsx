import {useEffect,useRef,useState} from 'react';import L from 'leaflet';import 'leaflet/dist/leaflet.css';import type {Point} from './storeMedia';
const icon=L.divIcon({className:'ceria-map-pin',html:'<span></span>',iconSize:[28,36],iconAnchor:[14,36]});
export default function StoreMap({point,onChange}:{point:Point|null;onChange?:(p:Point)=>void}){
 const box=useRef<HTMLDivElement>(null),map=useRef<L.Map|null>(null),marker=useRef<L.Marker|null>(null),callback=useRef(onChange),editing=useRef(false);callback.current=onChange;
 const [failed,setFailed]=useState(false),[interactive,setInteractive]=useState(false);editing.current=interactive;
 useEffect(()=>{if(!box.current)return;const m=L.map(box.current,{scrollWheelZoom:false,dragging:false,touchZoom:false,doubleClickZoom:false,boxZoom:false,keyboard:false,zoomControl:false}).setView(point?[point.lat,point.lng]:[-2.5,118],point?16:4);map.current=m;
 const layer=L.tileLayer(import.meta.env.VITE_MAP_TILE_URL||'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'}).addTo(m);layer.on('tileerror',()=>setFailed(true));
 m.on('click',(e:L.LeafletMouseEvent)=>{if(editing.current)callback.current?.({lat:Number(e.latlng.lat.toFixed(6)),lng:Number(e.latlng.lng.toFixed(6))})});const obs=new ResizeObserver(()=>m.invalidateSize());obs.observe(box.current);return()=>{obs.disconnect();m.remove();map.current=null;marker.current=null};},[]);
 useEffect(()=>{const m=map.current;if(!m)return;if(!point){marker.current?.remove();marker.current=null;return}const ll:L.LatLngExpression=[point.lat,point.lng];if(!marker.current){marker.current=L.marker(ll,{icon,draggable:!!onChange&&editing.current,keyboard:false,title:'Lokasi toko'}).addTo(m);marker.current.on('dragend',()=>{const p=marker.current!.getLatLng();callback.current?.({lat:Number(p.lat.toFixed(6)),lng:Number(p.lng.toFixed(6))})});}else marker.current.setLatLng(ll);m.setView(ll,Math.max(m.getZoom(),16));},[point?.lat,point?.lng]);
 useEffect(()=>{const m=map.current;if(!m)return;const handlers=[m.dragging,m.touchZoom,m.doubleClickZoom,m.boxZoom,m.keyboard];handlers.forEach(h=>interactive?h.enable():h.disable());if(interactive&&onChange)marker.current?.dragging?.enable();else marker.current?.dragging?.disable();if(!interactive)return;const zoom=L.control.zoom().addTo(m);return()=>{zoom.remove()}},[interactive,!!onChange]);
 return <div className="store-map-block">
  {onChange&&<div className="map-mode"><button type="button" aria-pressed={interactive} onClick={()=>setInteractive(v=>!v)}>{interactive?'Selesai atur titik':'Atur titik di peta'}</button><span>{interactive?'Ketuk peta atau geser pin.':'Peta terkunci agar mudah menggulir form.'}</span></div>}
  <div ref={box} className={'store-map'+(interactive?' is-interactive':' is-locked')} role="region" aria-label="Peta lokasi toko"/>
  {failed&&<p className="hint">Gambar peta belum termuat. Koordinat tetap bisa diisi dan disimpan.</p>}
  <a className="map-issue" href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Laporkan masalah peta</a>
 </div>
}
