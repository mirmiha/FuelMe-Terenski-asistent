import { createTestDatabase } from '$lib/server/database';
import { readStock, readLots } from '$lib/server/stock';
import type { PageServerLoad } from './$types';
import type { Prisma } from '../../generated/prisma/client';

let db: ReturnType<typeof createTestDatabase> | undefined;
const stockModes = ['low','positive','zero','unknown'];

export const load: PageServerLoad = async ({ url }) => {
  const read = (key: string, limit: number) => (url.searchParams.get(key) ?? '').trim().slice(0,limit);
  const query = read('q',100), category = read('kategorija',80), supplier = read('dobavitelj',160);
  const requestedMode = read('stanje',20);
  const mode = stockModes.includes(requestedMode) ? requestedMode : '';
  const filters = {query,category,supplier,mode};
  const empty = {filters,categories:[] as string[],suppliers:[] as string[],total:0,stockUnavailable:false};

  try {
    db ??= createTestDatabase();
    return await db.$transaction(async tx => {
      const options = await tx.izdelek.findMany({
        where:{aktiven:true},select:{kategorija:true,dobavitelj_rel:{select:{naziv:true}}}
      });
      const collator = new Intl.Collator('sl');
      const categoryNames = new Map<string,string>();
      for (const {kategorija} of options) {
        const key = kategorija.toLocaleLowerCase('sl');
        if (!categoryNames.has(key)) categoryNames.set(key,kategorija);
      }
      const categories = [...categoryNames.values()].sort(collator.compare);
      const suppliers = [...new Set(options.map(row=>row.dobavitelj_rel.naziv))].sort(collator.compare);
      const where: Prisma.IzdelekWhereInput = {
        aktiven:true,
        ...(category ? {kategorija:category} : {}),
        ...(supplier ? {dobavitelj_rel:{naziv:supplier}} : {}),
        ...(query ? {OR:[{id:{contains:query}},{naziv:{contains:query}},{crtne_kode_izdelek_id:{some:{koda:query}}}]} : {})
      };
      const rows = await tx.izdelek.findMany({
        where,orderBy:[{id:'asc'}],
        select:{id:true,naziv:true,kategorija:true,opomba:true,min_zaloga:true,dobavna_cena:true,cena_v_avtomatu:true,
          dobavitelj_rel:{select:{naziv:true}}}
      });
      let stock: Awaited<ReturnType<typeof readStock>> | null;
      try {
        stock = await readStock(tx,rows.map(row=>row.id));
      } catch {
        stock = null;
        console.error('[FuelMe ERP] Branje zaloge ni uspelo.');
      }
      const matching = rows.map(row => {
        const balance = stock?.get(row.id) ?? [];
        const warehouse = balance.find(entry=>entry.machineId===null)?.pieces ?? null;
        const machines = balance.filter(entry=>entry.machineId!==null);
        const machineTotal = machines.length ? String(machines.reduce((qty,entry)=>qty+BigInt(entry.pieces),0n)) : null;
        return {
          id:row.id,name:row.naziv,category:row.kategorija,supplier:row.dobavitelj_rel.naziv,note:row.opomba,min:row.min_zaloga,
          buy:row.dobavna_cena===null?null:Number(row.dobavna_cena),sell:row.cena_v_avtomatu===null?null:Number(row.cena_v_avtomatu),
          warehouse,machines,machineTotal,low:warehouse!==null && BigInt(warehouse)<BigInt(row.min_zaloga)
        };
      }).filter(row => {
        if (!mode) return true;
        if (!stock) return false;
        if (mode==='unknown') return row.warehouse===null;
        if (mode==='low') return row.low;
        if (mode==='zero') return row.warehouse==='0';
        return row.warehouse!==null && BigInt(row.warehouse)>0n;
      });
      let lots: Awaited<ReturnType<typeof readLots>> | null = null;
      try { lots=await readLots(tx,matching.map(row=>row.id)); }
      catch { console.error('[FuelMe ERP] Branje rokov ni uspelo.'); }
      return {filters:{...filters,category:categoryNames.get(category.toLocaleLowerCase('sl'))??category},categories,suppliers,total:matching.length,unavailable:false,stockUnavailable:stock===null,
        lotsUnavailable:lots===null,products:matching.map(row=>({...row,lots:lots?.get(row.id)??[]}))};
    }, {isolationLevel:'RepeatableRead'});
  } catch {
    return {...empty,unavailable:true,lotsUnavailable:true,products:[]};
  }
};

