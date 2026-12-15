import { createHash } from 'node:crypto';
import { expiryDay } from '../expiry';

export type PickLot = {
  id: number;
  product: string;
  qty: number;
  expiry: string | null;
  precision: string | null;
};

type Demand = { id: number; product: string; planned: number; slot: number };
type Slot = { id: number; product: string; capacity: number; active: boolean };

export function usableLots(lots: PickLot[], day: string) {
  return lots.map(lot => ({ ...lot, lastDay: expiryDay(lot.expiry, lot.precision) }))
    .filter(lot => lot.lastDay !== null && lot.lastDay >= day)
    .sort((a, b) => a.lastDay!.localeCompare(b.lastDay!) || a.id - b.id);
}

export class PickError extends Error {}

// A scan contributes exactly the scanned units, even if other products have empty spirals.
export function scanChanges(product: string, units: number, slots: Slot[], lines: Demand[]) {
  const targets = slots.filter(slot => slot.active && slot.product === product);
  if (!targets.length) throw new PickError(`Izdelek ${product} nima aktivne spirale v izbranem avtomatu.`);
  const changes: { slot: number; planned: number }[] = [];
  let remaining = units;
  for (const slot of targets) {
    const current = lines.find(line => line.slot === slot.id);
    if (current && current.product !== product) throw new PickError('Razporeditev spiral se je spremenila. Preveri osnutek.');
    const planned = current?.planned ?? 0;
    const added = Math.min(remaining, slot.capacity - planned);
    if (added <= 0) continue;
    changes.push({ slot: slot.id, planned: planned + added });
    remaining -= added;
    if (!remaining) return changes;
  }
  throw new PickError(`Za ${product} je na picklisti prostora še za ${units - remaining} kos. Sken ni bil dodan.`);
}

export function scanStamp(doc: number, lines: Demand[], pending: {code:string; qty:number; product:string|null}[] = []) {
  const counts = lines.map(line => [line.id, line.slot, line.product, line.planned]);
  return createHash('sha256').update(JSON.stringify([doc, counts, pending.map(p=>[p.code,p.qty,p.product])])).digest('hex');
}

export function planPick(lines: Demand[], slots: Slot[], lots: PickLot[], day: string) {
  const pools = new Map<string, PickLot[]>();
  for (const lot of usableLots(lots, day)) {
    const pool = pools.get(lot.product) ?? [];
    pool.push(lot);
    pools.set(lot.product, pool);
  }
  const allocations = lines.map(line => {
    let missing = line.planned;
    const batches: PickLot[] = [];
    for (const lot of pools.get(line.product) ?? []) {
      if (!missing) break;
      const qty = Math.min(missing, lot.qty);
      if (!qty) continue;
      batches.push({ ...lot, qty });
      missing -= qty;
      lot.qty -= qty;
    }
    const target = slots.find(slot => slot.id === line.slot);
    const invalid = !target?.active || target.product !== line.product || line.planned > target.capacity;
    return { id: line.id, missing, batches, invalid };
  });
  const stamp = createHash('sha256').update(JSON.stringify([day, allocations])).digest('hex');
  return { allocations, stamp };
}
