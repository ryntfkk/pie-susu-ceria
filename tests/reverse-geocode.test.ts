import {describe,it,expect,vi} from 'vitest';
import {addressReducer as reduce,initialAddress,formatMapAddress,createReverseGeocoder} from '../src/reverseGeocode';
const point={lat:-6.2,lng:106.8};
const result={features:[{properties:{name:'Toko tetangga',street:'Jalan Melati',housenumber:'12',locality:'RW 02',district:'Gambir',city:'Jakarta',county:'Jakarta',state:'DKI Jakarta',postcode:'10110',country:'Indonesia'}}]};
describe('alamat dari koordinat',()=>{
 it('formats street addresses without neighbouring business names or repeated areas',()=>{
  expect(formatMapAddress(result)).toBe('Jalan Melati 12, RW 02, Gambir, Jakarta, DKI Jakarta, 10110, Indonesia');
  expect(formatMapAddress({features:[]})).toBe('');
  expect(formatMapAddress({features:[{properties:{country:'Indonesia'}}]})).toBe('');
 });
 it('fills a new store and discards responses from previous coordinates',()=>{
  const first=reduce(initialAddress(''),{type:'select',point});
  const next=reduce(first,{type:'select',point:{lat:-7,lng:110}});
  expect(reduce(next,{type:'success',request:first.request,address:'Alamat lama'})).toEqual(next);
  expect(reduce(next,{type:'error',request:first.request,error:'Error lama'})).toEqual(next);
  const filled=reduce(next,{type:'success',request:next.request,address:'Alamat baru'});
  expect(filled.address).toBe('Alamat baru');
  expect(reduce(filled,{type:'select',point:null}).address).toBe('');
 });
 it('preserves edits made during lookup, including intentionally cleared text',()=>{
  const loading=reduce(initialAddress(''),{type:'select',point});
  for(const address of ['Alamat saya RT 01','']){
   const edited=reduce(loading,{type:'edit',value:address});
   const done=reduce(edited,{type:'success',request:loading.request,address:'Alamat peta'});
   expect(done.address).toBe(address);expect(done.suggestion).toBe('Alamat peta');
   expect(reduce(done,{type:'apply'}).address).toBe('Alamat peta');
  }
 });
 it('does not overwrite an existing saved address on moving the pin or failed lookup',()=>{
  const state=reduce(initialAddress('Alamat tersimpan'),{type:'select',point});
  expect(reduce(state,{type:'success',request:state.request,address:'Alamat peta'}).address).toBe('Alamat tersimpan');
  expect(reduce(state,{type:'error',request:state.request,error:'Offline'}).address).toBe('Alamat tersimpan');
 });
 it('caches successful lookups and sends only bounded coordinates without credentials',async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify(result)));
  const lookup=createReverseGeocoder('https://example.com/reverse',fetcher);
  const signal=new AbortController().signal;
  expect(await lookup(point,signal)).toContain('Jalan Melati');
  await lookup(point,signal);expect(fetcher).toHaveBeenCalledTimes(1);
  const [url,options]=fetcher.mock.calls[0];expect(url.searchParams.get('lat')).toBe('-6.200000');expect(url.searchParams.get('lon')).toBe('106.800000');expect(url.searchParams.get('radius')).toBe('0.2');expect(options.credentials).toBe('omit');
 });
 it('allows retry after an unavailable service or missing address, and ignores aborted results',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(new Response('',{status:429})).mockResolvedValueOnce(new Response('{"features":[]}')).mockResolvedValue(new Response(JSON.stringify(result)));
  const lookup=createReverseGeocoder('https://example.com/reverse',fetcher),controller=new AbortController();
  await expect(lookup(point,controller.signal)).rejects.toThrow('Isi manual');
  await expect(lookup(point,controller.signal)).rejects.toThrow('secara manual');
  await expect(lookup(point,controller.signal)).resolves.toContain('Jalan Melati');
  controller.abort();await expect(lookup(point,controller.signal)).rejects.toThrow();
 });
});
