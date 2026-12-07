import {useEffect,useRef,useState} from 'react';
import {Bluetooth,Printer} from 'lucide-react';
import {thermalBluetooth as printer} from './thermalBluetooth';
import {thermalTestReceipt} from './thermalRaster';

export default function BluetoothPrinter({getBytes,onBusy,disabled=false}:{disabled?:boolean;getBytes:(()=>Uint8Array)|null;onBusy:(busy:boolean)=>void}){
 const [,refresh]=useState(0),[error,setError]=useState(''),[message,setMessage]=useState(''),[progress,setProgress]=useState<number|null>(null);
 const [service,setService]=useState(''),[characteristic,setCharacteristic]=useState('');
 const running=useRef(false),busyCallback=useRef(onBusy);busyCallback.current=onBusy;
 const supported=typeof navigator!=='undefined'&&'bluetooth' in navigator&&window.isSecureContext;
 useEffect(()=>printer.subscribe(()=>refresh(n=>n+1)),[]);
 useEffect(()=>()=>{if(running.current)printer.disconnect();busyCallback.current(false)},[]);
 const run=async(work:()=>Promise<void>)=>{
  if(running.current||disabled)return;running.current=true;busyCallback.current(true);setError('');setMessage('');refresh(n=>n+1);
  try{await work()}catch(e){setError(e instanceof Error?e.message:'Koneksi printer gagal.')}finally{running.current=false;busyCallback.current(false);setProgress(null);refresh(n=>n+1)}
 };
 const connect=()=>run(async()=>{
  await printer.connect(service||characteristic?{serviceUuid:service.trim(),characteristicUuid:characteristic.trim()}:undefined);
  setMessage('Terhubung. Coba Tes printer sebelum mencetak kuitansi.');
 });
 const send=(test:boolean)=>run(async()=>{
  if(!test&&!getBytes)return;
  const bytes=test?thermalTestReceipt():getBytes!();setProgress(0);
  await printer.print(bytes,({sent,total})=>setProgress(Math.round(sent/total*100)));
  setMessage('Data terkirim ke printer. Periksa hasil kertas.');
 });
 const busy=disabled||running.current||printer.isBusy;
 return <section className="receipt-bluetooth" aria-label="Printer Bluetooth">
  <div className="receipt-printer-heading"><Bluetooth size={18}/><div><b>Printer Bluetooth · 58 mm</b><small>{printer.isConnected?printer.deviceName:'Bluefy · WOYA WP583'}</small></div><span className={printer.isConnected?'badge green':'badge'}>{printer.isConnected?'Terhubung':'Belum terhubung'}</span></div>
  {!supported?<p>Buka web Ceria di <b>Bluefy</b> untuk cetak Bluetooth langsung. Safari/Chrome iPhone dapat memakai Bagikan gambar.</p>:<>
   {!printer.isConnected?<><p>Nyalakan printer dan putuskan koneksinya dari Thermer sebelum menghubungkan di sini.</p><button type="button" className="primary wide" disabled={busy} onClick={connect}><Bluetooth size={17}/>{busy?'Menghubungkan…':'Hubungkan printer'}</button></>:<>
    <div className="receipt-printer-tools"><button type="button" disabled={busy} onClick={()=>void send(true)}>Tes printer</button><button type="button" disabled={busy} onClick={()=>{printer.disconnect();setMessage('')}}>Ganti / putuskan</button></div>
    <button type="button" className="primary wide" disabled={busy||!getBytes} onClick={()=>void send(false)}><Printer size={17}/>{progress===null?'Cetak Bluetooth · 58 mm':`Mengirim ${progress}%`}</button>
   </>}
   {progress!==null&&<><progress value={progress} max={100} aria-label="Pengiriman ke printer"/><p>Tetap buka Bluefy sampai pengiriman selesai.</p><button type="button" onClick={()=>printer.disconnect()}>Hentikan pengiriman</button></>}
   <details className="receipt-printer-settings"><summary>Jika printer tidak terhubung</summary><p>Izinkan Bluetooth untuk Bluefy di Pengaturan iPhone. Jika printer tidak muncul, putuskan dari aplikasi lain lalu nyalakan ulang printer. Varian printer harus mendukung BLE.</p><p>Isian berikut hanya jika UUID diberikan oleh teknisi atau dokumentasi printer.</p><label>Service UUID<input value={service} onChange={e=>setService(e.target.value)} disabled={busy||printer.isConnected} autoCapitalize="none" autoCorrect="off" spellCheck={false}/></label><label>Write characteristic UUID<input value={characteristic} onChange={e=>setCharacteristic(e.target.value)} disabled={busy||printer.isConnected} autoCapitalize="none" autoCorrect="off" spellCheck={false}/></label>{printer.diagnostics.length>0&&<pre>{printer.diagnostics.join('\n')}</pre>}</details>
  </>}
  {error&&<p className="receipt-error" role="alert">{error}</p>}{message&&<p className="receipt-printer-status" role="status">{message}</p>}
 </section>;
}
