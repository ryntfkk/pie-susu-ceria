import type {Row} from './lib';

const jakarta=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta'});
export function visitBusinessDate(timestamp:string):string{
 const date=new Date(timestamp);
 return Number.isNaN(date.getTime())?'':jakarta.format(date);
}
// Completion belongs to an actor's calendar day, not to the currently open run.
export function latestDailyVisits(visits:Row[],actor:string,date:string,storeIds:string[]){
 const route=new Set(storeIds),latest=new Map<string,Row>();
 for(const visit of visits){
  if(visit.actor_id!==actor||!route.has(visit.store_id)||visitBusinessDate(visit.created_at)!==date)continue;
  const previous=latest.get(visit.store_id);
  if(!previous||Date.parse(visit.created_at)>Date.parse(previous.created_at))latest.set(visit.store_id,visit);
 }
 return latest;
}
export function completedDailyStores(visits:Row[],actor:string,date:string,storeIds:string[]){
 return new Set(latestDailyVisits(visits,actor,date,storeIds).keys());
}
