import { expiryDay, expiryStatus, warehouseDay } from '../expiry';
import { Prisma } from '../../../generated/prisma/client';

type StockRow = { productId: string; machineId: number | null; machine: string | null; location: string | null; pieces: string };

export async function readStock(db: Prisma.TransactionClient, productIds: string[]) {
  if (!productIds.length) return new Map<string, StockRow[]>();
  // Read the ledger, not the nonzero-only view: prior movements can net to a real zero.
  // Aggregate both movement directions in one statement so a concurrent refill cannot split the snapshot.
  const ids = Prisma.join(productIds);
  const rows = await db.$queryRaw<StockRow[]>`
    SELECT t.productId, a.id AS machineId, a.oznaka AS machine, l.naziv AS location,
           CAST(SUM(t.delta) AS CHAR) AS pieces
    FROM (
      SELECT s.izdelek_id AS productId, p.do_mesta_id AS placeId, CAST(p.kosov AS SIGNED) AS delta
      FROM serije_zaloge s JOIN premiki_zaloge p ON p.serija_id = s.id
      WHERE s.izdelek_id IN (${ids}) AND p.do_mesta_id IS NOT NULL
      UNION ALL
      SELECT s.izdelek_id, p.od_mesta_id, -CAST(p.kosov AS SIGNED)
      FROM serije_zaloge s JOIN premiki_zaloge p ON p.serija_id = s.id
      WHERE s.izdelek_id IN (${ids}) AND p.od_mesta_id IS NOT NULL
    ) t
    JOIN mesta_zaloge m ON m.id = t.placeId
    LEFT JOIN spirale sp ON sp.id = m.spirala_id
    LEFT JOIN avtomati a ON a.id = sp.avtomat_id
    LEFT JOIN lokacije l ON l.id = a.lokacija_id
    WHERE m.oznaka = 'SKLADISCE' OR m.spirala_id IS NOT NULL
    GROUP BY t.productId, a.id, a.oznaka, l.naziv
    ORDER BY t.productId, l.naziv, a.oznaka, a.id
  `;
  const result = new Map<string, StockRow[]>();
  for (const row of rows) {
    const group = result.get(row.productId) ?? [];
    group.push(row);
    result.set(row.productId, group);
  }
  return result;
}

type LotRow = { warehouse:number; productId:string; id:string; place:string; pieces:string; expiry:string | null; precision:string | null };

export async function readLots(db: Prisma.TransactionClient, productIds: string[]) {
  const today = warehouseDay();
  const result = new Map<string, (LotRow & { status: ReturnType<typeof expiryStatus> })[]>();
  if (!productIds.length) return result;
  const rows = await db.$queryRaw<LotRow[]>`
    SELECT m.oznaka='SKLADISCE' AS warehouse, lot.izdelek_id AS productId, CAST(lot.id AS CHAR) AS id,
      CASE WHEN m.oznaka='SKLADISCE' THEN 'Skladišče'
           ELSE CONCAT(a.oznaka,' · ',sp.oznaka) END AS place,
      CAST(b.kosov AS CHAR) AS pieces, DATE_FORMAT(lot.rok_trajanja,'%Y-%m-%d') AS expiry,
      lot.natancnost_roka AS \`precision\`
    FROM stanje_zaloge b JOIN serije_zaloge lot ON lot.id=b.serija_id
    JOIN mesta_zaloge m ON m.id=b.mesto_id
    LEFT JOIN spirale sp ON sp.id=m.spirala_id
    LEFT JOIN avtomati a ON a.id=sp.avtomat_id
    WHERE lot.izdelek_id IN (${Prisma.join(productIds)}) AND b.kosov>0
      AND (m.oznaka='SKLADISCE' OR m.spirala_id IS NOT NULL)
    ORDER BY lot.izdelek_id,lot.rok_trajanja IS NULL,lot.rok_trajanja,lot.id,m.oznaka
  `;
  for (const row of rows) {
    const group = result.get(row.productId) ?? [];
    group.push({ ...row, status: expiryStatus(expiryDay(row.expiry, row.precision), today) });
    result.set(row.productId,group);
  }
  return result;
}
