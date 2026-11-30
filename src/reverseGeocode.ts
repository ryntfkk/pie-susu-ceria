import type {Point} from './storeMedia';

// Photon returns nearby map features; do not mistake a neighbouring POI's name
// for the store's address. Street/locality fields are the useful address parts.
export function formatMapAddress(data:unknown):string {
 const p=(data as {features?:{properties?:Record<string,unknown>}[]})?.features?.[0]?.properties;
 if(!p)return '';
 const value=(key:string)=>typeof p[key]==='string'?p[key].trim():'';
 const street=[value('street'),value('housenumber')].filter(Boolean).join(' ');
 const parts=[street,value('locality'),value('district'),value('city'),value('county'),value('state'),value('postcode'),value('country')];
 // Country or province alone is not useful as a store address.
 if(!parts.slice(0,5).some(Boolean))return '';
 const seen=new Set<string>();
 return parts.filter(v=>{const k=v.toLocaleLowerCase();if(!v||seen.has(k))return false;seen.add(k);return true}).join(', ');
}

export function createReverseGeocoder(endpoint:string,request:typeof fetch=fetch){
 const cache=new Map<string,{address:string;expires:number}>();
 return async(point:Point,signal:AbortSignal)=>{
  signal.throwIfAborted();
  const key=point.lat.toFixed(6)+','+point.lng.toFixed(6),cached=cache.get(key);
  if(cached&&cached.expires>Date.now())return cached.address;
  const url=new URL(endpoint);url.searchParams.set('lat',point.lat.toFixed(6));url.searchParams.set('lon',point.lng.toFixed(6));url.searchParams.set('limit','1');url.searchParams.set('radius','0.2');
  const response=await request(url,{signal,credentials:'omit'});
  if(!response.ok)throw Error('Alamat belum ditemukan. Isi manual atau coba lagi.');
  const address=formatMapAddress(await response.json());signal.throwIfAborted();
  if(!address)throw Error('Alamat belum tersedia di titik ini. Isi alamat secara manual.');
  if(cache.size>=100)cache.delete(cache.keys().next().value!);
  cache.set(key,{address,expires:Date.now()+30*60*1000});return address;
 };
}

export type AddressState={address:string;manual:boolean;point:Point|null;request:number;status:'idle'|'loading'|'ready'|'error';suggestion:string;error:string};
export type AddressAction={type:'select';point:Point|null}|{type:'edit';value:string}|{type:'apply'}|{type:'success';request:number;address:string}|{type:'error';request:number;error:string};
export const initialAddress=(address:string):AddressState=>({address,manual:!!address.trim(),point:null,request:0,status:'idle',suggestion:'',error:''});
export function addressReducer(state:AddressState,action:AddressAction):AddressState{
 switch(action.type){
  case 'select':return {...state,point:action.point,request:state.request+1,status:action.point?'loading':'idle',suggestion:'',error:'',address:state.manual?state.address:''};
  case 'edit':return {...state,address:action.value,manual:true};
  case 'apply':return state.suggestion?{...state,address:state.suggestion,manual:false}:state;
  case 'success':return action.request===state.request?{...state,status:'ready',suggestion:action.address,address:state.manual?state.address:action.address}:state;
  case 'error':return action.request===state.request?{...state,status:'error',error:action.error}:state;
 }
}
