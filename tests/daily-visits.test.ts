import {it,expect} from 'vitest';
import {completedDailyStores,visitBusinessDate} from '../src/dailyVisits';
it('keeps all visits today across closed and new runs without counting other sales or prior weeks',()=>{
 const visits=[{id:'v1',actor_id:'a',store_id:'one',created_at:'2026-12-01T01:00:00Z',run_id:'closed'},{id:'v2',actor_id:'a',store_id:'two',created_at:'2026-12-01T03:00:00Z',run_id:'new'},{id:'v3',actor_id:'a',store_id:'one',created_at:'2026-12-01T04:00:00Z',run_id:'new'},{id:'v4',actor_id:'b',store_id:'three',created_at:'2026-12-01T03:00:00Z'},{id:'v5',actor_id:'a',store_id:'four',created_at:'2026-11-24T03:00:00Z',run_id:'new'}];
 expect([...completedDailyStores(visits,'a','2026-12-01',['one','two','three','four'])]).toEqual(['one','two']);
 expect([...completedDailyStores(visits,'a','2026-12-08',['one','two'])]).toEqual([]);
 expect([...completedDailyStores(visits,'a','2026-12-01',['two'])]).toEqual(['two']);
});
it('uses Jakarta midnight rather than UTC or device date',()=>{expect(visitBusinessDate('2026-11-30T17:00:00Z')).toBe('2026-12-01');expect(visitBusinessDate('2026-11-30T16:59:59Z')).toBe('2026-11-30');expect(visitBusinessDate('invalid')).toBe('')});
