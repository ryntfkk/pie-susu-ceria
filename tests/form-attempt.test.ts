import {it,expect,vi} from 'vitest';
import {formAttempt,uncertainResponse} from '../src/formAttempt';
it('retries the original form values and callback after edits or a refresh',async()=>{
 const data=new FormData();data.set('qty','20');const submit=vi.fn(async(f:FormData)=>{expect(f.get('qty')).toBe('20')});
 const attempt=formAttempt(submit,data);data.set('qty','30');await attempt();await attempt();expect(submit).toHaveBeenCalledTimes(2);
});
it('locks unknown network outcomes but permits correction after confirmed validation failures',()=>{
 expect(uncertainResponse({code:'',message:'TypeError: Failed to fetch'})).toBe(true);
 expect(uncertainResponse(new Error('Network request failed'))).toBe(true);
 expect(uncertainResponse({code:'P0001',message:'Stok tidak cukup'})).toBe(false);
 expect(uncertainResponse(new Error('Isi jumlah barang'))).toBe(false);
});
