import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { Prisma } from '../generated/prisma/client';
import { filtersFor, readMovements } from '../src/lib/server/movements';

function fixture(){
  const db=new DatabaseSync(':memory:');
  db.function('DATE_FORMAT',(s,_format)=>String(s).split('-').reverse().join('.'));
  db.function('LOCATE',(q,v)=>String(v).indexOf(String(q))+1);
  db.exec(`
    CREATE TABLE excel_dogodki(datum,tip,avtomat,izvorni_id,naziv,kosov,list,vrstica,pregled);
    INSERT INTO excel_dogodki VALUES ('2030-01-02','PRODAJA','TEST','P001','Test',3,'TEST',1,NULL),
      ('2030-01-01','NABAVA',NULL,NULL,'Primer',7,'PREMIKI',2,'MANJKA_SIFRA');
    CREATE TABLE premiki_zaloge(id,ob,tip,kosov,serija_id,od_mesta_id,do_mesta_id,postavka_polnitve_id);
    CREATE TABLE serije_zaloge(id,izdelek_id);
    CREATE TABLE izdelki(id,naziv);
    CREATE TABLE mesta_zaloge(id,oznaka,spirala_id);
    CREATE TABLE spirale(id,avtomat_id);
    CREATE TABLE pick_postavke(mesto_id,postavka_id);
    CREATE TABLE postavke_polnitve(id,polnitev_id);
    CREATE TABLE polnitve(id,avtomat_id);
    CREATE TABLE avtomati(id,oznaka);
    INSERT INTO premiki_zaloge VALUES (1,'2030-01-01','POPIS',2,1,NULL,1,NULL),
      (2,'2030-01-02','PRIPRAVA',1,1,1,2,NULL);
    INSERT INTO mesta_zaloge VALUES (1,'SKLADISCE',NULL),(2,'LIST',NULL);
    INSERT INTO serije_zaloge VALUES (1,'P001');
    INSERT INTO izdelki VALUES ('P001','Test');
    INSERT INTO pick_postavke VALUES (2,1);
    INSERT INTO postavke_polnitve VALUES (1,1);
    INSERT INTO polnitve VALUES (1,1);
    INSERT INTO avtomati VALUES (1,'TEST');
    PRAGMA query_only=ON;
  `);
  const tx={async $queryRaw(parts:TemplateStringsArray,...args:Prisma.Sql[]){
    const q=Prisma.sql(parts,...args);
    return db.prepare(q.sql).all(...q.values as string[]);
  }} as unknown as Parameters<typeof readMovements>[0];
  return {db,read:(p='')=>readMovements(tx,filtersFor(new URLSearchParams(p)))};
}

test('Excel ohrani manjkajoče šifre, predznake in vključuje oba robna datuma',async()=>{
  const {db,read}=fixture();
  const r=await read();
  assert.deepEqual(r.rows.map(x=>x.qty),[-3,7]);
  assert.equal(r.rows[1].review,'MANJKA_SIFRA');
  assert.equal((await read('avtomat=TEST&q=P001&tip=PRODAJA&od=2030-01-02&do=2030-01-02')).total,1);
  assert.equal((await read("q=' OR 1=1")).total,0);
  assert.ok(filtersFor(new URLSearchParams('od=2030-02-30')).problem);
  db.close();
});

test('ERP prikazuje tudi enostransko knjižbo in poveže pripravo z avtomatom',async()=>{
  const {db,read}=fixture();
  const r=await read('vir=erp');
  assert.equal(r.total,2);
  assert.equal(r.rows[1].origin,'Zunaj ERP → SKLADISCE');
  assert.equal((await read('vir=erp&avtomat=TEST')).rows[0].kind,'PRIPRAVA');
  db.close();
});

test('strani se ne prekrivajo in prevelika številka odpre zadnjo stran',async()=>{
  const {db,read}=fixture();
  db.exec('PRAGMA query_only=OFF');
  for(let i=3;i<=51;i++) db.prepare("INSERT INTO excel_dogodki VALUES ('2030-01-01','ODPIS',NULL,'P001','Test',1,'PREMIKI',?,NULL)").run(i);
  const a=await read(), b=await read('stran=99');
  assert.equal(b.page,2);
  assert.equal(new Set([...a.rows,...b.rows].map(x=>x.origin)).size,51);
  db.close();
});
