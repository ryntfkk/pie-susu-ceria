import {it,expect} from 'vitest';
import {encodeThermalText} from '../src/thermalText';
it('prints native text and exact amounts instead of a large bitmap',()=>{
 const b=encodeThermalText([{text:'PIE SUSU CERIA',center:true,bold:true},{text:'Terjual 18 pcs',right:'Rp 27.000'},{text:'Titipan baru',right:'20 pcs'},{text:'',rule:true}])!;
 const s=new TextDecoder().decode(b);expect(s).toContain('Terjual 18 pcs');expect(s).toContain('Rp 27.000');expect(s).toContain('20 pcs');expect(b.length).toBeLessThan(250);expect([...b.slice(-3)]).toEqual([27,100,3]);
});
it('wraps long names and IDs without dropping text or overflowing 32 columns',()=>{
 const id='12345678-1234-1234-1234-123456789012',b=encodeThermalText([{text:id},{text:'Nama toko sangat panjang sekali di jalan utama kota',right:'Rp 999.999.999'}])!;
 const lines=new TextDecoder().decode(b).split('\n').slice(0,-1).map(s=>s.replace(/\x1b[@2]/g,'').replace(/\x1b[MaE]./g,'').replace(/\x1d!./g,''));
 expect(lines.every(l=>l.length<=32)).toBe(true);expect(lines.join('')).toContain(id);expect(lines.join('')).toContain('Rp 999.999.999');
});
it('falls back for unsupported Unicode and never sends input escape commands',()=>{
 expect(encodeThermalText([{text:'店铺'}])).toBeNull();const b=encodeThermalText([{text:'Toko\x1b\x00\x1d\x07'}])!;
 expect(new TextDecoder().decode(b)).toContain('Toko\n');expect(new TextDecoder().decode(b)).not.toContain('Toko\x1b');
 expect(encodeThermalText([{text:'Rp\u00a01.500 —'}])).not.toBeNull();
});
