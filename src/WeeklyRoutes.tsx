import {useBackHandler,useBackFallback} from './BackNavigation';
import {useEffect,useRef,useState} from 'react';
import {DndContext,PointerSensor,KeyboardSensor,useSensor,useSensors,closestCenter} from '@dnd-kit/core';
import {SortableContext,useSortable,verticalListSortingStrategy,arrayMove,sortableKeyboardCoordinates} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {GripVertical,ArrowUp,ArrowDown,X,Save} from 'lucide-react';
import type {Data} from './lib';import {days} from './operations';
import {routeDraft,syncRouteDraft,editRouteDraft,type RouteSnapshot} from './weeklyRouteDraft';
function Stop({id,name,index,total,busy,available,onMove,onRemove,onOpen}:{id:string;name:string;index:number;total:number;busy:boolean;available:boolean;onMove:(from:number,to:number)=>void;onRemove:()=>void;onOpen:()=>void}){
 const {attributes,listeners,setNodeRef,transform,transition,isDragging}=useSortable({id,disabled:busy});
 return <div ref={setNodeRef} style={{transform:CSS.Transform.toString(transform),transition,opacity:isDragging?.6:1}} className="weekly-stop"><button disabled={busy} className="drag-handle" {...attributes} {...listeners} aria-label={'Geser '+name}><GripVertical size={20}/></button><span className="stop-number">{index+1}</span><button type="button" disabled={busy||!available} className="grow route-store-link" onClick={onOpen}>{name}</button><button aria-label={'Naik '+name} disabled={busy||index===0} onClick={()=>onMove(index,index-1)}><ArrowUp size={16}/></button><button aria-label={'Turun '+name} disabled={busy||index===total-1} onClick={()=>onMove(index,index+1)}><ArrowDown size={16}/></button><button disabled={busy} aria-label={'Hapus '+name} onClick={onRemove}><X size={16}/></button></div>;
}
export function WeeklyRoutes({data,uid,owner,act,onStore,onGuardChange,initialDay=1}:{initialDay?:number;data:Data;uid:string;owner:boolean;act:(a:string,p:any,id?:string)=>Promise<any>;onStore:(id:string)=>void;onGuardChange?:(guard:{dirty:boolean;busy:boolean}|null)=>void}){
 const sales=data.profiles.filter(p=>p.role==='salesman'&&p.active),[actor,setActor]=useState(owner?sales[0]?.id||'':uid),[day,setDay]=useState(initialDay),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const saving=useRef(false),requests=useRef(new Map<string,string>());
 const route=data.weekly_routes?.find(r=>r.actor_id===actor&&r.weekday===day);
 const allowed=new Set(data.store_assignments.filter(a=>a.salesman_id===actor).map(a=>a.store_id)),stores=data.stores.filter(s=>s.active&&allowed.has(s.id));
 const snapshot:RouteSnapshot={key:actor+':'+day,id:route?.id||'',version:route?.version||0,stores:(data.weekly_stops||[]).filter(s=>s.route_id===route?.id).sort((a,b)=>a.position-b.position).map(s=>s.store_id),available:stores.map(s=>s.id).sort()};
 const signature=JSON.stringify(snapshot),[draft,setDraft]=useState(()=>routeDraft(snapshot)),{chosen,dirty,conflict}=draft;
 const back=useBackFallback();useBackHandler(()=>{if(window.confirm('Perubahan rute belum disimpan. Kembali tanpa menyimpan?'))back()},dirty,20,busy);useBackHandler(()=>{},busy,1000,true);
 useEffect(()=>{if(owner&&!actor&&sales.length)setActor(sales[0].id)},[owner,actor,sales.length]);
 useEffect(()=>{if(!busy)setDraft(previous=>syncRouteDraft(previous,snapshot))},[signature,busy]);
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
  if(chosen.some(id=>!stores.some(s=>s.id===id))){setError('Hapus toko nonaktif atau yang tidak lagi ditugaskan sebelum menyimpan.');return}
  const payload={actor_id:actor,weekday:day,version:draft.base.version,stores:chosen},key=JSON.stringify(payload);
  if(!requests.current.has(key))requests.current.set(key,crypto.randomUUID());
  saving.current=true;setBusy(true);setError('');
  try{await act('weekly_save',payload,requests.current.get(key)!);requests.current.delete(key);setDraft(previous=>({...previous,dirty:false,conflict:false}))}
  catch(e){setError(e instanceof Error?e.message:(e as {message?:string})?.message||'Rute belum tersimpan. Coba lagi.')}
  finally{saving.current=false;setBusy(false)}
 };
 return <>
  <div className="page-title"><div><h1>Rute Senin–Sabtu</h1><p>Geser urutan toko, lalu simpan.</p></div></div>
  {owner&&<label className="field"><span>Lihat rute salesman</span><select disabled={busy} value={actor} onChange={e=>switchTo(()=>setActor(e.target.value))}><option value="">Pilih salesman</option>{sales.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
  <div className="day-tabs">{days.map((d,i)=><button disabled={busy} className={day===i+1?'primary':''} key={d} onClick={()=>{if(day!==i+1)switchTo(()=>setDay(i+1))}}>{d}</button>)}</div>
  <section className="panel"><div className="section-title"><h2>{days[day-1]} · {data.profiles.find(p=>p.id===actor)?.name||'Pilih salesman'}</h2><span className="badge">{chosen.length} toko</span></div>
   {conflict&&<div className="info" role="status">Rute atau penugasan berubah. Urutan yang sedang Anda edit tetap ada.<button type="button" disabled={busy} onClick={reload}>Muat rute terbaru</button></div>}
   <select aria-label="Tambahkan toko ke rute" value="" disabled={!actor||busy||conflict} onChange={e=>e.target.value&&change([...chosen,e.target.value])}><option value="">Tambahkan toko…</option>{stores.filter(s=>!chosen.includes(s.id)).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
   <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({active,over})=>{if(over&&active.id!==over.id&&!busy&&!conflict)change(arrayMove(chosen,chosen.indexOf(String(active.id)),chosen.indexOf(String(over.id))))}}><SortableContext items={chosen} strategy={verticalListSortingStrategy}>{chosen.map((id,i)=>{const store=stores.find(s=>s.id===id);return <Stop key={id} id={id} name={store?.name||'Toko tidak tersedia — hapus dari rute'} index={i} total={chosen.length} busy={busy||conflict} available={!!store} onMove={(a,b)=>change(arrayMove(chosen,a,b))} onOpen={()=>switchTo(()=>onStore(id))} onRemove={()=>change(chosen.filter(s=>s!==id))}/>})}</SortableContext></DndContext>
   {!chosen.length&&<p className="empty">Belum ada toko untuk {days[day-1]}.</p>}{error&&<p role="alert" className="error">{error}</p>}
   <button disabled={!actor||busy||!dirty||conflict} className="primary" onClick={()=>void save()}><Save size={16}/>{busy?'Menyimpan…':'Simpan urutan '+days[day-1]}</button>
  </section>
 </>;
}
