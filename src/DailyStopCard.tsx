import {ChevronRight,Navigation,ReceiptText} from 'lucide-react';
import {rupiah,type Data,type Row} from './lib';
import {coordinate} from './storeMedia';
import {sumQty} from './stockWorkflow';
import {StorePhoto} from './StoreDetails';
type Props={
 compact:boolean;entry:{store:Row;number:number};data:Data;working:boolean;visit?:Row;skip?:Row;onSkip:()=>void;next:boolean;
 openStore:(id:string)=>void;onReceipt:(id:string)=>void;onVisit:(store:Row)=>void;
};

export function DailyStopCard({compact,entry:{store,number},data,working,visit,skip,onSkip,next,openStore,onReceipt,onVisit}:Props){
 const point=coordinate(store.latitude,store.longitude);
 const qty=sumQty(data.stock.filter(s=>s.location==='store:'+store.id&&s.qty>0));
 const debt=data.invoices.filter(i=>i.store_id===store.id).reduce((n,i)=>n+Number(i.total)-Number(i.paid),0);
 const label=qty===0&&debt===0?'Titip stok pertama':'Transaksi kunjungan';
 const destination=point&&[point.lat,point.lng].join(',');
 const url=/iPhone|iPad|iPod/.test(navigator.userAgent)
  ?'https://maps.apple.com/?daddr='+destination
  :'https://www.google.com/maps/dir/?api=1&destination='+destination;
 return <article className="day-card" aria-label={'Kunjungan '+store.name}>
  {!compact&&<button type="button" className="day-card-identity" onClick={()=>openStore(store.id)} aria-label={'Lihat toko '+store.name}>
   <StorePhoto key={store.id} path={store.photo_path} name={store.name} thumbnail/>
   <span className="day-card-copy">
    <span className={visit?'day-stop-done':skip?'day-stop-skipped':'day-stop-number'}>Toko {number} · {visit?'Sudah dikunjungi':skip?'Dilewati · '+skip.reason:next?'Berikutnya':'Belum dikunjungi'}</span>
    <strong>{store.name}</strong>
    <span>{store.address||'Alamat belum diisi'}</span>
   </span>
   <ChevronRight size={16}/>
  </button>}
  <div className="day-card-totals"><span>Stok <b>{qty} pcs</b></span><span>Piutang <b>{rupiah(debt)}</b></span>
   {compact&&(working||visit)&&<button className="text-button" onClick={()=>openStore(store.id)} aria-label={'Lihat toko '+store.name}>Detail toko</button>}
  </div>
  <div className="day-card-actions">
   {point&&<a className="button" href={url} target="_blank" rel="noreferrer"><Navigation size={15}/>Navigasi</a>}
   {visit?<button className="primary" onClick={()=>onReceipt(visit.id)}><ReceiptText size={16}/>Kuitansi</button>
    :working?<button className="primary" onClick={()=>onVisit(store)}>{label}</button>
    :<button onClick={()=>openStore(store.id)}>Detail toko</button>}
  </div>
  {!visit&&working&&<button type="button" className="text-button day-repeat day-skip-button" onClick={onSkip}>
   {skip?'Kembalikan ke rute':'Lewati toko'}
  </button>}
  {visit&&working&&<button className="text-button day-repeat" onClick={()=>{
   if(window.confirm('Kunjungan ke '+store.name+' sudah tercatat hari ini. Buat kunjungan tambahan?'))onVisit(store);
  }}>Kunjungan tambahan</button>}
 </article>;
}
