import type { Prisma } from '../../../generated/prisma/client';
import { createTestDatabase } from './database';
import { inventoryMax } from '$lib/inventory-code';

type DB = ReturnType<typeof createTestDatabase>;
let db: DB | undefined;
export const inventoryDb = () => db ??= createTestDatabase();
export type Counts = { id:number; productId:string; productName:string; pieces:number; ean:string|null; expiry:string };
export type Session = { id: number; place: string; opened: string; closed: string | null; machine: boolean; booked: boolean };
export class InventoryError extends Error {
  constructor(public status: 400|404|409, message: string) { super(message); }
}

export const sessions = async (tx: Prisma.TransactionClient, id: number|null = null) =>
  (await (id === null ? tx.$queryRaw<(Omit<Session,'id'|'machine'|'booked'>&{id:bigint|number;machine:bigint|number|boolean;booked:bigint|number|boolean})[]>`
    SELECT n.id,COALESCE(a.oznaka,'Skladišče') AS place,DATE_FORMAT(n.odprto_ob,'%d.%m.%Y') AS opened,
           DATE_FORMAT(n.zakljuceno_ob,'%d.%m.%Y') AS closed,
           n.avtomat_id IS NOT NULL AS machine,n.knjizeno_ob IS NOT NULL AS booked
    FROM fuelme_popisi_serij n LEFT JOIN avtomati a ON a.id=n.avtomat_id
    ORDER BY n.zakljuceno_ob IS NOT NULL, n.id DESC LIMIT 40
  ` : tx.$queryRaw<(Omit<Session,'id'|'machine'|'booked'>&{id:bigint|number;machine:bigint|number|boolean;booked:bigint|number|boolean})[]>`
    SELECT n.id,COALESCE(a.oznaka,'Skladišče') AS place,DATE_FORMAT(n.odprto_ob,'%d.%m.%Y') AS opened,
           DATE_FORMAT(n.zakljuceno_ob,'%d.%m.%Y') AS closed,
           n.avtomat_id IS NOT NULL AS machine,n.knjizeno_ob IS NOT NULL AS booked
    FROM fuelme_popisi_serij n LEFT JOIN avtomati a ON a.id=n.avtomat_id WHERE n.id=${id}
  `)).map(row=>({...row,id:Number(row.id),machine:Boolean(row.machine),booked:Boolean(row.booked)}));

type RawCount = Omit<Counts,'id'|'pieces'>&{id:bigint|number;pieces:bigint|number};
export const counts = async (tx: Prisma.TransactionClient, id: number) => (await tx.$queryRaw<RawCount[]>`
  SELECT p.id,p.izdelek_id AS productId,i.naziv AS productName,p.kosov AS pieces,p.ean,
         DATE_FORMAT(p.rok_trajanja,'%Y-%m-%d') AS expiry
  FROM fuelme_vnosi_popisa_serij p JOIN izdelki i ON i.id=p.izdelek_id
  WHERE p.inventura_id=${id} AND p.odstranjen_ob IS NULL ORDER BY p.id DESC
`).map(row=>({...row,id:Number(row.id),pieces:Number(row.pieces)}));

export function startInventory(machine: number | null) {
  return inventoryDb().$transaction(async tx => {
    if (machine !== null && !await tx.avtomat.findUnique({where:{id:machine},select:{id:true}})) {
      throw new InventoryError(404,'Izbrani avtomat ni v katalogu.');
    }
    await tx.$executeRaw`
      INSERT INTO fuelme_popisi_serij (avtomat_id) VALUES (${machine})
      ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)
    `;
    const [row] = await tx.$queryRaw<{id:number}[]>`SELECT CAST(LAST_INSERT_ID() AS UNSIGNED) AS id`;
    return Number(row.id);
  });
}

export function editInventory<T>(id: number, edit: (tx: Prisma.TransactionClient) => Promise<T>) {
  return inventoryDb().$transaction(async tx => {
    const [row] = await tx.$queryRaw<{closed:Date|null}[]>`
      SELECT zakljuceno_ob AS closed FROM fuelme_popisi_serij WHERE id=${id} FOR UPDATE
    `;
    if (!row) throw new InventoryError(404,'Inventura ne obstaja.');
    if (row.closed !== null) throw new InventoryError(409,'Inventura je že zaključena.');
    return edit(tx);
  }, {isolationLevel:'ReadCommitted'});
}

export async function activeProduct(tx: Prisma.TransactionClient, id: string) {
  const product = await tx.izdelek.findFirst({where:{id,aktiven:true},select:{id:true,naziv:true}});
  if (!product) throw new InventoryError(404,'Ta šifra ne pripada aktivnemu izdelku.');
  return product;
}

export async function recordCount(tx: Prisma.TransactionClient, id: number, entry: {
  token:string; product:string; ean:string|null; expiry:string; pieces:number;
}) {
  const product = await activeProduct(tx,entry.product);
  const [existing] = await tx.$queryRaw<{product:string; ean:string|null; expiry:string; pieces:number|bigint; removed:Date|null}[]>`
    SELECT izdelek_id AS product,ean,DATE_FORMAT(rok_trajanja,'%Y-%m-%d') AS expiry,kosov AS pieces,odstranjen_ob AS removed
    FROM fuelme_vnosi_popisa_serij WHERE inventura_id=${id} AND kljuc_vnosa=${entry.token}
  `;
  if (existing) {
    if (existing.removed || existing.product!==entry.product || existing.ean!==entry.ean || existing.expiry!==entry.expiry || Number(existing.pieces)!==entry.pieces) {
      throw new InventoryError(409,'Ta obrazec je bil že shranjen. Za nov vnos znova skeniraj.');
    }
    return { productName:product.naziv,pieces:entry.pieces,repeat:true };
  }
  if (!Number.isInteger(entry.pieces) || entry.pieces<1 || entry.pieces>inventoryMax) {
    throw new InventoryError(400,'Vnesi veljavno pozitivno število kosov.');
  }
  await tx.$executeRaw`
    INSERT INTO fuelme_vnosi_popisa_serij (inventura_id,kljuc_vnosa,izdelek_id,ean,rok_trajanja,kosov)
    VALUES (${id},${entry.token},${product.id},${entry.ean},${entry.expiry},${entry.pieces})
  `;
  return { productName:product.naziv,pieces:entry.pieces,repeat:false };
}
