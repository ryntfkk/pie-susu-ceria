import {useEffect,useRef,useState} from 'react';
import {LocateFixed,MapPin,Minus,Plus,X} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type {Row} from './lib';
import {coordinate} from './storeMedia';
import {StorePhoto} from './StoreDetails';
import './RetailOverviewMap.css';
export default function RetailOverviewMap({stores}:{stores:Row[]}){
 const box=useRef<HTMLDivElement>(null),map=useRef<L.Map|null>(null),bounds=useRef<L.LatLngBounds|null>(null);
 const [selected,setSelected]=useState<string|null>(null),[interactive,setInteractive]=useState(true),[failed,setFailed]=useState(false);
 const chosen=stores.find(s=>s.id===selected);
 useEffect(()=>{
  if(!box.current)return;
  const m=L.map(box.current,{scrollWheelZoom:false,dragging:false,touchZoom:false,doubleClickZoom:false,boxZoom:false,keyboard:false,zoomControl:false}).setView([-2.5,118],4);map.current=m;
  L.tileLayer(import.meta.env.VITE_MAP_TILE_URL||'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).on('tileerror',()=>setFailed(true)).addTo(m);
  const points:L.LatLngTuple[]=[];
  const shop='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 10h18l-2-6H5l-2 6Z M5 10v10h14V10 M9 20v-6h6v6 M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/></svg>';
  for(const store of stores){const p=coordinate(store.latitude,store.longitude);if(!p)continue;const pos:L.LatLngTuple=[p.lat,p.lng];points.push(pos);const label=document.createElement('span');label.textContent=store.name;const icon=L.divIcon({className:'retail-marker'+(store.active?'':' inactive'),html:'<span>'+shop+'</span>',iconSize:[36,44],iconAnchor:[18,40]});L.marker(pos,{icon,title:store.name,alt:'Toko '+store.name,riseOnHover:true}).addTo(m).bindTooltip(label,{direction:'top',offset:[0,-34]}).on('click',()=>setSelected(store.id))}
  bounds.current=points.length?L.latLngBounds(points):null;if(bounds.current)m.fitBounds(bounds.current,{padding:[32,40],maxZoom:16,animate:false});
  const resize=new ResizeObserver(()=>m.invalidateSize());resize.observe(box.current);return()=>{resize.disconnect();m.remove();map.current=null};
 },[stores]);
 useEffect(()=>{const m=map.current;if(!m)return;[m.dragging,m.touchZoom,m.doubleClickZoom,m.boxZoom,m.keyboard].forEach(h=>interactive?h.enable():h.disable());},[interactive,stores]);
 useEffect(()=>{const p=chosen&&coordinate(chosen.latitude,chosen.longitude);if(p&&window.matchMedia('(min-width:761px)').matches)map.current?.panInside([p.lat,p.lng],{paddingTopLeft:[320,50],paddingBottomRight:[32,32],animate:false})},[selected,stores]);
 const valid=stores.filter(s=>coordinate(s.latitude,s.longitude)).length;
 return <section className="retail-map-panel"><div className="retail-map-heading"><div><h2><MapPin size={17}/>Sebaran toko</h2><small>{valid} toko di peta</small></div><span className="retail-map-mode">{interactive?'Peta dapat digeser':'Peta terkunci'}</span></div><div className="retail-map-toolbar"><div className="retail-map-controls"><button type="button" aria-pressed={interactive} onClick={()=>setInteractive(v=>!v)}>{interactive?'Kunci peta':'Jelajahi peta'}</button><button type="button" disabled={!valid} onClick={()=>{setSelected(null);if(bounds.current)map.current?.fitBounds(bounds.current,{padding:[32,40],maxZoom:16,animate:false})}}><LocateFixed size={15}/>Semua toko</button></div><div className="retail-map-zoom" role="group" aria-label="Zoom peta"><button type="button" aria-label="Perkecil peta" onClick={()=>map.current?.zoomOut(1,{animate:false})}><Minus size={16}/></button><button type="button" aria-label="Perbesar peta" onClick={()=>map.current?.zoomIn(1,{animate:false})}><Plus size={16}/></button></div></div><div className="retail-map-stage"><div ref={box} className={'retail-map-canvas'+(interactive?' interactive':'')} role="region" aria-label="Peta koordinat semua toko retail"/>{chosen?<div className="retail-map-selection"><StorePhoto key={chosen.id} path={chosen.photo_path} name={chosen.name} thumbnail/><div><strong>{chosen.name}</strong><p>{chosen.address||'Alamat belum diisi'}</p><small>{chosen.active?'Toko aktif':'Toko nonaktif'}</small></div><button className="icon-button" type="button" aria-label="Tutup detail titik" onClick={()=>setSelected(null)}><X size={17}/></button></div>:null}</div><div className="retail-map-legend"><span><i/>Aktif</span><span><i className="inactive"/>Nonaktif</span>{stores.length>valid&&<small>{stores.length-valid} toko tanpa koordinat</small>}</div>{failed&&<p className="retail-map-hint" role="status">Gambar peta belum termuat. Coba muat ulang halaman.</p>}{!chosen&&<p className="retail-map-hint">{valid?'Ketuk pin untuk melihat foto dan alamat toko.':'Belum ada toko dengan koordinat.'}</p>}</section>;
}
