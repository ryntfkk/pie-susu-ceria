import {it,expect} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {empty} from '../src/lib';
import {cashHistory,salesBalances} from '../src/SalesMoney';
import {SalesStock} from '../src/SalesStock';

function fixture(){
 const data=empty();
 data.stores=[{id:'a',name:'Toko A',active:true},{id:'b',name:'Toko B',active:true}];
 data.store_assignments=[{id:'as',salesman_id:'s',store_id:'a'},{id:'bs',salesman_id:'t',store_id:'b'}];
 data.invoices=[
  {id:'i1',store_id:'a',total:30000,paid:10000},
  {id:'i2',store_id:'a',total:15000,paid:15000},
  {id:'i3',store_id:'b',total:90000,paid:0},
 ];
 const p={id:'p1',actor_id:'s',store_id:'a',amount:15000,handed:3000,method:'cash',confirmed:true,created_at:'2026-12-14T09:00:00Z'};
 data.payments=[p,{...p,id:'p2',actor_id:'t'},{...p,id:'p3',method:'transfer'},{...p,id:'p4',confirmed:false}];
 data.visits=[{id:'v1',actor_id:'s',store_id:'a',created_at:p.created_at,lines:{payment:15000,method:'cash'}}];
 return data;
}
const render=(data:ReturnType<typeof fixture>)=>renderToStaticMarkup(createElement(SalesStock,{data,uid:'s',act:async()=>{},onHandover:()=>{},onVisit:()=>{},onStore:()=>{}}));
it('keeps assigned store debt separate from personal confirmed outstanding cash',()=>{
 const data=fixture();
 expect(salesBalances(data,'s')).toMatchObject({cash:12000,total:20000,canDeposit:true});
 expect(render(data)).toContain('Ajukan setoran');
 expect(render(data)).toContain('Toko A');
 expect(render(data)).not.toContain('Toko B');
 data.handovers=[{id:'h',actor_id:'s',amount:10000,status:'pending'}];
 expect(salesBalances(data,'s')).toMatchObject({cash:12000,total:20000,canDeposit:false});
 expect(render(data)).toContain('menunggu konfirmasi');
 expect(render(data)).not.toContain('Ajukan setoran');
});
it('offers only combined closing while working and no duplicate closing or visit after submission',()=>{
 const data=fixture();
 data.stock_runs=[{id:'run',actor_id:'s',status:'working',opened_at:'2026-12-14T08:00:00Z'}];
 const working=render(data);
 expect(working).toContain('Lapor pulang');
 expect(working).toContain('Kunjungi / tagih Toko A');
 expect(working).not.toContain('Ajukan setoran');
 Object.assign(data.stock_runs[0],{status:'submitted',cash_declared:12000,cash_due:12000});
 const pending=render(data);
 expect(pending).toContain('Laporan terkirim');
 expect(pending).not.toMatch(/Ajukan setoran|Lapor pulang|Kunjungi \/ tagih/);
});
it('shows only own cash history and suppresses a receipt on ambiguous or revoked rows',()=>{
 const data=fixture();
 expect(cashHistory(data,'s')).toMatchObject([{receipt:'v1',name:'Toko A'}]);
 data.visits.push({...data.visits[0],id:'v2'});
 expect(cashHistory(data,'s')[0].receipt).toBeNull();
 data.visits.pop();
 data.store_assignments=[];
 expect(cashHistory(data,'s')).toMatchObject([{receipt:null,name:'Toko arsip'}]);
 expect(salesBalances(data,'s')).toMatchObject({cash:12000,total:0});
});
