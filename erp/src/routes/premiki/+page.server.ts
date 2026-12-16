import { createTestDatabase } from '$lib/server/database';
import { filtersFor, readMovements } from '$lib/server/movements';
import type { PageServerLoad } from './$types';

let db:ReturnType<typeof createTestDatabase> | undefined;
export const load:PageServerLoad = async ({url})=>{
  const filters=filtersFor(url.searchParams);
  if(filters.problem) return {filters,result:null,error:filters.problem};
  try {
    db ??= createTestDatabase();
    const result=await db.$transaction(tx=>readMovements(tx,filters));
    return {filters,result,error:''};
  } catch {
    console.error('[FuelMe ERP] Branje premikov ni uspelo.');
    return {filters,result:null,error:'Premikov ni mogoče prebrati. Preveri povezavo in dostop do tabel izbranega vira.'};
  }
};
