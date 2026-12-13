import {useEffect,useState} from 'react';
import {db} from './lib';
import type {dailyRoute} from './dailyRoute';
import {coordinate} from './storeMedia';

type Route=ReturnType<typeof dailyRoute>;
type Directions={
 legs:([number,number][]|null)[];
 provider?:'ors'|'osrm';
 state:'none'|'loading'|'ready'|'unavailable'|'unconfigured'|'stale';
};
export type RouteCache={current:Directions|null};

function canDraw(route:Route){
 const points=route.entries.map(({store:s})=>coordinate(s.latitude,s.longitude));
 return points.some((p,i)=>{
  const prev=points[i-1];
  return p&&prev&&(prev.lat!==p.lat||prev.lng!==p.lng);
 });
}

// The parent is keyed by actor, date, route version and the ordered store coordinates.
// A transaction or a page of search results must not trigger a new directions request.
export function useDailyDirections(route:Route,cache:RouteCache,enabled:boolean){
 const [request]=useState(()=>canDraw(route)?JSON.stringify({
  routeId:route.route?.id,version:route.route?.version,storeIds:route.entries.map(e=>e.store.id)
 }):null);
 const [result,setResult]=useState<Directions>(()=>cache.current??{legs:[],state:request?'loading':'none'});
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!request||cache.current||!enabled)return;
  let live=true;
  const controller=new AbortController();
  const finish=(value:Directions)=>{
   if(!live)return;
   if(value.state==='ready'||value.state==='unconfigured')cache.current=value;
   setResult(value);
  };
  const timer=setTimeout(()=>{
   controller.abort();
   finish({legs:[],state:'unavailable'});
  },12000);
  async function getDirections(){
   try{
    const token=(await db?.auth.getSession())?.data.session?.access_token;
    if(!live||controller.signal.aborted)return;
    if(!token)throw Error();
    const response=await fetch('/api/daily-directions',{
     method:'POST',body:request,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
     signal:controller.signal,redirect:'error'
    });
    const body=await response.json();
    if(!response.ok){
     const state=body.code==='unconfigured'?'unconfigured':body.code==='stale'?'stale':'unavailable';
     finish({legs:[],state});
    }else if(Array.isArray(body.legs)&&body.legs.length===route.entries.length-1){
     finish({legs:body.legs,provider:body.provider,state:'ready'});
    }else throw Error();
   }catch{finish({legs:[],state:'unavailable'})}
   finally{clearTimeout(timer)}
  }
  void getDirections();
  return()=>{live=false;clearTimeout(timer);controller.abort()};
 },[request,route.entries.length,cache,attempt,enabled]);
 return {...result,retry:()=>{setResult({legs:[],state:'loading'});setAttempt(n=>n+1)}};
}
