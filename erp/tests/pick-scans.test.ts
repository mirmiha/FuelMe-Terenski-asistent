import test from 'node:test';
import assert from 'node:assert/strict';
import { scanQueue } from '../src/lib/pick-queue';
import { applyPick } from '../src/lib/server/picklist';
import { scanStamp } from '../src/lib/server/pick-plan';

const code = '0209990000002';
const form = (fields: Record<string,string>) => {
  const data = new FormData();
  for (const [k,v] of Object.entries({machine:'1',...fields})) data.set(k,v);
  return data;
};

// Posnema vrnjene vrstice gonilnika. Nobene povezave z gostovanjem.
function fixture(known:boolean) {
  let planned = 0, pending = 0;
  const writes:string[] = [];
  const tx = {
    avtomat:{findUnique:async()=>({id:1})},
    async $queryRaw(parts:TemplateStringsArray) {
      const sql = parts.join('?');
      if (sql.includes('pick_zaklep')) return [{id:1}];
      if (sql.includes('LAST_INSERT_ID')) return [{id:9}];
      if (sql.includes('WHERE d.kljuc=')) return [];
      if (sql.includes('FROM polnitve h')) return [{id:9,machine:1,status:'OSNUTEK'}];
      if (sql.includes('FROM postavke_polnitve p')) return planned ?
        [{id:9,slot:2,product:'P001',planned,capacity:10}] : [];
      if (sql.includes('FROM pick_skeni')) return pending ? [{code,qty:pending,product:null,name:null}] : [];
      if (sql.includes('FROM crtne_kode')) return known ? [{id:'P001',kosov_v_pakiranju:12}] : [];
      if (sql.includes('FROM spirale s')) return known ?
        [{id:2,product:'P001',capacity:10,qty:0,active:1}] : [];
      if (sql.includes('FROM mesta_zaloge')) return [{id:1}];
      throw new Error(sql);
    },
    async $executeRaw(parts:TemplateStringsArray,...values:unknown[]) {
      const sql = parts.join('?');
      writes.push(sql);
      if (sql.includes('INSERT INTO postavke_polnitve')) planned=Number(values[3]);
      if (sql.includes('UPDATE postavke_polnitve')) planned=Number(values[0]);
      if (sql.includes('INSERT INTO pick_skeni')) pending++;
      return 1;
    }
  } as unknown as Parameters<typeof applyPick>[0];
  return {tx,writes,counts:()=>[planned,pending]};
}

for (const known of [true,false]) {
  test(known ? 'pet hitrih skenov pakiranja po 12 doda 5 kosov' : 'pet skenov brez EAN v katalogu in brez spiral ostane v osnutku', async()=>{
    const {tx,writes,counts}=fixture(known);
    const created = await applyPick(tx,'create',form({day:'2030-01-01',key:'00000000-0000-4000-8000-000000000001'}));
    assert.equal(created.doc,9);
    assert.deepEqual(counts(),[0,0]);
    const initial=scanStamp(9,[]);
    const confirmations:number[]=[];
    const send = async (value:string,stamp:string)=>{
      const result=await applyPick(tx,'scan',form({doc:'9',code:value,stamp}));
      assert.ok('stamp' in result);
      confirmations.push(result.count);
      return result.stamp;
    };
    const enqueue=scanQueue(send, async()=>{});
    await Promise.all(Array.from({length:5},()=>enqueue(code,initial)));
    assert.deepEqual(confirmations,[1,2,3,4,5]);
    assert.deepEqual(counts(),known?[5,0]:[0,5]);
    await assert.rejects(send(code,initial),/spremenila/);
    if (!known) await assert.rejects(applyPick(tx,'prepare',form({doc:'9'})),/razporedi/);
    assert.ok(!writes.some(sql=>sql.includes('premiki_zaloge')));
  });
}

test('ob izgubljeni potrditvi se skeni ne pošljejo dvakrat',async()=>{
  let attempts=0;
  const enqueue=scanQueue(async()=>{attempts++; throw new Error('offline');},async()=>{});
  await assert.rejects(Promise.all([enqueue(code,'a'),enqueue(code,'a')]),/Nepotrjeni skeni \(2\)/);
  assert.equal(attempts,1);
});
