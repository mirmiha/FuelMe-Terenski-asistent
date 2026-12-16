import { Prisma } from '../../../generated/prisma/client';

export const pageSize = 50;
export function filtersFor(params: URLSearchParams) {
  const read = (key:string) => (params.get(key) ?? '').trim().slice(0,100);
  const from = read('od'), to = read('do');
  const valid = (s:string) => !s || (/^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s);
  const problem = !valid(from) || !valid(to) ? 'Preveri zapis datuma.' :
    from && to && from > to ? 'Začetni datum mora biti pred končnim ali enak.' : '';
  const page = Number(read('stran'));
  return {erp:read('vir')==='erp', query:read('q'), machine:read('avtomat'), kind:read('tip'),
    from,to,problem,page:Number.isSafeInteger(page) && page>0 ? page : 1};
}

type Movement = {
  dayText:string; kind:string; machine:string|null; sku:string|null; title:string|null;
  qty:string; origin:string; review:string|null;
};

const excel = Prisma.sql`
  SELECT datum AS dayValue, tip AS kind, avtomat AS machine, izvorni_id AS sku,
    naziv AS title, IF(tip='NABAVA',kosov,-kosov) AS qty,
    CONCAT(list,' · ',vrstica) AS origin, pregled AS review, vrstica AS seq, list AS sheet
  FROM excel_dogodki`;

// Preserve inventory adjustments with only one endpoint, and picklist transfers without a spiral.
const ledger = Prisma.sql`
  SELECT DATE(p.ob) AS dayValue, p.tip AS kind, a.oznaka AS machine,
    s.izdelek_id AS sku, i.naziv AS title, p.kosov AS qty,
    CONCAT(COALESCE(src.oznaka,'Zunaj ERP'),' → ',COALESCE(dst.oznaka,'Zunaj ERP')) AS origin,
    NULL AS review, p.id AS seq, '' AS sheet
  FROM premiki_zaloge p JOIN serije_zaloge s ON s.id=p.serija_id
  JOIN izdelki i ON i.id=s.izdelek_id
  LEFT JOIN mesta_zaloge src ON src.id=p.od_mesta_id
  LEFT JOIN mesta_zaloge dst ON dst.id=p.do_mesta_id
  LEFT JOIN spirale sp ON sp.id=COALESCE(dst.spirala_id,src.spirala_id)
  LEFT JOIN pick_postavke pp ON pp.mesto_id=IF(p.tip='PRIPRAVA',p.do_mesta_id,p.od_mesta_id)
  LEFT JOIN postavke_polnitve l ON l.id=COALESCE(p.postavka_polnitve_id,pp.postavka_id)
  LEFT JOIN polnitve h ON h.id=l.polnitev_id
  LEFT JOIN avtomati a ON a.id=COALESCE(h.avtomat_id,sp.avtomat_id)`;

export async function readMovements(tx:Prisma.TransactionClient, f:ReturnType<typeof filtersFor>) {
  const source = f.erp ? ledger : excel;
  const options = await tx.$queryRaw<{kind:string;machine:string|null}[]>`
    SELECT DISTINCT kind,machine FROM (${source}) events`;
  const machines = [...new Set(options.flatMap(o=>o.machine ? [o.machine] : []))].sort();
  const kinds = [...new Set(options.map(o=>o.kind))].sort();
  const conditions = [Prisma.sql`1=1`];
  if (f.query) conditions.push(Prisma.sql`(LOCATE(${f.query},title)>0 OR LOCATE(${f.query},sku)>0)`);
  if (f.machine) conditions.push(Prisma.sql`machine=${f.machine}`);
  if (f.kind) conditions.push(Prisma.sql`kind=${f.kind}`);
  if (f.from) conditions.push(Prisma.sql`dayValue>=${f.from}`);
  if (f.to) conditions.push(Prisma.sql`dayValue<=${f.to}`);
  const query = Prisma.sql`FROM (${source}) events WHERE ${Prisma.join(conditions,' AND ')}`;
  const [count] = await tx.$queryRaw<{n:bigint}[]>`SELECT COUNT(*) AS n ${query}`;
  const total = Number(count.n);
  const pages = Math.max(1,Math.ceil(total/pageSize));
  const page = Math.min(f.page,pages);
  const rows = await tx.$queryRaw<Movement[]>`
    SELECT DATE_FORMAT(dayValue,'%d.%m.%Y') AS dayText,kind,machine,sku,title,
      CAST(qty AS CHAR) AS qty,origin,review ${query}
    ORDER BY dayValue DESC,sheet,seq DESC LIMIT ${pageSize} OFFSET ${(page-1)*pageSize}`;
  return {machines,kinds,total,page,pages,rows:rows.map(r=>({...r,qty:Number(r.qty)}))};
}
