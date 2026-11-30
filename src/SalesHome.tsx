import {useEffect,useRef,useState} from 'react';
import {type Data,rupiah} from './lib';
import {StorePhoto} from './StoreDetails';
import {businessDate,days} from './operations';
import {activeRun,cashOutstanding,ownStock,pendingDispatches,runStatus,sumQty} from './stockWorkflow';
export function SalesHome({data,uid,navigate,openStore}:{data:Data;uid:string;navigate:(page:string)=>void;openStore:(id:string)=>void}){
 const date=businessDate(),weekday=new Date(date+'T12:00:00Z').getUTCDay(),route=data.weekly_routes?.find(r=>r.actor_id===uid&&r.weekday===weekday);
 const stops=(data.weekly_stops||[]).filter(s=>s.route_id===route?.id).sort((a,b)=>a.position-b.position),run=activeRun(data,uid),pending=pendingDispatches(data,uid),stock=ownStock(data,uid),working=run?.status==='working';
 const completed=new Set(data.visits.filter(v=>v.run_id===run?.id&&run&&stops.some(s=>s.store_id===v.store_id)).map(v=>v.store_id));
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[page,setPage]=useState(0);const routePanel=useRef<HTMLElement>(null);
 useEffect(()=>{setPage(0);setSearch('');setFilter('all')},[route?.id,uid]);
 const entries=stops.flatMap((stop,index)=>{const store=data.stores.find(t=>t.id===stop.store_id);return store?[{stop,store,number:index+1}]:[]});
 const matching=entries.filter(({store})=>(filter==='all'||completed.has(store.id)===(filter==='done'))&&(store.name+' '+(store.address||'')).toLocaleLowerCase('id-ID').includes(search.trim().toLocaleLowerCase('id-ID')));
 const pages=Math.max(1,Math.ceil(matching.length/10)),current=Math.min(page,pages-1),visible=matching.slice(current*10,current*10+10);
 const changePage=(next:number)=>{setPage(next);routePanel.current?.scrollIntoView({block:'start'})};
 const next=stops.find(s=>!completed.has(s.store_id)&&data.stores.some(t=>t.id===s.store_id&&t.active));
 const nextStore=next?data.stores.find(s=>s.id===next.store_id):undefined;
 const primary=run?.status==='submitted'?'Lihat laporan menunggu owner':pending.length?'Periksa & terima barang':working?(next?'Cek toko berikutnya':'Lapor pulang'):'Mulai kerja';
 return <><div className="page-title"><div><h1>Kerja hari ini</h1><p>{weekday?days[weekday-1]:'Minggu'} · {date}</p></div><span className="badge">{run?runStatus(run.status):'Belum mulai kerja'}</span></div>
 <section className="panel"><h2>{run?.status==='submitted'?'Serahkan barang kepada owner':working?'Lanjutkan pekerjaan':'Mulai dari penerimaan barang'}</h2><p>{run?.status==='submitted'?'Kunjungan dikunci sampai owner memeriksa barang pulang.':pending.length?'Cocokkan barang fisik dengan pengiriman owner.':working?'Catat stok toko, retur, titipan baru, dan pembayaran pada setiap kunjungan.':'Penerimaan barang otomatis menjadi stok awal. Anda juga dapat mulai tanpa pengiriman untuk menagih atau mengambil retur.'}</p>{working&&!pending.length&&nextStore&&<div className="next-store-preview"><StorePhoto path={nextStore.photo_path} name={nextStore.name} thumbnail/><div><small>Toko berikutnya</small><b>{nextStore.name}</b><p>{nextStore.address||'Lihat lokasi di detail toko'}</p></div></div>}<button className="primary" onClick={()=>working&&!pending.length&&next?openStore(next.store_id):navigate('stock')}>{primary}</button>{working&&next&&<button className="text-button" onClick={()=>navigate('stock')}>Barang saya & lapor pulang</button>}</section>
 <div className="metrics"><div className="metric"><span>Sisa bawaan</span><strong>{sumQty(stock.filter(s=>s.location==='user:'+uid))} pcs</strong></div><div className="metric"><span>Retur</span><strong>{sumQty(stock.filter(s=>['return_good:'+uid,'return_bad:'+uid].includes(s.location)))} pcs</strong></div><div className="metric"><span>Kas belum disetor</span><strong>{rupiah(cashOutstanding(data,uid))}</strong></div></div>
 <section className="panel daily-stores" ref={routePanel}><div className="section-title"><h2>Rute hari ini · {completed.size}/{stops.length} dikunjungi</h2><button onClick={()=>navigate('routes')}>Atur rute</button></div>
 {stops.length>0&&<><label className="daily-search"><span>Cari toko</span><input type="search" placeholder="Nama atau alamat toko" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/></label><div className="daily-filters" role="group" aria-label="Status kunjungan">{[['all','Semua'],['pending','Belum dikunjungi'],['done','Sudah dikunjungi']].map(([value,label])=><button type="button" key={value} aria-pressed={filter===value} onClick={()=>{setFilter(value);setPage(0)}}>{label}</button>)}</div></>}
 {!stops.length&&<p>Belum ada toko pada rute hari ini.</p>}
 {visible.map(({stop,store,number})=><div className="daily-store-row" key={stop.id}><div className="daily-store-photo"><StorePhoto path={store.photo_path} name={store.name} thumbnail/><span>{number}</span></div><div className="grow"><b>{store.name}</b><p>{store.address||'Alamat belum diisi'}</p><small>{!store.active?'Toko nonaktif':completed.has(store.id)?'Sudah dikunjungi':'Belum dikunjungi'}</small></div><button disabled={!store.active} onClick={()=>openStore(store.id)} aria-label={'Lihat toko '+store.name}>Lihat toko</button></div>)}
 {stops.length>0&&!matching.length&&<p>Tidak ada toko sesuai pencarian atau filter.</p>}
 {matching.length>0&&<div className="daily-pagination"><small>{current*10+1}–{Math.min(current*10+10,matching.length)} dari {matching.length} toko</small>{pages>1&&<div><button disabled={current===0} onClick={()=>changePage(current-1)}>Sebelumnya</button><span>{current+1} / {pages}</span><button disabled={current+1>=pages} onClick={()=>changePage(current+1)}>Berikutnya</button></div>}</div>}
 {!working&&<p className="hint">Mulai kerja terlebih dahulu untuk mencatat kunjungan.</p>}</section>
 <div className="toolbar"><button onClick={()=>navigate('stores')}>Toko saya</button><button onClick={()=>navigate('money')}>Setoran uang</button><button onClick={()=>navigate('stock')}>Barang saya</button></div></>;
}
