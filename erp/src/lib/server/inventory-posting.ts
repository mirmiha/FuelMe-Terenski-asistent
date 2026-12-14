import { createHash } from 'node:crypto';
import { Prisma } from '../../../generated/prisma/client';
import { inventoryMax } from '$lib/inventory-code';
import { counts, inventoryDb, InventoryError, type Counts } from './inventory';

type Tx = Prisma.TransactionClient;
type Numeric = number|bigint;
type RawLot = { id:Numeric; sku:string; expiry:string|null; precision:string|null; receipt:Numeric|null };
type Lot = Omit<RawLot,'id'|'receipt'>&{id:number; receipt:number|null; balance:number|null};
export type PostingLine = {productId:string;productName:string;expiry:string;before:number|null;counted:number;delta:number};
export type Posting = {
  state:'ready'|'locked'|'unavailable'|'none';
  lines:PostingLine[];
  stamp:string;
  message?:string;
};
type PlannedLine = { view:PostingLine; lots:Lot[] };
type Plan = { warehouse:number; view:Posting; lines:PlannedLine[] };

export const postingUnavailable = (message:string):Posting => ({state:'unavailable',lines:[],stamp:'',message});
const key=(sku:string,date:string)=>sku+'|'+date;

async function buildPosting(tx:Tx,id:number,entries:Counts[],lock:boolean):Promise<Plan> {
  const block=(message:string):Plan=>({warehouse:0,view:postingUnavailable(message),lines:[]});
  if (!entries.length) return {
    warehouse:0,lines:[],view:{state:'none',lines:[],stamp:'',message:'Pred knjiženjem dodaj vsaj en vnos.'}
  };
  const totals=new Map<string,{productId:string;productName:string;expiry:string;counted:number}>();
  for (const e of entries) {
    const k=key(e.productId,e.expiry), old=totals.get(k), counted=(old?.counted??0)+e.pieces;
    if (!Number.isSafeInteger(counted)||counted<1||counted>inventoryMax) {
      return block(`Skupna količina za ${e.productId} in isti rok je zunaj dovoljenega obsega.`);
    }
    totals.set(k,{productId:e.productId,productName:e.productName,expiry:e.expiry,counted});
  }
  const [place]=await tx.$queryRaw<{id:Numeric}[]>`SELECT id FROM mesta_zaloge WHERE oznaka='SKLADISCE' AND spirala_id IS NULL`;
  if (!place) return block('Skladišče ni nastavljeno. Popis ostane odprt.');
  const warehouse=Number(place.id);
  const skus=[...new Set(entries.map(e=>e.productId))].sort();
  const exclusive=lock?Prisma.sql`FOR UPDATE`:Prisma.empty;
  // At commit, lock the product-index ranges (including gaps, under Repeatable Read),
  // then corresponding warehouse balances. The existing journal trigger writes these
  // same balance rows, so concurrent pickups/receipts cannot slip between compare and write.
  const lots=await tx.$queryRaw<RawLot[]>`
    SELECT id,izdelek_id AS sku,DATE_FORMAT(rok_trajanja,'%Y-%m-%d') AS expiry,
           natancnost_roka AS \`precision\`,postavka_prevzema_id AS receipt
    FROM serije_zaloge FORCE INDEX (ix_serije_zaloge_1)
    WHERE izdelek_id IN (${Prisma.join(skus)}) ORDER BY izdelek_id,rok_trajanja,id ${exclusive}
  `;
  const ids=lots.map(x=>Number(x.id)).sort((a,b)=>a-b);
  const quantities=ids.length?await tx.$queryRaw<{id:Numeric;pieces:Numeric}[]>`
    SELECT serija_id AS id,kosov AS pieces FROM stanje_zaklep
    WHERE mesto_id=${warehouse} AND serija_id IN (${Prisma.join(ids)}) ORDER BY serija_id ${exclusive}
  `:[];
  const balances=new Map(quantities.map(q=>[Number(q.id),Number(q.pieces)]));
  const bySku=new Map<string,Lot[]>();
  for (const raw of lots) {
    const id=Number(raw.id), lot:Lot={...raw,id,receipt:raw.receipt===null?null:Number(raw.receipt),balance:balances.get(id)??null};
    const list=bySku.get(lot.sku)??[];list.push(lot);bySku.set(lot.sku,list);
  }
  const planned:PlannedLine[]=[];
  for (const e of [...totals.values()].sort((a,b)=>a.productId.localeCompare(b.productId)||a.expiry.localeCompare(b.expiry))) {
    const all=bySku.get(e.productId)??[];
    // Positive warehouse stock whose date might overlap the count must not be added
    // a second time under a precise date; reconcile unknown/month-only stock explicitly.
    if (all.some(l=>(l.balance??0)>0 && (l.expiry===null ||
      (l.precision!=='DAN' && l.expiry.slice(0,7)===e.expiry.slice(0,7))))) {
      return block(`Za ${e.productId} je v skladišču zaloga brez natančnega roka, ki se lahko prekriva s popisom. Najprej razjasni rok te zaloge; popis ostane odprt.`);
    }
    const exact=all.filter(l=>l.expiry===e.expiry&&l.precision==='DAN');
    const before=exact.some(l=>l.balance!==null)?exact.reduce((s,l)=>s+(l.balance??0),0):null;
    if (before!==null&&(!Number.isSafeInteger(before)||before<0)) return block('Knjižene količine ni mogoče varno preveriti.');
    planned.push({view:{...e,before,delta:e.counted-(before??0)},lots:exact});
  }
  const stamp=createHash('sha256').update(JSON.stringify([
    id,warehouse,entries.map(e=>[e.id,e.productId,e.expiry,e.pieces]),
    planned.map(p=>[p.view.productId,p.view.expiry,p.lots.map(l=>[l.id,l.balance,l.receipt])])
  ])).digest('hex');
  return {warehouse,lines:planned,view:{state:'ready',stamp,lines:planned.map(p=>p.view)}};
}

export async function inspectWarehousePosting(tx:Tx,id:number,entries:Counts[]):Promise<Posting> {
  try { return (await buildPosting(tx,id,entries,false)).view; }
  catch {
    return postingUnavailable('Knjižene zaloge trenutno ni mogoče preveriti. Popis ostane odprt.');
  }
}

async function movement(tx:Tx,id:number,line:PostingLine,lot:number,pieces:number,warehouse:number,positive:boolean) {
  const identity=`inventura:${id}:${line.productId}:${line.expiry}:${lot}`;
  const note=`Inventura #${id}: ${line.productId}, rok ${line.expiry}. Popisano ${line.counted}; prej ${line.before??'ni evidentirano'}.`;
  await tx.$executeRaw`
    INSERT INTO premiki_zaloge (idempotencijski_kljuc,tip,serija_id,kosov,od_mesta_id,do_mesta_id,opomba)
    VALUES (${identity},'POPRAVEK',${lot},${pieces},${positive?null:warehouse},${positive?warehouse:null},${note})
  `;
}

export async function finishInventory(id:number,stamp:string|null) {
  try { return await inventoryDb().$transaction(async tx => {
    const [header]=await tx.$queryRaw<{machine:Numeric|null;closed:Date|null;booked:Date|null}[]>`
      SELECT avtomat_id AS machine,zakljuceno_ob AS closed,knjizeno_ob AS booked
      FROM fuelme_popisi_serij WHERE id=${id} FOR UPDATE
    `;
    if (!header) throw new InventoryError(404,'Inventura ne obstaja.');
    if (header.closed) {
      if (header.booked) return; // A lost response/repeated confirmation must never book twice.
      throw new InventoryError(409,'Inventura je že zaključena.');
    }
    const entries=await counts(tx,id);
    if (!entries.length) throw new InventoryError(400,'Pred zaključkom dodaj vsaj en izdelek.');
    if (header.machine!==null) {
      await tx.$executeRaw`UPDATE fuelme_popisi_serij SET zakljuceno_ob=CURRENT_TIMESTAMP(3) WHERE id=${id}`;
      return;
    }
    if (!stamp||!/^[a-f0-9]{64}$/.test(stamp)) {
      throw new InventoryError(409,'Pred potrditvijo odpri pregled sprememb zaloge.');
    }
    const plan=await buildPosting(tx,id,entries,true);
    if (plan.view.state!=='ready') throw new InventoryError(409,plan.view.message??'Popisa ni mogoče knjižiti.');
    if (stamp!==plan.view.stamp) {
      throw new InventoryError(409,'Popis ali knjižena zaloga se je vmes spremenila. Ponovno preglej razlike.');
    }
    for (const {view,lots} of plan.lines) {
      if (view.delta>0) {
        // A positive correction must not be attributed to an earlier supplier receipt.
        const adjustment=lots.find(l=>l.balance!==null&&l.receipt===null);
        let lot=adjustment?.id;
        if (lot===undefined) {
          await tx.$executeRaw`
            INSERT INTO serije_zaloge (izdelek_id,rok_trajanja,natancnost_roka,rok_izvorno)
            VALUES (${view.productId},${view.expiry},'DAN',${view.expiry})
          `;
          const [created]=await tx.$queryRaw<{id:Numeric}[]>`SELECT LAST_INSERT_ID() AS id`;
          lot=Number(created.id);
        }
        await movement(tx,id,view,lot,view.delta,plan.warehouse,true);
      } else if (view.delta<0) {
        let needed=-view.delta;
        // Only this SKU/date and warehouse; stable lot order for traceability.
        for (const lot of [...lots].sort((a,b)=>a.id-b.id)) {
          if (!needed) break;
          const amount=Math.min(needed,lot.balance??0);
          if (!amount) continue;
          await movement(tx,id,view,lot.id,amount,plan.warehouse,false);
          needed-=amount;
        }
        if (needed) throw new InventoryError(409,'Razpoložljiva zaloga se je spremenila. Ponovno preglej razlike.');
      }
    }
    await tx.$executeRaw`
      UPDATE fuelme_popisi_serij
      SET zakljuceno_ob=CURRENT_TIMESTAMP(3),knjizeno_ob=CURRENT_TIMESTAMP(3)
      WHERE id=${id}
    `;
  }, {isolationLevel:'RepeatableRead',timeout:20000,maxWait:5000}); }
  catch (error) {
    // Prisma/raw MariaDB lock conflicts roll the whole transaction back.
    // Ask for a fresh preview rather than guessing which movements occurred.
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code==='P2034' || (error.code==='P2010' && ['1205','1213','1062'].includes(String(error.meta?.code))))) {
      throw new InventoryError(409,'Zaloga ali evidenca se je vmes spremenila. Ponovno preglej razlike.');
    }
    throw error;
  }
}
