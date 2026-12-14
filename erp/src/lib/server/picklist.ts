import { Prisma } from '../../../generated/prisma/client';
import { createTestDatabase } from './database';

type Tx = Prisma.TransactionClient;
type Stage = 'OSNUTEK' | 'PRIPRAVLJENO' | 'POLNJENJE' | 'VRACILO' | 'ZAKLJUCENO';
type Document = { id: number; machine: number; name: string; day: string; status: Stage; requestKey: string };
type Line = { id: number; slot: number; label: string; product: string; name: string; planned: number;
  loaded: number | null; counted: number | null; returned: number | null; stage: number; place: number; capacity: number };
type Lot = { id: number; qty: number };

let db: ReturnType<typeof createTestDatabase> | undefined;
const connection = () => (db ??= createTestDatabase());

export class PickError extends Error {}

function requireValue<T>(value: T | undefined, message: string): T {
  if (value === undefined) throw new PickError(message);
  return value;
}
export function numeric(value: FormDataEntryValue | null, min = 1) {
  if (typeof value !== 'string' || !/^\d{1,10}$/.test(value)) throw new PickError('Vpiši celo število.');
  const parsed = Number(value);
  if (parsed < min || parsed > 2147483647) throw new PickError('Količina ali oznaka je izven dovoljenega obsega.');
  return parsed;
}
function text(form: FormData, field: string) {
  const value = form.get(field);
  return typeof value === 'string' ? value.trim() : '';
}
async function documentQuery(tx: Tx, machine: number) {
  const rows = await tx.$queryRaw<Document[]>`
    SELECT h.id, h.avtomat_id AS machine, p.naziv AS name,
      DATE_FORMAT(h.datum,'%Y-%m-%d') AS day, p.status, p.kljuc AS requestKey
    FROM polnitve h JOIN pick_dokumenti p ON p.polnitev_id=h.id
    WHERE h.avtomat_id=${machine} ORDER BY h.id DESC`;
  return rows.map(r=>({...r,id:Number(r.id),machine:Number(r.machine)}));
}
async function lineQuery(tx: Tx, doc: number) {
  const rows = await tx.$queryRaw<Line[]>`
    SELECT p.id, p.spirala_id AS slot, sp.oznaka AS label, p.izdelek_id AS product, i.naziv AS name,
      p.planirano AS planned, p.nalozeno AS loaded, k.preostanek_pred AS counted, k.vrnjeno AS returned,
      k.mesto_id AS stage, m.id AS place, c.kapaciteta AS capacity
    FROM postavke_polnitve p
    JOIN pick_postavke k ON k.postavka_id=p.id
    JOIN izdelki i ON i.id=p.izdelek_id
    JOIN spirale sp ON sp.id=p.spirala_id
    JOIN mesta_zaloge m ON m.spirala_id=sp.id
    JOIN pick_spirale c ON c.spirala_id=sp.id
    WHERE p.polnitev_id=${doc} ORDER BY sp.oznaka`;
  return rows.map(r=>({
    ...r,id:Number(r.id),slot:Number(r.slot),stage:Number(r.stage),place:Number(r.place),capacity:Number(r.capacity),
    planned:Number(r.planned),loaded:r.loaded===null?null:Number(r.loaded),
    counted:r.counted===null?null:Number(r.counted),returned:r.returned===null?null:Number(r.returned)
  }));
}
async function balance(tx: Tx, place: number, product: string) {
  const [row] = await tx.$queryRaw<{qty: string}[]>`
    SELECT CAST(COALESCE(SUM(b.kosov),0) AS CHAR) AS qty FROM stanje_zaklep b
    JOIN serije_zaloge s ON s.id=b.serija_id WHERE b.mesto_id=${place} AND s.izdelek_id=${product}`;
  return Number(row.qty);
}
async function lots(tx: Tx, place: number, product: string) {
  const rows = await tx.$queryRaw<Lot[]>`
    SELECT s.id,b.kosov AS qty FROM stanje_zaklep b JOIN serije_zaloge s ON s.id=b.serija_id
    WHERE b.mesto_id=${place} AND s.izdelek_id=${product} AND b.kosov > 0
    ORDER BY s.rok_trajanja IS NULL,s.rok_trajanja,s.id`;
  return rows.map(r=>({id:Number(r.id),qty:Number(r.qty)}));
}
async function transfer(tx: Tx, kind: 'PRIPRAVA' | 'POLNITEV' | 'VRACILO', line: Line, from: number, to: number, total: number) {
  if (!total) return;
  let remaining = total;
  for (const lot of await lots(tx, from, line.product)) {
    const pieces = Math.min(lot.qty, remaining);
    const key = 'pick:'+line.id+':'+kind+':'+lot.id;
    await tx.$executeRaw`
      INSERT INTO premiki_zaloge(idempotencijski_kljuc,tip,serija_id,kosov,od_mesta_id,do_mesta_id,postavka_polnitve_id)
      VALUES (${key},${kind},${lot.id},${pieces},${from},${to},${kind==='POLNITEV'?line.id:null})`;
    remaining -= pieces;
    if (!remaining) return;
  }
  throw new PickError('Za postavko '+line.label+' ni dovolj kosov '+line.product+'.');
}
async function warehouse(tx: Tx) {
  const [row] = await tx.$queryRaw<{id:number}[]>`SELECT id FROM mesta_zaloge WHERE oznaka='SKLADISCE'`;
  return Number(requireValue(row,'V bazi manjka skladišče.').id);
}
async function updateStatus(tx: Tx, doc: number, status: Stage) {
  await tx.$executeRaw`UPDATE pick_dokumenti SET status=${status} WHERE polnitev_id=${doc}`;
  if (status === 'ZAKLJUCENO') {
    await tx.$executeRaw`UPDATE polnitve SET potrjeno_ob=CURRENT_TIMESTAMP(3) WHERE id=${doc}`;
  }
}
async function insertId(tx: Tx) {
  const [row] = await tx.$queryRaw<{id: bigint}[]>`SELECT LAST_INSERT_ID() AS id`;
  return Number(row.id);
}

export async function pickView(machine: number | undefined, selected: number | undefined) {
  return connection().$transaction(async tx => {
    const machineRows = await tx.$queryRaw<{id:number; code:string; name:string}[]>`
      SELECT a.id,a.oznaka AS code,l.naziv AS name FROM avtomati a JOIN lokacije l ON l.id=a.lokacija_id ORDER BY a.id`;
    const machines = machineRows.map(row=>({...row,id:Number(row.id)}));
    const active = machines.find(row => row.id === machine) ?? machines[0];
    if (!active) return { machines, active, docs: [], doc: undefined, lines: [], slots: [], history: [] };
    const docs = await documentQuery(tx,active.id);
    const doc = docs.find(row => row.id === selected);
    const slotRows = await tx.$queryRaw<{id:number; label:string; product:string; name:string; capacity:number; qty:string; available:string}[]>`
      SELECT s.id,s.oznaka AS label,i.id AS product,i.naziv AS name,c.kapaciteta AS capacity,
        CAST((SELECT COALESCE(SUM(b.kosov),0) FROM stanje_zaklep b JOIN serije_zaloge lot ON lot.id=b.serija_id
          WHERE b.mesto_id=m.id AND lot.izdelek_id=i.id) AS CHAR) AS qty,
        CAST((SELECT COALESCE(SUM(b.kosov),0) FROM stanje_zaklep b JOIN serije_zaloge lot ON lot.id=b.serija_id
          JOIN mesta_zaloge w ON w.id=b.mesto_id WHERE w.oznaka='SKLADISCE' AND lot.izdelek_id=i.id) AS CHAR) AS available
      FROM spirale s JOIN pick_spirale c ON c.spirala_id=s.id
      JOIN mesta_zaloge m ON m.spirala_id=s.id JOIN izdelki i ON i.id=s.izdelek_id
      WHERE s.avtomat_id=${active.id} ORDER BY s.oznaka`;
    const slots = slotRows.map(row=>({...row,id:Number(row.id),capacity:Number(row.capacity)}));
    const lines = doc ? await lineQuery(tx, doc.id) : [];
    const history = await tx.$queryRaw<{key:string; type:string; at:string; product:string; qty:number; source:string; destination:string}[]>`
      SELECT p.idempotencijski_kljuc AS \`key\`,p.tip AS type,
        DATE_FORMAT(p.ob,'%d.%m.%Y %H:%i') AS at,s.izdelek_id AS product,p.kosov AS qty,
        src.oznaka AS source,dst.oznaka AS destination
      FROM premiki_zaloge p JOIN mesta_zaloge src ON src.id=p.od_mesta_id
      JOIN mesta_zaloge dst ON dst.id=p.do_mesta_id JOIN serije_zaloge s ON s.id=p.serija_id
      JOIN pick_postavke pp ON pp.mesto_id=IF(p.tip='PRIPRAVA',p.do_mesta_id,p.od_mesta_id)
      JOIN postavke_polnitve l ON l.id=pp.postavka_id JOIN polnitve h ON h.id=l.polnitev_id
      WHERE h.avtomat_id=${active.id} AND p.tip IN ('PRIPRAVA','POLNITEV','VRACILO')
      ORDER BY p.id DESC LIMIT 30`;
    return { machines, active, docs, doc, lines, slots, history };
  });
}

export async function mutatePick(action: string, form: FormData) {
  const machine = numeric(form.get('machine'));
  return connection().$transaction(async tx => {
    // All picklist mutations serialize before reading stock or document state.
    await tx.$queryRaw`SELECT id FROM pick_zaklep WHERE id=1 FOR UPDATE`;
    if (action === 'create') {
      const name = text(form,'name'), day = text(form,'day'), key = text(form,'key');
      const date = new Date(day+'T00:00:00Z');
      if (!name || name.length>80 || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.valueOf()) ||
          date.toISOString().slice(0,10)!==day || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(key)) {
        throw new PickError('Vpiši ime in veljaven datum pickliste.');
      }
      const [known] = await tx.$queryRaw<Document[]>`
        SELECT h.id,h.avtomat_id AS machine,d.naziv AS name,DATE_FORMAT(h.datum,'%Y-%m-%d') AS day
        FROM pick_dokumenti d JOIN polnitve h ON h.id=d.polnitev_id WHERE d.kljuc=${key}`;
      if (known) {
        if (known.name!==name || known.day!==day || Number(known.machine)!==machine) throw new PickError('Ta zahteva je že bila uporabljena.');
        return { machine, doc:Number(known.id) };
      }
      const [configured] = await tx.$queryRaw<{ id:number }[]>`
        SELECT s.id FROM spirale s
        JOIN pick_spirale c ON c.spirala_id=s.id
        JOIN mesta_zaloge m ON m.spirala_id=s.id
        JOIN izdelki i ON i.id=s.izdelek_id AND i.aktiven=TRUE
        WHERE s.avtomat_id=${machine} LIMIT 1`;
      if (!configured) throw new PickError('Za ta avtomat spirale še niso nastavljene.');
      await tx.$executeRaw`INSERT INTO polnitve(avtomat_id,datum) VALUES (${machine},${day})`;
      const doc = await insertId(tx);
      await tx.$executeRaw`INSERT INTO pick_dokumenti(polnitev_id,kljuc,naziv) VALUES (${doc},${key},${name})`;
      return { machine,doc };
    }

    const doc = numeric(form.get('doc'));
    const pages = await documentQuery(tx,machine);
    const document = requireValue(pages.find(x=>x.id===doc),'Picklista za ta avtomat ne obstaja.');
    const lines = await lineQuery(tx,doc);
    const result = { machine,doc };
    const depot = await warehouse(tx);

    if (action === 'line') {
      const slot = numeric(form.get('slot')), planned = numeric(form.get('planned'));
      const existing = lines.find(l=>l.slot===slot);
      if (existing?.planned===planned) return result;
      if (document.status!=='OSNUTEK') throw new PickError('Picklista je zaklenjena.');
      if (existing) throw new PickError('Spirala je že na picklisti.');
      const [found] = await tx.$queryRaw<{product:string; capacity:number}[]>`
        SELECT s.izdelek_id AS product,c.kapaciteta AS capacity
        FROM spirale s JOIN pick_spirale c ON c.spirala_id=s.id JOIN izdelki i ON i.id=s.izdelek_id AND i.aktiven=TRUE
        WHERE s.id=${slot} AND s.avtomat_id=${machine}`;
      const selected = requireValue(found,'Izberi spiralo tega avtomata.');
      if (planned>selected.capacity) throw new PickError('Načrt presega kapaciteto spirale.');
      await tx.$executeRaw`INSERT INTO postavke_polnitve(polnitev_id,spirala_id,izdelek_id,planirano) VALUES (${doc},${slot},${selected.product},${planned})`;
      const id = await insertId(tx);
      await tx.$executeRaw`INSERT INTO mesta_zaloge(oznaka) VALUES (${'PICK-'+id})`;
      const place = await insertId(tx);
      await tx.$executeRaw`INSERT INTO pick_postavke(postavka_id,mesto_id) VALUES (${id},${place})`;
      return result;
    }
    if (action === 'prepare') {
      if (document.status!=='OSNUTEK') return result;
      if (!lines.length) throw new PickError('Dodaj vsaj eno postavko.');
      for (const line of lines) await transfer(tx,'PRIPRAVA',line,depot,line.stage,line.planned);
      await updateStatus(tx,doc,'PRIPRAVLJENO');
      return result;
    }
    if (action === 'start') {
      if (['POLNJENJE','VRACILO','ZAKLJUCENO'].includes(document.status)) return result;
      if (document.status!=='PRIPRAVLJENO') throw new PickError('Najprej potrdi pripravo.');
      if (pages.some(d=>d.status==='POLNJENJE')) throw new PickError('Za ta avtomat že poteka drugo polnjenje.');
      await updateStatus(tx,doc,'POLNJENJE');
      return result;
    }
    if (action === 'fill') {
      const id = numeric(form.get('line')), counted = numeric(form.get('counted'),0), added = numeric(form.get('added'),0);
      const line = requireValue(lines.find(l=>l.id===id),'Postavka ne pripada tej picklisti.');
      if (line.loaded!==null) {
        if (line.loaded!==added || line.counted!==counted) throw new PickError('Postavka je že potrjena z drugimi količinami.');
        return result;
      }
      if (document.status!=='POLNJENJE') throw new PickError('Najprej odpri picklisto za polnjenje.');
      if (counted+added>line.capacity || added>line.planned) throw new PickError('Količina presega načrt ali kapaciteto.');
      if (counted!==await balance(tx,line.place,line.product)) throw new PickError('Prešteti ostanek se razlikuje od evidence. Pred polnjenjem je potrebna uskladitev.');
      await transfer(tx,'POLNITEV',line,line.stage,line.place,added);
      await tx.$executeRaw`UPDATE postavke_polnitve SET nalozeno=${added} WHERE id=${id}`;
      await tx.$executeRaw`UPDATE pick_postavke SET preostanek_pred=${counted} WHERE postavka_id=${id}`;
      if (lines.every(l=>l.id===id || l.loaded!==null)) {
        const residue = lines.some(l=>l.planned>(l.id===id?added:l.loaded!));
        await updateStatus(tx,doc,residue?'VRACILO':'ZAKLJUCENO');
      }
      return result;
    }
    if (action === 'return') {
      if (document.status==='ZAKLJUCENO') return result;
      if (document.status!=='VRACILO') throw new PickError('Najprej zaključi polnjenje vseh postavk.');
      for (const line of lines) {
        if (line.loaded===null) throw new PickError('Postavka še ni napolnjena.');
        const qty = line.planned-line.loaded;
        if (qty!==await balance(tx,line.stage,line.product)) throw new PickError('Stanje pripravljenih kosov se razlikuje od evidence.');
        await transfer(tx,'VRACILO',line,line.stage,depot,qty);
        await tx.$executeRaw`UPDATE pick_postavke SET vrnjeno=${qty} WHERE postavka_id=${line.id}`;
      }
      await updateStatus(tx,doc,'ZAKLJUCENO');
      return result;
    }
    throw new PickError('Neznano dejanje.');
  }, { maxWait: 5000, timeout: 15000, isolationLevel: 'ReadCommitted' });
}

