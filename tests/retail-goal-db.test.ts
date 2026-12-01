import {it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
it('persists owner goals, protects roles, detects competing edits and replays safely',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;`);
 await db.exec(readFileSync('supabase/migrations/202611290001_initial.sql','utf8'));
 await db.exec(readFileSync('supabase/migrations/202612010011_retail_goals.sql','utf8'));
 const owner='00000000-0000-4000-8000-000000000001',sales='00000000-0000-4000-8000-000000000002',req='00000000-0000-4000-8000-000000000003';
 await db.exec(`insert into auth.users values('${owner}'),('${sales}');insert into profiles values('${owner}','Owner','owner',true),('${sales}','Sales','salesman',true);set role authenticated;select set_config('request.jwt.claim.sub','${owner}',false)`);
 const save=(payload:any,id=req)=>db.query<any>('select save_retail_goal($1::jsonb,$2::uuid) as goal',[JSON.stringify(payload),id]);
 const payload={month:'2026-12',deadline:'2026-12-31',target:100,version:0};
 expect((await save(payload)).rows[0].goal.target).toBe(100);
 expect((await save(payload)).rows[0].goal.version).toBe(1);
 await expect(save({...payload,target:200},'00000000-0000-4000-8000-000000000004')).rejects.toThrow('Target berubah');
 await expect(save({...payload,version:1,deadline:'2027-01-01'},'00000000-0000-4000-8000-000000000005')).rejects.toThrow();
 await db.exec(`select set_config('request.jwt.claim.sub','${sales}',false)`);
 expect((await db.query('select * from retail_goals')).rows).toHaveLength(0);
 await expect(save({...payload,version:1})).rejects.toThrow('Hanya owner');
 await expect(db.exec("insert into retail_goals(id,target,deadline,updated_by) values('2027-01',10,'2027-01-31','"+sales+"')")).rejects.toThrow();
 }finally{await db.close()}
},30000);
