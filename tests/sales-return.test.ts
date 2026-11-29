import {expect,it} from 'vitest';
import {returnCounts,returnHasDifference} from '../src/salesReturn';
import type {Row} from '../src/lib';

it('requires an actual count, and reports damaged returns as fully damaged',()=>{
 const rows=[{id:'fresh',location:'user:sales',qty:10},{id:'bad',location:'return_bad:sales',qty:2}] as Row[];
 expect(()=>returnCounts(rows,{fresh:{qty:'',damaged:'0'},bad:{qty:'2',damaged:'0'}})).toThrow('jumlah fisik');
 const counts=returnCounts(rows,{fresh:{qty:'8',damaged:'3'},bad:{qty:'2',damaged:'0'}});
 expect(counts).toEqual([{stock_id:'fresh',expected:10,qty:8,damaged:3},{stock_id:'bad',expected:2,qty:2,damaged:2}]);
 expect(returnHasDifference(counts)).toBe(true);
});
it('rejects damage greater than total physical count and fractional counts',()=>{
 const rows=[{id:'a',location:'return_good:sales',qty:5}] as Row[];
 expect(()=>returnCounts(rows,{a:{qty:'3',damaged:'4'}})).toThrow('Jumlah rusak');
 expect(()=>returnCounts(rows,{a:{qty:'3.5',damaged:'0'}})).toThrow('bilangan bulat');
 expect(returnHasDifference(returnCounts(rows,{a:{qty:'5',damaged:'1'}}))).toBe(false);
});
it('keeps zero physical reports for missing stock and only includes found zero balance stock with actual goods',()=>{
 const rows=[{id:'missing',location:'user:sales',qty:4},{id:'empty',location:'user:sales',qty:0},{id:'found',location:'return_good:sales',qty:0}] as Row[];
 expect(returnCounts(rows,{missing:{qty:'0',damaged:'0'},empty:{qty:'0',damaged:'0'},found:{qty:'2',damaged:'0'}})).toEqual([{stock_id:'missing',expected:4,qty:0,damaged:0},{stock_id:'found',expected:0,qty:2,damaged:0}]);
});
