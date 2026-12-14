import {expect,it,vi} from 'vitest';
import {makeHandler} from '../api/daily-directions.js';

const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const uid=id(900),routeId=id(901);
const env={VITE_SUPABASE_URL:'https://db.example',VITE_SUPABASE_PUBLISHABLE_KEY:'publishable',ORS_API_KEY:'secret-ors'};
const monday=()=>new Date('2026-12-13T17:01:00Z'); // Monday 00:01 WIB
function stop(n:number,longitude:number|null=105+n/1000,latitude:number|null=-6,active=true){
 return {store_id:id(n),position:n,stores:{active,longitude,latitude}};
}
function ors(coordinates:number[][]){
 return Response.json({features:[{properties:{way_points:coordinates.map((_,i)=>i)},geometry:{coordinates}}]});
}
function setup(stops=[stop(1),stop(2)]){
 const route={id:routeId,actor_id:uid,weekday:1,version:3,weekly_stops:stops};
 const profile={id:uid,role:'salesman',active:true,weekly_routes:[route]};
 const profiles=[profile];
 const body={routeId,version:3,storeIds:stops.filter(s=>s.stores.active).map(s=>s.store_id)};
 const req={method:'POST',headers:{authorization:'Bearer user-jwt'},body};
 const res={code:0,body:null as any,setHeader:vi.fn(),status(n:number){this.code=n;return this},json(v:any){this.body=v;return this}};
 const provider=vi.fn(async(_url:string,o:RequestInit)=>ors(JSON.parse(String(o.body)).coordinates));
 const request=vi.fn(async(input:string,options:RequestInit)=>{
  const url=new URL(input);
  if(url.host!=='db.example')return provider(String(input),options);
  if(url.pathname==='/auth/v1/user')return Response.json({id:uid});
  if(url.pathname==='/rest/v1/profiles')return Response.json(profiles);
  throw Error('unexpected request');
 });
 async function run(config:Record<string,string>=env,now=monday){
  await makeHandler(request,config,now)(req,res);
  return res;
 }
 return {req,body,res,profile,profiles,route,request,provider,run};
}

function ownerSetup(){
 const ctx=setup();
 const actorId=id(777);
 const stops=[1,2].map(n=>{
  const item=stop(n);
  return {...item,stores:{...item.stores,store_assignments:[{salesman_id:actorId}]}};
 });
 const actor={...ctx.profile,id:actorId};
 ctx.profiles.unshift(actor);
 ctx.profile.role='owner';
 ctx.profile.weekly_routes=[];
 Object.assign(ctx.route,{actor_id:actorId,weekday:7,weekly_stops:stops});
 Object.assign(ctx.body,{weekly:{actorId,weekday:7}});
 return {...ctx,actor,actorId,stops};
}

it('uses Sunday 7 for Jakarta from midnight until the next Monday',async()=>{
 for(const [timestamp,expected] of [['2026-12-12T16:59:59Z',409],['2026-12-12T17:00:00Z',200],
  ['2026-12-13T16:59:59Z',200],['2026-12-13T17:00:00Z',409]] as const){
  const {route,provider,run}=setup();
  route.weekday=7;
  expect((await run(env,()=>new Date(timestamp))).code).toBe(expected);
  expect(provider).toHaveBeenCalledTimes(expected===200?1:0);
 }
});

it('routes other weekdays only for saved routes, never draft stops or a mismatched order',async()=>{
 const {body,route,provider,run,request}=setup();
 route.weekday=7;
 Object.assign(body,{weekly:{actorId:uid,weekday:7}});
 expect((await run()).code).toBe(200);
 expect(new URL(request.mock.calls[1][0]).searchParams.get('weekly_routes.weekday')).toBe('eq.7');
 for(const change of [{version:4},{storeIds:[id(2),id(1)]},{storeIds:[id(1),id(3)]},{weekly:{actorId:uid,weekday:1}}]){
  const draft=setup();
  draft.route.weekday=7;
  Object.assign(draft.body,{weekly:{actorId:uid,weekday:7}},change);
  expect((await draft.run()).code).toBe(409);
  expect(draft.provider).not.toHaveBeenCalled();
 }
 expect(provider).toHaveBeenCalledTimes(1);
});

it('checks the caller and active target assignment under the owner JWT in one query',async()=>{
 const {actorId,run,request,provider}=ownerSetup();
 expect((await run()).code).toBe(200);
 expect(request).toHaveBeenCalledTimes(3); // auth, snapshot, directions
 const [url,options]=request.mock.calls[1];
 const query=new URL(url).searchParams;
 expect(new Headers(options.headers).get('authorization')).toBe('Bearer user-jwt');
 expect(query.get('id')).toBe('in.('+uid+','+actorId+')');
 expect(query.get('weekly_routes.weekday')).toBe('eq.7');
 expect(query.get('weekly_routes.weekly_stops.stores.store_assignments.salesman_id')).toBe('eq.'+actorId);
 expect(query.get('select')).toContain('store_assignments(salesman_id)');
 expect(provider).toHaveBeenCalledTimes(1);
});

it('denies cross-salesman access, disabled profiles, stale routes and unrelated assignments',async()=>{
 type Fixture=ReturnType<typeof ownerSetup>;
 const cases:[number,(ctx:Fixture)=>void][]=[
  [403,c=>{c.profile.role='salesman'}],
  [403,c=>{c.profile.active=false}],
  [403,c=>{c.actor.active=false}],
  [403,c=>{c.actor.role='owner'}],
  [403,c=>{c.profiles.pop()}],
  [403,c=>{c.profiles.shift()}],
  [409,c=>{c.route.actor_id=uid}],
  [409,c=>{c.stops[0].stores.store_assignments=[]}],
  [409,c=>{c.stops[0].stores.store_assignments=[{salesman_id:uid}]}],
  [409,c=>{c.stops[0].stores.active=false}],
 ];
 for(const [status,modify] of cases){
  const ctx=ownerSetup();
  modify(ctx);
  expect((await ctx.run()).code).toBe(status);
  expect(ctx.provider).not.toHaveBeenCalled();
 }
});

it('rejects malformed weekly parameters before calling Supabase',async()=>{
 for(const weekly of [null,false,{},[],{actorId:'bad',weekday:1},...[0,8,1.5,'1',null].map(weekday=>({actorId:uid,weekday}))]){
  const {body,request,run}=setup();
  Object.assign(body,{weekly});
  expect((await run()).code).toBe(400);
  expect(request).not.toHaveBeenCalled();
 }
});

it('uses the sales JWT for RLS and only passes ordered active database coordinates to ORS',async()=>{
 const {body,request,provider,run}=setup([stop(3),stop(2,107,-6,false),stop(1),stop(4)]);
 body.storeIds=[id(1),id(3),id(4)];
 Object.assign(body,{coordinates:[[0,0],[1,1]]});
 provider.mockResolvedValueOnce(Response.json({features:[{
  properties:{way_points:[0,2,3]},geometry:{coordinates:[[105.001,-6],[105.002,-6.5],[105.003,-6],[105.004,-6]]}
 }]}));
 const result=await run({...env,ROUTE_OSRM_URL:'https://ignored.example'});
 expect(result.code).toBe(200);
 expect(result.body).toEqual({provider:'ors',legs:[[[-6,105.001],[-6.5,105.002],[-6,105.003]],[[-6,105.003],[-6,105.004]]]});
 expect(result.setHeader).toHaveBeenCalledWith('Cache-Control','private, no-store');
 for(const [,options] of request.mock.calls.slice(0,2)){
  const headers=new Headers(options.headers);
  expect(headers.get('authorization')).toBe('Bearer user-jwt');
  expect(headers.get('apikey')).toBe('publishable');
 }
 const query=new URL(request.mock.calls[1][0]).searchParams;
 expect(query.get('id')).toBe('eq.'+uid);
 expect(query.get('weekly_routes.id')).toBe('eq.'+routeId);
 expect(query.get('weekly_routes.weekday')).toBe('eq.1');
 const [url,init]=provider.mock.calls[0];
 expect(url).toBe('https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson');
 expect(init.signal).toBeInstanceOf(AbortSignal);
 expect(init.headers).toEqual({Authorization:'secret-ors','Content-Type':'application/json'});
 expect(JSON.parse(String(init.body))).toEqual({coordinates:[[105.001,-6],[105.003,-6],[105.004,-6]],instructions:false});
});

it('rejects missing or expired tokens, owners and disabled profiles before sending coordinates',async()=>{
 const anonymous=setup();anonymous.req.headers.authorization='';
 expect((await anonymous.run()).code).toBe(401);
 expect(anonymous.request).not.toHaveBeenCalled();
 const expired=setup();
 expired.request.mockResolvedValueOnce(Response.json({message:'Expired token'},{status:401}));
 expect((await expired.run()).body.code).toBe('unauth');
 expect(expired.provider).not.toHaveBeenCalled();
 for(const update of [{active:false},{role:'owner'}]){
  const {profile,provider,run}=setup();Object.assign(profile,update);
  expect((await run()).code).toBe(403);expect(provider).not.toHaveBeenCalled();
 }
});

it('rejects another salesman, a different day or version, removed stores and reordered stops',async()=>{
 for(const change of [{actor_id:id(123)},{weekday:2},{version:2},{weekly_stops:[stop(1)]},{weekly_stops:[stop(1),stop(2,106,-6,false)]}]){
  const {route,provider,run}=setup();Object.assign(route,change);
  expect((await run()).body.code).toBe('stale');
  expect(provider).not.toHaveBeenCalled();
 }
 const reordered=setup();reordered.body.storeIds.reverse();
 expect((await reordered.run()).code).toBe(409);
 const sunday=setup();
 expect((await sunday.run(env,()=>new Date('2026-12-13T16:59:00Z'))).code).toBe(409);
 expect(sunday.provider).not.toHaveBeenCalled();
});

it('rejects invalid or excessive payloads and never picks a public demo router by default',async()=>{
 const wrongMethod=setup();wrongMethod.req.method='GET';
 expect((await wrongMethod.run()).code).toBe(405);
 expect(wrongMethod.request).not.toHaveBeenCalled();
 for(const change of [{storeIds:[id(1),id(1)]},{storeIds:Array.from({length:201},(_,i)=>id(i))},{routeId:'invalid'},{version:-1}]){
  const {body,request,run}=setup();Object.assign(body,change);
  expect((await run()).code).toBe(400);expect(request).not.toHaveBeenCalled();
 }
 for(const ROUTE_OSRM_URL of ['', 'http://insecure.example']){
  const {run,provider}=setup();
  expect((await run({...env,ORS_API_KEY:'',ROUTE_OSRM_URL})).body.code).toBe('unconfigured');
  expect(provider).not.toHaveBeenCalled();
 }
});

it('splits at missing, invalid and duplicate points without renumbering later legs',async()=>{
 const {run,provider}=setup([stop(1),stop(2),stop(3,null,null),stop(4),stop(5,200),stop(6,0,0),stop(7,0,0),stop(8)]);
 const result=await run();
 expect(result.body.legs).toEqual([[[-6,105.001],[-6,105.002]],null,null,null,null,null,[[0,0],[-6,105.008]]]);
 expect(provider).toHaveBeenCalledTimes(2);
});

it('overlaps 50-point batches exactly once and preserves all legs',async()=>{
 const {run,provider}=setup(Array.from({length:51},(_,i)=>stop(i)));
 const result=await run();
 const batches=provider.mock.calls.map(([,opts])=>JSON.parse(String(opts.body)).coordinates);
 expect(batches.map(b=>b.length)).toEqual([50,2]);
 expect(batches[0][49]).toEqual(batches[1][0]);
 expect(result.body.legs).toHaveLength(50);
 expect(result.body.legs[49]).toEqual([[-6,105.049],[-6,105.05]]);
});

it('supports explicitly configured OSRM and strips duplicate step endpoints',async()=>{
 const {run,provider}=setup();
 const step=(a:number,b:number)=>({geometry:{coordinates:[[a,-6],[b,-6]]}});
 provider.mockResolvedValueOnce(Response.json({code:'Ok',routes:[{legs:[{steps:[step(105.001,105.0015),step(105.0015,105.002)]}]}]}));
 const result=await run({...env,ORS_API_KEY:'',ROUTE_OSRM_URL:'https://osrm.example/base/'});
 expect(result.body).toEqual({provider:'osrm',legs:[[[-6,105.001],[-6,105.0015],[-6,105.002]]]});
 const [url,opts]=provider.mock.calls[0];
 expect(url).toContain('https://osrm.example/base/route/v1/driving/105.001000,-6.000000;105.002000,-6.000000?');
 expect(opts.headers).toBeUndefined();
});

it('returns only a safe error on provider failures and malformed geometries',async()=>{
 for(const response of [new Response('secret-ors',{status:429}),ors([[105,-6],[99,120]]),ors([[0,0]]),new Response(' '.repeat(4*1024*1024+1))]){
  const {run,provider}=setup();
  provider.mockResolvedValueOnce(response);
  const result=await run();
  expect(result.code).toBe(503);
  expect(result.body.code).toBe('unavailable');
  expect(JSON.stringify(result.body)).not.toContain('secret-ors');
 }
});

it('avoids wasting provider quota on a heavily fragmented route',async()=>{
 const {run,provider}=setup(Array.from({length:27},(_,i)=>i%3===2?stop(i,null,null):stop(i)));
 expect((await run()).body.code).toBe('unavailable');
 expect(provider).not.toHaveBeenCalled();
});
