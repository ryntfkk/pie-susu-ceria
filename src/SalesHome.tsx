import {useEffect,useMemo,useState} from 'react';
import {ChevronRight,ClipboardCheck,PackageCheck,Play} from 'lucide-react';
import {type Data} from './lib';
import {DailyRoutePanel,type DailyActions} from './DailyRoutePanel';
export type {DailyMemory} from './DailyRoutePanel';
import {businessDate} from './operations';
import {dailyRoute} from './dailyRoute';
import {activeRun,cashOutstanding,ownStock,pendingDispatches,sumQty} from './stockWorkflow';
import './SalesHome.css';
export function SalesHome({data,uid,navigate,...actions}:DailyActions&{data:Data;uid:string;navigate:(page:string)=>void}){
 const [date,setDate]=useState(businessDate);
 useEffect(()=>{const update=()=>setDate(businessDate());const timer=setInterval(update,30000);window.addEventListener('focus',update);return()=>{clearInterval(timer);window.removeEventListener('focus',update)}},[]);
 const route=useMemo(()=>dailyRoute(data,uid,date),[data,uid,date]);
 const run=activeRun(data,uid),pending=pendingDispatches(data,uid),stock=ownStock(data,uid);
 const working=run?.status==='working',submitted=run?.status==='submitted';
 const primary=submitted?'Lihat laporan':pending.length?'Terima barang':working?'Lapor pulang':'Mulai kerja';
 const actionTitle=submitted?'Laporan pulang terkirim':pending.length?`${pending.length} kiriman menunggu`:working?(route.skipped.size?`${route.completed.size} dikunjungi · ${route.skipped.size} dilewati`:route.entries.length?'Semua toko sudah dikunjungi':'Tidak ada rute hari ini'):'Siap mulai kerja';
 const ActionIcon=pending.length&&!submitted?PackageCheck:working||submitted?ClipboardCheck:Play;
 const dateLabel=new Date(date+'T12:00:00Z').toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'short',timeZone:'UTC'});
 const cashLabel=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(cashOutstanding(data,uid));
 return <div className="sales-home">
 <div className="sales-day-heading"><div><h1>Hari ini</h1><p>{dateLabel}</p></div><span className={'sales-day-status '+(submitted?'is-submitted':working?'is-working':'is-idle')}><i aria-hidden="true"/>{submitted?'Laporan terkirim':working?'Sedang bekerja':'Belum mulai'}</span></div>
 <section className="sales-day-overview" aria-label="Ringkasan kerja hari ini">
  <div className="sales-day-balances">
   <button type="button" onClick={()=>navigate('stock')}><span>Sisa bawaan</span><strong>{sumQty(stock.filter(s=>s.location==='user:'+uid))} <small>pcs</small></strong></button>
   <button type="button" onClick={()=>navigate('stock')}><span>Retur toko</span><strong>{sumQty(stock.filter(s=>['return_good:'+uid,'return_bad:'+uid].includes(s.location)))} <small>pcs</small></strong></button>
   <button type="button" onClick={()=>navigate('stock')} className="sales-day-cash"><span>Belum disetor</span><strong>{cashLabel}</strong></button>
  </div>
  {(!working||!!pending.length||!route.nextId)&&<button type="button" className="sales-day-action" aria-label={primary} onClick={()=>navigate('stock')}>
   <span className="sales-day-action-icon"><ActionIcon aria-hidden="true"/></span>
   <span className="sales-day-action-copy">
    <strong>{actionTitle}</strong><span className="sales-day-action-label">{primary}</span>
   </span><ChevronRight aria-hidden="true"/>
  </button>}
 </section>
 <DailyRoutePanel key={route.signature} {...actions} data={data} route={route} working={working}/>
</div>;
}
