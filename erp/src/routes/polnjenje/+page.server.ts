import { warehouseDay } from '$lib/expiry';
import { randomUUID } from 'node:crypto';
import { fail, redirect } from '@sveltejs/kit';
import { base } from '$app/paths';
import { mutatePick, PickError, pickView } from '$lib/server/picklist';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

function id(value: string | null) {
  return value && /^\d{1,10}$/.test(value) && Number(value) <= 2147483647 ? Number(value) : undefined;
}
export const load: PageServerLoad = async ({ url }) => {
  const machine = id(url.searchParams.get('avtomat')), doc = id(url.searchParams.get('picklista'));
  try {
    return { view: await pickView(machine,doc), requestKey:randomUUID(), today:warehouseDay() };
  } catch (error) {
    console.error('[FuelMe Picklist] Branje ni uspelo.', error instanceof Error ? error.constructor.name : '');
    return { view:null, requestKey:'', today:'' };
  }
};
function handler(action: string) {
  return async ({ request }: RequestEvent) => {
    let target;
    try {
      target = await mutatePick(action,await request.formData());
    } catch (error) {
      if (error instanceof PickError) return fail(409,{message:error.message});
      console.error('[FuelMe Picklist] Zapis ni uspel.', error instanceof Error ? error.constructor.name : '');
      return fail(503,{message:'Potrditev ni bila prikazana. Osveži picklisto in po potrebi ponovi isti korak.'});
    }
    if (action === 'scan' && 'product' in target) {
      return { recorded: true, stamp: target.stamp, message: `${target.product} · +1 kos · skupaj ${target.count} kos` };
    }
    redirect(303,base+'/polnjenje?'+new URLSearchParams({avtomat:String(target.machine),picklista:String(target.doc)}));
  };
}
export const actions = {
  scan:handler('scan'), adjust:handler('adjust'), resolve:handler('resolve'), remove:handler('remove'),
  create:handler('create'), prepare:handler('prepare'),
  start:handler('start'), fill:handler('fill'), return:handler('return')
} satisfies Actions;
