import {expect,it} from 'vitest';
import {dailyRoute} from '../src/dailyRoute';
import type {Data} from '../src/lib';

const monday='2026-12-07';
function schedule(count:number):Data{
 const stores=Array.from({length:count},(_,i)=>({id:'s'+i,active:true,latitude:-7,longitude:110+i/100}));
 return {
  stores,visits:[],
  weekly_routes:[{id:'r',actor_id:'a',weekday:1,version:1}],
  store_assignments:stores.map(({id})=>({id:'a'+id,salesman_id:'a',store_id:id})),
  weekly_stops:stores.map(({id},position)=>({id:'r'+id,route_id:'r',store_id:id,position})).reverse()
 };
}

it.each([0,1,10,40,51])('numbers all %i stops in manual order without mutating the source',count=>{
 const data=schedule(count);
 const before=structuredClone(data);
 const result=dailyRoute(data,'a',monday);
 expect(result.entries).toEqual(data.stores.map((store,i)=>({store,number:i+1})));
 expect(result.nextId).toBe(count?'s0':null);
 expect(result.missing).toBe(0);
 expect(data).toEqual(before);
});

it('uses Sunday as day 7 and keeps unscheduled days empty',()=>{
 const data=schedule(2);
 expect(dailyRoute(data,'a','2026-12-13')).toMatchObject({weekday:7,route:undefined,entries:[],nextId:null});
 data.weekly_routes[0].weekday=7;
 const sunday=dailyRoute(data,'a','2026-12-13');
 expect(sunday.entries.map(e=>e.store.id)).toEqual(['s0','s1']);
 expect(sunday.weekday).toBe(7);
 expect(dailyRoute(data,'a','2026-12-08')).toMatchObject({weekday:2,route:undefined,entries:[],nextId:null});
});

it('excludes inactive, missing, reassigned and other-route stores before numbering',()=>{
 const data=schedule(5);
 data.weekly_routes.unshift({id:'other',actor_id:'b',weekday:1});
 data.weekly_stops[0].route_id='other';
 data.stores[0].active=false;
 data.store_assignments[1].salesman_id='b';
 data.stores.splice(2,1);
 const result=dailyRoute(data,'a',monday);
 expect(result.entries).toEqual([{store:data.stores[2],number:1}]);
 expect(result.nextId).toBe('s3');
});

it('keeps stores without usable coordinates in the list and preserves their numbers',()=>{
 const data=schedule(4);
 data.stores[0].latitude='';
 data.stores[1].longitude=null;
 data.stores[2].latitude=91;
 const result=dailyRoute(data,'a',monday);
 expect(result.missing).toBe(3);
 expect(result.nextId).toBe('s0');
 expect(result.entries[3]).toEqual({store:data.stores[3],number:4});
});

it('tracks out-of-order visits for this salesman and Jakarta day without changing the map signature',()=>{
 const data=schedule(2);
 const original=dailyRoute(data,'a',monday);
 const visit={id:'v',actor_id:'a',store_id:'s1',created_at:'2026-12-06T17:00:00Z'};
 data.visits.push(visit,{...visit,id:'v2',store_id:'s0',actor_id:'b'},
  {...visit,id:'v3',store_id:'s0',created_at:'2026-12-06T16:59:59Z'});
 data.weekly_stops.reverse();
 data.stores[0].longitude='110.0';
 const refreshed=dailyRoute(structuredClone(data),'a',monday);
 expect(refreshed.signature).toBe(original.signature);
 expect(refreshed.completed).toEqual(new Set(['s1']));
 expect(refreshed.nextId).toBe('s0');
 data.visits.push({...visit,id:'v4',store_id:'s0'});
 expect(dailyRoute(data,'a',monday).nextId).toBeNull();
});

it('updates the signature for changes to the day, salesman, route, order or coordinates',()=>{
 const data=schedule(2);
 const original=dailyRoute(data,'a',monday).signature;
 expect(dailyRoute(data,'a','2026-12-14').signature).not.toBe(original);
 data.weekly_routes[0].actor_id='b';
 data.store_assignments.forEach(a=>a.salesman_id='b');
 expect(dailyRoute(data,'b',monday).signature).not.toBe(original);
 data.weekly_routes[0].actor_id='a';
 data.store_assignments.forEach(a=>a.salesman_id='a');
 data.weekly_routes[0].version++;
 const version=dailyRoute(data,'a',monday).signature;
 expect(version).not.toBe(original);
 data.weekly_routes[0].id='r2';
 data.weekly_stops.forEach(s=>s.route_id='r2');
 const replaced=dailyRoute(data,'a',monday).signature;
 expect(replaced).not.toBe(version);
 data.weekly_stops.forEach((s,i)=>s.position=i);
 const reordered=dailyRoute(data,'a',monday);
 expect(reordered.nextId).toBe('s1');
 expect(reordered.signature).not.toBe(replaced);
 data.stores[1].longitude=111;
 expect(dailyRoute(data,'a',monday).signature).not.toBe(reordered.signature);
});

it('links the latest personal receipt on the business date, even with unordered repeat visits',()=>{
 const data=schedule(2);
 const visit={id:'regular',actor_id:'a',store_id:'s0',created_at:'2026-12-07T01:00:00Z'};
 data.visits=[
  {...visit,id:'additional',created_at:'2026-12-07T03:00:00Z'},
  {...visit,id:'other',actor_id:'b',created_at:'2026-12-07T04:00:00Z'},
  {...visit,id:'tomorrow',created_at:'2026-12-07T17:00:00Z'},
  visit,
 ];
 const result=dailyRoute(data,'a',monday);
 expect(result.visits.get('s0')?.id).toBe('additional');
 expect(result.completed.size).toBe(1);
 expect(result.nextId).toBe('s1');
});

it('skips only the salesperson’s stores for this day and never counts a skip as a sale',()=>{
 const data=schedule(3);
 const initial=dailyRoute(data,'a',monday);
 const skipped={id:'sk',business_date:monday,actor_id:'a',store_id:'s0',reason:'Toko tutup'};
 data.route_skips=[skipped,{...skipped,id:'other',store_id:'s1',actor_id:'b'},
   {...skipped,id:'old',store_id:'s2',business_date:'2026-11-30'},
   {...skipped,id:'revoked',store_id:'s9'}];
 const result=dailyRoute(data,'a',monday);
 expect(result.signature).toBe(initial.signature);
 expect(result.nextId).toBe('s1');
 expect(result.skipped).toEqual(new Set(['s0']));
 expect(result.skips.get('s0')?.reason).toBe('Toko tutup');
 expect(result.completed.size).toBe(0);
 expect(result.entries.map(e=>e.number)).toEqual([1,2,3]);
 expect(dailyRoute(data,'a','2026-12-14').nextId).toBe('s0');
 data.route_skips=[];
 expect(dailyRoute(data,'a',monday).nextId).toBe('s0');
});

it('a later visit supersedes a skip without double-counting or blocking the end of the day',()=>{
 const data=schedule(2);
 data.route_skips=data.stores.map(s=>({id:s.id,business_date:monday,actor_id:'a',store_id:s.id,reason:'Toko tutup'}));
 expect(dailyRoute(data,'a',monday).nextId).toBeNull();
 data.visits=[{id:'v1',store_id:'s1',actor_id:'a',created_at:'2026-12-07T07:22:00Z'}];
 const result=dailyRoute(data,'a',monday);
 expect(result.skipped).toEqual(new Set(['s0']));
 expect(result.completed).toEqual(new Set(['s1']));
 expect(result.nextId).toBeNull();
});
