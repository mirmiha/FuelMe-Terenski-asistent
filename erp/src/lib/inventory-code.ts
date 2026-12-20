export const inventoryMax = 1_000_000;
export const productId = /^P[0-9]{3,15}$/;

export function decodeInventoryCode(input: unknown) {
  if (typeof input !== 'string' || input.length > 128) return null;
  let code = input.trim().replace(/^\](?:E|Q)[0-9]/, '').trim();
  code = code.replace(/^fuelme:izdelek:/i, '').toUpperCase();
  if (productId.test(code)) return { kind: 'product' as const, code };
  if (/^(?:\d{8}|\d{12,14})$/.test(code)) return { kind: 'barcode' as const, code };
  return null;
}

export function asInventoryInt(value: unknown, min: number, max: number) {
  if (typeof value !== 'string' || !/^\d{1,10}$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : null;
}

export function inventoryExpiry(value: unknown) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value+'T00:00:00Z');
  return Number.isNaN(date.valueOf()) || date.toISOString().slice(0,10)!==value ? null : value;
}

export type NewInventoryProduct = { name: string; category: string; supplier: string };

export type CountDraft = {
  token:string; code:string; product:string; expiry:string; quantity:string;
  newProduct?: NewInventoryProduct;
  suggestion?: { product: string; name: string; pack: number };
};
