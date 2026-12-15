const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Ljubljana' });
export const warehouseDay = (now = new Date()) => localDate.format(now);

export function expiryDay(expiry: string | null, precision: string | null) {
  if (!expiry) return null;
  if (precision === 'DAN') return expiry;
  if (precision !== 'MESEC') return null;
  const [year, month] = expiry.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

export function expiryStatus(day: string | null, today: string) {
  if (!day) return 'unknown';
  if (day < today) return 'expired';
  const days = (Date.parse(day) - Date.parse(today)) / 86400000;
  return days <= 30 ? 'soon' : 'later';
}
