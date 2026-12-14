import {useBackHandler,useBackFallback} from './BackNavigation';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {DndContext,PointerSensor,KeyboardSensor,useSensor,useSensors,closestCenter} from '@dnd-kit/core';
import {SortableContext,useSortable,verticalListSortingStrategy,arrayMove,sortableKeyboardCoordinates} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {GripVertical,ArrowUp,ArrowDown,X,Save,Map as MapIcon,ChevronDown,ChevronUp} from 'lucide-react';
import type {Data} from './lib';import {days} from './operations';
import {routeDraft,syncRouteDraft,editRouteDraft,type RouteSnapshot} from './weeklyRouteDraft';
import {WeeklyMap} from './WeeklyMap';
import type {RouteCache} from './useDailyDirections';
import {coordinate} from './storeMedia';
import './WeeklyRoutes.css';

function Stop({id,name,index,total,busy,available,onMove,onRemove,onOpen,pinned,selected,onFocus}:{pinned:boolean;selected:boolean;onFocus:()=>void;id:string;name:string;index:number;total:number;busy:boolean;available:boolean;onMove:(from:number,to:number)=>void;onRemove:()=>void;onOpen:()=>void}){
 const {attributes,listeners,setNodeRef,transform,transition,isDragging}=useSortable({id,disabled:busy});
 return <div ref={setNodeRef} style={{transform:CSS.Transform.toString(transform),transition,opacity:isDragging?.6:1}} className={'weekly-stop'+(selected?' is-selected':'')}>
  <button disabled={busy} className="drag-handle" {...attributes} {...listeners} aria-label={'Geser '+name}><GripVertical size={20}/></button>
  <button className="week-focus" type="button" disabled={!pinned} aria-label={pinned?'Tampilkan '+name+' di peta':'Tanpa koordinat'} onClick={onFocus}><span>{index+1}</span></button>
  <button type="button" disabled={busy||!available} className="grow route-store-link" onClick={onOpen}>{name}{available&&!pinned&&<small>Tanpa pin</small>}</button>
  <button aria-label={'Naik '+name} disabled={busy||index===0} onClick={()=>onMove(index,index-1)}><ArrowUp size={16}/></button>
  <button aria-label={'Turun '+name} disabled={busy||index===total-1} onClick={()=>onMove(index,index+1)}><ArrowDown size={16}/></button>
  <button disabled={busy} aria-label={'Hapus '+name} onClick={onRemove}><X size={16}/></button>
 </div>;
}
export function WeeklyRoutes({cache,data,uid,owner,act,onStore,onGuardChange,initialDay=1,initialActor}:{cache:RouteCache;initialActor?:string;initialDay?:number;data:Data;uid:string;owner:boolean;act:(a:string,p:any,id?:string)=>Promise<any>;onStore:(id:string,day:number,actor:string)=>void;onGuardChange?:(guard:{dirty:boolean;busy:boolean}|null)=>void}){
 const sales=data.profiles.filter(p=>p.role==='salesman'&&p.active),[actor,setActor]=useState(owner?(sales.find(s=>s.id===initialActor)?.id||sales[0]?.id||''):uid),[day,setDay]=useState(initialDay),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const saving=useRef(false),requests=useRef(new Map<string,string>());
 const route=data.weekly_routes?.find(r=>r.actor_id===actor&&r.weekday===day);
 const stores=useMemo(()=>{
  const allowed=new Set(data.store_assignments.filter(a=>a.salesman_id===actor).map(a=>a.store_id));
  return data.stores.filter(s=>s.active&&allowed.has(s.id));
 },[data,actor]);
 const byId=useMemo(()=>new Map(stores.map(s=>[s.id,s])),[stores]);
 const snapshot:RouteSnapshot=useMemo(()=>({
  key:actor+':'+day,id:route?.id||'',version:route?.version||0,
  stores:route?(data.weekly_stops||[]).filter(s=>s.route_id===route.id).sort((a,b)=>a.position-b.position).map(s=>s.store_id):[],
  available:stores.map(s=>s.id).sort()
 }),[actor,day,route,data.weekly_stops,stores]);
 const [draft,setDraft]=useState(()=>routeDraft(snapshot));
 // Never display the previous salesman's pins during a change of salesman or weekday.
 const {chosen,dirty,conflict}=draft.base.key===snapshot.key?draft:routeDraft(snapshot);
 const [showMap,setShowMap]=useState(true);
 const [point,setPoint]=useState<{key:string;id:string}|null>(null);
 const [focusKey,setFocusKey]=useState(0);
 const mapArea=useRef<HTMLDivElement>(null);
 const selectPin=useCallback((id:string)=>setPoint({key:snapshot.key,id}),[snapshot.key]);
 const entries=useMemo(()=>chosen.map((id,i)=>({
  store:byId.get(id)??{id,name:'Toko tidak tersedia',active:false},number:i+1
 })),[chosen,byId]);
 const chosenIds=useMemo(()=>new Set(chosen),[chosen]);
 const selected=point?.key===snapshot.key&&chosenIds.has(point.id)&&byId.has(point.id)?point.id:null;
 const hasMap=entries.some(({store:s})=>coordinate(s.latitude,s.longitude));
 const available=chosen.every(id=>byId.has(id));
 const focusStore=(id:string)=>{
  selectPin(id);setShowMap(true);setFocusKey(k=>k+1);
  requestAnimationFrame(()=>mapArea.current?.scrollIntoView({block:'nearest'}));
 };
 const back=useBackFallback();useBackHandler(()=>{if(window.confirm('Perubahan rute belum disimpan. Kembali tanpa menyimpan?'))back()},dirty,20,busy);useBackHandler(()=>{},busy,1000,true);
 useEffect(()=>{if(owner&&actor&&!sales.some(s=>s.id===actor))setActor('')},[owner,actor,data.profiles]);
 useEffect(()=>{if(!busy)setDraft(previous=>syncRouteDraft(previous,snapshot))},[snapshot,busy]);
 const guardCallback=useRef(onGuardChange);guardCallback.current=onGuardChange;
 useEffect(()=>{guardCallback.current?.({dirty,busy})},[dirty,busy]);
 useEffect(()=>()=>guardCallback.current?.(null),[]);
 useEffect(()=>{if(!dirty&&!busy)return;const beforeUnload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''};window.addEventListener('beforeunload',beforeUnload);return()=>window.removeEventListener('beforeunload',beforeUnload)},[dirty,busy]);
 const change=(ids:string[])=>{if(!saving.current){setDraft(previous=>editRouteDraft(previous,ids));setError('')}};
 const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:8}}),useSensor(KeyboardSensor,{coordinateGetter:sortableKeyboardCoordinates}));
 const switchTo=(fn:()=>void)=>{if(saving.current)return;if(!dirty||window.confirm('Perubahan urutan belum disimpan. Tinggalkan perubahan?')){setError('');fn()}};
 const reload=()=>{if(saving.current)return;if(!dirty||window.confirm('Ganti perubahan Anda dengan rute terbaru?')){setDraft(routeDraft(snapshot));setError('')}};
 const save=async()=>{
  if(saving.current||!dirty||conflict)return;
  if(!available){setError('Hapus toko nonaktif atau yang tidak lagi ditugaskan sebelum menyimpan.');return}
  const payload={actor_id:actor,weekday:day,version:draft.base.version,stores:chosen},key=JSON.stringify(payload);
  if(!requests.current.has(key))requests.current.set(key,crypto.randomUUID());
  saving.current=true;setBusy(true);setError('');
  try{await act('weekly_save',payload,requests.current.get(key)!);requests.current.delete(key);setDraft(previous=>({...previous,dirty:false,conflict:false}))}
  catch(e){
   const cause=e as {code?:string;message?:string};
   setError(day===7&&(cause?.code==='23514'||cause?.message?.includes('weekly_routes_weekday_check'))?
    'Hari Minggu belum aktif di database. Minta owner menjalankan migrasi 013 di Supabase.':cause?.message||'Rute belum tersimpan. Coba lagi.');
  }
  finally{saving.current=false;setBusy(false)}
 };
 const openStore=(id:string)=>{if(!conflict&&byId.has(id))switchTo(()=>onStore(id,day,actor))};
 return <div className="weekly-planner">
  <div className="page-title"><h1>Rute mingguan</h1>
   {owner&&<select aria-label="Lihat rute salesman" disabled={busy} value={actor} onChange={e=>switchTo(()=>setActor(e.target.value))}>
    <option value="">Pilih salesman</option>{sales.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
   </select>}
  </div>
  <div className="day-tabs" role="group" aria-label="Pilih hari">
   {days.map((d,i)=><button disabled={busy} aria-label={d} aria-pressed={day===i+1} className={day===i+1?'primary':''}
    key={d} onClick={()=>{if(day!==i+1)switchTo(()=>setDay(i+1))}}>{d.slice(0,3)}<span>{d.slice(3)}</span></button>)}
  </div>
  <section className="panel">
   <div className="week-heading">
    <h2>{days[day-1]} <small>{chosen.length} toko</small></h2>
    {hasMap&&<button className="text-button" aria-expanded={showMap} onClick={()=>setShowMap(v=>!v)}>
     <MapIcon/>{showMap?'Tutup peta':'Lihat peta'}{showMap?<ChevronUp/>:<ChevronDown/>}
    </button>}
   </div>
   {conflict&&<div className="info" role="status">Rute atau penugasan berubah. Urutan yang sedang Anda edit tetap ada.<button type="button" disabled={busy} onClick={reload}>Muat rute terbaru</button></div>}
   <div className={showMap&&hasMap?'week-layout with-map':'week-layout'}>
    {showMap&&hasMap&&<div className="week-anchor" ref={mapArea}>
     <WeeklyMap key={snapshot.key} entries={entries} cache={cache} day={day} actor={actor} route={route}
      selected={selected} saved={!dirty&&!conflict&&available} onSelect={selectPin} focusKey={focusKey} openStore={openStore}/>
    </div>}
    <div className="week-editor">
     <select aria-label="Tambahkan toko ke rute" value="" disabled={!actor||busy||conflict}
      onChange={e=>{const id=e.target.value;if(id){change([...chosen,id]);selectPin(id)}}}>
      <option value="">Tambahkan toko…</option>{stores.filter(s=>!chosenIds.has(s.id)).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
     </select>
     <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({active,over})=>{
      if(over&&active.id!==over.id&&!busy&&!conflict)change(arrayMove(chosen,chosen.indexOf(String(active.id)),chosen.indexOf(String(over.id))));
     }}>
      <SortableContext items={chosen} strategy={verticalListSortingStrategy}>
       {entries.map(({store:s},i)=><Stop key={s.id} id={s.id} name={s.name} index={i} total={chosen.length}
        busy={busy||conflict} available={!!s.active} selected={selected===s.id} pinned={!!coordinate(s.latitude,s.longitude)}
        onMove={(a,b)=>change(arrayMove(chosen,a,b))} onFocus={()=>focusStore(s.id)} onOpen={()=>openStore(s.id)}
        onRemove={()=>change(chosen.filter(id=>id!==s.id))}/>)}
      </SortableContext>
     </DndContext>
     {!chosen.length&&<p className="week-hint">{actor?'Tambahkan toko untuk menyusun rute '+days[day-1]+'.':'Pilih salesman untuk melihat rutenya.'}</p>}
     {chosen.length>0&&!hasMap&&<p className="week-hint">Belum ada koordinat toko untuk ditampilkan di peta.</p>}
     {(dirty||busy||error)&&<div className="week-save">
      {error&&<p role="alert" className="error">{error}</p>}
      <button disabled={!actor||busy||!dirty||conflict} className="primary" onClick={()=>void save()}><Save/>{busy?'Menyimpan…':'Simpan urutan '+days[day-1]}</button>
     </div>}
    </div>
   </div>
  </section>
 </div>;
}
