import {it,expect} from 'vitest';
import {goalProgress} from '../src/goalProgress';
it('counts total active shops once including old stores, excluding inactive and clamping progress',()=>{
 const stores=[{id:'old',active:true,created_at:'2020-01-01'},{id:'old',active:true},{id:'new',active:true},{id:'inactive',active:false}];
 expect(goalProgress(stores,3,'2026-12-31','2026-12-01')).toMatchObject({count:2,remaining:1,percent:67,days:30});
 expect(goalProgress(stores,1,'2026-12-01','2026-12-02')).toMatchObject({remaining:0,percent:100,days:-1});
});
