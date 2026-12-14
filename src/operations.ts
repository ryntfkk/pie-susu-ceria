import type {Data} from './lib';
export const days=['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu','Minggu'];
export const businessDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta'}).format(new Date());
export const businessWeekday=(date=businessDate())=>new Date(date+'T12:00:00Z').getUTCDay()||7;
export function requirements(data:Data,actor:string,weekday:number){
 const route=data.weekly_routes?.find(r=>r.actor_id===actor&&r.weekday===weekday);
 const assigned=new Set(data.store_assignments.filter(a=>a.salesman_id===actor).map(a=>a.store_id));
 const storeIds=[...new Set((data.weekly_stops||[]).filter(s=>s.route_id===route?.id&&assigned.has(s.store_id)&&data.stores.some(t=>t.id===s.store_id&&t.active)).map(s=>s.store_id))];
 const date=businessDate();
 return data.products.filter(p=>p.active!==false).map(p=>{
  const lots=data.stock.filter(s=>{const b=data.batches.find(b=>b.id===s.batch_id);return b?.product_id===p.id});
  let target=0,remaining=0,refill=0,missing=0;
  for(const id of storeIds){const t=data.store_targets?.find(t=>t.store_id===id&&t.product_id===p.id);if(!t){missing++;continue}const qty=lots.filter(s=>s.location==='store:'+id).reduce((n,s)=>n+s.qty,0);target+=t.qty;remaining+=qty;refill+=Math.max(0,t.qty-qty)}
  const carried=lots.filter(s=>s.location==='user:'+actor).reduce((n,s)=>n+s.qty,0),transit=lots.filter(s=>s.location==='transit:'+actor).reduce((n,s)=>n+s.qty,0);
  return {product_id:p.id,name:p.name,stores:storeIds.length,target,remaining,refill,carried,transit,needed:Math.max(0,refill-carried-transit),missing};
 });
}
