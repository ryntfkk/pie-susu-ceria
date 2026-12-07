import {useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowLeft,Download,Printer,Share2} from 'lucide-react';
import {type Data,rupiah} from './lib';
import {useBackHandler} from './BackNavigation';
import {receiptData,type ReceiptData} from './receiptData';
import './Receipt.css';
import BluetoothPrinter from './BluetoothPrinter';
import {encodeThermalRaster} from './thermalRaster';
import {encodeThermalText} from './thermalText';

type ReceiptRow={text:string;right?:string;bold?:boolean;center?:boolean;size?:number;rule?:boolean};
const count=(n:number|null)=>n===null?'—':String(n);
const money=(n:number|null)=>n===null?'Belum tersedia':rupiah(n).replace(/\u00a0/g,' ');
function receiptRows(r:ReceiptData):ReceiptRow[]{
 const status={paid:'LUNAS',partial:'BAYAR SEBAGIAN',unpaid:'BELUM BAYAR',none:'TANPA TAGIHAN',unknown:'STATUS BELUM TERSEDIA'};
 const rows:ReceiptRow[]=[{text:'PIE SUSU CERIA',center:true,bold:true,size:25},{text:'Cerita Rasa',center:true},{text:'BUKTI TRANSAKSI',center:true,bold:true},{text:'',rule:true},
  {text:r.store,bold:true},{text:r.storeAddress},{text:new Date(r.createdAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})+' WIB'},
  {text:'Sales: '+r.salesman},{text:'No: '+r.id,size:16},{text:'',rule:true}];
 for(const l of r.lines){
  rows.push({text:l.product,bold:true},{text:'Stok sebelumnya',right:count(l.before)+' pcs'},
   {text:'Sisa / retur',right:`${l.remaining} / ${l.returned} pcs`},
   {text:`Terjual ${count(l.sold)} pcs${l.unitPrice!==null?' x '+money(l.unitPrice):''}`,right:money(l.amount),bold:true},
   {text:'Stok baru dititipkan',right:l.delivered+' pcs'});
  if(l.loss>0)rows.push({text:'Selisih kehilangan',right:l.loss+' pcs'});
  rows.push({text:'',rule:true});
 }
 rows.push({text:'Tagihan terjual',right:money(r.sale),bold:true},
  {text:r.method==='cash'?'Tunai saat kunjungan':'Pembayaran tercatat',right:money(r.payment===0&&r.paymentConfirmed===null?null:r.payment),bold:true});
 if(r.payment>0&&r.paymentConfirmed!==true)rows.push({text:r.paymentConfirmed===false?'Pembayaran belum dikonfirmasi':'Konfirmasi pembayaran belum tersedia'});
 if(r.payment>0){rows.push({text:'Untuk tagihan ini',right:money(r.paidToThisInvoice)});rows.push({text:'Untuk tagihan lain',right:money(r.paidToOtherInvoices)});}
 rows.push({text:'Sisa tagihan kunjungan ini',right:money(r.balanceAtVisit),bold:true},
  {text:status[r.statusAtVisit],center:true,bold:true},{text:'Saldo pada saat kunjungan.',center:true,size:16},
  {text:'Stok baru dititipkan belum ditagihkan.',center:true,size:16});
 if(r.lines.some(l=>l.sold===null||l.amount===null))rows.push({text:'Sebagian rincian arsip belum tersedia.',size:16});
 if(r.note)rows.push({text:'',rule:true},{text:'Catatan: '+r.note});
 rows.push({text:'',rule:true},{text:'Terima kasih',center:true});
 return rows;
}

// 384 dots fit the common 48 mm printable area of a 58 mm roll at 203 dpi.
// The same bitmap is previewed, shared and printed, so totals never reflow or clip.
function drawReceipt(rows:ReceiptRow[]):HTMLCanvasElement{
 const canvas=document.createElement('canvas');canvas.width=384;canvas.height=1;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('HP ini belum mendukung pembuatan gambar kuitansi.');
 type Op={text:string;x:number;y:number;font:string;align:CanvasTextAlign}|{rule:number};const ops:Op[]=[];
 const width=360,left=12,right=372;let y=14;
 const wrap=(value:string)=>{
  const lines:string[]=[];
  for(const paragraph of value.split(/\r?\n/)){
   let current='';
   for(const word of paragraph.split(/\s+/).filter(Boolean)){
    const candidate=current?current+' '+word:word;
    if(ctx.measureText(candidate).width<=width){current=candidate;continue;}
    if(current){lines.push(current);current='';}
    for(const char of Array.from(word)){if(current&&ctx.measureText(current+char).width>width){lines.push(current);current='';}current+=char;}
   }
   if(current)lines.push(current);
  }
  return lines;
 };
 for(const row of rows){
  if(row.rule){y+=7;ops.push({rule:y});y+=12;continue;}
  if(!row.text)continue;
  const size=row.size||20,font=`${row.bold?'700':'400'} ${size}px monospace`,lineHeight=Math.ceil(size*1.3);ctx.font=font;
  const add=(text:string,align:CanvasTextAlign='left')=>{ops.push({text,x:align==='right'?right:align==='center'?192:left,y,font,align});y+=lineHeight;};
  if(row.right&&ctx.measureText(row.text).width+ctx.measureText(row.right).width+16<=width){
   ops.push({text:row.text,x:left,y,font,align:'left'},{text:row.right,x:right,y,font,align:'right'});y+=lineHeight;
  }else{
   for(const line of wrap(row.text))add(line,row.center?'center':'left');
   if(row.right)for(const line of wrap(row.right))add(line,'right');
  }
 }
 const height=Math.ceil(y+14);
 if(height>30000)throw Error('Kuitansi terlalu panjang untuk dibuat sebagai satu gambar. Hubungi owner.');
 canvas.height=height;
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#000';ctx.strokeStyle='#000';ctx.textBaseline='top';
 for(const op of ops){
  if('rule' in op){ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(left,op.rule);ctx.lineTo(right,op.rule);ctx.stroke();continue;}
  ctx.font=op.font;ctx.textAlign=op.align;ctx.fillText(op.text,op.x,op.y);
 }
 return canvas;
}

export default function Receipt({data,visitId,onClose,onReload}:{data:Data;visitId:string;onClose:()=>void;onReload?:()=>void}){
 const candidate=useMemo(()=>receiptData(data,visitId),[data,visitId]),receiptKey=JSON.stringify(candidate);
 // A focus-triggered data refresh must not revoke the image while the OS print
 // dialog is open if this saved receipt has not actually changed.
 const receipt=useMemo<ReceiptData|null>(()=>JSON.parse(receiptKey),[receiptKey]);
 const rows=useMemo(()=>receipt?receiptRows(receipt):[],[receipt]);
 const textBytes=useMemo(()=>encodeThermalText(rows),[rows]);
 const [rasterMode,setRasterMode]=useState(false);
 const [output,setOutput]=useState<{url:string;file:File;height:number;canvas:HTMLCanvasElement}|null>(null),[error,setError]=useState(''),[shareBusy,setShareBusy]=useState(false),[printerBusy,setPrinterBusy]=useState(false),[imageReady,setImageReady]=useState(false);
 const busy=shareBusy||printerBusy;
 const dialog=useRef<HTMLDivElement>(null),closeRef=useRef(onClose);closeRef.current=onClose;
 useBackHandler(onClose,true,100,busy);
 useEffect(()=>{
  document.body.classList.add('receipt-open');const previous=document.activeElement as HTMLElement|null;
  dialog.current?.querySelector<HTMLButtonElement>('button')?.focus();
  return()=>{document.body.classList.remove('receipt-open');previous?.focus();};
 },[]);
 useEffect(()=>{
  let cancelled=false,url='';setOutput(null);setImageReady(false);setError('');if(!receipt)return;
  try{
   const canvas=drawReceipt(rows);
   canvas.toBlob(blob=>{
    if(cancelled)return;
    if(!blob){setError('Gambar kuitansi gagal dibuat. Buka ulang kuitansi.');return;}
    url=URL.createObjectURL(blob);setOutput({url,file:new File([blob],`kuitansi-${receipt.id}.png`,{type:'image/png'}),height:Math.ceil(canvas.height*48/384+10),canvas});
   },'image/png');
  }catch(e){setError((e as Error).message);}
  return()=>{cancelled=true;if(url)URL.revokeObjectURL(url);};
 },[receipt,rows]);
 const download=()=>{if(!output)return;const a=document.createElement('a');a.href=output.url;a.download=output.file.name;a.click();};
 const share=async()=>{
  if(!output)return;
  if(!navigator.canShare?.({files:[output.file]})){download();return;}
  setShareBusy(true);setError('');try{await navigator.share({files:[output.file],title:'Kuitansi Pie Susu Ceria'});}catch(e){if((e as Error).name!=='AbortError')setError('Gambar belum dibagikan. Gunakan Simpan gambar, lalu buka melalui aplikasi printer.');}finally{setShareBusy(false);}
 };
 const print=()=>{setError('');if(typeof window.print!=='function'){setError('Gunakan menu Cetak browser atau bagikan gambar ke aplikasi printer.');return;}try{window.print();}catch{setError('Menu cetak tidak dapat dibuka. Gunakan Simpan gambar atau Bagikan gambar.');}};
 const keyboard=(event:React.KeyboardEvent)=>{
  if(event.key==='Escape'&&!busy){event.preventDefault();closeRef.current();}
  if(event.key!=='Tab')return;
  const buttons=dialog.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');if(!buttons?.length)return;
  const first=buttons[0],last=buttons[buttons.length-1];
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
 };
 return createPortal(<div className="receipt-overlay" role="dialog" aria-modal="true" aria-labelledby="receipt-title" ref={dialog} onKeyDown={keyboard}>
  {output&&<style>{`@media print { @page { size: 58mm ${output.height}mm; margin: 0; } }`}</style>}
  <div className="receipt-controls"><button type="button" disabled={busy} onClick={onClose}><ArrowLeft size={17}/>Kembali</button><h2 id="receipt-title">Kuitansi · 58 mm</h2></div>
  <div className="receipt-scroll">
   <BluetoothPrinter disabled={shareBusy} onBusy={setPrinterBusy} getBytes={output&&imageReady?()=>!rasterMode&&textBytes?textBytes:encodeThermalRaster(output.canvas.getContext('2d')!.getImageData(0,0,output.canvas.width,output.canvas.height)):null}/>
   {error&&<p role="alert" className="receipt-error">{error}</p>}
   {!receipt?<div className="receipt-unavailable"><p>Transaksi tersimpan, tetapi rincian kuitansi belum dimuat.</p>{onReload&&<button type="button" onClick={onReload}>Muat ulang rincian</button>}</div>:<>
    <div className="receipt-paper">{output?<img src={output.url} width="384" onLoad={()=>setImageReady(true)} onError={()=>{setImageReady(false);setError('Pratinjau gagal dimuat. Buka ulang kuitansi.');}} alt={`Kuitansi ${receipt.store}. Penjualan ${money(receipt.sale)}, pembayaran ${money(receipt.payment===0&&receipt.paymentConfirmed===null?null:receipt.payment)}. Sisa tagihan pada kunjungan ${money(receipt.balanceAtVisit)}.`}/>:<p role="status">Menyiapkan kuitansi…</p>}</div>
    <div className="receipt-mode"><label>Format cetak Bluetooth<select value={rasterMode?'image':'text'} disabled={busy} onChange={e=>setRasterMode(e.target.value==='image')}><option value="text">Teks cepat (disarankan)</option><option value="image">Gambar seperti pratinjau</option></select></label><small>{!rasterMode&&textBytes?'Teks langsung ke printer; isi dan nominal tetap sama.':'Format gambar memerlukan pengiriman lebih lama.'}</small></div><details className="receipt-text"><summary>Baca rincian teks</summary>{rows.map((row,i)=>row.rule?<hr key={i}/>:<p key={i}>{row.text}{row.right?' — '+row.right:''}</p>)}</details>
   </>}
   <p className="receipt-help">Cetak Bluetooth di atas mengirim langsung ke printer. Bagikan gambar tersedia untuk Thermer; Cetak sistem memakai menu AirPrint/PDF perangkat.</p>
  </div>
  <div className="receipt-actions"><button type="button" className="receipt-print-button" disabled={!output||!imageReady||busy} onClick={print}><Printer size={17}/>Cetak sistem / AirPrint</button><button type="button" disabled={!output||busy} onClick={share}><Share2 size={16}/>Bagikan gambar</button><button type="button" disabled={!output||busy} onClick={download}><Download size={16}/>Simpan gambar</button></div>
 </div>,document.body);
}
