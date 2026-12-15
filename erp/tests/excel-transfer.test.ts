import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { transfer } from '../scripts/prenos';

const archive = readFileSync(new URL('../db/008_excel.sql',import.meta.url),'utf8')
  .split('-- BEGIN ARCHIVE')[1].split('-- END ARCHIVE')[0]
  .replaceAll(' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci','');

function setup(t: test.TestContext) {
  const source = new DatabaseSync(':memory:');
  const db = new DatabaseSync(':memory:');
  t.after(() => { source.close(); db.close(); });
  source.exec(`
    CREATE TABLE avtomati(oznaka TEXT PRIMARY KEY,list,naziv,ulica,posta,kraj,vir,preverjeno);
    CREATE TABLE izdelki(id TEXT PRIMARY KEY);
    ${archive}
    INSERT INTO avtomati VALUES ('A','Test','Vzorec','Cesta 1','0000','Test','https://example.org','2030-01-01');
    INSERT INTO izdelki VALUES ('P001');
    INSERT INTO excel_vir VALUES (1,'a','b','2030-01-01 10:00:00');
    INSERT INTO excel_listi VALUES ('Test',0,'prodaja',1,'A');
    INSERT INTO excel_katalog VALUES ('P001','P001',2,'Testni izdelek','D','K',NULL,2,1.25,2,1,0,NULL);
    INSERT INTO excel_dogodki(list,vrstica,datum,tip,avtomat,sifra,izvorni_id,kosov)
      VALUES ('Test',2,'2030-01-01','PRODAJA','A','P001','P001',-1);
  `);
  db.exec(`
    CREATE VIEW DUAL AS SELECT 1;
    CREATE TABLE lokacije(id INTEGER PRIMARY KEY,naziv UNIQUE,ulica,posta,kraj,vir_naslova,preverjeno);
    CREATE TABLE avtomati(oznaka TEXT PRIMARY KEY,lokacija_id REFERENCES lokacije(id));
    CREATE TABLE dobavitelji(id INTEGER PRIMARY KEY,naziv UNIQUE);
    CREATE TABLE izdelki(id TEXT PRIMARY KEY,naziv,dobavitelj_id REFERENCES dobavitelji(id),
      kategorija,opomba,min_zaloga,dobavna_cena,cena_v_avtomatu);
    CREATE TABLE mesta_zaloge(oznaka TEXT PRIMARY KEY);
    ${archive}
  `);
  const run = async () => {
    db.exec('BEGIN');
    try {
      const result = await transfer(source, {
        read: async q => db.prepare(q.sql).all(...q.values as SQLInputValue[]),
        write: async q => Number(db.prepare(q.sql).run(...q.values as SQLInputValue[]).changes)
      });
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  return {source,db,run};
}

test('ponovitev ne podvoji dogodkov in sprememba vira ustavi združevanje', async t => {
  const {db,source,run} = setup(t);
  await run();
  assert.match(await run(), /že zaključen/);
  assert.equal(db.prepare('SELECT SUM(kosov) AS n FROM excel_dogodki').get()?.n,-1);
  assert.equal(db.prepare('SELECT posta FROM lokacije').get()?.posta,'0000');
  assert.equal(db.prepare('SELECT dobavna_cena FROM izdelki').get()?.dobavna_cena,1.25);
  source.exec("UPDATE excel_vir SET sha256='c'");
  await assert.rejects(run,/drug uvoz/);
});

test('pred prenosom ponovno preveri izračun izvorne zaloge', async t => {
  const {db,source,run} = setup(t);
  source.exec("UPDATE excel_katalog SET zaloga_excel=3");
  await assert.rejects(run,/Stanje se ne ujema/);
  assert.equal(db.prepare('SELECT 1 FROM lokacije').get(),undefined);
});

test('konflikt šifre razveljavi tudi že vnesene lokacije', async t => {
  const {db,run} = setup(t);
  db.exec("INSERT INTO dobavitelji VALUES (1,'D'); INSERT INTO izdelki(id,naziv,dobavitelj_id) VALUES ('P001','Drug',1)");
  await assert.rejects(run,/drugemu izdelku/);
  assert.equal(db.prepare('SELECT 1 FROM lokacije').get(),undefined);
  assert.equal(db.prepare('SELECT 1 FROM excel_vir').get(),undefined);
});

test('obstoječemu avtomatu ne zamenja lokacije ali podvoji naprave', async t => {
  const {db,run} = setup(t);
  db.exec("INSERT INTO lokacije(id,naziv) VALUES (9,'Test'); INSERT INTO avtomati VALUES ('B',9)");
  await assert.rejects(run,/oznako avtomata/);
  assert.equal(db.prepare('SELECT ulica FROM lokacije').get()?.ulica,null);
  db.exec("UPDATE avtomati SET oznaka='A'");
  await run();
  assert.equal(db.prepare('SELECT ulica FROM lokacije').get()?.ulica,'Cesta 1');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM avtomati').get()?.n,1);
});
