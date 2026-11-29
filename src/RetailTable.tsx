import {useMemo,useState} from 'react';
import {Search} from 'lucide-react';
import {type Data,type Row,rupiah} from './lib';
import './RetailTable.css';

type Props={data:Data;onOpen:(store:Row)=>void;onEdit:(store:Row)=>void;onDelete:(store:Row)=>void};
const pageSize=25;
const visitDate=(value:string)=>new Date(value).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',year:'numeric'});

export function RetailTable({data,onOpen,onEdit,onDelete}:Props){
 const [query,setQuery]=useState(''),[status,setStatus]=useState('all'),[salesman,setSalesman]=useState('all'),[sort,setSort]=useState('name'),[page,setPage]=useState(0);
 const rows=useMemo(()=>{
  const quantities=new Map<string,number>(),debts=new Map<string,number>(),visits=new Map<string,string>(),assigned=new Map<string,Set<string>>();
  for(const s of data.stock)if(s.location.startsWith('store:'))quantities.set(s.location.slice(6),(quantities.get(s.location.slice(6))||0)+Number(s.qty));
  for(const i of data.invoices)debts.set(i.store_id,(debts.get(i.store_id)||0)+Number(i.total)-Number(i.paid));
  for(const v of data.visits)if(v.created_at>(visits.get(v.store_id)||''))visits.set(v.store_id,v.created_at);
  for(const a of data.store_assignments){if(!assigned.has(a.store_id))assigned.set(a.store_id,new Set());assigned.get(a.store_id)!.add(a.salesman_id)}
  const people=new Map(data.profiles.map(p=>[p.id,p]));
  return data.stores.map(store=>({store,qty:quantities.get(store.id)||0,debt:debts.get(store.id)||0,visit:visits.get(store.id)||'',sales:[...(assigned.get(store.id)||[])].map(id=>({id,name:people.get(id)?.name||'Akun lama',active:people.get(id)?.active!==false}))}));
 },[data]);
 const search=query.trim().toLocaleLowerCase('id-ID');
 const filtered=rows.filter(r=>(status==='all'||r.store.active===(status==='active'))&&(salesman==='all'||(salesman==='unassigned'?!r.sales.length:r.sales.some(s=>s.id===salesman)))&&[r.store.name,r.store.address,r.store.phone,...r.sales.map(s=>s.name)].join(' ').toLocaleLowerCase('id-ID').includes(search)).sort((a,b)=>{
  const fallback=()=>a.store.name.localeCompare(b.store.name,'id');
  return sort==='debt'?b.debt-a.debt||fallback():sort==='visit'?b.visit.localeCompare(a.visit)||fallback():sort==='stock'?b.qty-a.qty||fallback():fallback();
 });
 const pages=Math.max(1,Math.ceil(filtered.length/pageSize)),current=Math.min(page,pages-1),visible=filtered.slice(current*pageSize,(current+1)*pageSize);
 const people=data.profiles.filter(p=>p.role==='salesman').sort((a,b)=>a.name.localeCompare(b.name,'id'));
 return <section className="retail-data" aria-label="Data toko retail">
  <div className="retail-filters">
   <label className="retail-search"><Search size={17}/><input type="search" aria-label="Cari toko, alamat, atau salesman" placeholder="Cari toko, alamat, salesman…" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label>
   <label><span>Status</span><select value={status} onChange={e=>{setStatus(e.target.value);setPage(0)}}><option value="all">Semua status</option><option value="active">Aktif</option><option value="inactive">Nonaktif</option></select></label>
   <label><span>Salesman</span><select value={salesman} onChange={e=>{setSalesman(e.target.value);setPage(0)}}><option value="all">Semua salesman</option><option value="unassigned">Belum ditugaskan</option>{people.map(p=><option value={p.id} key={p.id}>{p.name}{p.active?'':' (nonaktif)'}</option>)}</select></label>
   <label><span>Urutkan</span><select value={sort} onChange={e=>{setSort(e.target.value);setPage(0)}}><option value="name">Nama A–Z</option><option value="debt">Piutang terbesar</option><option value="visit">Kunjungan terbaru</option><option value="stock">Stok terbanyak</option></select></label>
  </div>
  <div className="retail-data-caption"><span><b>{filtered.length}</b> toko{filtered.length!==rows.length?' dari '+rows.length:''}</span><span>Stok berdasarkan catatan terakhir</span></div>
  <div className="table-wrap retail-table-scroll" tabIndex={0} role="region" aria-label="Tabel toko retail, geser untuk melihat seluruh kolom">
   <table className="retail-table"><thead><tr><th scope="col">Toko</th><th scope="col">Salesman</th><th scope="col" className="number">Stok (pcs)</th><th scope="col" className="number">Piutang</th><th scope="col">Kunjungan terakhir</th><th scope="col">Tindakan</th></tr></thead><tbody>
    {visible.map(r=><tr key={r.store.id}>
     <td><button className="retail-name" onClick={()=>onOpen(r.store)}>{r.store.name}</button><small>{r.store.address||'Alamat belum diisi'}</small><span className={r.store.active?'badge green':'badge'}>{r.store.active?'Aktif':'Nonaktif'}</span></td>
     <td>{r.sales.length?r.sales.map(s=><span className="retail-person" key={s.id}>{s.name}{!s.active&&<small>Nonaktif</small>}</span>):<span className="muted">Belum ditugaskan</span>}</td>
     <td className="number">{r.qty.toLocaleString('id-ID')}</td><td className="number">{rupiah(r.debt)}</td><td>{r.visit?visitDate(r.visit):<span className="muted">Belum dikunjungi</span>}</td>
     <td><div className="retail-actions"><button onClick={()=>onOpen(r.store)} aria-label={'Detail '+r.store.name}>Detail</button><button onClick={()=>onEdit(r.store)} aria-label={'Edit '+r.store.name}>Edit</button><button className="retail-delete" onClick={()=>onDelete(r.store)} aria-label={'Hapus '+r.store.name}>Hapus</button></div></td>
    </tr>)}
    {!visible.length&&<tr><td colSpan={6} className="retail-empty">{rows.length?'Tidak ada toko sesuai pencarian atau filter.':'Belum ada toko. Tambahkan toko pertama untuk mulai mencatat titipan.'}</td></tr>}
   </tbody></table>
  </div>
  <div className="retail-pagination"><span>{filtered.length?current*pageSize+1:0}–{Math.min((current+1)*pageSize,filtered.length)} dari {filtered.length} toko</span><div><button disabled={current===0} onClick={()=>setPage(current-1)}>Sebelumnya</button><span>{current+1} / {pages}</span><button disabled={current+1>=pages} onClick={()=>setPage(current+1)}>Berikutnya</button></div></div>
 </section>;
}
