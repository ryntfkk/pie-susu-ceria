// BLE transport only. These are common printer profiles, not a verified WP583 firmware map.
export type BluetoothCharacteristic={uuid:string;properties:{write?:boolean;writeWithoutResponse?:boolean};writeValueWithResponse?:(data:ArrayBuffer)=>Promise<void>;writeValueWithoutResponse?:(data:ArrayBuffer)=>Promise<void>;writeValue?:(data:ArrayBuffer)=>Promise<void>};
export type BluetoothService={uuid:string;getCharacteristics:()=>Promise<BluetoothCharacteristic[]>};
export type BluetoothServer={connected:boolean;connect:()=>Promise<BluetoothServer>;disconnect:()=>void;getPrimaryServices:()=>Promise<BluetoothService[]>};
export type BluetoothDevice={name?:string;gatt?:BluetoothServer;addEventListener:(type:string,listener:()=>void)=>void;removeEventListener:(type:string,listener:()=>void)=>void};
export type BluetoothAdapter={requestDevice:(options:{acceptAllDevices:true;optionalServices:string[]})=>Promise<BluetoothDevice>};
export type PrinterConnectionOptions={serviceUuid?:string;characteristicUuid?:string};
export type PrintProgress={sent:number;total:number};
const base='-0000-1000-8000-00805f9b34fb';
function uuid(value:string){const v=value.trim().toLowerCase().replace(/^0x/,'');if(/^[0-9a-f]{4}$/.test(v))return '0000'+v+base;if(/^[0-9a-f]{8}$/.test(v))return v+base;if(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v))return v;throw Error('UUID layanan dan karakteristik Bluetooth tidak valid.');}
const profiles=[['18f0','2af1'],['ff00','ff02'],['ffe0','ffe1'],['fff0','fff2'],['6e400001-b5a3-f393-e0a9-e50e24dcca9e','6e400002-b5a3-f393-e0a9-e50e24dcca9e']].map(([s,c])=>[uuid(s),uuid(c)]);
const adapter=()=>(typeof navigator==='undefined'?undefined:(navigator as Navigator&{bluetooth?:BluetoothAdapter}).bluetooth);
const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
function deadline<T>(promise:Promise<T>,ms:number){return new Promise<T>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Printer tidak merespons.')),ms);promise.then(value=>{clearTimeout(timer);resolve(value)},error=>{clearTimeout(timer);reject(error)})});}
function writer(c:BluetoothCharacteristic):((data:ArrayBuffer)=>Promise<void>)|null{
 if(c.properties.write){if(c.writeValueWithResponse)return data=>c.writeValueWithResponse!(data);if(c.writeValue)return data=>c.writeValue!(data);}
 if(c.properties.writeWithoutResponse){if(c.writeValueWithoutResponse)return data=>c.writeValueWithoutResponse!(data);if(c.writeValue)return data=>c.writeValue!(data);}
 return null;
}
export class ThermalBluetooth{
 private device:BluetoothDevice|null=null;
 private write:((data:ArrayBuffer)=>Promise<void>)|null=null;
 private busy=false;
 private generation=0;
 private messages:string[]=[];
 private listeners=new Set<()=>void>();
 private lost=()=>{this.generation++;this.write=null;this.emit()};
 constructor(private getAdapter:()=>BluetoothAdapter|undefined=adapter,private timing={timeoutMs:15000,paceMs:15}){}
 get isConnected(){return !!this.device?.gatt?.connected&&!!this.write;}
 get deviceName(){return this.device?.name||'Printer Bluetooth';}
 get isBusy(){return this.busy;}
 get diagnostics(){return [...this.messages];}
 get supported(){return !!this.getAdapter();}
 subscribe(listener:()=>void){this.listeners.add(listener);return()=>{this.listeners.delete(listener)};}
 private emit(){for(const listener of this.listeners){try{listener()}catch{/* UI listeners must not interrupt printer writes. */}}}
 disconnect(){this.generation++;const device=this.device;this.device=null;this.write=null;if(device){device.removeEventListener('gattserverdisconnected',this.lost);try{device.gatt?.disconnect()}catch{/* Already disconnected. */}}this.emit();}
 async connect(options:PrinterConnectionOptions={}){
  if(this.busy)throw Error('Tunggu proses printer selesai.');
  const bluetooth=this.getAdapter();if(!bluetooth)throw Error('Buka Ceria melalui Bluefy untuk memakai printer Bluetooth di iPhone.');
  const hasCustom=!!options.serviceUuid?.trim()||!!options.characteristicUuid?.trim();
  const pairs=hasCustom?[[uuid(options.serviceUuid||''),uuid(options.characteristicUuid||'')]]:profiles;
  this.disconnect();this.busy=true;this.messages=[];this.emit();const token=this.generation;
  const current=()=>{if(token!==this.generation)throw Error('Koneksi printer dibatalkan.')};
  let chosen:BluetoothDevice|undefined;
  try{
   // No awaited work before requestDevice: Bluefy requires the original user gesture.
   chosen=await bluetooth.requestDevice({acceptAllDevices:true,optionalServices:[...new Set(pairs.map(p=>p[0]))]});current();
   if(!chosen.gatt)throw Error('Perangkat ini tidak menyediakan koneksi BLE.');
   this.device=chosen;chosen.addEventListener('gattserverdisconnected',this.lost);
   const device=chosen;
   const connecting=device.gatt!.connect().then(server=>{if(token!==this.generation){server.disconnect();throw Error('Koneksi printer dibatalkan.')}return server});
   const server=await deadline(connecting,this.timing.timeoutMs);current();
   const services=await deadline(server.getPrimaryServices(),this.timing.timeoutMs);current();
   const found=new Map<string,BluetoothCharacteristic>();
   for(const service of services){
    this.messages.push('Layanan '+service.uuid);
    const chars=await deadline(service.getCharacteristics(),this.timing.timeoutMs);current();
    for(const c of chars){this.messages.push('  '+c.uuid+' · '+(c.properties.write?'write ':'')+(c.properties.writeWithoutResponse?'writeWithoutResponse':'') );found.set(uuid(service.uuid)+'|'+uuid(c.uuid),c);}
   }
   for(const [serviceId,charId] of pairs){const c=found.get(serviceId+'|'+charId);if(c&&writer(c)){this.write=writer(c);this.messages.push('Jalur cetak: '+serviceId+' / '+charId);break;}}
   if(!this.write)throw Error('Jalur cetak BLE belum dikenali. Buka "Jika printer tidak terhubung" dan kirim UUID yang tampil kepada owner.');
   current();this.emit();
  }catch(error){
   // Invalidate the token, including a connect() that resolves after its timeout.
   this.disconnect();if(chosen&&chosen!==this.device){try{chosen.gatt?.disconnect()}catch{/* no active connection */}}
   if((error as Error)?.name==='NotFoundError')throw Error('Printer belum dipilih. Nyalakan printer, tutup koneksi Thermer, lalu coba lagi.');
   throw error;
  }finally{this.busy=false;this.emit();}
 }
 async print(bytes:Uint8Array,onProgress?:(progress:PrintProgress)=>void){
  if(this.busy)throw Error('Printer sedang memproses cetakan.');
  if(!this.isConnected||!this.write)throw Error('Hubungkan printer terlebih dahulu.');
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>2_000_000)throw Error('Data cetak tidak valid atau terlalu panjang.');
  const payload=new Uint8Array(bytes),token=this.generation,write=this.write;let sent=0;this.busy=true;this.emit();
  try{
   onProgress?.({sent,total:payload.length});
   while(sent<payload.length){
    if(token!==this.generation||!this.isConnected)throw Error('Koneksi printer terputus.');
    const part=payload.slice(sent,sent+20);
    await deadline(write(part.buffer),this.timing.timeoutMs);
    sent+=part.length;
    if(token!==this.generation||!this.isConnected)throw Error('Koneksi printer terputus.');
    onProgress?.({sent,total:payload.length});
    if(sent<payload.length)await delay(this.timing.paceMs);
   }
  }catch(error){this.disconnect();throw Error(`Pengiriman berhenti (${sent}/${payload.length} byte terkirim). Periksa kertas dan nyalakan ulang printer sebelum mencoba lagi. ${(error as Error)?.message||'Koneksi gagal.'}`);
  }finally{this.busy=false;this.emit();}
 }
}
export const thermalBluetooth=new ThermalBluetooth();
