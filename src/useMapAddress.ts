import {useEffect,useReducer} from 'react';
import {addressReducer,createReverseGeocoder,initialAddress} from './reverseGeocode';
const lookup=createReverseGeocoder(import.meta.env.VITE_REVERSE_GEOCODE_URL||'https://photon.komoot.io/reverse');

export function useMapAddress(initial:string,enabled:boolean){
 const [state,dispatch]=useReducer(addressReducer,initial,initialAddress);
 useEffect(()=>{
  if(!enabled||!state.point)return;
  const point=state.point,request=state.request,controller=new AbortController();let disposed=false;
  let timeout:ReturnType<typeof setTimeout>|undefined;
  // Only look up the final pin position, not every intermediate edit.
  const timer=setTimeout(async()=>{
   timeout=setTimeout(()=>controller.abort(),8000);
   try{const address=await lookup(point,controller.signal);if(!disposed)dispatch({type:'success',request,address})}
   catch(error){if(!disposed)dispatch({type:'error',request,error:controller.signal.aborted?'Pencarian terlalu lama. Isi manual atau coba lagi.':error instanceof Error?error.message:'Alamat belum ditemukan. Isi manual atau coba lagi.'})}
   finally{clearTimeout(timeout)}
  },1000);
  return()=>{disposed=true;clearTimeout(timer);clearTimeout(timeout);controller.abort()};
 },[state.request,enabled]);
 return {state,dispatch};
}
