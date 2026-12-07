import {describe,it,expect,vi} from 'vitest';
import {ThermalBluetooth,type BluetoothCharacteristic,type BluetoothDevice,type BluetoothServer} from '../src/thermalBluetooth';
function setup(chars:BluetoothCharacteristic[]=[{uuid:'2af1',properties:{write:true},writeValueWithResponse:vi.fn(async()=>{})}],serviceUuid='18f0'){
 let disconnected:()=>void=()=>{};
 const server:BluetoothServer={connected:false,connect:vi.fn(async()=>{server.connected=true;return server}),disconnect:vi.fn(()=>{server.connected=false;disconnected()}),getPrimaryServices:vi.fn(async()=>[{uuid:serviceUuid,getCharacteristics:async()=>chars}])};
 const device:BluetoothDevice={name:'WP583',gatt:server,addEventListener:(_t,l)=>{disconnected=l},removeEventListener:()=>{disconnected=()=>{}}};
 const requestDevice=vi.fn(async()=>device),printer=new ThermalBluetooth(()=>({requestDevice}),{timeoutMs:30,paceMs:0});
 return {server,device,requestDevice,printer,chars};
}
describe('BLE thermal transport',()=>{
 it('requests device immediately, does not print on connection and sends native 20-byte chunks in order',async()=>{
  const {printer,requestDevice,chars}=setup();const connecting=printer.connect();expect(requestDevice).toHaveBeenCalledTimes(1);await connecting;
  expect(printer.isConnected).toBe(true);expect(chars[0].writeValueWithResponse).not.toHaveBeenCalled();expect(requestDevice.mock.calls[0][0].acceptAllDevices).toBe(true);
  const data=Uint8Array.from({length:45},(_,i)=>i),progress:any[]=[];await printer.print(data,p=>progress.push(p));
  const written=(chars[0].writeValueWithResponse as any).mock.calls.map(([b]:[ArrayBuffer])=>[...new Uint8Array(b)]);
  expect(written.map((b:number[])=>b.length)).toEqual([20,20,5]);expect(written.flat()).toEqual([...data]);expect(progress.at(-1)).toEqual({sent:45,total:45});
 });
 it('refuses arbitrary writable characteristics and retains useful diagnostics',async()=>{
  const {printer,chars}=setup([{uuid:'ffff',properties:{write:true},writeValueWithResponse:vi.fn(async()=>{})}]);
  await expect(printer.connect()).rejects.toThrow('belum dikenali');expect(printer.isConnected).toBe(false);expect(printer.diagnostics.join(' ')).toContain('ffff');expect(chars[0].writeValueWithResponse).not.toHaveBeenCalled();
 });
 it('supports an explicit custom UUID pair without silently choosing another path',async()=>{
  const {printer,requestDevice}=setup([{uuid:'abcd',properties:{writeWithoutResponse:true},writeValueWithoutResponse:vi.fn(async()=>{})}],'1234');
  await printer.connect({serviceUuid:'1234',characteristicUuid:'abcd'});expect(printer.isConnected).toBe(true);expect(requestDevice.mock.calls[0][0].optionalServices).toEqual(['00001234-0000-1000-8000-00805f9b34fb']);await printer.print(new Uint8Array([1]));
 });
 it('supports legacy Bluefy writeValue and does not fall back after a failed write',async()=>{
  const legacy=vi.fn(async()=>{});const a=setup([{uuid:'2af1',properties:{write:true},writeValue:legacy}]);await a.printer.connect();await a.printer.print(new Uint8Array([1]));expect(legacy).toHaveBeenCalledTimes(1);
  const fallback=vi.fn(async()=>{}),primary=vi.fn(async()=>{throw Error('failed')});const b=setup([{uuid:'2af1',properties:{write:true,writeWithoutResponse:true},writeValueWithResponse:primary,writeValueWithoutResponse:fallback,writeValue:fallback}]);
  await b.printer.connect();await expect(b.printer.print(new Uint8Array([1]))).rejects.toThrow('Periksa kertas');expect(primary).toHaveBeenCalledTimes(1);expect(fallback).not.toHaveBeenCalled();expect(b.printer.isConnected).toBe(false);
 });
 it('rejects simultaneous print jobs and stops further chunks after disconnect',async()=>{
  let release!:()=>void;const write=vi.fn(()=>new Promise<void>(resolve=>{release=resolve}));const {printer}=setup([{uuid:'2af1',properties:{write:true},writeValueWithResponse:write}]);await printer.connect();const task=printer.print(new Uint8Array(50));await expect(printer.print(new Uint8Array([1]))).rejects.toThrow('sedang');printer.disconnect();release();await expect(task).rejects.toThrow('20/50');expect(write).toHaveBeenCalledTimes(1);expect(printer.isBusy).toBe(false);
 });
 it('supports legacy Bluefy writeValue for a writeWithoutResponse-only characteristic',async()=>{
  const legacy=vi.fn(async()=>{});const {printer}=setup([{uuid:'2af1',properties:{writeWithoutResponse:true},writeValue:legacy}]);
  await printer.connect();await printer.print(new Uint8Array([1,2,3]));expect(legacy).toHaveBeenCalledTimes(1);
  expect([...new Uint8Array(legacy.mock.calls[0][0])]).toEqual([1,2,3]);
 });
 it('times out writes, reports partial state and never retries',async()=>{
  const write=vi.fn(()=>new Promise<void>(()=>{}));const {printer}=setup([{uuid:'2af1',properties:{write:true},writeValueWithResponse:write}]);await printer.connect();await expect(printer.print(new Uint8Array(50))).rejects.toThrow('0/50');expect(write).toHaveBeenCalledTimes(1);expect(printer.isConnected).toBe(false);expect(printer.isBusy).toBe(false);
 });
 it('disconnects a late connection after timeout and notifies subscribers',async()=>{
  const {printer,server}=setup();let resolve!:(s:BluetoothServer)=>void;server.connect=vi.fn(()=>new Promise(r=>{resolve=r}));const subscriber=vi.fn();printer.subscribe(subscriber);const task=printer.connect();await expect(task).rejects.toThrow('tidak merespons');server.connected=true;resolve(server);await Promise.resolve();await Promise.resolve();expect(server.connected).toBe(false);expect(printer.isConnected).toBe(false);expect(subscriber).toHaveBeenCalled();
 });
 it('validates unsupported browser and custom UUID before opening chooser',async()=>{
  await expect(new ThermalBluetooth(()=>undefined).connect()).rejects.toThrow('Bluefy');const {printer,requestDevice}=setup();await expect(printer.connect({serviceUuid:'oops'})).rejects.toThrow('UUID');expect(requestDevice).not.toHaveBeenCalled();
 });
});
