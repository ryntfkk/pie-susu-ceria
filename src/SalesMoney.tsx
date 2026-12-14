import {useMemo,useState} from 'react';
import {type Data,type Row,rupiah} from './lib';
import {activeRun,cashOutstanding} from './stockWorkflow';

export type SalesActions={
 onStore?:(id:string)=>void;
 onVisit?:(store:Row)=>void;
 onHandover?:()=>void;
 onReceipt?:(id:string)=>void;
};
type Props={data:Data;uid:string;busy:boolean}&SalesActions;

const stamp=(s:string)=>new Date(s).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
const newest=(a:Row,b:Row)=>b.created_at.localeCompare(a.created_at);

export function salesBalances(data:Data,uid:string){
 const run=activeRun(data,uid);
 const cash=cashOutstanding(data,uid);
 // Amounts awaiting acceptance are still included in outstanding cash.
 const pending=data.handovers.find(h=>h.actor_id===uid&&h.status==='pending');
 const assigned=new Set(data.store_assignments.filter(a=>a.salesman_id===uid).map(a=>a.store_id));
 const dueByStore=new Map<string,number>();
 for(const i of data.invoices){
  if(assigned.has(i.store_id))dueByStore.set(i.store_id,(dueByStore.get(i.store_id)||0)+Number(i.total)-Number(i.paid));
 }
 const debts=data.stores.flatMap(store=>{
  const amount=dueByStore.get(store.id)||0;
  return amount>0?[{store,amount}]:[];
 }).sort((a,b)=>b.amount-a.amount);
 return {run,cash,pending,canDeposit:cash>0&&!run&&!pending,debts,total:debts.reduce((sum,d)=>sum+d.amount,0)};
}

export function SalesMoney({data,uid,busy,onStore,onVisit,onHandover}:Props){
 const {run,cash,pending,canDeposit,debts,total}=useMemo(()=>salesBalances(data,uid),[data,uid]);
 const [visible,setVisible]=useState(10);
 const working=run?.status==='working';
 return <section className="sales-box sales-money" aria-label="Uang dan piutang">
  <div className="sales-line"><b>Kas belum disetor</b><strong>{rupiah(cash)}</strong></div>
  {pending?<p className="sales-pending-cash">{Number(pending.amount)>0?rupiah(pending.amount)+' dari saldo ini menunggu konfirmasi owner.':'Belum ada uang diserahkan. Saldo tetap menjadi tanggungan Anda.'}</p>
   :working&&cash>0?<p>Setorkan bersama laporan pulang.</p>:null}
  {canDeposit&&onHandover&&<button type="button" className="sales-deposit" disabled={busy} onClick={onHandover}>Ajukan setoran</button>}
  {!debts.length?<div className="sales-line sales-zero"><span>Piutang toko</span><b>{rupiah(0)}</b></div>:
   <details className="sales-breakdown">
    <summary><span>Piutang {debts.length} toko</span><b>{rupiah(total)}</b></summary>
    <div>{debts.slice(0,visible).map(({store,amount})=><div className="sales-line" key={store.id}>
     <button type="button" className="sales-debt-store" aria-label={'Lihat toko '+store.name} disabled={busy||!onStore} onClick={()=>onStore?.(store.id)}>
      <b>{store.name}</b><small>{rupiah(amount)}{!store.active&&' · Nonaktif'}</small>
     </button>
     {working&&store.active&&onVisit&&<button type="button" disabled={busy} onClick={()=>onVisit(store)} aria-label={'Kunjungi / tagih '+store.name}>Tagih</button>}
    </div>)}
    {debts.length>visible&&<button type="button" className="text-button" onClick={()=>setVisible(v=>v+10)}>Lihat toko lain</button>}</div>
   </details>}
 </section>;
}

// Visits and payments share a transaction timestamp. Never guess a receipt
// for ambiguous legacy records or a store that has since been reassigned.
export function cashHistory(data:Data,uid:string){
 const assigned=new Set(data.store_assignments.filter(a=>a.salesman_id===uid).map(a=>a.store_id));
 const stores=new Map(data.stores.filter(s=>assigned.has(s.id)).map(s=>[s.id,s.name]));
 const matches=new Map<string,Row|null>();
 const key=(row:Row)=>row.store_id+'|'+row.created_at;
 for(const visit of data.visits){
  if(visit.actor_id!==uid||!stores.has(visit.store_id)||!visit.created_at)continue;
  const k=key(visit);
  matches.set(k,matches.has(k)?null:visit);
 }
 const payments=data.payments.filter(p=>p.actor_id===uid&&p.method==='cash'&&p.confirmed).sort(newest);
 const unique=new Set<string>();
 for(const p of payments){
  const k=key(p);
  if(unique.has(k))matches.set(k,null);
  unique.add(k);
 }
 return payments.map(payment=>{
  const visit=matches.get(key(payment));
  const receipt=visit&&(visit.lines?.method||'cash')==='cash'&&Number(visit.lines?.payment)===Number(payment.amount)?visit.id:null;
  return {payment,receipt,name:stores.get(payment.store_id)||'Toko arsip'};
 });
}

export function MoneyHistory({data,uid,onReceipt}:Pick<Props,'data'|'uid'|'onReceipt'>){
 const handovers=useMemo(()=>data.handovers.filter(h=>h.actor_id===uid).sort(newest),[data,uid]);
 const [open,setOpen]=useState(false),[deposits,setDeposits]=useState(10),[visible,setVisible]=useState(10);
 const rows=useMemo(()=>open?cashHistory(data,uid):[],[open,data,uid]);
 return <section className="sales-box sales-money" aria-label="Riwayat uang">
  <details className="sales-history">
   <summary>Setoran ke owner</summary>
   {!handovers.length&&<p>Belum ada setoran.</p>}
   {handovers.slice(0,deposits).map(h=><div className="sales-line" key={h.id}>
    <div><b>{rupiah(h.amount)}</b><small>{stamp(h.created_at)} · {h.run_id?'Laporan pulang':'Setoran terpisah'}</small>{h.note&&<small>{h.note}</small>}</div>
    <span>{h.status==='pending'?'Menunggu':h.status==='accepted'?<>Diterima<small>{rupiah(h.received)}</small></>:Number(h.amount)===0?'Nihil':'Ditolak'}</span>
   </div>)}
   {handovers.length>deposits&&<button type="button" className="text-button" onClick={()=>setDeposits(v=>v+10)}>Lihat setoran lain</button>}
  </details>
  <details className="sales-history" onToggle={e=>setOpen(e.currentTarget.open)}>
   <summary>Tunai dari toko</summary>
   {open&&!rows.length&&<p>Belum ada pembayaran tunai.</p>}
   {rows.slice(0,visible).map(({payment:p,receipt,name})=><div className="sales-line" key={p.id}>
    <div><b>{name}</b><small>{stamp(p.created_at)}</small><small>{rupiah(p.amount)} · Belum disetor {rupiah(Number(p.amount)-Number(p.handed))}</small></div>
    {receipt&&onReceipt&&<button type="button" onClick={()=>onReceipt(receipt)}>Kuitansi</button>}
   </div>)}
   {rows.length>visible&&<button type="button" className="text-button" onClick={()=>setVisible(v=>v+10)}>Lihat penerimaan lain</button>}
  </details>
 </section>;
}
