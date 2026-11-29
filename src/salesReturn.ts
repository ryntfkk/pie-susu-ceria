import type {Row} from './lib';
import {whole} from './stockWorkflow';

export type ReturnDraft = Record<string,{qty:string;damaged:string}>;
export type ReturnCount = {stock_id:string;expected:number;qty:number;damaged:number};

export function returnCounts(lots:Row[],draft:ReturnDraft):ReturnCount[]{
 return lots.map(s=>{
  const input=draft[s.id];
  const qty=whole(input?.qty??null,'jumlah fisik semua barang');
  const damaged=s.location.startsWith('return_bad:')?qty:whole(input?.damaged??'0','jumlah rusak');
  if(damaged>qty)throw Error('Jumlah rusak harus termasuk jumlah fisik, bukan melebihinya.');
  return {stock_id:s.id,expected:s.qty,qty,damaged};
 }).filter(c=>c.expected>0||c.qty>0);
}
export function returnHasDifference(counts:ReturnCount[]){return counts.some(c=>c.qty!==c.expected)}
