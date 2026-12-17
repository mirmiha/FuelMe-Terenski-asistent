import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { newSession, tryPassword, validSession } from '$lib/server/auth';
import { decodeInventoryCode, inventoryExpiry, inventoryMax, productId } from '$lib/inventory-code';
import { counts, inventoryDb, InventoryError, recordCount } from '$lib/server/inventory';
import { finishInventory, inspectWarehousePosting } from '$lib/server/inventory-posting';
import type { RequestHandler } from './$types';

const failure = (status:number, message:string) => json({message}, {status});
const unavailable = () => failure(404, 'Storitev ni na voljo.');
const enabled = () => env.FUELME_MOBILE_TEST === '1';
const authorized = (request:Request) => {
  const match = /^Bearer (\S+)$/.exec(request.headers.get('authorization') ?? '');
  return !!match && validSession(match[1]);
};
const report = (error:unknown) => {
  if (error instanceof InventoryError) return failure(error.status,error.message);
  console.error('[FuelMe ERP] Mobilna operacija ni uspela.');
  return failure(503,'Storitev trenutno ni dosegljiva.');
};
const body = async (request:Request) => {
  try { const value = await request.json(); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; }
  catch { return null; }
};

export const GET:RequestHandler = async ({params,request,url}) => {
  if (!enabled()) return unavailable();
  if (!authorized(request)) return failure(401,'Prijava je potrebna.');
  try {
    if (params.endpoint === 'products') {
      const ean = url.searchParams.get('ean');
      const parsed = decodeInventoryCode(ean);
      if (!parsed || parsed.kind !== 'barcode' || ean !== parsed.code) return failure(400,'Vnesi veljavno črtno kodo.');
      const db = inventoryDb();
      const [products,match] = await Promise.all([
        db.izdelek.findMany({where:{aktiven:true},select:{id:true,naziv:true},orderBy:{naziv:'asc'}}),
        db.crtnaKoda.findUnique({where:{koda:ean},select:{izdelek_rel:{select:{id:true,aktiven:true}}}})
      ]);
      return json({products:products.map(p=>({id:p.id,name:p.naziv})),suggestedId:match?.izdelek_rel.aktiven ? match.izdelek_rel.id : null});
    }
    if (params.endpoint === 'stock') {
      const lines = await inventoryDb().$queryRaw<{productId:string;productName:string;expiry:string|null;pieces:bigint|number}[]>`
        SELECT i.id AS productId,i.naziv AS productName,DATE_FORMAT(s.rok_trajanja,'%Y-%m-%d') AS expiry,SUM(b.kosov) AS pieces
        FROM stanje_zaloge b JOIN serije_zaloge s ON s.id=b.serija_id
        JOIN izdelki i ON i.id=s.izdelek_id JOIN mesta_zaloge m ON m.id=b.mesto_id
        WHERE m.oznaka='SKLADISCE' AND m.spirala_id IS NULL
        GROUP BY i.id,i.naziv,s.rok_trajanja ORDER BY i.id,s.rok_trajanja
      `;
      return json({lines:lines.map(line=>({...line,pieces:Number(line.pieces)}))});
    }
    return unavailable();
  } catch (error) { return report(error); }
};

export const POST:RequestHandler = async ({params,request}) => {
  if (!enabled()) return unavailable();
  if (params.endpoint !== 'login' && !authorized(request)) return failure(401,'Prijava je potrebna.');
  const data = await body(request);
  if (!data) return failure(400,'Neveljavni podatki.');
  try {
    if (params.endpoint === 'login') {
      if (typeof data.password !== 'string') return failure(400,'Vnesi geslo.');
      const result = await tryPassword(data.password);
      if (result === 'limited') return failure(429,'Preveč poskusov prijave. Poskusi pozneje.');
      if (result === 'unconfigured') return failure(503,'Prijava še ni nastavljena.');
      if (result !== 'ok') return failure(401,'Napačno geslo.');
      return json({token:newSession()});
    }
    if (params.endpoint === 'preview') {
      const parsed = decodeInventoryCode(data.ean);
      if (typeof data.product !== 'string' || !productId.test(data.product) || !parsed || parsed.kind !== 'barcode' || data.ean !== parsed.code ||
          !inventoryExpiry(data.expiry) || !Number.isSafeInteger(data.pieces) || data.pieces < 1 || data.pieces > inventoryMax ||
          typeof data.token !== 'string' || !/^[a-f0-9]{32}$/.test(data.token)) return failure(400,'Preveri izdelek, črtno kodo, rok in količino.');
      const result = await inventoryDb().$transaction(async tx => {
        // The warehouse's unique open session serializes concurrent mobile submissions.
        await tx.$executeRaw`INSERT INTO fuelme_popisi_serij (avtomat_id) VALUES (NULL) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)`;
        const [created] = await tx.$queryRaw<{id:bigint|number}[]>`SELECT LAST_INSERT_ID() AS id`;
        const id=Number(created.id);
        await tx.$queryRaw`SELECT id FROM fuelme_popisi_serij WHERE id=${id} FOR UPDATE`;
        const prior=await tx.$queryRaw<{id:bigint|number}[]>`SELECT inventura_id AS id FROM fuelme_vnosi_popisa_serij WHERE kljuc_vnosa=${data.token} AND inventura_id<>${id} LIMIT 1`;
        if (prior.length) throw new InventoryError(409,'Ta vnos je že zaključen. Za nov vnos znova skeniraj.');
        await recordCount(tx,id,{token:data.token,product:data.product,ean:data.ean,expiry:data.expiry,pieces:data.pieces});
        const posting=await inspectWarehousePosting(tx,id,await counts(tx,id));
        if (posting.state !== 'ready') throw new InventoryError(409,posting.message ?? 'Popisa ni mogoče pripraviti.');
        return {id,stamp:posting.stamp,lines:posting.lines};
      },{isolationLevel:'ReadCommitted',timeout:20000,maxWait:5000});
      return json(result);
    }
    if (params.endpoint === 'confirm') {
      if (!Number.isSafeInteger(data.id) || data.id<1 || data.id>4294967295 || typeof data.stamp !== 'string' || !/^[a-f0-9]{64}$/.test(data.stamp)) return failure(400,'Potrditev ni veljavna.');
      await finishInventory(data.id,data.stamp);
      return json({ok:true});
    }
    return unavailable();
  } catch (error) { return report(error); }
};
