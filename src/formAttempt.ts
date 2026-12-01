export function uncertainResponse(error:unknown){
 const e=error as {code?:string;name?:string;message?:string};
 return e?.code===''||e?.name==='AbortError'||/failed to fetch|fetch failed|network|load failed|timeout|timed out/i.test(e?.message||'');
}
export function formAttempt(onSubmit:(data:FormData)=>Promise<void>,data:FormData){
 const snapshot=new FormData();for(const [key,value] of data)snapshot.append(key,value);
 return ()=>onSubmit(snapshot);
}
