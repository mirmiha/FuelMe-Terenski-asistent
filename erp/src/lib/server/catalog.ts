import { Prisma } from '../../../generated/prisma/client';
import { productId } from '../inventory-code';

export class CatalogError extends Error {}

export function margin(buy: Prisma.Decimal | null, sell: Prisma.Decimal | null) {
  if (buy === null || sell === null) return null;
  return sell.mul('0.846').minus(buy).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toNumber();
}

export function nextCode(max: string | null) {
  const digits = String(BigInt(max ?? 0) + 1n);
  if (digits.length > 15) throw new CatalogError('Ni več prostih šifer.');
  return 'P' + digits.padStart(3, '0');
}

export async function saveProduct(tx: Prisma.TransactionClient, form: FormData) {
  function field(key: string, limit: number, optional = false) {
    const raw = form.get(key);
    const value = typeof raw === 'string' ? raw.trim() : '';
    if ((!optional && !value) || value.length > limit) throw new CatalogError('Preveri polje »' + key + '«.');
    return value;
  }
  const id = field('id', 16, true);
  if (id && !productId.test(id)) throw new CatalogError('Neveljavna šifra.');
  function price(key: string) {
    const raw = field(key, 13, !!id).replace(',', '.');
    if (!raw) return null;
    if (!/^\d{1,8}(?:\.\d{1,4})?$/.test(raw)) throw new CatalogError('Vpiši nenegativni ceni z največ štirimi decimalkami.');
    return new Prisma.Decimal(raw);
  }
  const vegan = field('vegan', 2, !!id);
  if (vegan && !['DA','NE'].includes(vegan)) throw new CatalogError('Izberi DA ali NE.');
  const supplier = field('dobavitelj', 160);
  const values = {
    naziv:field('naziv', 200), kategorija:field('kategorija', 80), opomba:field('opomba', 4000, true) || null,
    dobavna_cena:price('nabavna'), cena_v_avtomatu:price('prodajna'), vegan:vegan ? vegan === 'DA' : null,
    dobavitelj_rel:{connectOrCreate:{where:{naziv:supplier}, create:{naziv:supplier}}}
  };
  if (id) return tx.izdelek.update({where:{id, aktiven:true}, data:values, select:{id:true}});

  return createCatalogProduct(tx, values);
}

export async function createCatalogProduct(tx: Prisma.TransactionClient, values: Omit<Prisma.IzdelekCreateInput, 'id'>) {
  // Serialize allocation including inactive products. The primary key also guards external imports.
  const [lock] = await tx.$queryRaw<{id:number}[]>`SELECT id FROM pick_zaklep WHERE id=1 FOR UPDATE`;
  if (!lock) throw new CatalogError('Zaklep za dodelitev šifre ni na voljo.');
  const [row] = await tx.$queryRaw<{lastCode:string|null}[]>`
    SELECT CAST(MAX(CAST(SUBSTRING(id,2) AS UNSIGNED)) AS CHAR) AS lastCode FROM izdelki`;
  return tx.izdelek.create({data:{...values, id:nextCode(row.lastCode), min_zaloga:5}, select:{id:true}});
}
