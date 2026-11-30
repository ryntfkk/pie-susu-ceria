import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {LocateFixed} from 'lucide-react';
import {Form,Field} from './forms';
import {db,type Row} from './lib';
import {coordinate,preparePhoto,type Point} from './storeMedia';
import {useMapAddress} from './useMapAddress';
const StoreMap=lazy(()=>import('./StoreMap'));
export default function StoreEditor({store,uid,owner,onDone}:{store?:Row;uid:string;owner:boolean;onDone:(id:string)=>Promise<void>}){
 const [point,setPoint]=useState<Point|null>(coordinate(store?.latitude,store?.longitude)),[lat,setLat]=useState(store?.latitude?.toString()||''),[lng,setLng]=useState(store?.longitude?.toString()||''),[locating,setLocating]=useState(false),[gpsInfo,setGpsInfo]=useState(''),[photo,setPhoto]=useState<Blob|null>(null),[photoError,setPhotoError]=useState(''),[processing,setProcessing]=useState(false),[preview,setPreview]=useState(''),[stage,setStage]=useState('');
 const metadataRequest=useRef(crypto.randomUUID()),photoRequest=useRef(crypto.randomUUID()),photoObject=useRef(crypto.randomUUID()),saved=useRef<{id:string;details_version:number}|null>(null),fileGeneration=useRef(0),fileInput=useRef<HTMLInputElement>(null),gpsGeneration=useRef(0);
 const [saving,setSaving]=useState(false);
 const {state:mapAddress,dispatch:addressAction}=useMapAddress(store?.address||'',!saved.current&&!saving);
 useEffect(()=>{if(!photo){setPreview('');return}const u=URL.createObjectURL(photo);setPreview(u);return()=>URL.revokeObjectURL(u)},[photo]);
 useEffect(()=>()=>{fileGeneration.current++;gpsGeneration.current++},[]);
 const choosePoint=(p:Point)=>{setPoint(p);setLat(p.lat.toFixed(6));setLng(p.lng.toFixed(6));addressAction({type:'select',point:p})};
 const locate=()=>{
  if(!navigator.geolocation){setGpsInfo('Perangkat tidak mendukung lokasi. Pilih titik di peta.');return}
  const generation=++gpsGeneration.current;setLocating(true);setGpsInfo('');
  navigator.geolocation.getCurrentPosition(pos=>{if(generation!==gpsGeneration.current||saved.current)return;choosePoint({lat:pos.coords.latitude,lng:pos.coords.longitude});setGpsInfo('Akurasi sekitar '+Math.round(pos.coords.accuracy)+' meter. Periksa posisi pin.');setLocating(false)},err=>{if(generation!==gpsGeneration.current)return;setGpsInfo(err.code===1?'Izin lokasi ditolak. Izinkan di browser atau pilih titik di peta.':'Lokasi belum ditemukan. Coba lagi atau pilih titik di peta.');setLocating(false)},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
 };
 const clearPhoto=()=>{fileGeneration.current++;setPhoto(null);setPhotoError('');setProcessing(false);if(fileInput.current)fileInput.current.value=''};
 return <Form label="Simpan toko" className="store-editor" noValidate onSubmit={async f=>{
  if(!saved.current){
   if(!String(f.get('name')||'').trim())throw Error('Isi nama toko terlebih dahulu.');
   if(!coordinate(lat,lng))throw Error('Koordinat wajib diisi. Gunakan lokasi saya, pilih titik di peta, atau isi latitude dan longitude.');
  }
  if(processing)throw Error('Tunggu foto selesai diproses.');
  if(photoError)throw Error('Foto belum dapat digunakan. Pilih foto lain.');
  if(!photo&&!store?.photo_path)throw Error('Foto toko wajib diisi. Pilih foto toko terlebih dahulu.');
  if(!navigator.onLine)throw Error('Sambungkan internet sebelum menyimpan.');
  setSaving(true);
  try{
   if(!saved.current){
    const position=coordinate(lat,lng)!;
    const {data,error}=await db!.rpc('save_retail',{payload:{id:store?.id,details_version:store?.details_version??0,name:String(f.get('name')).trim(),address:f.get('address')||'',phone:f.get('phone')||'',note:f.get('note')||'',latitude:position.lat,longitude:position.lng},request_id:metadataRequest.current});
    if(error)throw error;saved.current=data;setStage(photo?'Data toko tersimpan. Menyimpan foto…':'Data toko tersimpan.');
   }
   if(photo){
    const object=uid+'/'+saved.current!.id+'/'+photoObject.current+'.jpg';
    const uploaded=await db!.storage.from('store-photos').upload(object,photo,{contentType:'image/jpeg',cacheControl:'3600',upsert:false});
    if(uploaded.error){const existing=await db!.storage.from('store-photos').createSignedUrl(object,30);if(existing.error)throw uploaded.error;}
    const {error}=await db!.rpc('attach_store_photo',{store_id:saved.current!.id,path:object,details_version:saved.current!.details_version,request_id:photoRequest.current});if(error)throw error;
   }
   await onDone(saved.current!.id);
  }catch(e){if(saved.current)setStage('Data toko sudah tersimpan. Coba Simpan toko lagi untuk menyelesaikan proses tanpa membuat duplikat.');throw e;}finally{setSaving(false)}
 }}>
  <fieldset disabled={!!saved.current} className="store-fieldset">
   <p className="required-note">Wajib: foto, nama toko, dan koordinat.</p>
    <Field label="Foto toko * (JPG, PNG, WebP)"><input ref={fileInput} type="file" required={!store?.photo_path} accept="image/jpeg,image/png,image/webp" onChange={async e=>{
     const file=e.target.files?.[0];const generation=++fileGeneration.current;setPhoto(null);setPhotoError('');setProcessing(false);if(!file)return;
     setProcessing(true);try{const blob=await preparePhoto(file);if(generation===fileGeneration.current){setPhoto(blob);photoObject.current=crypto.randomUUID();photoRequest.current=crypto.randomUUID()}}catch(e){if(generation===fileGeneration.current)setPhotoError((e as Error).message)}finally{if(generation===fileGeneration.current)setProcessing(false)}
    }}/></Field>
    {preview&&<img className="photo-preview" src={preview} alt="Pratinjau foto toko"/>}
    {processing&&<p role="status">Menyiapkan foto…</p>}
    {photoError&&<p role="alert" className="error">{photoError}</p>}
    {(photo||photoError||processing)&&<button type="button" onClick={clearPhoto}>Hapus pilihan foto</button>}
    {store?.photo_path&&!photo&&<p className="hint">Foto tersimpan tetap digunakan jika tidak memilih foto baru.</p>}

   <Field label="Nama toko *"><input name="name" required autoComplete="organization" defaultValue={store?.name}/></Field>
   <div className="location-heading"><h3>Koordinat toko *</h3><button type="button" disabled={locating} onClick={locate}><LocateFixed size={18}/>{locating?'Mencari lokasi…':'Gunakan lokasi saya'}</button></div>
   {gpsInfo&&<p role="status" className="hint">{gpsInfo}</p>}
   <Suspense fallback={<p>Memuat peta…</p>}><StoreMap point={point} onChange={choosePoint}/></Suspense>
   <div className="form-grid coordinate-fields">
    <Field label="Latitude"><input name="latitude" type="number" step="any" min="-90" max="90" required value={lat} onChange={e=>{const p=coordinate(e.target.value,lng);setLat(e.target.value);setPoint(p);addressAction({type:'select',point:p})}}/></Field>
    <Field label="Longitude"><input name="longitude" type="number" step="any" min="-180" max="180" required value={lng} onChange={e=>{const p=coordinate(lat,e.target.value);setLng(e.target.value);setPoint(p);addressAction({type:'select',point:p})}}/></Field>
   </div>
    <Field label="Alamat lengkap"><textarea name="address" autoComplete="street-address" value={mapAddress.address} onChange={e=>addressAction({type:'edit',value:e.target.value})}/></Field>
    <div className="address-lookup">
     <span className="hint" role="status">{mapAddress.status==='loading'?'Mencari alamat…':mapAddress.status==='error'?mapAddress.error:mapAddress.status==='ready'?(mapAddress.manual?'Alamat Anda tetap digunakan.':'Alamat dari peta. Periksa nomor rumah / RT / RW.'):'Pilih titik untuk mengisi alamat otomatis.'}</span>
     {mapAddress.suggestion&&mapAddress.manual&&mapAddress.suggestion!==mapAddress.address&&<><p className="hint">{mapAddress.suggestion}</p><button type="button" onClick={()=>addressAction({type:'apply'})}>Gunakan alamat dari titik</button></>}
     {point&&(mapAddress.status==='error'||mapAddress.status==='idle')&&<button type="button" onClick={()=>addressAction({type:'select',point})}>{mapAddress.status==='error'?'Coba lagi':'Isi dari titik'}</button>}
     <a className="map-issue" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">Alamat © OpenStreetMap · Photon</a>
    </div>
    <Field label="WhatsApp PIC"><input name="phone" type="tel" defaultValue={store?.phone}/></Field>
    <Field label="Catatan toko"><textarea name="note" defaultValue={store?.note}/></Field>
  </fieldset>
  {stage&&<p role="status" className="info">{stage}</p>}
  {!store&&<p className="hint">{owner?'Tugaskan salesman setelah toko disimpan.':'Toko otomatis masuk daftar Anda.'}</p>}
 </Form>
}
