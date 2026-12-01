import {useEffect,useState} from 'react';
import {Target} from 'lucide-react';
import {db,type Row} from './lib';
import {businessDate} from './operations';
import {Form,Field} from './forms';
import {goalProgress} from './goalProgress';
import './RetailGoal.css';
function useGoal(month:string){
 const [goal,setGoal]=useState<Row|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
 useEffect(()=>{let alive=true;setLoading(true);setError('');setGoal(null);db!.from('retail_goals').select('*').eq('id',month).maybeSingle().then(({data,error})=>{if(!alive)return;setLoading(false);if(error)setError(['PGRST205','42P01'].includes(error.code)?'Aktifkan target toko dengan menjalankan migrasi 011 di Supabase.':error.message);else setGoal(data)});return()=>{alive=false}},[month,revision]);
 return {goal,error,loading,reload:()=>setRevision(v=>v+1)};
}
export function RetailGoalCard({stores,onSettings}:{stores:Row[];onSettings:()=>void}){
 const today=businessDate(),{goal,error,loading,reload}=useGoal(today.slice(0,7));
 if(loading)return <div className="retail-goal-loading">Memuat target toko…</div>;
 if(error)return <section className="retail-goal"><div><h2><Target size={18}/>Target toko</h2><p>{error}</p></div><button onClick={reload}>Coba lagi</button></section>;
 if(!goal)return <section className="retail-goal"><div><h2><Target size={18}/>Target toko bulan ini</h2><p>Target belum diatur.</p></div><button onClick={onSettings}>Atur target</button></section>;
 const progress=goalProgress(stores,goal.target,goal.deadline,today),month=new Date(today+'T12:00:00Z').toLocaleDateString('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});
 return <section className="retail-goal"><div className="retail-goal-main"><div className="retail-goal-title"><h2><Target size={18}/>Target toko · {month}</h2><span>{progress.days<0?'Deadline lewat':progress.days===0?'Deadline hari ini':progress.days+' hari lagi'}</span></div><div className="retail-goal-count"><strong>{progress.count}</strong><span>/ {goal.target} toko aktif</span><b>{progress.percent}%</b></div><progress max="100" value={progress.percent} aria-label="Pencapaian target toko"/><p>{progress.remaining?`Kurang ${progress.remaining} toko dari target`:'Target terpenuhi'} · Deadline {new Date(goal.deadline+'T12:00:00Z').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}</p><small>Total toko aktif saat ini, termasuk toko lama.</small></div><button onClick={onSettings}>Pengaturan</button></section>;
}
function GoalForm({month,goal,onSaved}:{month:string;goal:Row|null;onSaved:()=>void}){
 const [request]=useState(()=>crypto.randomUUID());
 const end=new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate();
 return <Form label="Simpan target" onSubmit={async f=>{const {error}=await db!.rpc('save_retail_goal',{payload:{month,target:Number(f.get('target')),deadline:f.get('deadline'),version:goal?.version||0},request_id:request});if(error)throw error;onSaved()}}><Field label="Target total toko aktif"><input name="target" type="number" min="1" max="1000000" step="1" required placeholder="Contoh: 100" defaultValue={goal?.target}/></Field><Field label="Deadline"><input name="deadline" type="date" min={month+'-01'} max={month+'-'+end} required defaultValue={goal?.deadline||month+'-'+end}/></Field><p className="hint">Menghitung semua toko aktif. Setiap toko dihitung sekali meskipun dipegang beberapa salesman.</p></Form>;
}
export function RetailGoalSettings(){
 const [month,setMonth]=useState(businessDate().slice(0,7)),[notice,setNotice]=useState('');const {goal,error,loading,reload}=useGoal(month);
 return <section className="panel retail-goal-settings"><h2>Target toko retail</h2><Field label="Bulan target"><input type="month" required value={month} onChange={e=>{if(e.target.value){setMonth(e.target.value);setNotice('')}}}/></Field>{notice&&<p role="status" className="info">{notice}</p>}{loading?<p>Memuat target…</p>:error?<p className="error">{error}<button onClick={reload}>Muat ulang</button></p>:<GoalForm key={month+':'+(goal?.version||0)} month={month} goal={goal} onSaved={()=>{setNotice('Target tersimpan.');reload()}}/>}</section>;
}
