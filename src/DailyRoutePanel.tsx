import {useCallback,useEffect,useRef,useState} from 'react';
import {ChevronDown,ChevronUp,LocateFixed,MapPin,Route} from 'lucide-react';
import type {Data,Row} from './lib';
import type {dailyRoute} from './dailyRoute';
import {DailyStopCard} from './DailyStopCard';
import {coordinate} from './storeMedia';
import {StorePhoto} from './StoreDetails';
import {useDailyDirections,type RouteCache} from './useDailyDirections';
import './DailyRoutePanel.css';

import {RouteMap} from './RouteMap';
type Snapshot=ReturnType<typeof dailyRoute>;
type Entry=Snapshot['entries'][number];
type View={lat:number;lng:number;zoom:number};
export type DailyMemory={
 signature:string;viewRef:{current:View|null};selected:string|null;visitId?:string;skipId?:string;
 list:boolean;expanded:boolean;search:string;filter:string;page:number;
};
export type DailyActions={
 cache:RouteCache;memory:{current:DailyMemory|null};openStore:(id:string)=>void;onVisit:(store:Row)=>void;
 onSkip:(store:Row,date:string,undo:boolean)=>void;onReceipt:(id:string)=>void;onEditRoute:(weekday:number)=>void;
};
type Props=DailyActions&{data:Data;route:Snapshot;working:boolean};

export function DailyRoutePanel({data,route,working,memory,cache,openStore,onVisit,onSkip,onReceipt,onEditRoute}:Props){
 const {entries,completed,signature,nextId,missing,weekday,skipped,skips}=route;
 const available=entries.length>missing;
 const saved=memory.current?.signature===signature?memory.current:null;
 const [viewRef]=useState(()=>saved?.viewRef??{current:null});
 const [list,setList]=useState(saved?.list??!available);
 const [expanded,setExpanded]=useState(saved?.expanded??false);
 const [selected,setSelected]=useState(saved?.selected??nextId??entries[0]?.store.id??null);
 const [focusKey,setFocusKey]=useState(0);
 const [failed,setFailed]=useState(false);
 const [search,setSearch]=useState(saved?.search??'');
 const [filter,setFilter]=useState(saved?.filter??'all');
 const [page,setPage]=useState(saved?.page??0);
 const panel=useRef<HTMLElement>(null);
 const directions=useDailyDirections(route,cache,!list);
 const selectedEntry=entries.find(e=>e.store.id===selected);
 const visit=selected?route.visits.get(selected):undefined;
 const skip=selected?skips.get(selected):undefined;
 const previous=useRef(saved?{store:saved.selected,visit:saved.visitId,skip:saved.skipId}:{store:selected,visit:visit?.id,skip:skip?.id});
 useEffect(()=>{
  const before=previous.current;
  previous.current={store:selected,visit:visit?.id,skip:skip?.id};
  const processed=(visit&&before.visit!==visit.id)||(skip&&before.skip!==skip.id);
  if(before.store===selected&&processed&&nextId){
   setSelected(nextId);
   setExpanded(false);
   setFocusKey(n=>n+1);
  }
  memory.current={signature,viewRef,selected,visitId:visit?.id,skipId:skip?.id,list,expanded,search,filter,page};
 },[memory,signature,viewRef,selected,visit?.id,skip?.id,list,expanded,search,filter,page,nextId]);
 const mapFailed=useCallback(()=>{setFailed(true);setList(true);setExpanded(true)},[]);
 const selectPin=useCallback((id:string)=>{
  setSelected(id);setExpanded(true);
  requestAnimationFrame(()=>{
   const actions=panel.current?.querySelector('.day-card-actions');
   if(!actions)return;
   const bottom=document.querySelector('.sales-bottom-nav')?.getBoundingClientRect().top||window.innerHeight;
   const offset=actions.getBoundingClientRect().bottom-bottom+12;
   if(offset>0)window.scrollBy({top:offset});
  });
 },[]);
 function showOnMap(entry:Entry){
  const point=coordinate(entry.store.latitude,entry.store.longitude);
  setSelected(entry.store.id);
  setExpanded(true);
  if(point){
   if(list)viewRef.current={...point,zoom:16};
   setFocusKey(n=>n+1);
   setFailed(false);
   setList(false);
  }else{
   setSearch('');setFilter('all');setPage(Math.floor((entry.number-1)/10));setList(true);
  }
  panel.current?.scrollIntoView({block:'start'});
 }
 function showMissing(){
  setSearch('');setFilter('missing');setPage(0);setExpanded(false);setList(true);
 }
 const match=search.trim().toLocaleLowerCase('id-ID');
 const matching=entries.filter(({store})=>{
  if(filter==='missing'&&coordinate(store.latitude,store.longitude))return false;
  if(filter==='done'&&!completed.has(store.id))return false;
  if(filter==='skipped'&&!skipped.has(store.id))return false;
  if(filter==='pending'&&(completed.has(store.id)||skipped.has(store.id)))return false;
  return (store.name+' '+(store.address||'')).toLocaleLowerCase('id-ID').includes(match);
 });
 const pages=Math.max(1,Math.ceil(matching.length/10)),current=Math.min(page,pages-1);
 const visible=matching.slice(current*10,current*10+10);
 function changePage(value:number){setPage(value);panel.current?.scrollIntoView({block:'start'})}
 const card=selectedEntry&&<DailyStopCard compact={list} entry={selectedEntry} data={data} working={working}
  visit={visit} skip={skip} onSkip={()=>onSkip(selectedEntry.store,route.date,!!skip)} next={nextId===selected} openStore={openStore} onVisit={onVisit} onReceipt={onReceipt}/>;
 const next=entries.find(e=>e.store.id===nextId);
 const filters=[['all','Semua'],['pending','Belum'],['done','Selesai']];
 if(skipped.size||filter==='skipped')filters.push(['skipped','Dilewati']);
 if(missing&&available)filters.push(['missing','Tanpa pin']);
 return <section className="panel daily-stores" aria-label="Rute hari ini" ref={panel}>
  <div className="day-route-head">
   <div><h2>Rute hari ini</h2>{!!entries.length&&<p aria-live="polite">{skipped.size?`${completed.size}/${entries.length} dikunjungi · ${skipped.size} dilewati`:`${completed.size} dari ${entries.length} toko dikunjungi`}</p>}</div>
   {available&&<div className="day-route-switch" role="group" aria-label="Tampilan rute">
    <button aria-pressed={!list} onClick={()=>{setFailed(false);setList(false)}}>Peta</button>
    <button aria-pressed={list} onClick={()=>setList(true)}>Daftar</button>
   </div>}
  </div>
  {!entries.length?<p className="day-empty">Belum ada toko pada rute hari ini.</p>:<>
   <div className="day-progress" aria-hidden="true"><span style={{width:100*completed.size/entries.length+'%'}}/><span className="day-skipped-bar" style={{width:100*skipped.size/entries.length+'%'}}/></div>
   {!list?<><RouteMap entries={entries} completed={completed} skipped={skipped} selected={selected} nextId={nextId}
     onSelect={selectPin} legs={directions.legs} provider={directions.provider}
     focusKey={focusKey} onFail={mapFailed} viewRef={viewRef}/>
   {directions.dashed&&<div className="day-map-note" role="status">
    {directions.state==='loading'?'Memuat jalur jalan…':directions.state==='stale'?'Rute berubah. Muat ulang data.':'Garis putus-putus hanya menandai urutan toko.'}
    {directions.state==='unavailable'&&<button className="text-button" onClick={directions.retry}>Coba lagi</button>}
   </div>}
   {!!missing&&<button className="text-button day-missing" onClick={showMissing}>{missing} toko tanpa titik peta · Lihat daftar</button>}
   {card}
   </>:<>
    {failed&&<p className="day-empty" role="status">Peta gagal dimuat. Pilih toko di daftar atau ketuk Peta untuk mencoba lagi.</p>}
    {!available&&<p className="day-empty">Toko pada rute ini belum memiliki koordinat.</p>}
    <input type="search" aria-label="Cari toko" placeholder="Cari nama atau alamat toko" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/>
    <div className="daily-filters" role="group" aria-label="Filter toko">{filters.map(([id,label])=>
     <button key={id} aria-pressed={filter===id} onClick={()=>{setFilter(id);setPage(0)}}>{label}</button>)}</div>
    {visible.map(entry=>{
     const {store,number}=entry;
     const open=expanded&&selected===store.id;
     const hasPoint=!!coordinate(store.latitude,store.longitude);
     return <div key={store.id} className="day-route-item">
      <div className="daily-store-row">
       <button className="day-row-summary" aria-expanded={open} onClick={()=>{setSelected(store.id);setExpanded(!open)}}>
        <div className="daily-store-photo"><StorePhoto path={store.photo_path} name={store.name} thumbnail/><span>{number}</span></div>
        <div className="grow"><b>{store.name}</b><p>{store.address||'Alamat belum diisi'}</p>
         <small className={completed.has(store.id)?'day-stop-done':skipped.has(store.id)?'day-stop-skipped':''}>{completed.has(store.id)?'Sudah dikunjungi':skipped.has(store.id)?'Dilewati · '+skips.get(store.id)?.reason:store.id===nextId?'Berikutnya':'Belum dikunjungi'}{!hasPoint&&' · Tanpa pin'}</small>
        </div>
        {open?<ChevronUp size={16}/>:<ChevronDown size={16}/>}
       </button>
       {hasPoint&&<button className="day-pin-link" aria-label={'Tampilkan '+store.name+' di peta'} onClick={()=>showOnMap(entry)}><MapPin size={16}/></button>}
      </div>
      {open&&card}
     </div>;
    })}
    {!matching.length?<p className="day-empty">Tidak ada toko sesuai pencarian atau filter.</p>:
     <div className="daily-pagination"><small>{current*10+1}–{Math.min(current*10+10,matching.length)} dari {matching.length} toko</small>
      {pages>1&&<div><button disabled={!current} onClick={()=>changePage(current-1)}>Sebelumnya</button><span>{current+1} / {pages}</span><button disabled={current+1>=pages} onClick={()=>changePage(current+1)}>Berikutnya</button></div>}
     </div>}
   </>}
  </>}
  <div className="day-route-tools">
   {!list&&!!skipped.size&&<button className="text-button day-stop-skipped" onClick={()=>{setSearch('');setFilter('skipped');setPage(0);setExpanded(false);setList(true);panel.current?.scrollIntoView({block:'start'})}}>Dilewati ({skipped.size})</button>}
   <button className="text-button" onClick={()=>onEditRoute(weekday)}><Route size={15}/>Atur rute</button>
   {!list&&next&&selected!==nextId&&<button className="text-button" onClick={()=>showOnMap(next)}><LocateFixed size={15}/>Toko berikutnya</button>}
  </div>
 </section>;
}
