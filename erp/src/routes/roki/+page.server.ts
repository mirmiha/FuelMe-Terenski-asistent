import { createTestDatabase } from '$lib/server/database';
import { expiryDay, expiryWindow, warehouseDay } from '$lib/expiry';

let db: ReturnType<typeof createTestDatabase> | undefined;
type Row = { machine:string; location:string; product:string; name:string; lot:number;
  expiry:string|null; accuracy:string|null; qty:string; filled:string };

export async function load() {
  try {
    db ??= createTestDatabase();
    const rows = await db.$queryRaw<Row[]>`
      WITH fills AS (
        SELECT h.avtomat_id, h.id AS doc, s.izdelek_id, s.id AS lot, p.kosov, p.ob,
          MAX(p.id) OVER (PARTITION BY h.avtomat_id,s.izdelek_id,h.id) AS lastMove
        FROM premiki_zaloge p
        JOIN postavke_polnitve pp ON pp.id=p.postavka_polnitve_id
        JOIN polnitve h ON h.id=pp.polnitev_id
        JOIN serije_zaloge s ON s.id=p.serija_id
        WHERE p.tip='POLNITEV'
      ), ranked AS (
        SELECT fills.*, MAX(lastMove) OVER (PARTITION BY avtomat_id,izdelek_id) AS latest FROM fills
      )
      SELECT a.oznaka AS machine, l.naziv AS location, i.id AS product, i.naziv AS name, r.lot,
        DATE_FORMAT(s.rok_trajanja,'%Y-%m-%d') AS expiry,s.natancnost_roka AS accuracy,
        CAST(SUM(r.kosov) AS CHAR) AS qty, DATE_FORMAT(MAX(r.ob),'%d.%m.%Y %H:%i') AS filled
      FROM ranked r JOIN avtomati a ON a.id=r.avtomat_id JOIN lokacije l ON l.id=a.lokacija_id
      JOIN izdelki i ON i.id=r.izdelek_id JOIN serije_zaloge s ON s.id=r.lot
      WHERE r.lastMove=r.latest
      GROUP BY a.id,a.oznaka,l.naziv,i.id,i.naziv,r.lot,s.rok_trajanja,s.natancnost_roka
      ORDER BY l.naziv,a.oznaka,i.naziv,s.rok_trajanja,r.lot`;
    const today = warehouseDay();
    return {rows:rows.map(row=>({...row,status:expiryWindow(expiryDay(row.expiry,row.accuracy),today)}))};
  } catch {
    return {rows:null};
  }
}
