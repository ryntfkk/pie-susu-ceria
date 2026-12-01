import {it,expect} from 'vitest';
import {dispatchAttempt} from '../src/dispatchAttempt';
const stock=[{id:'a',location:'warehouse',qty:10},{id:'b',location:'warehouse',qty:20}];
it('retries original shipment after the server commits but its response is lost',()=>{
 const first=dispatchAttempt(null,'sales',{a:'10',b:'5'},stock);
 const refreshed=[{id:'b',location:'warehouse',qty:15}];
 const retry=dispatchAttempt(first,'other-sales',{b:'5'},refreshed);
 expect(retry).toBe(first);expect(retry.payload).toEqual({actor_id:'sales',lines:[{stock_id:'a',qty:10},{stock_id:'b',qty:5}]});
});
it('never drops missing draft lots silently and permits blank unused quantities',()=>{
 expect(()=>dispatchAttempt(null,'sales',{gone:'10',b:'5'},stock)).toThrow('Stok gudang');
 expect(dispatchAttempt(null,'sales',{a:'',b:'5'},stock).payload.lines).toEqual([{stock_id:'b',qty:5}]);
});
it('rejects invalid and excessive quantities before creating a shipment',()=>{
 for(const value of ['-1','1.5','NaN','11','Infinity'])expect(()=>dispatchAttempt(null,'sales',{a:value},stock)).toThrow();
 expect(()=>dispatchAttempt(null,'sales',{a:''},stock)).toThrow();
});
