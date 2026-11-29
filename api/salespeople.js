import {createClient} from '@supabase/supabase-js';
export function makeHandler(factory=createClient,env=process.env){return async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Metode tidak diizinkan'})}
 const url=env.SUPABASE_URL||env.VITE_SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)return res.status(503).json({error:'Owner perlu mengaktifkan konfigurasi admin akun di Vercel (lihat SETUP.md).'});
 const token=(req.headers.authorization||'').match(/^Bearer (.+)$/)?.[1];
 if(!token)return res.status(401).json({error:'Silakan login'});
 try{
  const admin=factory(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:auth,error:authError}=await admin.auth.getUser(token);
  if(authError||!auth?.user)return res.status(401).json({error:'Sesi tidak valid'});
  const {data:owner,error:profileError}=await admin.from('profiles').select('role,active').eq('id',auth.user.id).single();
  if(profileError||owner?.role!=='owner'||!owner.active)return res.status(403).json({error:'Hanya owner aktif dapat membuat salesman'});
  const {name,email,password,request_id}=req.body||{};
  if(typeof name!=='string'||name.trim().length<2||name.length>100||typeof email!=='string'||email.length>254||!/^\S+@\S+\.\S+$/.test(email)||typeof password!=='string'||password.length<8||password.length>128||typeof request_id!=='string'||!/^[0-9a-f-]{36}$/i.test(request_id))return res.status(400).json({error:'Isi nama, email valid, dan password 8–128 karakter'});
  const mail=email.trim().toLowerCase();
  const created=await admin.auth.admin.createUser({email:mail,password,email_confirm:true,app_metadata:{staff_request:request_id,created_by_owner:auth.user.id}});
  let user=created.data?.user;
  if(created.error){
   // Resume only an account created by this exact owner/request; never adopt an existing email.
   for(let page=1;page<=100&&!user;page++){
    const list=await admin.auth.admin.listUsers({page,perPage:100});if(list.error)break;
    user=list.data.users.find(u=>u.email?.toLowerCase()===mail&&u.app_metadata?.staff_request===request_id&&u.app_metadata?.created_by_owner===auth.user.id);
    if(list.data.users.length<100)break;
   }
   if(!user)return res.status(409).json({error:'Akun belum dapat dibuat. Email mungkin sudah digunakan atau password tidak memenuhi kebijakan Supabase.'});
  }
  if(!user)return res.status(502).json({error:'Supabase belum mengonfirmasi akun. Coba ulang dari form yang sama.'});
  const saved=await admin.from('profiles').upsert({id:user.id,name:name.trim(),role:'salesman',active:true},{onConflict:'id',ignoreDuplicates:true});
  if(saved.error)return res.status(503).json({error:'User login sudah tercatat, tetapi profil belum selesai. Pastikan migrasi database terpasang lalu coba ulang form ini.'});
  await admin.from('audit_log').insert({actor_id:auth.user.id,action:'salesman_created',payload:{user_id:user.id,name:name.trim()}});
  return res.status(201).json({id:user.id,name:name.trim(),email:mail,role:'salesman'});
 }catch{return res.status(503).json({error:'Layanan akun belum merespons. Coba ulang dari form yang sama.'})}
}}
export default makeHandler();
