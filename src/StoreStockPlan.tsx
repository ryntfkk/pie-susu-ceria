import {useBackHandler} from './BackNavigation';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Field} from './forms';
import {type Data,type Row} from './lib';
import {businessDate} from './operations';
import './StoreStockPlan.css';

type Props={data:Data;store:Row;act:(action:string,payload:any,id?:string)=>Promise<any>};
export function StoreStockPlan({data,store,act}:Props){
 const targets=(data.store_targets||[]).filter(t=>t.store_id===store.id);
 const products=data.products.filter(p=>p.active!==false||targets.some(t=>t.product_id===p.id));
 const [editing,setEditing]=useState(false),[productId,setProductId]=useState(''),[quantity,setQuantity]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useBackHandler(()=>setEditing(false),editing,20,busy);
 const request=useRef<{key:string;id:string}|null>(null);
 useEffect(()=>{setEditing(false);setError('');request.current=null},[store.id]);
 const selectProduct=(id:string)=>{setProductId(id);setQuantity(String(targets.find(t=>t.product_id===id)?.qty??''));setError('')};
 const startEdit=()=>{selectProduct(products.find(p=>p.active!==false)?.id||products[0]?.id||'');setEditing(true);request.current=null};
 const today=businessDate();
 const remaining=(id:string)=>data.stock.filter(s=>s.location==='store:'+store.id&&s.qty>0&&data.batches.some(b=>b.id===s.batch_id&&b.product_id===id)).reduce((n,s)=>n+Number(s.qty),0);
 const save=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();if(busy)return;setError('');
  const qty=Number(quantity);
  if(!products.some(p=>p.id===productId)||quantity.trim()===''||!Number.isInteger(qty)||qty<0||qty>2147483647){setError('Pilih produk dan isi jumlah ideal berupa angka bulat minimal 0.');return}
  const payload={store_id:store.id,product_id:productId,qty},key=JSON.stringify(payload);
  if(request.current?.key!==key)request.current={key,id:crypto.randomUUID()};
  setBusy(true);
  try{await act('target_save',payload,request.current.id);setEditing(false);request.current=null}
  catch(err){setError((err as Error)?.message||'Stok ideal belum tersimpan. Coba lagi.')}
  finally{setBusy(false)}
 };
 return <section className="panel stock-plan" aria-label="Perencanaan stok toko">
  <div className="section-title"><h2>Stok ideal toko</h2>{!editing&&<button type="button" disabled={!products.length} onClick={startEdit}>Atur stok ideal</button>}</div>
  <p className="stock-plan-intro">Patokan jumlah per produk untuk merencanakan kiriman berikutnya.</p>
  {products.length?<div className="stock-plan-table"><table><thead><tr><th scope="col">Produk</th><th scope="col">Ideal</th><th scope="col">Sisa tercatat</th><th scope="col">Perkiraan tambahan</th></tr></thead><tbody>{products.map(p=>{const target=targets.find(t=>t.product_id===p.id),left=remaining(p.id);return <tr key={p.id}><th scope="row">{p.name}{p.active===false&&<small>Produk nonaktif</small>}</th><td>{target?target.qty:<span className="stock-plan-unset">Belum diatur</span>}</td><td>{left}</td><td>{p.active===false||!target?'—':Math.max(0,Number(target.qty)-left)}</td></tr>})}</tbody></table></div>:<p>Produk belum tersedia. Owner perlu menambahkan produk terlebih dahulu.</p>}
  {products.length>0&&<p className="stock-plan-note">Jumlah dalam pcs. Sisa memakai catatan toko terakhir.</p>}
  {editing&&<form className="stock-plan-editor" onSubmit={save}>
   <div className="stock-plan-fields"><Field label="Produk"><select autoFocus value={productId} required disabled={busy} onChange={e=>selectProduct(e.target.value)}>{products.map(p=><option key={p.id} value={p.id}>{p.name}{p.active===false?' (nonaktif)':''}</option>)}</select></Field><Field label="Jumlah ideal (pcs)"><input value={quantity} type="number" min="0" max="2147483647" step="1" inputMode="numeric" required disabled={busy} placeholder="Belum diatur" onChange={e=>{setQuantity(e.target.value);setError('')}}/></Field></div>
   <p className="stock-plan-note">Isi 0 bila produk tidak direncanakan untuk toko ini. Produk nonaktif tidak masuk perkiraan kiriman.</p>
   {error&&<p className="error" role="alert">{error}</p>}
   <div className="stock-plan-actions"><button type="button" disabled={busy} onClick={()=>{setEditing(false);setError('')}}>Batal</button><button type="submit" className="primary" disabled={busy}>{busy?'Menyimpan…':'Simpan stok ideal'}</button></div>
  </form>}
  <p className="stock-plan-example">Contoh: ideal 30, tersisa 10 → perlu tambahan sekitar 20 pcs. Mengatur angka ini tidak memindahkan barang; titipan nyata dicatat lewat kunjungan toko.</p>
 </section>
}
