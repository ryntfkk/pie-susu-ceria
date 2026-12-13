import type {Data,Row} from './lib';
import {latestDailyVisits} from './dailyVisits';
import {coordinate} from './storeMedia';

// date is the business date in Jakarta. The map and list share the same stop numbers.
export function dailyRoute(data:Data,uid:string,date:string){
 const weekday=new Date(date+'T12:00:00Z').getUTCDay();
 const route=weekday===0?undefined:data.weekly_routes?.find(r=>r.actor_id===uid&&r.weekday===weekday);
 const assigned=new Set(data.store_assignments.filter(a=>a.salesman_id===uid).map(a=>a.store_id));
 const stores=new Map(data.stores.filter(s=>s.active&&assigned.has(s.id)).map(s=>[s.id,s]));
 const stops=route?(data.weekly_stops||[]).filter(s=>s.route_id===route.id).sort((a,b)=>a.position-b.position):[];
 const entries:{store:Row;number:number}[]=[];
 for(const stop of stops){
  const store=stores.get(stop.store_id);
  if(store)entries.push({store,number:entries.length+1});
 }
 const ids=entries.map(({store})=>store.id);
 const visits=latestDailyVisits(data.visits,uid,date,ids);
 const completed=new Set(visits.keys());
 const nextId=ids.find(id=>!completed.has(id))??null;

 // Refreshing visits or changing a filter must not reset the map viewport.
 const points=entries.map(({store})=>[store.id,coordinate(store.latitude,store.longitude)] as const);
 const missing=points.filter(([,point])=>!point).length;
 const signature=JSON.stringify([uid,date,route?.id,route?.version,points]);
 return {weekday,route,entries,visits,completed,nextId,signature,missing};
}
