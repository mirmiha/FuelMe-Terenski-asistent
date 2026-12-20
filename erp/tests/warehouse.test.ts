import test from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '../generated/prisma/client';
import { warehouseDates, countProducts, expiryWindow } from '../src/lib/expiry';
import { margin, nextCode } from '../src/lib/server/catalog';
import { applyPick } from '../src/lib/server/picklist';
import { planPick } from '../src/lib/server/pick-plan';
import { fixture } from './warehouse-fixture';

test('RVC rounds before comparison and codes grow past P999',()=>{
  const sell = new Prisma.Decimal(2);
  assert.equal(margin(new Prisma.Decimal('1.152'),sell),0.54);
  assert.equal(margin(new Prisma.Decimal('1.147'),sell),0.55);
  assert.equal(margin(new Prisma.Decimal('1.1471'),sell),0.54);
  assert.equal(margin(null,sell),null);
  assert.equal(nextCode(null),'P001');
  assert.equal(nextCode('999'),'P1000');
  assert.throws(()=>nextCode('999999999999999'));
});

test('warehouse groups positive lots and counts distinct products per interval',()=>{
  const today='2028-01-01';
  assert.deepEqual(['2027-12-31','2028-01-01','2028-01-08','2028-01-09','2028-01-31','2028-02-01']
    .map(d=>expiryWindow(d,today)),['expired','soon','soon','month','month','later']);
  const rows=['31','01','08','01','09','10','11'].map(d=>({expiry:'2028-01-'+d,precision:'DAN',pieces:'2',warehouse:1}));
  rows[5].pieces='0';
  rows[6].warehouse=0;
  const row=warehouseDates(rows,today);
  assert.deepEqual(row.dates.map(r=>r.day.slice(-2)),['01','08','09','31']);
  assert.equal(row.dates[0].pieces,'4');
  assert.deepEqual(countProducts([row]),{expired:0,soon:1,month:1,unknown:0});
});

for(const corrected of [false,true]) test('10 → 8 + 2, retry, correction='+corrected,async()=>{
  const {tx,doc,line,slot,places,stock,moves}=fixture();
  const run=(action:string,fields:Record<string,string>={})=>{
    const f=new FormData();
    for(const [k,v] of Object.entries({doc:'7',machine:'1',line:'9',counted:'0',...fields})) f.set(k,v);
    return applyPick(tx as unknown as Prisma.TransactionClient,action,f);
  };
  const plan=planPick([line],[slot],stock(1),doc.day);
  assert.equal(moves.size,0);
  assert.equal(plan.allocations[0].batches[0].id,2);
  await run('prepare',{stamp:plan.stamp});
  await run('prepare',{stamp:plan.stamp});
  assert.equal(stock(1).some(l=>l.id===2),false);
  await run('start');
  await assert.rejects(run('fill',{'lot:1':'1'}),/veljavnega/);
  await assert.rejects(run('fill',{'lot:3':'9'}),/dovolj/);
  const fields={['lot:'+(corrected?3:2)]:'8'};
  await run('fill',fields);
  await run('fill',fields);
  await assert.rejects(run('fill',{['lot:'+(corrected?2:3)]:'8'}),/druge serije/);
  await run('return');
  await run('return');
  assert.equal(doc.status,'ZAKLJUCENO');
  assert.equal(line.returned,2);
  assert.deepEqual(places[1],corrected?[1,10,0,2]:[1,2,8,2]);
  assert.deepEqual(places[2],[0,0,0,0]);
  assert.deepEqual(places[3],corrected?[0,0,8,0]:[0,8,0,0]);
  assert.equal([...moves.values()].filter(m=>m.kind==='POLNITEV').length,1);
});

test('split across two lots with a physical return and one correction',async()=>{
  const {tx,doc,line,slot,places,stock}=fixture();
  const run=(action:string,fields:Record<string,string>={})=>{
    const f=new FormData();
    for(const [k,v] of Object.entries({doc:'7',machine:'1',line:'9',counted:'0',...fields})) f.set(k,v);
    return applyPick(tx as unknown as Prisma.TransactionClient,action,f);
  };
  await run('prepare',{stamp:planPick([line],[slot],stock(1),doc.day).stamp});
  await run('start');
  await assert.rejects(run('fill',{'lot:2':'9','lot:3':'2'}),/kapaciteto/);
  await run('fill',{'lot:2':'5','lot:3':'3'});
  await run('return');
  assert.deepEqual(places[1],[1,5,5,2]);
  assert.deepEqual(places[3],[0,5,3,0]);
});
