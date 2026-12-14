import {createClient} from '@supabase/supabase-js';

const MAX_STOPS=200, MAX_WAYPOINTS=50, MAX_REQUESTS=8;
const uuid=value=>typeof value==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);
const valid=([lng,lat])=>Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lng)&&Math.abs(lng)<=180;
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];

function jakartaWeekday(now){
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta'}).format(now);
 return new Date(date+'T12:00:00Z').getUTCDay()||7;
}

function routingConfig(env){
 const key=env.ORS_API_KEY?.trim();
 if(key)return {provider:'ors',key};
 if(!env.ROUTE_OSRM_URL)return null;
 try{
  const url=new URL(env.ROUTE_OSRM_URL);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return null;
  return {provider:'osrm',base:url.href.replace(/\/+$/,'')};
 }catch{return null}
}

// A gap affects both adjoining legs. Retain the original stop indices and overlap
// each batch's last point with the next batch's first point.
function* batches(points){
 let i=0;
 while(i<points.length-1){
  const start=i;
  while(i+1<points.length&&i-start+1<MAX_WAYPOINTS&&points[i]&&points[i+1]&&!same(points[i],points[i+1]))i++;
  if(i>start)yield {start,coordinates:points.slice(start,i+1)};
  else i++;
 }
}

async function routeJson(response){
 if(!response.ok||!response.body)throw Error();
 // Cap the decompressed response even if the provider uses chunked transfer.
 const decoder=new TextDecoder();
 let size=0,text='';
 for await(const chunk of response.body){
  size+=chunk.byteLength;
  if(size>4*1024*1024)throw Error();
  text+=decoder.decode(chunk,{stream:true});
 }
 return JSON.parse(text+decoder.decode());
}

async function routeBatch(request,config,coordinates){
 if(config.provider==='ors'){
  const response=await request('https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson',{
   method:'POST',headers:{Authorization:config.key,'Content-Type':'application/json'},
   body:JSON.stringify({coordinates,instructions:false})
  });
  const feature=(await routeJson(response)).features[0];
  const line=feature.geometry.coordinates,indices=feature.properties.way_points;
  if(!Array.isArray(line)||!Array.isArray(indices)||indices.length!==coordinates.length||
     indices[0]!==0||indices.at(-1)!==line.length-1||
     indices.some((v,i)=>!Number.isInteger(v)||(i>0&&v<indices[i-1])))throw Error();
  return indices.slice(1).map((end,i)=>line.slice(indices[i],end+1));
 }

 const path=coordinates.map(pair=>pair.map(n=>n.toFixed(6)).join(',')).join(';');
 const response=await request(config.base+'/route/v1/driving/'+path+'?geometries=geojson&steps=true&overview=false');
 const data=await routeJson(response);
 if(data.code!=='Ok'||data.routes[0].legs.length!==coordinates.length-1)throw Error();
 return data.routes[0].legs.map(leg=>leg.steps.flatMap(step=>{
  const coordinates=step.geometry.coordinates;
  if(!Array.isArray(coordinates)||!coordinates.length)throw Error();
  return coordinates;
 }));
}

async function fetchLegs(request,config,stops){
 const points=stops.map(({stores:{longitude,latitude}})=>{
  const pair=[longitude,latitude];
  return valid(pair)?pair:null;
 });
 const legs=Array(points.length-1).fill(null);
 const jobs=[...batches(points)];
 if(jobs.length>MAX_REQUESTS)throw Error();
 let vertices=0;
 for(const {start,coordinates} of jobs){
  const lines=await routeBatch(request,config,coordinates);
  lines.forEach((line,i)=>{
   vertices+=line.length;
   if(!line.length||vertices>50000||!line.every(p=>Array.isArray(p)&&valid(p)))throw Error();
   // GeoJSON uses longitude first. Leaflet uses latitude first.
   const path=line.filter((p,j)=>!j||!same(p,line[j-1])).map(([lng,lat])=>[lat,lng]);
   if(path.length>1)legs[start+i]=path;
  });
 }
 return legs;
}

export function makeHandler(fetcher=fetch,env=process.env,now=()=>new Date()){
 return async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Vary','Authorization');
  const fail=(status,code,error)=>res.status(status).json({code,error});
  const unauth=()=>fail(401,'unauth','Silakan masuk kembali.');
  const stale=()=>fail(409,'stale','Rute berubah. Muat ulang data.');
  const unavailable=()=>fail(503,'unavailable','Jalur jalan belum tersedia.');
  if(req.method!=='POST'){
   res.setHeader('Allow','POST');
   return fail(405,'invalid','Gunakan POST.');
  }
  const token=req.headers?.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if(!token)return unauth();
  const {routeId,version,storeIds,weekly}=req.body||{};
  if(weekly!==undefined&&(!uuid(weekly?.actorId)||!Number.isInteger(weekly.weekday)||weekly.weekday<1||weekly.weekday>7))
   return fail(400,'invalid','Salesman atau hari rute tidak valid.');
  if(!uuid(routeId)||!Number.isSafeInteger(version)||version<0||!Array.isArray(storeIds)||
     storeIds.length<2||storeIds.length>MAX_STOPS||!storeIds.every(uuid)||new Set(storeIds).size!==storeIds.length)
   return fail(400,'invalid','Data rute tidak valid.');

  const config=routingConfig(env);
  const url=env.SUPABASE_URL||env.VITE_SUPABASE_URL;
  const key=env.SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if(!config||!url||!key)return fail(503,'unconfigured','Layanan rute belum diatur.');
  try{
   const signal=AbortSignal.timeout(8500);
   const request=(input,options)=>fetcher(input,{...options,signal,redirect:'error',cache:'no-store'});
   const db=createClient(url,key,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{headers:{Authorization:'Bearer '+token},fetch:request}
   });
   const {data:{user},error:authError}=await db.auth.getUser(token);
   if(authError)return [400,401,403].includes(authError.status)?unauth():unavailable();
   if(!user)return unauth();
   const actorId=weekly?.actorId??user.id;
   const other=actorId!==user.id;
   const weekday=weekly?.weekday??jakartaWeekday(now());

   // Use a single RLS-scoped snapshot. Owners see every store, so only when
   // viewing someone else's route do we need the target's assignments as well.
   const assignments=other?',store_assignments(salesman_id)':'';
   const query=db.from('profiles')
    .select(`id,role,active,weekly_routes(id,actor_id,weekday,version,weekly_stops(store_id,position,stores(active,latitude,longitude${assignments})))`)
    .eq('weekly_routes.id',routeId).eq('weekly_routes.weekday',weekday);
   if(other){
    query.in('id',[user.id,actorId]).eq('weekly_routes.weekly_stops.stores.store_assignments.salesman_id',actorId);
   }else query.eq('id',user.id);
   const {data:profiles,error}=await query;
   if(error)return error.code==='PGRST301'?unauth():unavailable();
   const caller=profiles.find(p=>p.id===user.id);
   const actor=profiles.find(p=>p.id===actorId);
   if(!caller?.active||(other&&caller.role!=='owner')||!actor?.active||actor.role!=='salesman')
    return fail(403,'forbidden','Akses rute tidak tersedia.');
   const route=actor.weekly_routes[0];
   if(!route||route.id!==routeId||route.actor_id!==actorId||route.weekday!==weekday||route.version!==version)return stale();
   const stops=route.weekly_stops.filter(s=>s.stores?.active&&
    (!other||s.stores.store_assignments?.some(a=>a.salesman_id===actorId))).sort((a,b)=>a.position-b.position);
   if(stops.length!==storeIds.length||stops.some((s,i)=>s.store_id!==storeIds[i]))return stale();
   const legs=await fetchLegs(request,config,stops);
   return res.status(200).json({legs,provider:config.provider});
  }catch{return unavailable()}
 };
}

export default makeHandler();
