import {describe,it,expect} from 'vitest';
import {encodeThermalRaster,thermalTestReceipt,THERMAL_WIDTH,type ThermalImage} from '../src/thermalRaster';

function image(height=1):ThermalImage{const data=new Uint8ClampedArray(384*height*4);data.fill(255);return {width:384,height,data};}
function pixel(im:ThermalImage,x:number,y=0,r=0,g=r,b=r,a=255){im.data.set([r,g,b,a],(y*384+x)*4);}
function stripes(bytes:Uint8Array){
 let at=5;const rows:{width:number;height:number;data:Uint8Array}[]=[];
 expect([...bytes.slice(0,at)]).toEqual([27,64,27,97,0]);
 while(at<bytes.length-3){
  expect([...bytes.slice(at,at+4)]).toEqual([29,118,48,0]);
  const width=bytes[at+4]+bytes[at+5]*256,height=bytes[at+6]+bytes[at+7]*256;at+=8;
  rows.push({width,height,data:bytes.slice(at,at+width*height)});at+=width*height;
 }
 expect(at).toBe(bytes.length-3);expect([...bytes.slice(at)]).toEqual([27,100,3]);return rows;
}
describe('384-dot thermal raster encoder',()=>{
 it('encodes exact mode, byte width, dot height and MSB-first pixels',()=>{
  const im=image();for(const x of [0,2,7,8,383])pixel(im,x);
  const b=encodeThermalRaster(im);expect([...b.slice(0,13)]).toEqual([27,64,27,97,0,29,118,48,0,48,0,1,0]);
  expect(b.length).toBe(64);const row=stripes(b)[0];expect(row.width).toBe(48);expect(row.height).toBe(1);
  expect(row.data[0]).toBe(0xa1);expect(row.data[1]).toBe(0x80);expect(row.data[47]).toBe(1);
  expect([...row.data.slice(2,47)]).toEqual(Array(45).fill(0));
 });
 it('composites alpha on white and applies luminance threshold',()=>{
  const im=image();pixel(im,0,0,0,0,0,0);pixel(im,1,0,0,0,0,127);pixel(im,2,0,0,0,0,128);
  pixel(im,3,0,127);pixel(im,4,0,128);pixel(im,5,0,0,255,0);pixel(im,6,0,255,0,0);pixel(im,7,0,0,0,255);
  expect(stripes(encodeThermalRaster(im))[0].data[0]).toBe(0b00110011);
 });
 it('splits into 128-row stripes with exact row order and no feed between stripes',()=>{
  const im=image(257);pixel(im,0,127);pixel(im,1,128);pixel(im,2,255);pixel(im,3,256);
  const b=encodeThermalRaster(im),parts=stripes(b);expect(parts.map(p=>p.height)).toEqual([128,128,1]);
  expect(parts.every(p=>p.width===48)).toBe(true);expect(parts[0].data[127*48]).toBe(128);
  expect(parts[1].data[0]).toBe(64);expect(parts[1].data[127*48]).toBe(32);expect(parts[2].data[0]).toBe(16);
  expect(b.length).toBe(5+24+257*48+3);
 });
 it('preserves all-white space without depositing black pixels',()=>{
  const parts=stripes(encodeThermalRaster(image(128)));expect(parts).toHaveLength(1);expect(parts[0].data.every(v=>v===0)).toBe(true);
 });
 it('rejects widths, heights and incomplete pixel buffers before encoding',()=>{
  for(const width of [0,383,385,NaN])expect(()=>encodeThermalRaster({...image(),width})).toThrow('384');
  for(const height of [0,-1,1.5,30001,Infinity,NaN])expect(()=>encodeThermalRaster({...image(),height})).toThrow('tinggi');
  expect(()=>encodeThermalRaster({...image(),data:new Uint8ClampedArray(10)})).toThrow('tidak lengkap');
  expect(()=>encodeThermalRaster({...image(),data:new Uint8Array(1536) as any})).toThrow('tidak lengkap');
 });
 it('generates an ASCII test receipt and a native full-width outlined bar',()=>{
  expect(THERMAL_WIDTH).toBe(384);const b=thermalTestReceipt();const text=new TextDecoder().decode(b);
  expect(text).toContain('CERIA - TES PRINTER\n58 mm / 384 dot\n');
  const rasterStart=b.findIndex((v,i)=>i>4&&v===27&&b[i+1]===64),parts=stripes(b.slice(rasterStart));
  expect(parts).toHaveLength(1);expect(parts[0].height).toBe(32);expect(parts[0].data.slice(0,96).every(v=>v===255)).toBe(true);
  expect(parts[0].data[2*48]).toBe(192);expect(parts[0].data[3*48-1]).toBe(3);
 });
});
