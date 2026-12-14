import {useEffect,useMemo,useState} from 'react';
import {db,type Row} from './lib';
import {coordinate} from './storeMedia';

type Weekly={actorId:string;weekday:number};
type Route={entries:{store:Row}[];route?:Row};
type Directions={
 legs:([number,number][]|null)[];
 provider?:'ors'|'osrm';
 state:'none'|'loading'|'ready'|'unavailable'|'unconfigured'|'stale';
};
const empty:Directions={legs:[],state:'none'};
const loading:Directions={legs:[],state:'loading'};

// Only in this signed-in session. Reuse identical saved routes between the
// planner and today's map without retaining data in persistent storage.
export function createRouteCache(){
 const saved=new Map<string,{value:Directions;until:number}>();
 let unconfiguredUntil=0;
 return {
  get(key:string){
   const entry=saved.get(key);
   if(entry&&entry.until>Date.now())return entry.value;
   if(unconfiguredUntil>Date.now())return {...empty,state:'unconfigured' as const};
  },
  set(key:string,value:Directions){
   if(value.state==='unconfigured')unconfiguredUntil=Date.now()+5*60_000;
   if(value.state!=='ready')return;
   saved.delete(key);
   if(saved.size>=7)saved.delete(saved.keys().next().value!);
   saved.set(key,{value,until:Date.now()+30*60_000});
  },
  clear(){saved.clear();unconfiguredUntil=0}
 };
}
export type RouteCache=ReturnType<typeof createRouteCache>;

export function routeRequest({entries,route}:Route,weekly?:Weekly){
 const points=entries.map(({store:s})=>coordinate(s.latitude,s.longitude));
 const pairs=points.map((p,i)=>{
  const prev=points[i-1];
  return !!(p&&prev&&(prev.lat!==p.lat||prev.lng!==p.lng));
 });
 if(!route?.id||!pairs.some(Boolean))return {key:'',body:'',pairs};
 const saved={routeId:route.id,version:route.version,storeIds:entries.map(e=>e.store.id)};
 return {key:JSON.stringify([saved,points]),body:JSON.stringify({...saved,weekly}),pairs};
}

export function useDailyDirections({route,entries}:Route,cache:RouteCache,enabled:boolean,weekly?:Weekly){
 const {actorId,weekday}=weekly??{};
 const {key,body,pairs}=useMemo(()=>routeRequest({route,entries},actorId&&weekday?{actorId,weekday}:undefined),
  [route,entries,actorId,weekday]);
 const [out,setOut]=useState<{key:string;value:Directions}>();
 const [attempt,setAttempt]=useState(0);
 const active=enabled&&!!key;
 const result=!active?empty:cache.get(key)??(out?.key===key?out.value:loading);
 useEffect(()=>{
  if(!active||cache.get(key))return;
  let live=true;
  const controller=new AbortController();
  const finish=(value:Directions)=>{
   if(!live)return;
   cache.set(key,value);
   setOut({key,value});
  };
  async function getDirections(){
   setOut({key,value:loading});
   const timer=setTimeout(()=>{controller.abort();finish({...empty,state:'unavailable'})},12000);
   try{
    const token=(await db?.auth.getSession())?.data.session?.access_token;
    if(!live||controller.signal.aborted)return;
    if(!token)throw Error();
    const response=await fetch('/api/daily-directions',{
     method:'POST',body,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
     signal:controller.signal,redirect:'error'
    });
    const data=await response.json();
    if(!response.ok){
     const state=data.code==='unconfigured'?'unconfigured':data.code==='stale'?'stale':'unavailable';
     finish({...empty,state});
    }else if(Array.isArray(data.legs)&&data.legs.length===entries.length-1){
     finish({legs:data.legs,provider:data.provider,state:'ready'});
    }else throw Error();
   }catch{finish({...empty,state:'unavailable'})}
   finally{clearTimeout(timer)}
  }
  // Quickly tapping across weekdays or immediately editing should cost no API calls.
  const start=setTimeout(()=>void getDirections(),actorId?400:0);
  return()=>{live=false;clearTimeout(start);controller.abort()};
 },[active,actorId,key,body,entries.length,cache,attempt]);
 const dashed=pairs.some((pair,i)=>pair&&!result.legs[i-1]?.length);
 return {...result,dashed,retry:()=>{setOut({key,value:loading});setAttempt(n=>n+1)}};
}
