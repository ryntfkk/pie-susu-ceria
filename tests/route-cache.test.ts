import {it,expect,vi,afterEach} from 'vitest';
import {createRouteCache,routeRequest} from '../src/useDailyDirections';

const route={id:'r',version:1};
const entries=[0,1,2].map(i=>({store:{id:'s'+i,latitude:-8,longitude:115+i}}));
const weekly={actorId:'a',weekday:7};
const ready={state:'ready' as const,legs:[null,null]};

afterEach(()=>vi.useRealTimers());
it('reuses the exact saved plan across views, invalidating order, version and coordinates',()=>{
 const daily=routeRequest({route,entries});
 const planned=routeRequest({route,entries},weekly);
 expect(JSON.parse(planned.body)).toEqual({routeId:'r',version:1,storeIds:['s0','s1','s2'],weekly});
 expect(daily.key).toBe(planned.key);
 expect(routeRequest({route,entries:[...entries].reverse()}).key).not.toBe(daily.key);
 expect(routeRequest({route:{...route,version:2},entries}).key).not.toBe(daily.key);
 const changed=structuredClone(entries);
 changed[0].store.latitude=-7;
 expect(routeRequest({route,entries:changed}).key).not.toBe(daily.key);
});
it('skips requests without a saved route or without two adjacent distinct coordinates',()=>{
 expect(routeRequest({entries},weekly).body).toBe('');
 expect(routeRequest({entries:[entries[0],{store:{id:'missing'}},entries[2]],route}).body).toBe('');
 expect(routeRequest({entries:[entries[0],entries[0]],route}).body).toBe('');
});
it('bounds route data per session and expires stored directions',()=>{
 vi.useFakeTimers();
 const cache=createRouteCache();
 for(let i=0;i<8;i++)cache.set(String(i),ready);
 expect(cache.get('0')).toBeUndefined();
 expect(cache.get('7')).toEqual(ready);
 vi.advanceTimersByTime(31*60_000);
 expect(cache.get('7')).toBeUndefined();
 cache.set('test',ready);cache.clear();
 expect(cache.get('test')).toBeUndefined();
});
it('suppresses repeated requests when the project has no routing key',()=>{
 vi.useFakeTimers();
 const cache=createRouteCache();
 cache.set('1',{state:'unconfigured',legs:[]});
 expect(cache.get('2')?.state).toBe('unconfigured');
 vi.advanceTimersByTime(6*60_000);
 expect(cache.get('2')).toBeUndefined();
});
