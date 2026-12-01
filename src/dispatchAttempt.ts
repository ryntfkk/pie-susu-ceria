import type {Row} from './lib';
export type DispatchAttempt={id:string;payload:{actor_id:string;lines:{stock_id:string;qty:number}[]}};
// An uncertain response must retry the exact original request, even after a
// refresh changes the available stock or removes exhausted lots from the form.
export function dispatchAttempt(pending:DispatchAttempt|null,actor:string,quantities:Record<string,string>,stock:Row[]):DispatchAttempt{
 if(pending)return pending;
 const lines=Object.entries(quantities).filter(([,value])=>value.trim()!=='').map(([stock_id,value])=>({stock_id,qty:Number(value)})).sort((a,b)=>a.stock_id.localeCompare(b.stock_id));
 if(lines.some(l=>!Number.isSafeInteger(l.qty)||l.qty<0))throw Error('Jumlah kirim harus bilangan bulat minimal 0');
 const positive=lines.filter(l=>l.qty>0);
 if(!positive.length)throw Error('Isi jumlah barang yang diserahkan');
 if(positive.some(l=>!stock.some(s=>s.id===l.stock_id&&s.location==='warehouse'&&Number(s.qty)>=l.qty)))throw Error('Stok gudang berubah atau tidak cukup. Periksa jumlah kiriman.');
 return {id:crypto.randomUUID(),payload:{actor_id:actor,lines:positive}};
}
