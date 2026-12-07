import type {Data} from './lib';
import {visitLedger,type VisitLine} from './visitLedger';

export type ReceiptLine=VisitLine&{unitPrice:number|null;amount:number|null};
export type ReceiptData={
 id:string;createdAt:string;store:string;storeAddress:string;salesman:string;kind:string;note:string;
 lines:ReceiptLine[];sale:number;payment:number;method:string;paymentConfirmed:boolean|null;
 paidToThisInvoice:number|null;paidToOtherInvoices:number|null;balanceAtVisit:number|null;
 statusAtVisit:'paid'|'partial'|'unpaid'|'none'|'unknown';sold:number|null;returned:number;delivered:number;
};
const money=(value:unknown):number|null=>value!==null&&value!==undefined&&value!==''&&Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value):null;

/** Read-only receipt from a saved visit; never bill new consignment or use current product prices. */
export function receiptData(data:Data,visitId:string):ReceiptData|null{
 const entry=visitLedger(data).find(e=>e.visit.id===visitId);
 if(!entry)return null;
 const {visit}=entry,payload=visit.lines&&!Array.isArray(visit.lines)?visit.lines:{};
 const counts=Array.isArray(payload.counts)?payload.counts:[];
 const stock=new Map((data.stock||[]).map(s=>[s.id,s]));
 const events=(data.stock_events||[]).filter(e=>e.kind==='sale'&&e.actor_id===visit.actor_id&&e.source==='store:'+visit.store_id&&e.created_at===visit.created_at);
 const lines:ReceiptLine[]=entry.lines.map(line=>{
  if(line.sold===null)return {...line,unitPrice:null,amount:null};
  // A stock row's batch/location/price identifies the historical balance; its current qty is irrelevant.
  // Old events did not store price. Only infer it when every counted row of this batch has one price.
  const countPrices=counts.map((c:{stock_id:string})=>stock.get(c.stock_id)).filter((s:any)=>s?.batch_id===line.key).map((s:any)=>money(s.price));
  const legacyPrice=countPrices.length&&countPrices.every((price:number|null)=>price!==null&&price===countPrices[0])?countPrices[0] as number:null;
  if(line.sold===0)return {...line,unitPrice:legacyPrice,amount:0};
  const sales=events.filter(e=>e.batch_id===line.key);
  const prices=sales.map(e=>money(e.price)??legacyPrice);
  if(!sales.length||sales.reduce((n,e)=>n+Number(e.qty),0)!==line.sold||prices.some(p=>p===null))return {...line,unitPrice:null,amount:null};
  const amount=sales.reduce((n,e,i)=>n+Number(e.qty)*prices[i]!,0);
  return {...line,unitPrice:prices.every(p=>p===prices[0])?prices[0]:null,amount:Number.isSafeInteger(amount)?amount:null};
 });
 // Incomplete or mismatched historical detail must not masquerade as an itemized bill.
 if(lines.some(l=>l.amount===null)||lines.reduce((n,l)=>n+(l.amount??0),0)!==entry.sale){
  for(const line of lines)if(line.sold!==0){line.amount=null;line.unitPrice=null}
 }
 const paymentKnown=money(payload.payment)!==null;
 // Legacy transfers may have been confirmed later. Cash allocations describe the actual visit;
 // current invoice.paid includes later visits and must never change a reprinted receipt.
 const atVisitKnown=paymentKnown&&(entry.payment===0||entry.method==='cash');
 const paid=atVisitKnown?entry.paidToThisInvoice:null;
 const balance=paid!==null&&paid<=entry.sale?entry.sale-paid:null;
 return {
  id:visit.id,createdAt:visit.created_at,store:entry.store,storeAddress:(data.stores||[]).find(s=>s.id===visit.store_id)?.address||'',
  salesman:entry.salesman,kind:entry.kind,note:visit.note||'',lines,sale:entry.sale,payment:entry.payment,method:entry.method,
  paymentConfirmed:paymentKnown?entry.paymentConfirmed:null,paidToThisInvoice:paid,paidToOtherInvoices:atVisitKnown?entry.paidToOtherInvoices:null,
  balanceAtVisit:balance,statusAtVisit:balance===null?'unknown':entry.sale===0?'none':balance===0?'paid':paid!>0?'partial':'unpaid',
  sold:entry.sold,returned:entry.returned,delivered:entry.delivered,
 };
}
