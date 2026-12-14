import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Check} from 'lucide-react';
import {useBackHandler} from './BackNavigation';
import {Field} from './forms';
import {type Data,type Row,csv,rupiah} from './lib';
import {activeRun,cashOutstanding,ownStock,pendingDispatches,productName,runTotals,sumQty} from './stockWorkflow';
import {returnCounts,returnHasDifference,type ReturnDraft,type ReturnCount} from './salesReturn';
import {SalesMoney,MoneyHistory,type SalesActions} from './SalesMoney';
import './SalesStock.css';

type Props=SalesActions&{data:Data;uid:string;act:(action:string,payload:any,id?:string)=>Promise<any>;navigate?:(page:string)=>void};
type Screen='overview'|'closing';
const groups=[
 {prefix:'user:',title:'Sisa bawaan baru',hint:'Barang baru yang belum dititipkan.'},
 {prefix:'return_',title:'Retur',hint:'Titipan sebelumnya yang tidak laku dan diambil dari toko.'},
];
const belongs=(location:string,prefix:string,uid:string)=>prefix==='return_'?['return_good:'+uid,'return_bad:'+uid].includes(location):location===prefix+uid;
const stamp=(s:string)=>new Date(s).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const category=(location?:string)=>groups.find(g=>location?.startsWith(g.prefix))?.title||'Barang';
function Lot({data,line}:{data:Data;line:Row|any}){
 const batch=data.batches.find(b=>b.id===line.batch_id);
 const ambiguous=data.batches.some(b=>b.id!==line.batch_id&&b.product_id===batch?.product_id);
 return <div className="sales-lot"><b>{productName(data,line.batch_id)}</b><small>{rupiah(Number(line.price||0))}/pcs{ambiguous&&<> · lot {String(batch?.code||line.batch_id).slice(-8)}</>}</small></div>;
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
  {(run.closing||[]).map((line:any)=>{const receipt=(run.receipt||[]).find((r:any)=>r.stock_id===line.stock_id);return <div className="sales-report-item" key={line.stock_id}><small>{category(line.location)}</small><div className="sales-line"><Lot data={data} line={line}/><strong>{line.qty} pcs</strong></div><small>Catatan sistem {line.expected}{receipt?' · diterima owner '+receipt.received:''}</small></div>})}
  {!(run.closing||[]).length&&<p>Tidak ada barang dibawa pulang.</p>}
  <dl className="sales-summary-list"><div><dt>Penjualan toko</dt><dd>{rupiah(totals.salesValue)}</dd></div><div><dt>Tunai diterima</dt><dd>{rupiah(totals.cashCollected)}</dd></div>{totals.transferPending>0&&<div><dt>Transfer belum dikonfirmasi</dt><dd>{rupiah(totals.transferPending)}</dd></div>}</dl>
  {run.cash_due!=null&&<dl className="sales-summary-list"><div><dt>Kas sebelum setoran</dt><dd>{rupiah(run.cash_due)}</dd></div><div><dt>Setoran dilaporkan</dt><dd>{rupiah(run.cash_declared)}</dd></div><div><dt>Diterima owner</dt><dd>{run.cash_received==null?'Menunggu':rupiah(run.cash_received)}</dd></div></dl>}
  {run.note&&<p><b>Catatan Anda:</b> {run.note}</p>}{run.owner_note&&<p><b>Catatan owner:</b> {run.owner_note}</p>}
 </div>;
}
function History({data,uid,onReceipt}:Pick<Props,'data'|'uid'|'onReceipt'>){
 const [visible,setVisible]=useState(10);
 const [opened,setOpened]=useState<Set<string>>(()=>new Set());
 const toggle=(id:string,open:boolean)=>setOpened(previous=>{
  const next=new Set(previous);
  if(open)next.add(id);else next.delete(id);
  return next;
 });
 const reports=(data.stock_runs||[]).filter(r=>r.actor_id===uid&&r.status==='closed').sort((a,b)=>b.opened_at.localeCompare(a.opened_at));
 const archived=(data.work_days||[]).filter(r=>r.actor_id===uid);
 return <><MoneyHistory data={data} uid={uid} onReceipt={onReceipt}/><section className="sales-box"><div className="sales-heading"><h2>Laporan selesai</h2>{reports.length>0&&<button type="button" onClick={()=>csv(reports.map(r=>({mulai:r.opened_at,selesai:r.closed_at,...runTotals(data,r),kas_belum_disetor:r.cash_due,setoran_dilaporkan:r.cash_declared,diterima_owner:r.cash_received,catatan_sales:r.note,catatan_owner:r.owner_note||''})),'laporan-barang.csv')}>Ekspor</button>}</div>{!reports.length&&<p>Belum ada laporan yang diterima owner.</p>}{reports.slice(0,visible).map(r=><details className="sales-history" key={r.id} onToggle={e=>toggle(r.id,e.currentTarget.open)}><summary><span>{stamp(r.opened_at)}<small>Diterima {stamp(r.closed_at)}</small></span><span className="badge green">Selesai</span></summary>{opened.has(r.id)&&<Report data={data} run={r}/>}</details>)}{reports.length>visible&&<button className="text-button" type="button" onClick={()=>setVisible(v=>v+10)}>Lihat laporan lain</button>}{archived.length>0&&<details className="sales-history"><summary>Arsip hitung stok lama</summary><p>Hitung fisik sebelum alur serah-terima.</p>{archived.map(w=><div className="sales-line" key={w.id}><span>{w.work_date}</span><small>Awal {sumQty(w.opening||[],'counted')} · akhir {w.closed_at?sumQty(w.closing||[],'counted'):'belum dicatat'}</small></div>)}</details>}</section></>;
}
function Closing({data,uid,run,lots,act,onBack,onDone}:{data:Data;uid:string;run:Row;lots:Row[];act:Props['act'];onBack:()=>void;onDone:()=>void}){
 const [snapshot,setSnapshot]=useState(()=>lots.map(s=>({...s}))),[draft,setDraft]=useState<ReturnDraft>(()=>Object.fromEntries(lots.map(s=>[s.id,{qty:'',damaged:'0'}]))),[step,setStep]=useState<'count'|'review'>('count'),[note,setNote]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const request=useRef<{key:string;id:string}|null>(null);
 useBackHandler(()=>{if(step==='review'){setStep('count');setError('')}else onBack()},true,40,busy);
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus();heading.current?.scrollIntoView({block:'start'})},[step]);
 const cash=cashOutstanding(data,uid),[cashExpected,setCashExpected]=useState(cash),[cashDeclared,setCashDeclared]=useState(String(cash));
 const cashStale=cash!==cashExpected;
 const pending=pendingDispatches(data,uid).length>0;
 const pendingCash=data.handovers.find(h=>h.actor_id===uid&&h.status==='pending'&&!h.run_id);
 const current=ownStock(data,uid);
 const stale=current.some(s=>!snapshot.some(x=>x.id===s.id&&x.qty===s.qty))||snapshot.some(s=>(data.stock.find(x=>x.id===s.id)?.qty??0)!==s.qty);
 const zeroLots=data.stock.filter(s=>s.qty===0&&groups.some(g=>belongs(s.location,g.prefix,uid))&&!snapshot.some(x=>x.id===s.id));
 let counted:ReturnCount[]=[];try{counted=returnCounts(snapshot,draft)}catch{/* Empty required fields are reported on continue. */}
 const difference=returnHasDifference(counted),total=sumQty(counted),damaged=sumQty(counted,'damaged');
 const edit=(id:string,key:'qty'|'damaged',value:string)=>setDraft(v=>({...v,[id]:{...v[id],[key]:value}}));
 const reload=()=>{const refreshed=[...current,...snapshot.filter(s=>s.qty===0&&data.stock.some(x=>x.id===s.id&&x.qty===0))];setDraft(v=>Object.fromEntries(refreshed.map(s=>[s.id,snapshot.some(x=>x.id===s.id&&x.qty===s.qty)&&v[s.id]?v[s.id]:{qty:'',damaged:'0'}])));setSnapshot(refreshed.map(s=>({...s})));setCashExpected(cash);setCashDeclared(String(cash));setStep('count');setError('');};
 const submit=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();if(busy)return;setError('');
  try{
   if(pending)throw Error('Ada kiriman baru. Terima barang atau minta owner membatalkannya dahulu.');
   if(stale||cashStale)throw Error('Catatan stok atau uang berubah. Perbarui daftar barang, lalu hitung kembali.');
   const counts=returnCounts(snapshot,draft);
   if(returnHasDifference(counts)&&!note.trim())throw Error('Tulis alasan selisih dengan catatan stok.');
   if(cashDeclared.trim()===''||!Number.isSafeInteger(Number(cashDeclared))||Number(cashDeclared)<0||Number(cashDeclared)>cashExpected)throw Error('Isi setoran antara 0 dan saldo uang belum disetor.');
   if(Number(cashDeclared)!==cashExpected&&!note.trim())throw Error('Isi alasan kekurangan setoran.');
   if(step==='count'){setStep('review');return}
   const payload={run_id:run.id,counts,note:note.trim(),cash_expected:cashExpected,cash_declared:Number(cashDeclared)},key=JSON.stringify(payload);
   if(request.current?.key!==key)request.current={key,id:crypto.randomUUID()};
   setBusy(true);await act('submit_close',payload,request.current.id);onDone();
  }catch(e){setError((e as Error).message||'Laporan belum tersimpan. Coba lagi.')}finally{setBusy(false)}
 };
 return <div className="sales-closing"><h2 ref={heading} tabIndex={-1}>{step==='count'?'Hitung barang dan uang':'Periksa laporan pulang'}</h2><p className="sales-step">Langkah {step==='count'?'1':'2'} dari 2</p>
  {pending&&<p className="error">Ada kiriman menunggu diterima. Selesaikan penerimaan sebelum lapor pulang.</p>}
  {(stale||cashStale)&&<div className="error">Stok atau uang berubah selama Anda mengisi. <button type="button" onClick={reload}>Perbarui saldo</button></div>}
  <form onSubmit={submit}><fieldset className="form-content" disabled={busy}>
   {step==='count'?<>
    {groups.map(g=>{const rows=snapshot.filter(s=>belongs(s.location,g.prefix,uid));return rows.length>0&&<section className="sales-box sales-count-group" key={g.prefix}><h3>{g.title}</h3><p>{g.hint}</p>{rows.map(s=>{const input=draft[s.id],qty=input?.qty.trim()!==''?Number(input?.qty):null,diff=qty!==null&&Number.isInteger(qty)?qty-s.qty:null;return <div className="sales-count-item" key={s.id}><div className="sales-line"><Lot data={data} line={s}/><small>Catatan<br/><b>{s.qty} pcs</b></small></div><div className="sales-count-fields"><Field label="Jumlah dibawa pulang"><input aria-label={'Jumlah fisik '+productName(data,s.batch_id)+' '+g.title+' '+s.id} type="number" min="0" step="1" inputMode="numeric" required value={input?.qty??''} placeholder="Isi jumlah" onChange={e=>edit(s.id,'qty',e.target.value)}/></Field></div>{diff!==null&&diff!==0&&<p className="sales-difference">Selisih {diff>0?'+':''}{diff} pcs dari catatan</p>}</div>})}</section>})}
    {!snapshot.length&&<div className="sales-box"><h3>Tidak ada sisa menurut catatan</h3><p>Pastikan tidak ada barang yang dibawa pulang sebelum melanjutkan.</p></div>}
    {zeroLots.length>0&&<details className="sales-found"><summary>Ada barang lain yang ditemukan?</summary><Field label="Pilih barang yang ditemukan"><select value="" onChange={e=>{const s=zeroLots.find(x=>x.id===e.target.value);if(s){setSnapshot(v=>[...v,{...s}]);setDraft(v=>({...v,[s.id]:{qty:'',damaged:'0'}}))}}}><option value="">Pilih barang</option>{zeroLots.map(s=><option key={s.id} value={s.id}>{productName(data,s.batch_id)} · {category(s.location)} · {rupiah(s.price)} · lot {String(data.batches.find(b=>b.id===s.batch_id)?.code||s.batch_id).slice(-8)}</option>)}</select></Field><small>Hanya untuk barang yang pernah tercatat sebagai bawaan Anda.</small></details>}
    <section className="sales-box"><h3>Uang diserahkan ke owner</h3><div className="sales-line"><span>Seluruh uang belum disetor</span><b>{rupiah(cashExpected)}</b></div><Field label="Jumlah uang yang diserahkan (Rp)"><input type="number" inputMode="numeric" min="0" max={cashExpected} step="1" required value={cashDeclared} onChange={e=>setCashDeclared(e.target.value)}/></Field><small>{pendingCash?'Pengajuan '+rupiah(pendingCash.amount)+' sudah termasuk dan akan digabung di sini.':'Termasuk saldo pekerjaan sebelumnya.'} Kas berkurang setelah owner menerima.</small></section>
    <Field label={difference||Number(cashDeclared)!==cashExpected?'Alasan selisih (wajib)':'Catatan (opsional)'}><textarea value={note} onChange={e=>setNote(e.target.value)} required={difference||Number(cashDeclared)!==cashExpected} placeholder={difference?'Contoh: 2 pcs jatuh saat perjalanan':''}/></Field>
   </>:<>
    <section className="sales-box"><h3>Diserahkan kepada owner</h3><div className="sales-total"><strong>{total} pcs</strong></div>{groups.map(g=>{const rows=counted.filter(c=>belongs(snapshot.find(s=>s.id===c.stock_id)?.location||'',g.prefix,uid));return rows.length>0&&<div className="sales-review-group" key={g.prefix}><b>{g.title}</b>{rows.map(c=>{const s=snapshot.find(x=>x.id===c.stock_id)!;return <div className="sales-line" key={c.stock_id}><div><Lot data={data} line={s}/>{c.qty!==c.expected&&<small className="sales-difference">Catatan {c.expected} · selisih {c.qty-c.expected>0?'+':''}{c.qty-c.expected}</small>}</div><span><b>{c.qty} pcs</b></span></div>})}</div>})}{note&&<p><b>Catatan:</b> {note}</p>}</section>
    <section className="sales-box"><h3>Setoran uang</h3><div className="sales-line"><span>Diserahkan</span><b>{rupiah(Number(cashDeclared))}</b></div><div className="sales-line"><span>Sisa jika setoran diterima</span><b>{rupiah(cashExpected-Number(cashDeclared))}</b></div></section><p className="sales-submit-note">Serahkan barang dan uang ke owner setelah mengirim laporan.</p>
   </>}
   </fieldset>{error&&<p role="alert" className="error">{error}</p>}
   <div className="sales-action-bar"><button className="primary" type="submit" disabled={busy||pending||stale||cashStale}>{busy?'Mengirim laporan…':step==='count'?'Periksa hitungan':'Kirim laporan barang & uang'}</button></div>
  </form>
 </div>;
}
export function SalesStock({data,uid,act,navigate,...actions}:Props){
 const [tab,setTab]=useState<'work'|'history'>('work'),[screen,setScreen]=useState<Screen>('overview'),[notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const requests=useRef(new Map<string,string>()),saving=useRef(false);
 const top=useRef<HTMLDivElement>(null),run=activeRun(data,uid),pending=pendingDispatches(data,uid),lots=ownStock(data,uid);
 useEffect(()=>{top.current?.scrollIntoView({block:'start'})},[screen,tab]);
 useEffect(()=>{
  if(busy||screen==='overview')return;
  if(run?.status==='submitted'){setScreen('overview');setNotice('Laporan terkirim. Tunggu konfirmasi owner.');return}
  if(screen==='closing'&&!run){setScreen('overview');setNotice('Pekerjaan ini sudah selesai. Laporan tersedia di Riwayat.');return}
 },[busy,screen,run?.status]);
 const open=(next:Screen)=>{if(saving.current)return;setScreen(next);setNotice('');setError('')};
 const save=async(action:string,payload:any)=>{
  if(saving.current||run?.status==='submitted')return;
  const key=JSON.stringify({action,payload});
  if(!requests.current.has(key))requests.current.set(key,crypto.randomUUID());
  saving.current=true;setBusy(true);setError('');setNotice('');
  try{await act(action,payload,requests.current.get(key)!);requests.current.delete(key);setScreen('overview');setNotice(action==='receive_start'?(run?'Tambahan barang diterima.':'Barang diterima. Anda sudah mulai kerja.'):'Anda sudah mulai kerja.')}
  catch(e){setError((e as Error).message||'Belum tersimpan. Coba lagi.')}
  finally{saving.current=false;setBusy(false)}
 };
 useBackHandler(()=>{},busy,1000,true);
 useBackHandler(()=>setTab('work'),screen==='overview'&&tab==='history',20,busy);
 if(screen==='closing'&&run?.status==='working')return <div className="sales-stock"><Closing key={run.id} data={data} uid={uid} run={run} lots={lots} act={act} onBack={()=>open('overview')} onDone={()=>open('overview')}/></div>;
 return <div className="sales-stock" ref={top}>
  {notice&&<p className="info" role="status">{notice}</p>}
  {error&&<p className="error" role="alert">{error}</p>}
  {screen==='overview'?<div className="sales-tabs" aria-label="Barang dan uang"><button type="button" disabled={busy} aria-pressed={tab==='work'} onClick={()=>setTab('work')}>Saat ini</button><button type="button" disabled={busy} aria-pressed={tab==='history'} onClick={()=>setTab('history')}>Riwayat</button></div>:null}
  {screen==='overview'&&tab==='history'?<History data={data} uid={uid} onReceipt={actions.onReceipt}/>:<>
   {run?.status==='submitted'?<><section className="sales-box sales-next"><span className="sales-status"><Check size={16}/>Laporan terkirim</span><h2>Serahkan {run.cash_declared!=null?'barang dan uang':'barang'} ke owner</h2><p>{sumQty(run.closing||[])} pcs{run.cash_declared!=null&&<> · {rupiah(run.cash_declared)}</>}. Tunggu konfirmasi owner.</p><details className="sales-history"><summary>Lihat laporan yang dikirim</summary><Report data={data} run={run}/></details></section></>:<>
    {pending.length>0?pending.map(dispatch=><section className="sales-box sales-next sales-receipt" key={dispatch.id}>
     <div className="sales-heading"><h2>{run?'Tambahan barang':'Barang dari owner'}</h2><small>{stamp(dispatch.created_at)}</small></div>
     {dispatch.lines.map((line:any,i:number)=><div className="sales-line" key={i}><Lot data={data} line={line}/><strong>{line.qty} pcs</strong></div>)}
     <div className="sales-line sales-receive-total"><b>Total diterima</b><b>{sumQty(dispatch.lines)} pcs</b></div>
     <p className="hint">Terima jika jumlah sesuai. Jika berbeda, minta owner memperbaikinya.</p>
     <button className="primary" disabled={busy} onClick={()=>void save('receive_start',{dispatch_id:dispatch.id})}>{busy?'Menyimpan…':run?'Terima tambahan':'Terima & mulai kerja'}</button>
    </section>):run?.status==='working'?<section className="sales-box sales-next"><div className="sales-heading"><span className="sales-status">Sedang bekerja</span><small>Mulai {stamp(run.opened_at)}</small></div><div className="sales-work-actions"><button disabled={busy} onClick={()=>navigate?.('dashboard')}>Rute hari ini</button><button className="primary" disabled={busy} onClick={()=>open('closing')}>Lapor pulang</button></div></section>:<section className="sales-box sales-next"><h2>Mulai kerja</h2>{lots.length?<><p>Barang berikut menjadi stok awal Anda.</p>{lots.map(line=><div className="sales-line" key={line.id}><div><Lot data={data} line={line}/><small>{category(line.location)}</small></div><strong>{line.qty} pcs</strong></div>)}</>:<p>Belum ada kiriman. Anda bisa mulai untuk menagih atau mengambil retur.</p>}<button className="primary" disabled={busy} onClick={()=>void save('start',{})}>{busy?'Menyimpan…':'Mulai kerja'}</button></section>}
    {(run||pending.length>0)&&<StockBreakdown data={data} lots={lots}/>}
   </>}
   <SalesMoney data={data} uid={uid} busy={busy} {...actions}/>
  </>}
 </div>;
}
