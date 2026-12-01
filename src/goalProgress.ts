import type {Row} from './lib';
export function goalProgress(stores:Row[],target:number,deadline:string,today:string){
 const count=new Set(stores.filter(s=>s.active===true).map(s=>s.id)).size;
 return {count,remaining:Math.max(0,target-count),percent:Math.min(100,Math.round(count/target*100)),days:Math.ceil((Date.parse(deadline+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000)};
}
