export type RouteSnapshot={key:string;id:string;version:number;stores:string[];available:string[]};
export type RouteDraft={base:RouteSnapshot;chosen:string[];dirty:boolean;conflict:boolean};
export function routeDraft(base:RouteSnapshot):RouteDraft{return {base,chosen:[...base.stores],dirty:false,conflict:false}}
export function syncRouteDraft(draft:RouteDraft,snapshot:RouteSnapshot):RouteDraft{
 if(draft.base.key!==snapshot.key)return routeDraft(snapshot);
 if(JSON.stringify(draft.base)===JSON.stringify(snapshot))return draft;
 return draft.dirty?{...draft,conflict:true}:routeDraft(snapshot);
}
export function editRouteDraft(draft:RouteDraft,chosen:string[]):RouteDraft{
 return {...draft,chosen,dirty:JSON.stringify(chosen)!==JSON.stringify(draft.base.stores)};
}
