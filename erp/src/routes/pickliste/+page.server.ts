import { pickOverview } from '$lib/server/picklist';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
  const value = url.searchParams.get('picklista');
  const selected = value && /^\d{1,10}$/.test(value) ? Number(value) : undefined;
  try {
    const overview = await pickOverview(selected);
    return { overview, missing: value !== null && !overview.detail };
  } catch (error) {
    console.error('[FuelMe Picklist] Pregled ni dosegljiv.', error instanceof Error ? error.constructor.name : '');
    return { overview: null, missing: false };
  }
};
