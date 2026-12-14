import {useCallback,useEffect,useRef,useState} from 'react';
import {ChevronRight} from 'lucide-react';
import type {Row} from './lib';
import {coordinate} from './storeMedia';
import {RouteMap} from './RouteMap';
import {useDailyDirections,type RouteCache} from './useDailyDirections';

type Props={
 actor:string;day:number;entries:{store:Row;number:number}[];route?:Row;cache:RouteCache;
 saved:boolean;selected:string|null;focusKey:number;onSelect:(id:string)=>void;openStore:(id:string)=>void;
};

export function WeeklyMap({actor,day,entries,route,cache,saved,selected,focusKey,onSelect,openStore}:Props){
 const viewRef=useRef<{lat:number;lng:number;zoom:number}|null>(null);
 const [failed,setFailed]=useState(false);
 const [ready,setReady]=useState(false);
 // Let the weekday controls and editor paint first. Skip Leaflet and tiles for
 // intermediate days when moving quickly between schedules.
 useEffect(()=>{
  const timer=setTimeout(()=>setReady(true),140);
  return()=>clearTimeout(timer);
 },[]);
 const fail=useCallback(()=>setFailed(true),[]);
 const directions=useDailyDirections({route,entries},cache,ready&&saved&&!failed,{actorId:actor,weekday:day});
 const item=entries.find(({store})=>store.id===selected);
 const missing=entries.reduce((n,{store:s})=>n+(coordinate(s.latitude,s.longitude)?0:1),0);
 if(failed)return <div className="week-note" role="status">Peta gagal dimuat.<button className="text-button" onClick={()=>setFailed(false)}>Coba lagi</button></div>;
 return <div className="week-preview">
  {!ready?<div className="day-map-placeholder" role="status">Memuat peta…</div>:
   <RouteMap variant="weekly" entries={entries} selected={selected} onSelect={onSelect} legs={directions.legs}
    provider={directions.provider} focusKey={focusKey} onFail={fail} viewRef={viewRef}/>}
  {item&&<button className="week-selected" type="button" onClick={()=>openStore(item.store.id)} aria-label={'Detail '+item.store.name}>
   <b>{item.number}</b><span><strong>{item.store.name}</strong><small>{item.store.address||'Lihat detail toko'}</small></span><ChevronRight/>
  </button>}
  {(missing>0||directions.dashed)&&<div className="week-note" role="status">
   {directions.dashed&&<span>{!saved?'Pratinjau urutan · Belum disimpan':directions.state==='loading'?'Memuat jalur jalan…':
    directions.state==='stale'?'Rute berubah. Muat ulang data.':'Garis putus-putus menunjukkan urutan toko.'}</span>}
   {missing>0&&<span>{missing} toko tanpa pin</span>}
   {directions.state==='unavailable'&&<button className="text-button" onClick={directions.retry}>Coba lagi</button>}
  </div>}
 </div>;
}
