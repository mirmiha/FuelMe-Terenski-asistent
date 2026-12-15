import type { DatabaseSync } from 'node:sqlite';
import { Prisma } from '../generated/prisma/client';

// Seznam tabel in stolpcev je določen v kodi. Vrednosti so vezani parametri.
const archive = {
  excel_vir: 'id,sha256,lokacije_sha256,uvozeno_utc',
  excel_listi: 'list,skrit,vrsta,vrstic,avtomat',
  excel_katalog: 'sifra,erp_id,vrstica,naziv,dobavitelj,kategorija,opomba,min_zaloga,dobavna_cena,cena_v_avtomatu,zaloga_excel,odpisano,vegan',
  excel_roki: 'sifra,zaporedje,rok,natancnost',
  excel_dogodki: 'list,vrstica,datum,tip,avtomat,izvorni_id,naziv,sifra,kosov,sklic,opomba,rok,rvc,srvc,pregled',
  excel_seznami: 'list,vrstica,avtomat,tip,datum,skupaj',
  excel_postavke: 'list,vrstica,glava,sifra,kosov,oznaceno',
  excel_dodatki: 'list,celica,vsebina'
};

type Target = {
  read: (statement: Prisma.Sql) => Promise<Record<string, unknown>[]>;
  write: (statement: Prisma.Sql) => Promise<number>;
};
const sql = Prisma.sql;
export class ImportError extends Error {}

function check(value: unknown, message: string): asserts value {
  if (!value) throw new ImportError(message);
}

export function inspect(source: DatabaseSync) {
  source.exec('PRAGMA trusted_schema = OFF');
  check(source.prepare('PRAGMA integrity_check').get()?.integrity_check === 'ok'
    && !source.prepare('PRAGMA foreign_key_check').get(), 'Poškodovana vmesna baza.');
  const marker = source.prepare('SELECT sha256,lokacije_sha256 FROM excel_vir WHERE id=1').get();
  check(marker && source.prepare('SELECT 1 FROM avtomati').get()
    && source.prepare('SELECT 1 FROM excel_katalog WHERE erp_id IS NOT NULL').get(), 'Nepopoln uvoz.');
  for (const [table, columns] of Object.entries(archive)) source.prepare(`SELECT ${columns} FROM ${table}`);
  check(!source.prepare(`SELECT 1 FROM excel_seznami s LEFT JOIN excel_postavke p
    ON s.list=p.list AND s.vrstica=p.glava GROUP BY s.list,s.vrstica,s.skupaj
    HAVING COUNT(p.vrstica)=0 OR SUM(p.kosov)<>s.skupaj`).get(), 'Preveri vsote dokumentov.');
  check(!source.prepare(`SELECT 1 FROM excel_katalog k LEFT JOIN excel_dogodki d ON d.izvorni_id=k.sifra
    GROUP BY k.sifra,k.zaloga_excel
    HAVING COALESCE(SUM(CASE WHEN d.tip='NABAVA' THEN d.kosov ELSE -d.kosov END),0)<>k.zaloga_excel`).get(),
    'Stanje se ne ujema z dogodki.');
  return marker;
}

async function locations(source: DatabaseSync, target: Target) {
  for (const row of source.prepare('SELECT * FROM avtomati').all()) {
    const {list, naziv, oznaka, ulica, posta, kraj, vir, preverjeno} = row;
    const matches = await target.read(sql`SELECT id,ulica,posta,kraj FROM lokacije WHERE naziv IN (${naziv},${list})`);
    check(matches.length <= 1, `Dvoumna lokacija za list ${list}.`);
    const existing = matches[0];
    if (existing) {
      check(['ulica','posta','kraj'].every(k => existing[k] == null || existing[k] === row[k]),
        `Naslov se razlikuje za list ${list}.`);
      await target.write(sql`UPDATE lokacije SET ulica=${ulica},posta=${posta},kraj=${kraj},
        vir_naslova=${vir},preverjeno=${preverjeno} WHERE id=${existing.id} AND
        (ulica IS NULL OR posta IS NULL OR kraj IS NULL OR vir_naslova IS NULL)`);
    } else {
      await target.write(sql`INSERT INTO lokacije(naziv,ulica,posta,kraj,vir_naslova,preverjeno)
        VALUES (${naziv},${ulica},${posta},${kraj},${vir},${preverjeno})`);
    }
    const id = existing?.id ?? (await target.read(sql`SELECT id FROM lokacije WHERE naziv=${naziv}`))[0].id;
    const machines = await target.read(sql`SELECT oznaka,lokacija_id FROM avtomati
      WHERE oznaka=${oznaka} OR lokacija_id=${id}`);
    if (machines.length) {
      check(machines.some(m => m.oznaka === oznaka && m.lokacija_id === id),
        `Preveri obstoječo oznako avtomata za list ${list}.`);
    } else {
      await target.write(sql`INSERT INTO avtomati(oznaka,lokacija_id) VALUES (${oznaka},${id})`);
    }
  }
}

async function products(source: DatabaseSync, target: Target) {
  for (const item of source.prepare('SELECT * FROM excel_katalog WHERE erp_id IS NOT NULL').all()) {
    const {erp_id, naziv, dobavitelj, kategorija, opomba, min_zaloga, dobavna_cena, cena_v_avtomatu} = item;
    const [existing] = await target.read(sql`SELECT i.naziv, d.naziv AS dobavitelj FROM izdelki i
      JOIN dobavitelji d ON d.id=i.dobavitelj_id WHERE i.id=${erp_id}`);
    if (existing) {
      check(existing.naziv === naziv && existing.dobavitelj === dobavitelj,
        `Šifra že pripada drugemu izdelku ali dobavitelju. Preveri ZALOGA ${item.vrstica}.`);
      continue;
    }
    await target.write(sql`INSERT INTO dobavitelji(naziv) SELECT ${dobavitelj} FROM DUAL
      WHERE NOT EXISTS (SELECT 1 FROM dobavitelji WHERE naziv=${dobavitelj})`);
    const count = await target.write(sql`INSERT INTO izdelki
      (id,naziv,dobavitelj_id,kategorija,opomba,min_zaloga,dobavna_cena,cena_v_avtomatu)
      SELECT ${erp_id},${naziv},id,${kategorija},${opomba},${min_zaloga},${dobavna_cena},${cena_v_avtomatu}
      FROM dobavitelji WHERE naziv=${dobavitelj}`);
    check(count === 1, `Preveri dobavitelja, ZALOGA ${item.vrstica}.`);
  }
}

// Klicatelj odpre eno transakcijo za celoten prenos.
export async function transfer(source: DatabaseSync, target: Target) {
  const marker = inspect(source);
  const [previous] = await target.read(sql`SELECT sha256,lokacije_sha256 FROM excel_vir WHERE id=1`);
  if (previous) {
    check(previous.sha256 === marker.sha256 && previous.lokacije_sha256 === marker.lokacije_sha256,
      'V tej bazi je že drug uvoz. Samodejna združitev bi lahko podvojila zgodovino.');
    return 'Ta uvoz je že zaključen.';
  }
  await locations(source, target);
  await products(source, target);
  await target.write(sql`INSERT INTO mesta_zaloge(oznaka) SELECT 'SKLADISCE' FROM DUAL
    WHERE NOT EXISTS (SELECT 1 FROM mesta_zaloge WHERE oznaka='SKLADISCE')`);
  for (const [table, columns] of Object.entries(archive)) {
    const keys = columns.split(',');
    const rows = source.prepare(`SELECT ${columns} FROM ${table}`).all();
    const prefix = Prisma.raw(`INSERT INTO ${table} (${columns}) VALUES `);
    for (let i=0; i<rows.length; i+=100) {
      const group = rows.slice(i, i+100);
      const values = group.map(row => sql`(${Prisma.join(keys.map(key => row[key]))})`);
      const written = await target.write(sql`${prefix}${Prisma.join(values)}`);
      check(written === group.length, `Nepopoln prenos v ${table}.`);
    }
  }
  return 'Uvoz je zaključen. Knjižena zaloga ostaja nespremenjena.';
}
