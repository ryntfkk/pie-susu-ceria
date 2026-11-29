import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowLeft,Check,ChevronRight} from 'lucide-react';
import {Field} from './forms';
import {type Data,type Row,csv,rupiah} from './lib';
import {activeRun,cashOutstanding,expiry,ownStock,pendingDispatches,productName,runTotals,sumQty} from './stockWorkflow';
import {returnCounts,returnHasDifference,type ReturnDraft,type ReturnCount} from './salesReturn';
import './SalesStock.css';

type Props={data:Data;uid:string;act:(action:string,payload:any,id?:string)=>Promise<any>;navigate?:(page:string)=>void};
type Screen='overview'|'receive'|'start'|'closing';
const groups=[
 {prefix:'user:',title:'Sisa belum dititipkan',hint:'Barang dari gudang yang masih Anda bawa.'},
 {prefix:'return_good:',title:'Retur baik dari toko',hint:'Barang baik yang Anda ambil kembali dari toko.'},
 {prefix:'return_bad:',title:'Retur rusak / kedaluwarsa',hint:'Barang rusak atau kedaluwarsa yang diambil dari toko.'},
];
const stamp=(s:string)=>new Date(s).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const category=(location:string)=>groups.find(g=>location.startsWith(g.prefix))?.title||'Barang';
function Lot({data,line}:{data:Data;line:Row|any}){
 const date=expiry(data,line.batch_id),batch=data.batches.find(b=>b.id===line.batch_id);
 const ambiguous=data.batches.some(b=>b.id!==line.batch_id&&b.product_id===batch?.product_id&&b.expires_on===date);
 return <div className="sales-lot"><b>{productName(data,line.batch_id)}</b><small>Kedaluwarsa {date||'—'} · {rupiah(Number(line.price||0))}/pcs{ambiguous&&<> · lot {String(batch?.code||line.batch_id).slice(-8)}</>}</small></div>;
}
function StockBreakdown({data,lots}:{data:Data;lots:Row[]}){
 return <section className="sales-box"><h2>Barang yang Anda pegang</h2>{groups.map(g=>{
  const rows=lots.filter(s=>s.location.startsWith(g.prefix));
  return rows.length?<details className="sales-breakdown" key={g.prefix}><summary><span>{g.title}</span><b>{sumQty(rows)} <small>pcs</small></b></summary><div>{rows.map(s=><div className="sales-line" key={s.id}><Lot data={data} line={s}/><strong>{s.qty} pcs</strong></div>)}</div></details>:<div className="sales-line sales-zero" key={g.prefix}><span>{g.title}</span><span>0 pcs</span></div>;
 })}</section>;
}
function Report({data,run}:{data:Data;run:Row}){
 const totals=runTotals(data,run);
 return <div className="sales-report">
  <dl className="sales-summary-list"><div><dt>Stok awal + tambahan</dt><dd>{totals.opening+totals.extra} pcs</dd></div><div><dt>Dititipkan ke toko</dt><dd>{totals.consigned} pcs</dd></div><div><dt>Terjual di toko</dt><dd>{totals.sold} pcs</dd></div></dl>
  <h3>Barang dilaporkan pulang</h3>
  {(run.closing||[]).map((line:any)=>{const receipt=(run.receipt||[]).find((r:any)=>r.stock_id===line.stock_id);return <div className="sales-report-item" key={line.stock_id}><small>{category(line.location)}</small><div className="sales-line"><Lot data={data} line={line}/><strong>{line.qty} pcs</strong></div><small>Catatan sistem {line.expected} · rusak {line.damaged||0}{receipt?' · diterima owner '+receipt.received:''}</small></div>})}
  {!(run.closing||[]).length&&<p>Tidak ada barang dibawa pulang.</p>}
  <dl className="sales-summary-list"><div><dt>Penjualan toko</dt><dd>{rupiah(totals.salesValue)}</dd></div><div><dt>Tunai diterima</dt><dd>{rupiah(totals.cashCollected)}</dd></div>{totals.transferPending>0&&<div><dt>Transfer belum dikonfirmasi</dt><dd>{rupiah(totals.transferPending)}</dd></div>}</dl>
  {run.note&&<p><b>Catatan Anda:</b> {run.note}</p>}{run.owner_note&&<p><b>Catatan owner:</b> {run.owner_note}</p>}
 </div>;
}
function History({data,uid}:{data:Data;uid:string}){
 const reports=(data.stock_runs||[]).filter(r=>r.actor_id===uid&&r.status==='closed').sort((a,b)=>b.opened_at.localeCompare(a.opened_at));
 const archived=(data.work_days||[]).filter(r=>r.actor_id===uid);
 return <section className="sales-box"><div className="sales-heading"><h2>Laporan selesai</h2>{reports.length>0&&<button type="button" onClick={()=>csv(reports.map(r=>({mulai:r.opened_at,selesai:r.closed_at,...runTotals(data,r),catatan_sales:r.note,catatan_owner:r.owner_note||''})),'laporan-barang.csv')}>Ekspor</button>}</div>{!reports.length&&<p>Belum ada laporan yang diterima owner.</p>}{reports.map(r=><details className="sales-history" key={r.id}><summary><span>{stamp(r.opened_at)}<small>Diterima {stamp(r.closed_at)}</small></span><span className="badge green">Selesai</span></summary><Report data={data} run={r}/></details>)}{archived.length>0&&<details className="sales-history"><summary>Arsip hitung stok lama</summary><p>Hitung fisik sebelum alur serah-terima.</p>{archived.map(w=><div className="sales-line" key={w.id}><span>{w.work_date}</span><small>Awal {sumQty(w.opening||[],'counted')} · akhir {w.closed_at?sumQty(w.closing||[],'counted'):'belum dicatat'}</small></div>)}</details>}</section>;
}
function Closing({data,uid,run,lots,act,onBack,onDone}:{data:Data;uid:string;run:Row;lots:Row[];act:Props['act'];onBack:()=>void;onDone:()=>void}){
 const [snapshot,setSnapshot]=useState(()=>lots.map(s=>({...s}))),[draft,setDraft]=useState<ReturnDraft>(()=>Object.fromEntries(lots.map(s=>[s.id,{qty:'',damaged:'0'}]))),[step,setStep]=useState<'count'|'review'>('count'),[note,setNote]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const request=useRef<{key:string;id:string}|null>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus();heading.current?.scrollIntoView({block:'start'})},[step]);
 const pending=pendingDispatches(data,uid).length>0;
 const current=ownStock(data,uid);
 const stale=current.some(s=>!snapshot.some(x=>x.id===s.id&&x.qty===s.qty))||snapshot.some(s=>(data.stock.find(x=>x.id===s.id)?.qty??0)!==s.qty);
 const zeroLots=data.stock.filter(s=>s.qty===0&&groups.some(g=>s.location===g.prefix+uid)&&!snapshot.some(x=>x.id===s.id));
 let counted:ReturnCount[]=[];try{counted=returnCounts(snapshot,draft)}catch{/* Empty required fields are reported on continue. */}
 const difference=returnHasDifference(counted),total=sumQty(counted),damaged=sumQty(counted,'damaged');
 const edit=(id:string,key:'qty'|'damaged',value:string)=>setDraft(v=>({...v,[id]:{...v[id],[key]:value}}));
 const reload=()=>{const refreshed=[...current,...snapshot.filter(s=>s.qty===0&&data.stock.some(x=>x.id===s.id&&x.qty===0))];setDraft(v=>Object.fromEntries(refreshed.map(s=>[s.id,snapshot.some(x=>x.id===s.id&&x.qty===s.qty)&&v[s.id]?v[s.id]:{qty:'',damaged:'0'}])));setSnapshot(refreshed.map(s=>({...s})));setStep('count');setError('');};
 const submit=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();if(busy)return;setError('');
  try{
   if(pending)throw Error('Ada kiriman baru. Terima barang atau minta owner membatalkannya dahulu.');
   if(stale)throw Error('Catatan stok berubah. Perbarui daftar barang, lalu hitung kembali.');
   const counts=returnCounts(snapshot,draft);
   if(returnHasDifference(counts)&&!note.trim())throw Error('Tulis alasan selisih dengan catatan stok.');
   if(step==='count'){setStep('review');return}
   const payload={run_id:run.id,counts,note:note.trim()},key=JSON.stringify(payload);
   if(request.current?.key!==key)request.current={key,id:crypto.randomUUID()};
   setBusy(true);await act('submit',payload,request.current.id);onDone();
  }catch(e){setError((e as Error).message||'Laporan belum tersimpan. Coba lagi.')}finally{setBusy(false)}
 };
 return <div className="sales-closing"><button type="button" className="text-button" disabled={busy} onClick={step==='review'?()=>{setStep('count');setError('')}:onBack}><ArrowLeft size={16}/>{step==='review'?'Ubah hitungan':'Kembali ke barang saya'}</button><h2 ref={heading} tabIndex={-1}>{step==='count'?'Hitung barang pulang':'Periksa laporan pulang'}</h2><p className="sales-step">Langkah {step==='count'?'1 dari 2 · Hitung barang':'2 dari 2 · Kirim ke owner'}</p>
  {pending&&<p className="error">Ada kiriman menunggu diterima. Selesaikan penerimaan sebelum lapor pulang.</p>}
  {stale&&<div className="error">Catatan stok berubah selama Anda mengisi. <button type="button" onClick={reload}>Perbarui daftar barang</button></div>}
  <form onSubmit={submit}>
   {step==='count'?<>
    <p>Isi jumlah yang benar-benar dibawa pulang. Barang rusak termasuk dalam jumlah fisik.</p>
    {groups.map(g=>{const rows=snapshot.filter(s=>s.location===g.prefix+uid);return rows.length>0&&<section className="sales-box sales-count-group" key={g.prefix}><h3>{g.title}</h3><p>{g.hint}</p>{rows.map(s=>{const input=draft[s.id],qty=input?.qty.trim()!==''?Number(input?.qty):null,diff=qty!==null&&Number.isInteger(qty)?qty-s.qty:null;return <div className="sales-count-item" key={s.id}><div className="sales-line"><Lot data={data} line={s}/><small>Catatan<br/><b>{s.qty} pcs</b></small></div><div className="sales-count-fields"><Field label={g.prefix==='return_bad:'?'Jumlah rusak dibawa pulang':'Jumlah fisik pulang'}><input aria-label={'Jumlah fisik '+productName(data,s.batch_id)+' '+g.title+' '+expiry(data,s.batch_id)} type="number" min="0" step="1" inputMode="numeric" required value={input?.qty??''} placeholder="Isi jumlah" onChange={e=>edit(s.id,'qty',e.target.value)}/></Field>{g.prefix!=='return_bad:'&&<Field label="Di antaranya rusak"><input aria-label={'Jumlah rusak '+productName(data,s.batch_id)+' '+g.title+' '+expiry(data,s.batch_id)} type="number" min="0" step="1" max={qty===null?undefined:qty} inputMode="numeric" required value={input?.damaged??'0'} onChange={e=>edit(s.id,'damaged',e.target.value)}/></Field>}</div>{diff!==null&&diff!==0&&<p className="sales-difference">Selisih {diff>0?'+':''}{diff} pcs dari catatan</p>}</div>})}</section>})}
    {!snapshot.length&&<div className="sales-box"><h3>Tidak ada sisa menurut catatan</h3><p>Pastikan tidak ada barang yang dibawa pulang sebelum melanjutkan.</p></div>}
    {zeroLots.length>0&&<details className="sales-found"><summary>Ada barang lain yang ditemukan?</summary><Field label="Pilih barang yang ditemukan"><select value="" onChange={e=>{const s=zeroLots.find(x=>x.id===e.target.value);if(s){setSnapshot(v=>[...v,{...s}]);setDraft(v=>({...v,[s.id]:{qty:'',damaged:'0'}}))}}}><option value="">Pilih barang</option>{zeroLots.map(s=><option key={s.id} value={s.id}>{productName(data,s.batch_id)} · {category(s.location)} · {expiry(data,s.batch_id)} · {rupiah(s.price)} · lot {String(data.batches.find(b=>b.id===s.batch_id)?.code||s.batch_id).slice(-8)}</option>)}</select></Field><small>Hanya untuk barang yang pernah tercatat sebagai bawaan Anda.</small></details>}
    <Field label={difference?'Alasan selisih (wajib)':'Catatan (opsional)'}><textarea value={note} onChange={e=>setNote(e.target.value)} required={difference} placeholder={difference?'Contoh: 2 pcs jatuh saat perjalanan':''}/></Field>
   </>:<>
    <section className="sales-box"><h3>Diserahkan kepada owner</h3><div className="sales-total"><strong>{total} pcs</strong><span>termasuk {damaged} pcs rusak</span></div>{groups.map(g=>{const rows=counted.filter(c=>snapshot.find(s=>s.id===c.stock_id)?.location===g.prefix+uid);return rows.length>0&&<div className="sales-review-group" key={g.prefix}><b>{g.title}</b>{rows.map(c=>{const s=snapshot.find(x=>x.id===c.stock_id)!;return <div className="sales-line" key={c.stock_id}><div><Lot data={data} line={s}/>{c.qty!==c.expected&&<small className="sales-difference">Catatan {c.expected} · selisih {c.qty-c.expected>0?'+':''}{c.qty-c.expected}</small>}</div><span><b>{c.qty} pcs</b>{c.damaged>0&&<small>{c.damaged} rusak</small>}</span></div>})}</div>})}{note&&<p><b>Catatan:</b> {note}</p>}</section>
    <p className="sales-submit-note">Setelah dikirim, serahkan barang ke owner. Kunjungan berikutnya bisa dicatat setelah owner menerima laporan.</p>
   </>}
   {error&&<p role="alert" className="error">{error}</p>}
   <div className="sales-action-bar"><button className="primary" type="submit" disabled={busy||pending||stale}>{busy?'Mengirim laporan…':step==='count'?'Periksa hitungan':'Kirim laporan pulang'}</button></div>
  </form>
 </div>;
}
export function SalesStock({data,uid,act,navigate}:Props){
 const [tab,setTab]=useState<'work'|'history'>('work'),[screen,setScreen]=useState<Screen>('overview'),[selected,setSelected]=useState<string|null>(null),[confirmed,setConfirmed]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[request,setRequest]=useState(()=>crypto.randomUUID());
 const top=useRef<HTMLDivElement>(null),run=activeRun(data,uid),pending=pendingDispatches(data,uid),lots=ownStock(data,uid),cash=cashOutstanding(data,uid);
 const dispatch=pending.find(d=>d.id===selected);
 useEffect(()=>{top.current?.scrollIntoView({block:'start'})},[screen,tab]);
 useEffect(()=>{
  if(busy||screen==='overview')return;
  if(run?.status==='submitted'){setScreen('overview');setNotice('Laporan sudah terkirim. Tunggu owner menerima barang.');return}
  if(screen==='receive'&&!dispatch){setScreen('overview');setNotice('Pengiriman sudah diproses atau dibatalkan. Catatan barang telah diperbarui.');return}
  if(screen==='start'&&run){setScreen('overview');setNotice('Pekerjaan sudah dimulai. Catatan barang telah diperbarui.');return}
  if(screen==='closing'&&!run){setScreen('overview');setNotice('Pekerjaan ini sudah selesai. Laporan tersedia di Riwayat.');return}
  if(screen==='start'&&pending.length>0){setScreen('overview');setNotice('Ada kiriman baru dari owner. Periksa dan terima barang terlebih dahulu.')}
 },[busy,screen,run?.status,dispatch?.id,pending.length]);
 const open=(next:Screen,id?:string)=>{setScreen(next);setSelected(id||null);setConfirmed(false);setNotice('');setError('');setRequest(crypto.randomUUID())};
 const save=async(action:string,payload:any)=>{if(busy)return;setBusy(true);setError('');try{await act(action,payload,request);setScreen('overview')}catch(e){setError((e as Error).message||'Belum tersimpan. Coba lagi.')}finally{setBusy(false)}};
 const cashLink=<button type="button" className="sales-cash-link" onClick={()=>navigate?.('money')}><span>Uang belum disetor<b>{rupiah(cash)}</b></span><span>Setoran <ChevronRight size={16}/></span></button>;
 if(screen==='closing'&&run?.status==='working')return <div className="sales-stock"><Closing key={run.id} data={data} uid={uid} run={run} lots={lots} act={act} onBack={()=>open('overview')} onDone={()=>open('overview')}/></div>;
 return <div className="sales-stock" ref={top}>
  {notice&&<p className="info" role="status">{notice}</p>}
  {screen==='overview'?<div className="sales-tabs" aria-label="Barang dan laporan"><button type="button" aria-pressed={tab==='work'} onClick={()=>setTab('work')}>Pekerjaan saya</button><button type="button" aria-pressed={tab==='history'} onClick={()=>setTab('history')}>Riwayat</button></div>:<button type="button" className="text-button" disabled={busy} onClick={()=>open('overview')}><ArrowLeft size={16}/>Kembali</button>}
  {screen==='overview'&&tab==='history'?<History data={data} uid={uid}/>:screen==='receive'&&dispatch?<section className="sales-box"><h2>Terima barang dari owner</h2><p>Cocokkan jumlah ini dengan barang yang diterima.</p>{dispatch.lines.map((line:any,i:number)=><div className="sales-line" key={i}><Lot data={data} line={line}/><strong>{line.qty} pcs</strong></div>)}<div className="sales-line sales-receive-total"><b>Total diterima</b><b>{sumQty(dispatch.lines)} pcs</b></div><label className="sales-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>Jumlah barang sudah sesuai.</span></label><p>Kalau berbeda, minta owner memperbaiki pengiriman dahulu.</p>{error&&<p className="error" role="alert">{error}</p>}<div className="sales-action-bar"><button className="primary" disabled={busy||!confirmed} onClick={()=>void save('receive_start',{dispatch_id:dispatch.id})}>{busy?'Menyimpan…':run?'Terima tambahan barang':'Terima & mulai kerja'}</button></div></section>:screen==='start'?<section className="sales-box"><h2>Mulai kerja</h2>{lots.length?<><p>Saldo barang berikut akan tercatat sebagai bawaan awal Anda.</p><StockBreakdown data={data} lots={lots}/></>:<p>Anda bisa mengunjungi toko untuk menagih atau mengambil retur, meski belum membawa barang baru.</p>}{lots.length>0&&<p>Jika jumlah berbeda, catat hasil hitung fisik saat lapor pulang.</p>}{error&&<p className="error" role="alert">{error}</p>}<div className="sales-action-bar"><button className="primary" disabled={busy} onClick={()=>void save('start',{})}>{busy?'Menyimpan…':'Mulai kerja'}</button></div></section>:<>
   {run?.status==='submitted'?<><section className="sales-box sales-next"><span className="sales-status"><Check size={16}/>Laporan terkirim</span><h2>Serahkan barang ke owner</h2><p>{sumQty(run.closing||[])} pcs dilaporkan pulang. Tunggu owner memeriksa dan menerima barang.</p><details className="sales-history"><summary>Lihat laporan yang dikirim</summary><Report data={data} run={run}/></details></section>{cashLink}</>:<>
    <section className="sales-box sales-next">
     {pending.length>0?<><span className="sales-status">{run?'Tambahan barang':'Barang siap diterima'}</span><h2>{sumQty(pending[0].lines)} pcs dari owner</h2><p>{pending[0].lines.map((l:any)=>productName(data,l.batch_id)+': '+l.qty+' pcs').join(' · ')}</p><button className="primary" onClick={()=>open('receive',pending[0].id)}>Periksa & terima barang</button>{pending.length>1&&<small>Masih ada {pending.length-1} pengiriman berikutnya.</small>}</>:run?.status==='working'?<><div className="sales-heading"><span className="sales-status">Sedang bekerja</span><small>Mulai {stamp(run.opened_at)}</small></div><h2>Sudah selesai keliling?</h2><p>Hitung sisa bawaan dan retur, lalu kirim laporan ke owner.</p><button className="primary" onClick={()=>open('closing')}>Buat laporan pulang</button><button className="text-button" onClick={()=>navigate?.('stores')}>Lanjut kunjungi toko</button></>:<><h2>{lots.length?'Mulai dengan saldo bawaan':'Belum mulai kerja'}</h2><p>{lots.length?'Bawaan yang tercatat akan menjadi stok awal kerja.':'Belum ada kiriman dari owner. Anda tetap bisa mulai untuk menagih atau mengambil retur.'}</p><button className="primary" onClick={()=>open('start')}>Mulai kerja</button></>}
    </section>
    <StockBreakdown data={data} lots={lots}/>{cashLink}
   </>}
  </>}
 </div>;
}
