import {lazy,Suspense,useMemo,useState} from 'react';
const RetailOverviewMap=lazy(()=>import('./RetailOverviewMap'));
import {Download,ChevronRight,Printer} from 'lucide-react';
import {type Data,csv,rupiah} from './lib';
import {visitBusinessDate} from './dailyVisits';
import {businessDate} from './operations';
import {useBackHandler} from './BackNavigation';
import {filterVisits,visitLedger,type VisitEntry,type VisitFilter} from './visitLedger';
import './OwnerTransactions.css';
import {RetailGoalCard} from './RetailGoal';
const stamp=(s:string)=>new Date(s).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
const statuses={paid:'Lunas',partial:'Sebagian',unpaid:'Belum lunas',none:'Tanpa tagihan',unknown:'Belum tersedia'};
const qty=(n:number|null)=>n===null?'Tidak tersedia':`${n} pcs`;
function Detail({entry:e,onReceipt}:{entry:VisitEntry;onReceipt:(id:string)=>void}){
 return <div className="owner-transaction-detail">
  <div className="page-title"><div><h1>Detail transaksi</h1><p>{stamp(e.visit.created_at)} WIB</p></div><span className={'badge '+(e.status==='paid'?'green':e.outstanding?'red':'')}>{statuses[e.status]}</span></div>
  <button type="button" className="primary" onClick={()=>onReceipt(e.visit.id)}><Printer size={16}/>Cetak kuitansi 58 mm</button>
  <section className="panel"><div className="transaction-identity"><div><small>Toko</small><h2>{e.store}</h2></div><div><small>Dicatat oleh</small><b>{e.salesman}</b></div><div><small>Jenis</small><b>{e.kind}</b></div></div><small className="transaction-id">ID: {e.visit.id}</small></section>
  <section className="panel"><h2>Barang pada kunjungan</h2><div className="table-wrap"><table><thead><tr><th>Produk / lot</th><th>Stok sebelumnya</th><th>Sisa saat datang</th><th>Terjual</th><th>Retur diambil</th><th>Stok baru dititipkan</th></tr></thead><tbody>{e.lines.map(l=><tr key={l.key}><td><b>{l.product}</b><small>{l.batch}</small>{l.loss>0&&<small>Kehilangan dicatat owner: {l.loss} pcs</small>}</td><td>{qty(l.before)}</td><td>{qty(l.remaining)}</td><td>{qty(l.sold)}</td><td>{qty(l.returned)}</td><td>{qty(l.delivered)}</td></tr>)}</tbody></table></div>{!e.lines.length&&<p>Tidak ada pergerakan barang yang tercatat.</p>}{e.lines.some(l=>l.sold===null)&&<p className="hint">Rincian stok historis tidak cukup untuk menghitung jumlah terjual. Nilai penjualan di bawah tetap menggunakan transaksi yang tersimpan.</p>}<p className="hint">Stok baru yang dititipkan tidak ditagihkan pada kunjungan ini.</p></section>
  <section className="panel"><h2>Penjualan dan pembayaran kunjungan</h2><dl className="transaction-money"><div><dt>Tagihan barang terjual</dt><dd>{rupiah(e.sale)}</dd></div><div><dt>{e.method==='cash'?'Tunai dicatat saat kunjungan':'Pembayaran tercatat saat kunjungan'}</dt><dd>{rupiah(e.payment)}</dd></div>{e.payment>0&&e.paymentConfirmed!==true&&<div><dt>Status pembayaran</dt><dd>{e.paymentConfirmed===false?'Menunggu konfirmasi':'Hubungan arsip tidak tersedia'}</dd></div>}{e.payment>0&&<><div><dt>Untuk tagihan kunjungan ini</dt><dd>{e.paidToThisInvoice===null?'Tidak tersedia':rupiah(e.paidToThisInvoice)}</dd></div><div><dt>Untuk tagihan lain</dt><dd>{e.paidToOtherInvoices===null?'Tidak tersedia':rupiah(e.paidToOtherInvoices)}</dd></div></>}</dl><p className="hint">Pembayaran kunjungan dapat mencakup piutang lama, sehingga bisa lebih besar dari penjualan kunjungan ini.</p></section>
  <section className="panel"><div className="transaction-current-debt"><span>Sisa tagihan transaksi ini <small>Saldo saat ini, termasuk pembayaran pada kunjungan selanjutnya.</small></span><b>{e.outstanding===null?'Belum tersedia':rupiah(e.outstanding)}</b></div>{e.outstanding===null&&<p className="hint">Data tagihan belum lengkap. Muat ulang data untuk memeriksa saldo.</p>}</section>
  {e.visit.note&&<section className="panel"><h2>Catatan</h2><p className="transaction-note">{e.visit.note}</p></section>}
 </div>;
}
export function OwnerTransactions({data,onSettings,onReceipt}:{data:Data;onSettings:()=>void;onReceipt:(id:string)=>void}){
 const entries=useMemo(()=>visitLedger(data),[data]);
 const day=businessDate();
 const skips=useMemo(()=>{
  const today=(data.route_skips||[]).filter(s=>s.business_date===day);
  if(!today.length)return [];
  const visited=new Set(data.visits.filter(v=>visitBusinessDate(v.created_at)===day).map(v=>v.actor_id+'|'+v.store_id));
  const names=new Map(data.stores.map(s=>[s.id,s.name]));
  const people=new Map(data.profiles.map(p=>[p.id,p.name]));
  return today.filter(s=>!visited.has(s.actor_id+'|'+s.store_id)).sort((a,b)=>b.created_at.localeCompare(a.created_at))
    .map(s=>({id:s.id,created_at:s.created_at,reason:s.reason,store:names.get(s.store_id)||'Toko arsip',actor:people.get(s.actor_id)||'Salesman'}));
 },[data,day]);
 const [filter,setFilter]=useState<VisitFilter>({from:'',to:'',salesman:'',status:'all',search:''}),[page,setPage]=useState(0),[selected,setSelected]=useState<string|null>(null);
 useBackHandler(()=>setSelected(null),!!selected,30);
 const change=(patch:Partial<VisitFilter>)=>{setFilter(f=>({...f,...patch}));setPage(0)};
 const invalid=!!filter.from&&!!filter.to&&filter.from>filter.to;
 const rows=invalid?[]:filterVisits(entries,filter),pages=Math.max(1,Math.ceil(rows.length/25)),current=Math.min(page,pages-1),visible=rows.slice(current*25,current*25+25);
 const detail=entries.find(e=>e.visit.id===selected);
 const actors=[...new Map(entries.map(e=>[e.visit.actor_id,e.salesman])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'id-ID'));
 const sums=rows.reduce((n,e)=>({sale:n.sale+e.sale,cash:n.cash+(e.method==='cash'?e.payment:0),debt:n.debt+(e.outstanding??0),unknown:n.unknown+(e.outstanding===null?1:0)}),{sale:0,cash:0,debt:0,unknown:0});
 const open=(id:string)=>{setSelected(id);window.scrollTo({top:0})};
 const exported=rows.map(e=>({id:e.visit.id,waktu_WIB:stamp(e.visit.created_at),toko:e.store,salesman:e.salesman,jenis:e.kind,terjual_pcs:e.sold??'',retur_pcs:e.returned,titipan_baru_pcs:e.delivered,penjualan:e.sale,pembayaran_kunjungan:e.payment,metode:e.method,status_pembayaran:e.paymentConfirmed===null?'Tidak tersedia':e.paymentConfirmed?'Terkonfirmasi':'Menunggu',untuk_tagihan_ini:e.paidToThisInvoice??'',untuk_tagihan_lain:e.paidToOtherInvoices??'',sisa_tagihan_saat_ini:e.outstanding??'Belum tersedia',status_tagihan_saat_ini:statuses[e.status],catatan:e.visit.note||''}));
 if(detail)return <Detail entry={detail} onReceipt={onReceipt}/>;
 return <div className="owner-transactions">
  <div className="page-title"><div><h1>Transaksi kunjungan</h1><p>Semua toko dan salesman, termasuk titipan tanpa penjualan.</p></div><button disabled={!rows.length} onClick={()=>csv(exported,'transaksi-kunjungan.csv')}><Download size={16}/>Ekspor CSV</button></div>
  <RetailGoalCard stores={data.stores} onSettings={onSettings}/>
  <Suspense fallback={<p>Memuat peta toko…</p>}><RetailOverviewMap stores={data.stores}/></Suspense>
  {!!skips.length&&<details className="panel today-skips">
   <summary>Toko dilewati hari ini ({skips.length})</summary>
   {skips.map(s=><div key={s.id} className="list-row"><div><b>{s.store}</b><small>{s.actor} · {stamp(s.created_at)} WIB</small></div><span>{s.reason}</span></div>)}
  </details>}
  <section className="panel transaction-filters" aria-label="Filter transaksi"><label className="transaction-search">Cari toko / salesman<input type="search" placeholder="Nama toko, salesman, atau ID transaksi" value={filter.search} onChange={e=>change({search:e.target.value})}/></label><label>Dari tanggal<input type="date" value={filter.from} onChange={e=>change({from:e.target.value})}/></label><label>Sampai tanggal<input type="date" value={filter.to} onChange={e=>change({to:e.target.value})}/></label><label>Pencatat<select value={filter.salesman} onChange={e=>change({salesman:e.target.value})}><option value="">Semua akun</option>{actors.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><label>Status tagihan saat ini<select value={filter.status} onChange={e=>change({status:e.target.value})}><option value="all">Semua status</option><option value="open">Masih ada piutang</option><option value="paid">Lunas</option><option value="none">Tanpa tagihan</option><option value="unknown">Data tagihan belum tersedia</option></select></label><div className="transaction-period"><button type="button" onClick={()=>change({from:businessDate(),to:businessDate()})}>Hari ini</button><button type="button" onClick={()=>change({from:'',to:'',salesman:'',status:'all',search:''})}>Semua transaksi</button></div>{invalid&&<p role="alert" className="error">Tanggal akhir harus sama atau setelah tanggal awal.</p>}</section>
  <div className="transaction-totals"><div><small>Transaksi</small><b>{rows.length}</b></div><div><small>Penjualan</small><b>{rupiah(sums.sale)}</b></div><div><small>Tunai saat kunjungan</small><b>{rupiah(sums.cash)}</b></div><div><small>Sisa tagihan saat ini</small><b>{sums.unknown?'Belum lengkap':rupiah(sums.debt)}</b>{sums.unknown>0&&<small>{rupiah(sums.debt)} terdata · {sums.unknown} transaksi belum tersedia</small>}</div></div>
  <section className="panel"><div className="table-wrap transaction-table"><table><thead><tr><th>Waktu (WIB)</th><th>Toko / pencatat</th><th>Terjual</th><th>Retur</th><th>Titipan baru</th><th>Penjualan</th><th>Tunai kunjungan</th><th>Tagihan saat ini</th><th/></tr></thead><tbody>{visible.map(e=><tr key={e.visit.id}><td>{stamp(e.visit.created_at)}</td><td><b>{e.store}</b><small>{e.salesman}</small>{e.kind!=='Kunjungan'&&<small>{e.kind}</small>}</td><td>{e.sold??'—'}</td><td>{e.returned}</td><td>{e.delivered}</td><td>{rupiah(e.sale)}</td><td>{e.method==='cash'?rupiah(e.payment):'—'}</td><td><span className={'badge '+(e.status==='paid'?'green':e.outstanding?'red':'')}>{statuses[e.status]}</span>{e.outstanding!==null&&e.outstanding>0&&<small>{rupiah(e.outstanding)}</small>}</td><td><button onClick={()=>open(e.visit.id)} aria-label={'Detail transaksi '+e.store}>Detail</button></td></tr>)}</tbody></table></div>
  <div className="transaction-cards">{visible.map(e=><button className="transaction-card" key={e.visit.id} onClick={()=>open(e.visit.id)}><span className="transaction-card-top"><strong>{e.store}</strong><ChevronRight size={16}/></span><span className="transaction-card-meta">{e.salesman} · {stamp(e.visit.created_at)}</span><span className="transaction-card-amount"><span>Penjualan <b>{rupiah(e.sale)}</b></span><span>Tunai <b>{e.method==='cash'?rupiah(e.payment):'—'}</b></span></span><span className="transaction-card-foot"><span>{e.returned} retur · {e.delivered} titipan baru</span><span className={'badge '+(e.status==='paid'?'green':e.outstanding?'red':'')}>{statuses[e.status]}</span></span></button>)}</div>
  {!rows.length&&<p className="transaction-empty">{entries.length?'Tidak ada transaksi sesuai filter.':'Belum ada transaksi kunjungan.'}</p>}
  {rows.length>0&&<div className="transaction-pagination"><small>{current*25+1}–{Math.min(current*25+25,rows.length)} dari {rows.length} transaksi</small><div><button disabled={current===0} onClick={()=>setPage(current-1)}>Sebelumnya</button><span>{current+1} / {pages}</span><button disabled={current+1>=pages} onClick={()=>setPage(current+1)}>Berikutnya</button></div></div>}</section>
 </div>;
}
