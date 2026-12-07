export type ThermalTextRow={text:string;right?:string;bold?:boolean;center?:boolean;rule?:boolean};
const clean=(s:string)=>s.replace(/\u00a0/g,' ').replace(/[–—]/g,'-').replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'');
/** Native font A: 32 columns at 12 dots = 384 dots. Return null for text needing raster. */
export function encodeThermalText(rows:ThermalTextRow[]):Uint8Array|null{
 const normalized=rows.map(r=>({...r,text:clean(r.text),right:r.right===undefined?undefined:clean(r.right)}));
 if(normalized.some(r=>/[^\x20-\x7e\n\r\t]/.test(r.text+(r.right||''))))return null;
 const wrap=(text:string)=>{
  const lines:string[]=[];
  for(const paragraph of text.split(/\r?\n/)){
   let line='';for(const word of paragraph.split(/\s+/).filter(Boolean)){
    if(line&&line.length+1+word.length<=32){line+=' '+word;continue;}
    if(line){lines.push(line);line='';}
    let rest=word;while(rest.length>32){lines.push(rest.slice(0,32));rest=rest.slice(32);}line=rest;
   }if(line)lines.push(line);
  }return lines;
 };
 const bytes:number[]=[27,64,27,77,0,29,33,0,27,50];
 const line=(text:string,align:number,bold:boolean)=>{bytes.push(27,97,align,27,69,bold?1:0,...Array.from(text,c=>c.charCodeAt(0)),10)};
 for(const r of normalized){
  if(r.rule){line('-'.repeat(32),0,false);continue;}
  if(r.right&&!/[\n\r\t]/.test(r.text+r.right)&&r.text.length+r.right.length+1<=32){line(r.text+' '.repeat(32-r.text.length-r.right.length)+r.right,0,!!r.bold);continue;}
  for(const text of wrap(r.text))line(text,r.center?1:0,!!r.bold);
  if(r.right)for(const text of wrap(r.right))line(text,2,!!r.bold);
 }
 bytes.push(27,69,0,27,97,0,27,100,3);return new Uint8Array(bytes);
}
