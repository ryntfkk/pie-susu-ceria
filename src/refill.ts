import type {Row} from './lib';
export function refill(stock:Row[],carried:Row[],desired:Record<string,number>={}){
 const targets:Record<string,number>={};for(const s of stock)targets[s.product_id]=(targets[s.product_id]||0)+Number(s.qty);
 Object.assign(targets,desired);const delivery:Record<string,number>={},shortage:Record<string,number>={};
 for(const [product,qty] of Object.entries(targets)){let left=qty;for(const s of carried.filter(s=>s.product_id===product)){const take=Math.min(left,s.qty);if(take>0)delivery[s.id]=take;left-=take}if(left>0)shortage[product]=left}
 return {targets,delivery,shortage};
}
