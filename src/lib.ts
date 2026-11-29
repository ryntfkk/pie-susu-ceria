import {createClient} from '@supabase/supabase-js';
export const configured=!!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
export const db=configured?createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY):null;
export type Row={id:string;[key:string]:any};
export type Data=Record<string,Row[]>;
export const tables=['profiles','stores','store_assignments','products','batches','batch_costs','stock','visits','invoices','payments','handovers','routes','route_stops','audit_log','stock_events','weekly_routes','weekly_stops','store_targets','work_days'];
export const empty=():Data=>Object.fromEntries(tables.map(t=>[t,[]]));
export const rupiah=(n:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
export const today=()=>new Date().toLocaleDateString('en-CA');
export function saleCount(book:number,physical:number,damaged:number,returned:number,loss=0){
 if(![book,physical,damaged,returned,loss].every(Number.isInteger)||physical<0||physical>book||damaged<0||returned<0||loss<0||damaged+returned>physical||loss>book-physical)throw Error('Hitung fisik atau retur tidak valid');
 return {sold:book-physical-loss,remaining:physical-damaged-returned};
}
export function csv(rows:Record<string,unknown>[],name:string){
 if(!rows.length)return;
 const keys=Object.keys(rows[0]); const esc=(v:unknown)=>{let s=String(v??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 const blob=new Blob(['\ufeff'+[keys,...rows.map(r=>keys.map(k=>r[k]))].map(r=>r.map(esc).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
export const demoData=():Data=>{const d=empty();d.profiles=[{id:'demo',name:'Rina Pratiwi',role:'owner',active:true}];d.stores=[{id:'s1',name:'Toko Sari Rasa',address:'Jl. Melati No. 12',area:'Denpasar Barat',phone:'081234567890',version:0,active:true},{id:'s2',name:'Warung Bu Made',address:'Jl. Kenanga No. 8',area:'Denpasar Selatan',version:0,active:true},{id:'s3',name:'Mini Market Cerah',address:'Jl. Kamboja No. 21',area:'Denpasar Timur',version:0,active:true}];d.products=[{id:'p1',name:'Pie Susu Original',price:2500}];d.batches=[{id:'b1',product_id:'p1',code:'ORI-001',produced_on:today(),expires_on:'2027-01-01'}];d.stock=[{id:'q1',batch_id:'b1',location:'warehouse',qty:240,price:2500},{id:'q2',batch_id:'b1',location:'store:s1',qty:24,price:2500},{id:'q3',batch_id:'b1',location:'store:s2',qty:18,price:2500}];d.invoices=[{id:'i1',store_id:'s1',total:125000,paid:75000},{id:'i2',store_id:'s2',total:80000,paid:30000}];d.visits=[{id:'v1',store_id:'s1',actor_id:'demo',total:125000,created_at:new Date().toISOString()},{id:'v2',store_id:'s2',actor_id:'demo',total:80000,created_at:new Date().toISOString()}];return d;};
