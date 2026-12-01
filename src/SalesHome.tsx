import {useEffect,useRef,useState} from 'react';
import {ChevronRight,ClipboardCheck,PackageCheck,Play} from 'lucide-react';
import {type Data} from './lib';
import {StorePhoto} from './StoreDetails';
import {businessDate} from './operations';
import {completedDailyStores} from './dailyVisits';
import {activeRun,cashOutstanding,ownStock,pendingDispatches,sumQty} from './stockWorkflow';
import './SalesHome.css';
export function SalesHome({data,uid,navigate,openStore}:{data:Data;uid:string;navigate:(page:string)=>void;openStore:(id:string)=>void}){
 const [date,setDate]=useState(businessDate);
 useEffect(()=>{const update=()=>setDate(businessDate());const timer=setInterval(update,30000);window.addEventListener('focus',update);return()=>{clearInterval(timer);window.removeEventListener('focus',update)}},[]);
 const weekday=new Date(date+'T12:00:00Z').getUTCDay(),route=data.weekly_routes?.find(r=>r.actor_id===uid&&r.weekday===weekday);
 const assigned=new Set(data.store_assignments.filter(a=>a.salesman_id===uid).map(a=>a.store_id));
 const stops=(data.weekly_stops||[]).filter(s=>s.route_id===route?.id&&assigned.has(s.store_id)&&data.stores.some(t=>t.id===s.store_id&&t.active)).sort((a,b)=>a.position-b.position),run=activeRun(data,uid),pending=pendingDispatches(data,uid),stock=ownStock(data,uid),working=run?.status==='working';
 const completed=completedDailyStores(data.visits,uid,date,stops.map(s=>s.store_id));
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[page,setPage]=useState(0);const routePanel=useRef<HTMLElement>(null);
 useEffect(()=>{setPage(0);setSearch('');setFilter('all')},[route?.id,uid,date]);
 const entries=stops.flatMap((stop,index)=>{const store=data.stores.find(t=>t.id===stop.store_id);return store?[{stop,store,number:index+1}]:[]});
 const matching=entries.filter(({store})=>(filter==='all'||completed.has(store.id)===(filter==='done'))&&(store.name+' '+(store.address||'')).toLocaleLowerCase('id-ID').includes(search.trim().toLocaleLowerCase('id-ID')));
 const pages=Math.max(1,Math.ceil(matching.length/10)),current=Math.min(page,pages-1),visible=matching.slice(current*10,current*10+10);
 const changePage=(next:number)=>{setPage(next);routePanel.current?.scrollIntoView({block:'start'})};
 const next=stops.find(s=>!completed.has(s.store_id)&&data.stores.some(t=>t.id===s.store_id&&t.active));
 const nextStore=next?data.stores.find(s=>s.id===next.store_id):undefined;
 const submitted=run?.status==='submitted',showNext=working&&!pending.length&&!!nextStore;
 const primary=submitted?'Lihat laporan':pending.length?'Terima barang':working?(next?'Lihat toko':'Lapor pulang'):'Mulai kerja';
 const actionTitle=submitted?'Laporan pulang terkirim':pending.length?`${pending.length} kiriman menunggu`:working?'Tidak ada toko berikutnya':'Siap mulai kerja';
 const actionDetail=submitted?'Menunggu pemeriksaan owner.':pending.length?'Periksa barang yang diberikan owner.':working?'Selesaikan laporan barang bawaan.':'Terima kiriman atau mulai tanpa kiriman.';
 const ActionIcon=pending.length&&!submitted?PackageCheck:working||submitted?ClipboardCheck:Play;
 const dateLabel=new Date(date+'T12:00:00Z').toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'short',timeZone:'UTC'});
 const cashLabel=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(cashOutstanding(data,uid));
 return <div className="sales-home">
 <div className="sales-day-heading"><div><h1>Hari ini</h1><p>{dateLabel}</p></div><span className={'sales-day-status '+(submitted?'is-submitted':working?'is-working':'is-idle')}><i aria-hidden="true"/>{submitted?'Laporan terkirim':working?'Sedang bekerja':'Belum mulai'}</span></div>
 <section className="sales-day-overview" aria-label="Ringkasan kerja hari ini">
  <div className="sales-day-balances">
   <button type="button" onClick={()=>navigate('stock')}><span>Sisa bawaan</span><strong>{sumQty(stock.filter(s=>s.location==='user:'+uid))} <small>pcs</small></strong></button>
   <button type="button" onClick={()=>navigate('stock')}><span>Retur toko</span><strong>{sumQty(stock.filter(s=>['return_good:'+uid,'return_bad:'+uid].includes(s.location)))} <small>pcs</small></strong></button>
   <button type="button" onClick={()=>navigate('money')} className="sales-day-cash"><span>Belum disetor</span><strong>{cashLabel}</strong></button>
  </div>
  <button type="button" className="sales-day-action" aria-label={showNext?`Lihat toko ${nextStore!.name}`:primary} onClick={()=>showNext&&next?openStore(next.store_id):navigate('stock')}>
   {showNext?<StorePhoto path={nextStore!.photo_path} name={nextStore!.name} thumbnail/>:<span className="sales-day-action-icon"><ActionIcon aria-hidden="true"/></span>}
   <span className="sales-day-action-copy">
    {showNext&&<span className="sales-day-action-caption">Toko berikutnya</span>}
    <strong>{showNext?nextStore!.name:actionTitle}</strong>
    <span className="sales-day-action-detail">{showNext?(nextStore!.address||'Periksa lokasi toko sebelum transaksi'):actionDetail}</span>
    <span className="sales-day-action-label">{primary}</span>
   </span><ChevronRight aria-hidden="true"/>
  </button>
 </section>
 <section className="panel daily-stores" ref={routePanel}><div className="section-title"><div><h2>Rute hari ini</h2><p>{completed.size} dari {stops.length} toko dikunjungi</p></div><button className="text-button" onClick={()=>navigate('routes')}>Atur rute</button></div>
 {stops.length>0&&<><label className="daily-search"><span>Cari toko</span><input type="search" placeholder="Nama atau alamat toko" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/></label><div className="daily-filters" role="group" aria-label="Status kunjungan">{[['all','Semua'],['pending','Belum dikunjungi'],['done','Sudah dikunjungi']].map(([value,label])=><button type="button" key={value} aria-pressed={filter===value} onClick={()=>{setFilter(value);setPage(0)}}>{label}</button>)}</div></>}
 {!stops.length&&<p>Belum ada toko pada rute hari ini.</p>}
 {visible.map(({stop,store,number})=><div className="daily-store-row" key={stop.id}><div className="daily-store-photo"><StorePhoto path={store.photo_path} name={store.name} thumbnail/><span>{number}</span></div><div className="grow"><b>{store.name}</b><p>{store.address||'Alamat belum diisi'}</p><small>{!store.active?'Toko nonaktif':completed.has(store.id)?'Sudah dikunjungi':'Belum dikunjungi'}</small></div><button disabled={!store.active} onClick={()=>openStore(store.id)} aria-label={'Lihat toko '+store.name}>Lihat toko</button></div>)}
 {stops.length>0&&!matching.length&&<p>Tidak ada toko sesuai pencarian atau filter.</p>}
 {matching.length>0&&<div className="daily-pagination"><small>{current*10+1}–{Math.min(current*10+10,matching.length)} dari {matching.length} toko</small>{pages>1&&<div><button disabled={current===0} onClick={()=>changePage(current-1)}>Sebelumnya</button><span>{current+1} / {pages}</span><button disabled={current+1>=pages} onClick={()=>changePage(current+1)}>Berikutnya</button></div>}</div>}
 {!working&&<p className="hint">Mulai kerja terlebih dahulu untuk mencatat kunjungan.</p>}</section>
</div>;
}
