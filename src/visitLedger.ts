import type {Data,Row} from './lib';
export type VisitLine={key:string;product:string;batch:string;before:number|null;remaining:number;returned:number;sold:number|null;delivered:number;loss:number};
export type VisitEntry={visit:Row;store:string;salesman:string;lines:VisitLine[];sale:number;payment:number;method:string;paymentConfirmed:boolean|null;paidToThisInvoice:number|null;paidToOtherInvoices:number|null;outstanding:number|null;status:'paid'|'partial'|'unpaid'|'none'|'unknown';kind:string;sold:number|null;returned:number;delivered:number};
const number=(v:unknown)=>Number.isFinite(Number(v))?Number(v):0;
const dayFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta'});
export const visitDate=(timestamp:string)=>dayFormatter.format(new Date(timestamp));
export function visitLedger(data:Data):VisitEntry[]{
 const stock=new Map((data.stock||[]).map(s=>[s.id,s]));
 const batches=new Map((data.batches||[]).map(s=>[s.id,s]));
 const products=new Map((data.products||[]).map(s=>[s.id,s]));
 const stores=new Map((data.stores||[]).map(s=>[s.id,s.name]));
 const people=new Map((data.profiles||[]).map(s=>[s.id,s.name]));
 const byVisit=new Map<string,Row[]>(),events=new Map<string,Row[]>(),payments=new Map<string,Row[]>(),allocations=new Map<string,Row[]>(),sameStamp=new Map<string,number>();
 const key=(actor:string,store:string,time:string)=>`${actor}|${store}|${time}`;
 const push=(map:Map<string,Row[]>,id:string,row:Row)=>map.set(id,[...(map.get(id)||[]),row]);
 for(const i of data.invoices||[])if(i.visit_id)push(byVisit,i.visit_id,i);
 for(const a of data.payment_allocations||[])push(allocations,a.payment_id,a);
 for(const p of data.payments||[])push(payments,key(p.actor_id,p.store_id,p.created_at),p);
 for(const e of data.stock_events||[])if(e.kind==='sale'&&e.source?.startsWith('store:'))push(events,key(e.actor_id,e.source.slice(6),e.created_at),e);
 for(const v of data.visits||[]){const k=key(v.actor_id,v.store_id,v.created_at);sameStamp.set(k,(sameStamp.get(k)||0)+1)}
 return (data.visits||[]).map(visit=>{
  const payload=visit.lines&&!Array.isArray(visit.lines)?visit.lines:{},counts=Array.isArray(payload.counts)?payload.counts:[],deliveries=Array.isArray(payload.deliveries)?payload.deliveries:[];
  const stamp=key(visit.actor_id,visit.store_id,visit.created_at),unique=sameStamp.get(stamp)===1;
  // now() is shared by the visit and movements in one database transaction.
  // Never join by nearby time or by current stock quantity; ambiguous history stays unknown.
  const saleEvents=unique?(events.get(stamp)||[]):[],sale=number(visit.total);
  const historyKnown=unique&&(sale===0||saleEvents.length>0)&&Array.isArray(payload.counts);
  const grouped=new Map<string,VisitLine>();
  const line=(id:string)=>{
   const s=stock.get(id),b=s?batches.get(s.batch_id):undefined,k=s?.batch_id||'unknown:'+id;
   if(!grouped.has(k))grouped.set(k,{key:k,product:b?products.get(b.product_id)?.name||'Produk arsip':'Produk arsip',batch:b?.code||'Lot tidak tersedia',before:null,remaining:0,returned:0,sold:null,delivered:0,loss:0});
   return grouped.get(k)!;
  };
  const counted=new Set<string>();
  for(const c of counts){const r=line(c.stock_id);counted.add(r.key);r.remaining+=number(c.physical);r.returned+=number(c.returned)+number(c.damaged);r.loss+=number(c.loss)}
  for(const d of deliveries)line(d.stock_id).delivered+=number(d.qty);
  for(const r of grouped.values()){
   if(!counted.has(r.key)){r.before=Array.isArray(payload.counts)?0:null;r.sold=Array.isArray(payload.counts)?0:null;continue}
   if(historyKnown&&!r.key.startsWith('unknown:')){r.sold=saleEvents.filter(e=>e.batch_id===r.key).reduce((n,e)=>n+number(e.qty),0);r.before=r.remaining+r.loss+r.sold}
  }
  // If sale events refer to a missing historical stock row, do not claim zero sold.
  if(historyKnown&&saleEvents.some(e=>!grouped.has(e.batch_id)))for(const r of grouped.values())if(counted.has(r.key)){r.sold=null;r.before=null}
  const invoices=byVisit.get(visit.id)||[],invoiceIds=new Set(invoices.map(i=>i.id)),total=invoices.reduce((n,i)=>n+number(i.total),0),paid=invoices.reduce((n,i)=>n+number(i.paid),0);
  // Independent table fetches can briefly see a visit without its invoice.
  // Never represent incomplete/contradictory billing data as debt-free.
  const invoiceKnown=total===sale, outstanding=invoiceKnown?Math.max(0,total-paid):null;
  const amount=number(payload.payment),method=payload.method||'cash';
  const candidates=unique?(payments.get(stamp)||[]).filter(p=>number(p.amount)===amount&&p.method===method):[];
  const payment=amount>0&&candidates.length===1?candidates[0]:undefined;
  const allocated=payment?(allocations.get(payment.id)||[]):[],allocationTotal=allocated.reduce((n,a)=>n+number(a.amount),0);
  const allocationKnown=invoiceKnown&&!!payment?.confirmed&&allocationTotal===amount;
  const paidToThisInvoice=allocationKnown?allocated.filter(a=>invoiceIds.has(a.invoice_id)).reduce((n,a)=>n+number(a.amount),0):amount===0?0:null;
  const paidToOtherInvoices=paidToThisInvoice===null?null:amount-paidToThisInvoice;
  const lines=[...grouped.values()];
  return {visit,store:stores.get(visit.store_id)||'Toko arsip',salesman:people.get(visit.actor_id)||'Akun arsip',lines,sale,payment:amount,method,paymentConfirmed:amount===0?true:payment?!!payment.confirmed:null,paidToThisInvoice,paidToOtherInvoices,outstanding,status:!invoiceKnown?'unknown':total===0?'none':outstanding===0?'paid':paid>0?'partial':'unpaid',kind:counts.length===0&&deliveries.length>0&&sale===0?'Titipan tanpa penjualan':'Kunjungan',sold:(!Array.isArray(payload.counts)||(sale>0&&!counts.length)||lines.some(l=>l.sold===null))?null:lines.reduce((n,l)=>n+number(l.sold),0),returned:lines.reduce((n,l)=>n+l.returned,0),delivered:lines.reduce((n,l)=>n+l.delivered,0)} as VisitEntry;
 }).sort((a,b)=>b.visit.created_at.localeCompare(a.visit.created_at)||b.visit.id.localeCompare(a.visit.id));
}
export type VisitFilter={from:string;to:string;salesman:string;status:string;search:string};
export function filterVisits(entries:VisitEntry[],filter:VisitFilter){
 const needle=filter.search.trim().toLocaleLowerCase('id-ID');
 return entries.filter(e=>{const day=visitDate(e.visit.created_at);return (!filter.from||day>=filter.from)&&(!filter.to||day<=filter.to)&&(!filter.salesman||e.visit.actor_id===filter.salesman)&&(filter.status==='all'||(filter.status==='open'?e.outstanding!==null&&e.outstanding>0:e.status===filter.status))&&(!needle||`${e.store} ${e.salesman} ${e.visit.id}`.toLocaleLowerCase('id-ID').includes(needle))});
}
