import type {Row} from './lib';

export function visitBusinessDate(timestamp:string):string{
 const date=new Date(timestamp);
 return Number.isNaN(date.getTime())?'':new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta'}).format(date);
}
// Completion belongs to an actor's calendar day, not to the currently open run.
export function completedDailyStores(visits:Row[],actor:string,date:string,storeIds:string[]):Set<string>{
 const route=new Set(storeIds);
 return new Set(visits.filter(v=>v.actor_id===actor&&route.has(v.store_id)&&visitBusinessDate(v.created_at)===date).map(v=>v.store_id));
}
