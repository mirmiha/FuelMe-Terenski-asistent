const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Ljubljana' });
export const warehouseDay = (now = new Date()) => localDate.format(now);

export function expiryDay(expiry: string | null, precision: string | null) {
  if (!expiry) return null;
  if (precision === 'DAN') return expiry;
  if (precision !== 'MESEC') return null;
  const [year, month] = expiry.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

export function expiryStatus(day: string | null, today: string): 'unknown'|'expired'|'soon'|'later' {
  if (!day) return 'unknown';
  if (day < today) return 'expired';
  const days = (Date.parse(day) - Date.parse(today)) / 86400000;
  return days <= 30 ? 'soon' : 'later';
}

export function expiryWindow(day: string | null, today: string): ReturnType<typeof expiryStatus> | 'month' {
  const status = expiryStatus(day, today);
  return status === 'soon' && day && Date.parse(day)-Date.parse(today) > 7*86400000 ? 'month' : status;
}

type Batch = { warehouse:number; pieces:string; expiry:string|null; precision:string|null };

export function warehouseDates(batches: Batch[], today: string) {
  const dates = new Map<string, {expiry:string; precision:string|null; day:string; pieces:string; status:ReturnType<typeof expiryWindow>}>();
  const alerts = { expired:0, soon:0, month:0, unknown:0 };
  for (const lot of batches) {
    if (!lot.warehouse || BigInt(lot.pieces)<=0n) continue;
    const day = expiryDay(lot.expiry,lot.precision);
    const status = expiryWindow(day,today);
    if (status!=='later') alerts[status]+=Number(lot.pieces);
    if (!day || !lot.expiry) continue;
    const key = day + lot.precision;
    const pieces = String(BigInt(dates.get(key)?.pieces ?? 0)+BigInt(lot.pieces));
    dates.set(key,{expiry:lot.expiry,precision:lot.precision,day,pieces,status});
  }
  return {alerts,dates:[...dates.values()].sort((a,b)=>a.day.localeCompare(b.day))};
}

export const windows = ['expired','soon','month','unknown'] as const;
export type WindowKey = typeof windows[number];
export function countProducts(rows: {alerts:Record<WindowKey,number>}[]) {
  const counts = {expired:0,soon:0,month:0,unknown:0};
  for (const {alerts} of rows) for (const key of windows) if (alerts[key]>0) counts[key]++;
  return counts;
}
