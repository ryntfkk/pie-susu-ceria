export type Point={lat:number;lng:number};
export function coordinate(lat:unknown,lng:unknown):Point|null{
 if(lat===null||lat===undefined||lat===''||lng===null||lng===undefined||lng==='')return null;
 const a=Number(lat),b=Number(lng);return Number.isFinite(a)&&Number.isFinite(b)&&a>=-90&&a<=90&&b>=-180&&b<=180?{lat:a,lng:b}:null;
}
export async function preparePhoto(file:File):Promise<Blob>{
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Pilih foto JPG, PNG, atau WebP.');
 if(file.size>10*1024*1024)throw Error('Foto maksimal 10 MB sebelum dikompresi.');
 const url=URL.createObjectURL(file);const img=new Image();
 try{await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(Error('Foto tidak dapat dibaca.'));img.src=url});
 if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>60000000)throw Error('Resolusi foto terlalu besar.');
 const scale=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.round(img.naturalWidth*scale);canvas.height=Math.round(img.naturalHeight*scale);const ctx=canvas.getContext('2d');if(!ctx)throw Error('Perangkat tidak dapat memproses foto.');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
 for(const quality of [.8,.65,.5,.35]){const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));if(blob&&blob.size<=1024*1024)return blob;}throw Error('Ukuran foto masih terlalu besar. Pilih foto lain.');
 }finally{URL.revokeObjectURL(url)}
}
