import {describe,it,expect} from 'vitest';
import {receiptData} from '../src/receiptData';
import type {Data} from '../src/lib';
const at='2026-12-01T03:00:00+00:00';
function fixture():Data{return {
 stores:[{id:'shop',name:'Toko Melati',address:'Jl. Melati 10'}],profiles:[{id:'sales',name:'Budi'}],products:[{id:'p',name:'Pie Susu',price:99999}],batches:[{id:'batch',product_id:'p',code:'LOT-1'}],
 stock:[{id:'old',batch_id:'batch',location:'store:shop',qty:999,price:3000},{id:'carried',batch_id:'batch',location:'user:sales',qty:100,price:5000}],
 visits:[{id:'visit',store_id:'shop',actor_id:'sales',created_at:at,total:54000,lines:{counts:[{stock_id:'old',physical:2,returned:2,damaged:0,loss:0}],deliveries:[{stock_id:'carried',qty:20}],payment:64000,method:'cash'}}],
 stock_events:[{id:'event',actor_id:'sales',batch_id:'batch',source:'store:shop',kind:'sale',qty:18,created_at:at}],
 invoices:[{id:'invoice',visit_id:'visit',total:54000,paid:54000},{id:'oldinvoice',visit_id:'older',total:10000,paid:10000}],
 payments:[{id:'pay',actor_id:'sales',store_id:'shop',amount:64000,method:'cash',confirmed:true,created_at:at}],
 payment_allocations:[{id:'a1',payment_id:'pay',invoice_id:'invoice',amount:54000},{id:'a2',payment_id:'pay',invoice_id:'oldinvoice',amount:10000}],
}}
describe('saved transaction receipt',()=>{
 it('bills 18 sold, records 2 returns and 20 refill without billing the refill or current product price',()=>{
  const r=receiptData(fixture(),'visit')!;
  expect(r).toMatchObject({id:'visit',store:'Toko Melati',storeAddress:'Jl. Melati 10',salesman:'Budi',sale:54000,payment:64000,paidToThisInvoice:54000,paidToOtherInvoices:10000,balanceAtVisit:0,statusAtVisit:'paid'});
  expect(r.lines[0]).toMatchObject({before:20,sold:18,remaining:2,returned:2,delivered:20,unitPrice:3000,amount:54000});
 });
 it('reprints original unpaid balance even after a later visit paid that invoice',()=>{
  const d=fixture();d.visits[0].lines.payment=0;d.payments=[];d.payment_allocations=[];
  const r=receiptData(d,'visit')!;expect(r).toMatchObject({payment:0,paidToThisInvoice:0,balanceAtVisit:54000,statusAtVisit:'unpaid'});
  d.invoices[0].paid=10000;expect(receiptData(d,'visit')).toEqual(r);
 });
 it('separates partial payment applied to this invoice from payments of other invoices',()=>{
  const d=fixture();d.payment_allocations[0].amount=44000;d.payment_allocations[1].amount=20000;
  expect(receiptData(d,'visit')).toMatchObject({paidToThisInvoice:44000,paidToOtherInvoices:20000,balanceAtVisit:10000,statusAtVisit:'partial'});
 });
 it('initial consignment is a zero bill with quantities retained',()=>{
  const d=fixture();d.visits[0].total=0;d.visits[0].lines={counts:[],deliveries:[{stock_id:'carried',qty:20}],payment:0,method:'cash'};d.stock_events=[];d.invoices=[];
  expect(receiptData(d,'visit')).toMatchObject({sale:0,payment:0,sold:0,delivered:20,balanceAtVisit:0,statusAtVisit:'none'});
 });
 it('missing sales history never invents a unit price or quantity from current stock',()=>{
  const d=fixture();d.stock_events=[];const r=receiptData(d,'visit')!;
  expect(r.lines[0]).toMatchObject({unitPrice:null,amount:null,sold:null,before:null});expect(r.sale).toBe(54000);
 });
 it('does not invent payment allocation for incomplete invoices, allocations or unconfirmed payment',()=>{
  for(const change of [(d:Data)=>{d.invoices=[]},(d:Data)=>{d.payment_allocations=[]},(d:Data)=>{d.payments[0].confirmed=false}]){
   const d=fixture();change(d);expect(receiptData(d,'visit')).toMatchObject({balanceAtVisit:null,statusAtVisit:'unknown'});
  }
 });
 it('rejects inconsistent price detail and ambiguous same-time visits',()=>{
  const d=fixture();d.stock_events[0].price=4000;expect(receiptData(d,'visit')!.lines[0].amount).toBeNull();
  const ambiguous=fixture();ambiguous.visits.push({...ambiguous.visits[0],id:'other'});
  expect(receiptData(ambiguous,'visit')).toMatchObject({sold:null,balanceAtVisit:null});
 });
 it('uses recorded event prices for mixed-price batches without presenting an invented single unit price',()=>{
  const d=fixture();d.stock_events[0]={...d.stock_events[0],qty:9,price:2000};d.stock_events.push({...d.stock_events[0],id:'second',qty:9,price:4000});
  expect(receiptData(d,'visit')!.lines[0]).toMatchObject({sold:18,unitPrice:null,amount:54000});
 });
 it('does not backdate legacy transfer confirmation to the visit',()=>{
  const d=fixture();d.visits[0].lines.method='transfer';d.payments[0].method='transfer';
  expect(receiptData(d,'visit')).toMatchObject({balanceAtVisit:null,paidToThisInvoice:null});
 });
 it('returns null for an inaccessible or unsaved transaction',()=>{expect(receiptData(fixture(),'missing')).toBeNull()});
});
