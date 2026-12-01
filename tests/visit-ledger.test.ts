import {describe,it,expect} from 'vitest';
import {filterVisits,visitLedger} from '../src/visitLedger';
import type {Data} from '../src/lib';
const at='2026-12-01T03:00:00+00:00';
function fixture():Data{return {
 stores:[{id:'shop',name:'Toko Melati'}],profiles:[{id:'sales',name:'Budi'}],products:[{id:'p',name:'Pie Susu'}],batches:[{id:'batch',product_id:'p',code:'LOT-1'}],
 stock:[{id:'old',batch_id:'batch',location:'store:shop',qty:999,price:3000},{id:'carried',batch_id:'batch',location:'user:sales',qty:100,price:3000}],
 visits:[{id:'visit',store_id:'shop',actor_id:'sales',created_at:at,total:54000,lines:{counts:[{stock_id:'old',physical:2,returned:2,damaged:0,loss:0}],deliveries:[{stock_id:'carried',qty:20}],payment:64000,method:'cash'}}],
 stock_events:[{id:'event',actor_id:'sales',batch_id:'batch',source:'store:shop',kind:'sale',qty:18,created_at:at}],
 invoices:[{id:'invoice',visit_id:'visit',total:54000,paid:54000},{id:'oldinvoice',visit_id:'older',total:10000,paid:10000}],
 payments:[{id:'pay',actor_id:'sales',store_id:'shop',amount:64000,method:'cash',confirmed:true,created_at:at}],
 payment_allocations:[{id:'a1',payment_id:'pay',invoice_id:'invoice',amount:54000},{id:'a2',payment_id:'pay',invoice_id:'oldinvoice',amount:10000}],
}}
describe('owner visit ledger',()=>{
 it('recovers 20 old stock, 2 return, 18 sold and 20 new consignment without using current stock',()=>{
  const e=visitLedger(fixture())[0];expect(e.lines[0]).toMatchObject({before:20,remaining:2,returned:2,sold:18,delivered:20});
  expect(e.sale).toBe(54000);expect(e.payment).toBe(64000);expect(e.paidToThisInvoice).toBe(54000);expect(e.paidToOtherInvoices).toBe(10000);
 });
 it('includes initial consignment with no fabricated sale or invoice',()=>{
  const data=fixture();data.visits[0]={...data.visits[0],total:0,lines:{counts:[],deliveries:[{stock_id:'carried',qty:30}],payment:0,method:'cash'}};data.stock_events=[];data.invoices=[];
  expect(visitLedger(data)[0]).toMatchObject({kind:'Titipan tanpa penjualan',sale:0,sold:0,delivered:30,status:'none',outstanding:0});
 });
 it('marks a positive sale with a missing invoice unknown instead of debt-free',()=>{
  const data=fixture();data.invoices=[];const entries=visitLedger(data),entry=entries[0];
  expect(entry).toMatchObject({sale:54000,outstanding:null,status:'unknown',paidToThisInvoice:null,paidToOtherInvoices:null});
  const filter={from:'',to:'',salesman:'',status:'unknown',search:''};
  expect(filterVisits(entries,filter)).toHaveLength(1);expect(filterVisits(entries,{...filter,status:'none'})).toHaveLength(0);expect(filterVisits(entries,{...filter,status:'paid'})).toHaveLength(0);
 });
 it('also marks inconsistent invoice totals unknown until refreshed',()=>{
  const data=fixture();data.invoices[0].total=50000;data.invoices[0].paid=50000;
  expect(visitLedger(data)[0]).toMatchObject({outstanding:null,status:'unknown'});
 });
 it('reports current invoice balance separately from historical payment',()=>{
  const data=fixture();data.visits[0].lines.payment=0;data.payments=[];data.payment_allocations=[];
  const e=visitLedger(data)[0];expect(e.payment).toBe(0);expect(e.status).toBe('paid');expect(e.outstanding).toBe(0);
  data.invoices[0].paid=10000;expect(visitLedger(data)[0]).toMatchObject({status:'partial',outstanding:44000,payment:0});
 });
 it('leaves quantities unknown for missing or ambiguous historical movements',()=>{
  const data=fixture();data.stock_events=[];expect(visitLedger(data)[0].sold).toBeNull();expect(visitLedger(data)[0].lines[0].before).toBeNull();
  const ambiguous=fixture();ambiguous.visits.push({...ambiguous.visits[0],id:'second'});for(const e of visitLedger(ambiguous)){expect(e.sold).toBeNull();expect(e.paidToThisInvoice).toBeNull()}
 });
 it('does not attach payments with merely nearby timestamps or incomplete allocations',()=>{
  const data=fixture();data.payments[0].created_at='2026-12-01T03:00:01+00:00';expect(visitLedger(data)[0].paidToThisInvoice).toBeNull();
  const missing=fixture();missing.payment_allocations=[];expect(visitLedger(missing)[0].paidToThisInvoice).toBeNull();
 });
 it('does not report zero sold for an old positive sale without count details',()=>{
  for(const lines of [{},{counts:[]},[]]){const data=fixture();data.visits[0].lines=lines;const e=visitLedger(data)[0];expect(e.sale).toBe(54000);expect(e.sold).toBeNull()}
 });
 it('includes allocations to other invoices even when a legacy transfer settles a later invoice',()=>{
  const data=fixture();data.visits[0].lines.method='transfer';data.payments[0].method='transfer';data.invoices[1].created_at='2026-12-02T03:00:00+00:00';
  const e=visitLedger(data)[0];expect(e.paidToThisInvoice).toBe(54000);expect(e.paidToOtherInvoices).toBe(10000);
 });
 it('filters by Jakarta business date, account, text and current unpaid balance',()=>{
  const data=fixture();data.visits[0].created_at='2026-11-30T18:00:00+00:00';data.invoices[0].paid=0;
  const entries=visitLedger(data),filter={from:'2026-12-01',to:'2026-12-01',salesman:'sales',status:'open',search:'melati'};
  expect(filterVisits(entries,filter)).toHaveLength(1);expect(filterVisits(entries,{...filter,status:'paid'})).toHaveLength(0);expect(filterVisits(entries,{...filter,to:'2026-11-30'})).toHaveLength(0);
 });
});
