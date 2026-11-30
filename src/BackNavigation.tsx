import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowLeft} from 'lucide-react';
type Entry={id:symbol;run:()=>void;priority:number;disabled:boolean};
type Navigation={entries:Entry[];register:(entry:Entry)=>()=>void;fallback:()=>void;disabled:boolean};
const Context=createContext<Navigation|null>(null);
export function BackProvider({onBack,disabled=false,children}:{onBack:()=>void;disabled?:boolean;children:ReactNode}){
 const [entries,setEntries]=useState<Entry[]>([]);
 const register=useRef((entry:Entry)=>{setEntries(all=>[...all,entry]);return()=>setEntries(all=>all.filter(e=>e.id!==entry.id))}).current;
 return <Context.Provider value={{entries,register,fallback:onBack,disabled}}>{children}</Context.Provider>;
}
export function useBackHandler(run:()=>void,enabled=true,priority=20,disabled=false){
 const navigation=useContext(Context),latest=useRef(run);latest.current=run;
 const register=navigation?.register;
 useEffect(()=>{if(!enabled||!register)return;return register({id:Symbol(),run:()=>latest.current(),priority,disabled})},[register,enabled,priority,disabled]);
}
export function useBackFallback(){return useContext(Context)?.fallback||(()=>{})}
export function BackButton(){const nav=useContext(Context);const entry=nav?.entries.reduce<Entry|undefined>((best,e)=>!best||e.priority>=best.priority?e:best,undefined);return <button type="button" className="back-button" disabled={entry?entry.disabled:nav?.disabled??true} onClick={()=>entry?entry.run():nav?.fallback()}><ArrowLeft size={17}/>Kembali</button>}

export function PageBack({showRoot=false}:{showRoot?:boolean}){const nav=useContext(Context);if(!showRoot&&!nav?.entries.length)return null;return <div className="page-back"><BackButton/></div>}
