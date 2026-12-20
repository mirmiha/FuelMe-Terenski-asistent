import { warehouseDay } from '../expiry';
import { decodeInventoryCode } from '../inventory-code';
import { PickError, planPick, scanChanges, scanStamp, usableLots, type PickLot } from './pick-plan';
import { Prisma } from '../../../generated/prisma/client';
import { createTestDatabase } from './database';

type Tx = Prisma.TransactionClient;
type Stage = 'OSNUTEK' | 'PRIPRAVLJENO' | 'POLNJENJE' | 'VRACILO' | 'ZAKLJUCENO';
type Document = { id: number; machine: number; name: string; day: string; status: Stage; requestKey: string };
type Line = { id: number; slot: number; label: string; product: string; name: string; planned: number;
  loaded: number | null; counted: number | null; returned: number | null; stage: number; place: number; capacity: number };


let db: ReturnType<typeof createTestDatabase> | undefined;
const connection = () => (db ??= createTestDatabase());

export { PickError };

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
async function lots(tx: Tx, place: number, products: string[], lock = false) {
  if (!products.length) return [];
  const rows = await tx.$queryRaw<PickLot[]>`
    SELECT s.id, s.izdelek_id AS product, b.kosov AS qty,
           DATE_FORMAT(s.rok_trajanja,'%Y-%m-%d') AS expiry, s.natancnost_roka AS \`precision\`
    FROM stanje_zaklep b JOIN serije_zaloge s ON s.id=b.serija_id
    WHERE b.mesto_id=${place} AND s.izdelek_id IN (${Prisma.join(products)}) AND b.kosov > 0
    ORDER BY s.id ${lock ? Prisma.sql`FOR UPDATE` : Prisma.empty}`;
  return rows.map(row => ({ ...row, id: Number(row.id), qty: Number(row.qty) }));
}

async function transfer(tx: Tx, kind: 'PRIPRAVA' | 'POLNITEV' | 'VRACILO', line: Line,
  from: number, to: number, total: number, batches: PickLot[], correction = false) {
  if (!total) return;
  let remaining = total;
  for (const lot of batches) {
    const pieces = Math.min(lot.qty, remaining);
    const key = 'pick:'+line.id+':'+kind+':'+lot.id+(correction?':popravek':'');
    await tx.$executeRaw`
      INSERT INTO premiki_zaloge(idempotencijski_kljuc,tip,serija_id,kosov,od_mesta_id,do_mesta_id,postavka_polnitve_id)
      VALUES (${key},${kind},${lot.id},${pieces},${from},${to},${kind==='POLNITEV'?line.id:null})`;
    remaining -= pieces;
    if (!remaining) return;
  }
  throw new PickError(`Spirala ${line.label} · ${line.product}. Manjka ${remaining} kosov z veljavnim rokom. Preveri serije ali zmanjšaj količino.`);
}

async function machineSlots(tx: Tx, machine: number) {
  const rows = await tx.$queryRaw<{
    id: number; label: string; product: string; name: string; capacity: number; qty: string; active: number
  }[]>`
    SELECT s.id,s.oznaka AS label,i.id AS product,i.naziv AS name,c.kapaciteta AS capacity,
           i.aktiven AS active, CAST(COALESCE(SUM(b.kosov),0) AS CHAR) AS qty
    FROM spirale s JOIN pick_spirale c ON c.spirala_id=s.id
    JOIN mesta_zaloge m ON m.spirala_id=s.id JOIN izdelki i ON i.id=s.izdelek_id
    LEFT JOIN stanje_zaklep b ON b.mesto_id=m.id
    WHERE s.avtomat_id=${machine}
    GROUP BY s.id,s.oznaka,i.id,i.naziv,c.kapaciteta,i.aktiven ORDER BY s.oznaka`;
  return rows.map(row => ({ ...row, id: Number(row.id), capacity: Number(row.capacity),
    qty: Number(row.qty), active: Boolean(row.active) }));
}

async function draftPlan(tx: Tx, doc: Document, lines: Line[], slots: Awaited<ReturnType<typeof machineSlots>>,
  depot: number, lock = false) {
  const products = [...new Set(lines.map(line => line.product))];
  const today = warehouseDay();
  const day = doc.day > today ? doc.day : today;
  return planPick(lines, slots, await lots(tx, depot, products, lock), day);
}

async function unassigned(tx: Tx, doc: number) {
  const rows = await tx.$queryRaw<{code:string; qty:number; product:string|null; name:string|null}[]>`
    SELECT s.koda AS code,s.kosov AS qty,i.id AS product,i.naziv AS name
    FROM pick_skeni s LEFT JOIN crtne_kode c ON c.koda=s.koda
    LEFT JOIN pick_ean e ON e.koda=s.koda
    LEFT JOIN izdelki i ON i.id=IF(LEFT(s.koda,1)='P',s.koda,COALESCE(c.izdelek_id,e.izdelek_id))
    WHERE s.polnitev_id=${doc} AND s.kosov>0 ORDER BY s.koda`;
  return rows.map(row=>({...row,qty:Number(row.qty)}));
}

async function recordScan(tx: Tx, machine: number, doc: number, previous: Line[], input: FormDataEntryValue | null) {
  const parsed = decodeInventoryCode(input);
  if (!parsed) throw new PickError('Skeniraj EAN ali QR s P-šifro.');
  const code = parsed.code;
  const [item] = parsed.kind === 'barcode'
    ? await tx.$queryRaw<{id:string}[]>`
        SELECT izdelek_id AS id FROM crtne_kode WHERE koda=${code}
        UNION ALL SELECT izdelek_id FROM pick_ean WHERE koda=${code} LIMIT 1`
    : await tx.$queryRaw<{id:string}[]>`SELECT id FROM izdelki WHERE id=${code} AND aktiven=1`;
  if (!item && parsed.kind === 'product') throw new PickError('P-šifra ni v aktivnem katalogu.');
  const product = item?.id;
  const slots = await machineSlots(tx, machine);
  const space = slots.some(s=>s.product===product && s.active &&
    (previous.find(line=>line.slot===s.id)?.planned ?? 0)<s.capacity);
  if (product && space) {
    const changes = scanChanges(product, 1, slots, previous.filter(line => line.planned > 0));
    for (const change of changes) await saveLine(tx, doc, change.slot, product, change.planned, previous);
  } else {
    await tx.$executeRaw`INSERT INTO pick_skeni(polnitev_id,koda,kosov) VALUES (${doc},${code},1)
      ON DUPLICATE KEY UPDATE kosov=kosov+1`;
  }
  const lines = (await lineQuery(tx, doc)).filter(line => line.planned > 0);
  const pending = await unassigned(tx, doc);
  const count = lines.reduce((sum, line) => sum + (line.product === product ? line.planned : 0), 0)
    + pending.reduce((sum,p)=>sum+((product ? p.product===product : p.code===code) ? p.qty : 0),0);
  return { machine, doc, product:product ?? code, count, stamp: scanStamp(doc, lines, pending) };
}

async function saveLine(tx: Tx, doc: number, slot: number, product: string, planned: number, previous: Line[]) {
  const existing = previous.find(line => line.slot === slot);
  if (existing) {
    await tx.$executeRaw`
      UPDATE postavke_polnitve SET planirano=${planned}, izdelek_id=${product} WHERE id=${existing.id}`;
    return;
  }
  await tx.$executeRaw`INSERT INTO postavke_polnitve(polnitev_id,spirala_id,izdelek_id,planirano) VALUES (${doc},${slot},${product},${planned})`;
  const id = await insertId(tx);
  await tx.$executeRaw`INSERT INTO mesta_zaloge(oznaka) VALUES (${'PICK-'+id})`;
  const place = await insertId(tx);
  await tx.$executeRaw`INSERT INTO pick_postavke(postavka_id,mesto_id) VALUES (${id},${place})`;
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

async function locationMachines(tx: Tx) {
  const rows = await tx.$queryRaw<{id:number; code:string; name:string; address:string; openCount:bigint}[]>`
    SELECT a.id, a.oznaka AS code, l.naziv AS name,
      CONCAT_WS(', ', NULLIF(TRIM(l.ulica), ''),
        NULLIF(CONCAT_WS(' ', NULLIF(TRIM(l.posta), ''), NULLIF(TRIM(l.kraj), '')), '')) AS address,
      COALESCE(open_docs.openCount, 0) AS openCount
    FROM avtomati a JOIN lokacije l ON l.id=a.lokacija_id
    LEFT JOIN (
      SELECT h.avtomat_id, COUNT(*) AS openCount
      FROM polnitve h JOIN pick_dokumenti p ON p.polnitev_id=h.id
      WHERE p.status <> 'ZAKLJUCENO' GROUP BY h.avtomat_id
    ) open_docs ON open_docs.avtomat_id=a.id
    ORDER BY a.id`;
  return rows.map(row => ({ ...row, id: Number(row.id), openCount: Number(row.openCount) }));
}

export async function pickView(machine: number | undefined, selected: number | undefined) {
  return connection().$transaction(async tx => {
    const machines = await locationMachines(tx);
    const active = machines.find(row => row.id === machine) ?? machines[0];
    if (!active) return { machines, active, docs: [], doc: undefined, lines: [], slots: [], history: [], plan: null, alternatives: [], staged: [], scanStamp: null, pending:[], catalog:[] };
    const docs = await documentQuery(tx,active.id);
    const doc = docs.find(row => row.id === selected);
    const slots = await machineSlots(tx, active.id);
    const lines = doc ? (await lineQuery(tx, doc.id)).filter(line => line.planned > 0) : [];
    const plan = doc?.status === 'OSNUTEK' ? await draftPlan(tx, doc, lines, slots, await warehouse(tx)) : null;
    const stagedRows = doc && !plan && doc.status !== 'ZAKLJUCENO' && lines.length
      ? await tx.$queryRaw<(PickLot & { stage: number })[]>`
          SELECT b.mesto_id AS stage, s.id, s.izdelek_id AS product, b.kosov AS qty,
            DATE_FORMAT(s.rok_trajanja,'%Y-%m-%d') AS expiry, s.natancnost_roka AS \`precision\`
          FROM stanje_zaklep b JOIN serije_zaloge s ON s.id=b.serija_id
          WHERE b.mesto_id IN (${Prisma.join(lines.map(line => line.stage))}) AND b.kosov > 0
          ORDER BY IF(s.natancnost_roka='MESEC',LAST_DAY(s.rok_trajanja),s.rok_trajanja),s.id`
      : [];
    const staged = stagedRows.map(row => ({
      ...row, stage: Number(row.stage), id: Number(row.id), qty: Number(row.qty)
    }));
    const alternatives = doc?.status === 'POLNJENJE'
      ? usableLots(await lots(tx, await warehouse(tx), [...new Set(lines.map(l=>l.product))]), warehouseDay())
      : [];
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
    const pending = doc && plan ? await unassigned(tx,doc.id) : [];
    const catalog = pending.some(p=>!p.product) ? await tx.izdelek.findMany({
      where:{aktiven:true},select:{id:true,naziv:true},orderBy:{naziv:'asc'}
    }) : [];
    return { machines, active, docs, doc, lines, slots, history, plan, staged, alternatives, pending, catalog,
      scanStamp: doc && plan ? scanStamp(doc.id, lines, pending) : null };
  });
}

export async function pickOverview(selected?: number) {
  type OverviewDocument = Pick<Document, 'id' | 'name' | 'day' | 'status'>;
  return connection().$transaction(async tx => {
    const machines = (await locationMachines(tx)).map(row => ({ ...row, docs: [] as OverviewDocument[] }));
    const byId = new Map(machines.map(machine => [machine.id, machine]));
    const documentRows = await tx.$queryRaw<(OverviewDocument & { machine: number })[]>`
      SELECT h.id, h.avtomat_id AS machine, p.naziv AS name,
        DATE_FORMAT(h.datum,'%Y-%m-%d') AS day, p.status
      FROM polnitve h JOIN pick_dokumenti p ON p.polnitev_id=h.id
      ORDER BY h.id DESC`;

    let doc: (OverviewDocument & { machine: number }) | undefined;
    for (const row of documentRows) {
      const machine = byId.get(Number(row.machine));
      if (!machine) continue;
      const summary = { id: Number(row.id), name: row.name, day: row.day, status: row.status };
      machine.docs.push(summary);
      if (summary.id === selected) doc = { ...summary, machine: machine.id };
    }
    if (!doc) return { machines, detail: null };

    const lines = (await lineQuery(tx, doc.id)).filter(line => line.planned > 0);
    const pending = doc.status === 'OSNUTEK' ? await unassigned(tx, doc.id) : [];
    return { machines, detail: { doc, lines, pending } };
  });
}

export async function mutatePick(action: string, form: FormData) {
  return connection().$transaction(tx => applyPick(tx, action, form),
    { maxWait: 5000, timeout: 15000, isolationLevel: 'ReadCommitted' });
}

export async function applyPick(tx: Tx, action:string, form:FormData) {
    const machine = numeric(form.get('machine'));
    // All picklist mutations serialize before reading stock or document state.
    const locks = await tx.$queryRaw<{id:number}[]>`SELECT id FROM pick_zaklep WHERE id=1 FOR UPDATE`;
    if (!locks.length) throw new PickError('V bazi manjka zaklep picklist.');
    if (action === 'create') {
      const name = text(form,'name') || 'Picklista ' + machine, day = text(form,'day'), key = text(form,'key');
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
      if (form.has('code')) throw new PickError('Osveži stran in najprej odpri novo picklisto.');
      if (!await tx.avtomat.findUnique({where:{id:machine},select:{id:true}})) throw new PickError('Neznan avtomat.');
      await tx.$executeRaw`INSERT INTO polnitve(avtomat_id,datum) VALUES (${machine},${day})`;
      const doc = await insertId(tx);
      await tx.$executeRaw`INSERT INTO pick_dokumenti(polnitev_id,kljuc,naziv) VALUES (${doc},${key},${name})`;
      return { machine, doc };
    }

    const doc = numeric(form.get('doc'));
    const pages = await documentQuery(tx,machine);
    const document = requireValue(pages.find(x=>x.id===doc),'Picklista za ta avtomat ne obstaja.');
    const previous = await lineQuery(tx,doc);
    const lines = previous.filter(line => line.planned > 0);
    const result = { machine,doc };
    if (action === 'scan' || action === 'resolve' || action === 'remove') {
      if (document.status !== 'OSNUTEK') throw new PickError('Picklista je zaklenjena.');
      const pending = await unassigned(tx,doc);
      if (text(form,'stamp') !== scanStamp(doc, lines, pending)) {
        throw new PickError('Picklista se je spremenila. Osveži in preveri količine pred ponovnim skenom.');
      }
      if (action==='scan') return recordScan(tx, machine, doc, previous, form.get('code'));
      const code = text(form,'pending');
      const row = requireValue(pending.find(p=>p.code===code),'Skena ni več v osnutku.');
      if (action==='remove') {
        await tx.$executeRaw`UPDATE pick_skeni SET kosov=kosov-1 WHERE polnitev_id=${doc} AND koda=${code} AND kosov>0`;
      } else if (!row.product) {
        const id = text(form,'product');
        if (!await tx.izdelek.findFirst({where:{id,aktiven:true},select:{id:true}})) throw new PickError('Izberi aktiven izdelek.');
        await tx.$executeRaw`INSERT INTO pick_ean(koda,izdelek_id) VALUES (${code},${id})`;
      } else {
        const changes = scanChanges(row.product,row.qty,await machineSlots(tx,machine),lines);
        for (const change of changes) await saveLine(tx,doc,change.slot,row.product,change.planned,previous);
        await tx.$executeRaw`UPDATE pick_skeni SET kosov=0 WHERE polnitev_id=${doc} AND koda=${code}`;
      }
      return result;
    }
    if (action === 'adjust') {
      if (document.status !== 'OSNUTEK') throw new PickError('Picklista je zaklenjena.');
      const id = numeric(form.get('line'));
      const line = requireValue(lines.find(row => row.id === id), 'Postavka ne obstaja.');
      const planned = numeric(form.get('planned'), 0);
      if (planned > line.capacity) throw new PickError('Načrt presega kapaciteto spirale.');
      if (line.planned !== numeric(form.get('expected'))) throw new PickError('Količina se je spremenila. Osveži picklisto.');
      await tx.$executeRaw`UPDATE postavke_polnitve SET planirano=${planned} WHERE id=${id}`;
      return result;
    }
    const depot = await warehouse(tx);
    if (action === 'prepare') {
      if (document.status !== 'OSNUTEK') return result;
      if ((await unassigned(tx,doc)).length) throw new PickError('Pred pripravo razporedi vse skene v spirale.');
      const slots = await machineSlots(tx, machine);
      const plan = await draftPlan(tx, document, lines, slots, depot, true);
      if (text(form, 'stamp') !== plan.stamp) {
        throw new PickError('Zaloga ali načrt se je spremenil. Osveži picklisto in preveri serije.');
      }
      if (!lines.length) throw new PickError('Najprej skeniraj izdelek.');
      for (const [index, allocation] of plan.allocations.entries()) {
        const line = lines[index];
        if (allocation.invalid) throw new PickError(`Preveri nastavitve spirale ${line.label}.`);
        if (allocation.missing) throw new PickError(`Za ${line.product} manjka ${allocation.missing} kosov z veljavnim rokom.`);
        await transfer(tx, 'PRIPRAVA', line, depot, line.stage, line.planned, allocation.batches);
      }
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
      const id = numeric(form.get('line')), counted = numeric(form.get('counted'),0);
      const selected = new Map<number,number>();
      for (const [key,value] of form) {
        if (!key.startsWith('lot:')) continue;
        const lot = numeric(key.slice(4));
        if (selected.has(lot)) throw new PickError('Serija je podvojena.');
        selected.set(lot,numeric(value,0));
      }
      const explicit = form.has('batches') || selected.size>0;
      const added = explicit ? [...selected.values()].reduce((sum,n)=>sum+n,0) : numeric(form.get('added'),0);
      if (form.has('added') && added!==numeric(form.get('added'),0)) throw new PickError('Preveri vsoto serij.');
      const line = requireValue(lines.find(l=>l.id===id),'Postavka ne pripada tej picklisti.');
      if (line.loaded!==null) {
        if (explicit) {
          const saved = await tx.$queryRaw<{lot:number;qty:number}[]>`
            SELECT serija_id AS lot,kosov AS qty FROM premiki_zaloge WHERE postavka_polnitve_id=${id} AND tip='POLNITEV'`;
          if (saved.some(r=>selected.get(Number(r.lot))!==Number(r.qty))) throw new PickError('Potrjene so že druge serije.');
        }
        if (line.loaded!==added || line.counted!==counted) throw new PickError('Postavka je že potrjena z drugimi količinami.');
        return result;
      }
      if (document.status!=='POLNJENJE') throw new PickError('Najprej odpri picklisto za polnjenje.');
      if (counted+added>line.capacity || added>line.planned) throw new PickError('Količina presega načrt ali kapaciteto.');
      if (counted!==await balance(tx,line.place,line.product)) throw new PickError('Prešteti ostanek se razlikuje od evidence. Pred polnjenjem je potrebna uskladitev.');
      const staged = await lots(tx, line.stage, [line.product], true);
      if (staged.reduce((sum,l)=>sum+l.qty,0)!==line.planned) throw new PickError('Preveri stanje pripravljenih serij.');
      const today = warehouseDay();
      let actual: PickLot[] = usableLots(staged,today);
      const extra: PickLot[] = [];
      if (explicit) {
        const stock = await lots(tx,depot,[line.product],true);
        const valid = usableLots([...staged,...stock],today);
        actual = [];
        for (const [lotId,qty] of selected) {
          if (!qty) continue;
          const lot = requireValue(valid.find(l=>l.id===lotId),'Serija ni več na voljo ali nima veljavnega roka.');
          const missing = qty - (staged.find(l=>l.id===lotId)?.qty ?? 0);
          if (missing > (stock.find(l=>l.id===lotId)?.qty ?? 0)) throw new PickError('Na izbrani seriji ni dovolj kosov.');
          if (missing>0) extra.push({...lot,qty:missing});
          actual.push({...lot,qty});
        }
      }
      const swapped = extra.reduce((sum,l)=>sum+l.qty,0);
      await transfer(tx,'PRIPRAVA',line,depot,line.stage,swapped,extra,true);
      await transfer(tx,'POLNITEV',line,line.stage,line.place,added,actual);
      await tx.$executeRaw`UPDATE postavke_polnitve SET nalozeno=${added} WHERE id=${id}`;
      // VRACILO requires nalozeno to be set. Only exchange the substituted quantity here.
      if (swapped) {
        const unused = staged.map(l=>({...l,qty:l.qty-(selected.get(l.id) ?? 0)})).filter(l=>l.qty>0);
        await transfer(tx,'VRACILO',line,line.stage,depot,swapped,unused,true);
      }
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
        await transfer(tx, 'VRACILO', line, line.stage, depot, qty, await lots(tx, line.stage, [line.product], true));
        await tx.$executeRaw`UPDATE pick_postavke SET vrnjeno=${qty} WHERE postavka_id=${line.id}`;
      }
      await updateStatus(tx,doc,'ZAKLJUCENO');
      return result;
    }
    throw new PickError('Neznano dejanje.');
}
