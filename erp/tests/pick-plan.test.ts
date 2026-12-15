import test from 'node:test';
import assert from 'node:assert/strict';
import { expiryDay, expiryStatus, warehouseDay } from '../src/lib/expiry';
import { PickError, planPick, scanChanges, scanStamp, usableLots } from '../src/lib/server/pick-plan';

const today = '2028-02-20';
const product = 'P001';
const slots = [1, 2, 3].map(id => ({ id, product, active:true, qty:2, capacity:10 }));
const lots = [
  { id:1, product, expiry:'2028-02-01', precision:'MESEC', qty:7 },
  { id:2, product, expiry:'2028-02-19', precision:'DAN', qty:40 },
  { id:3, product, expiry:null, precision:null, qty:10 },
  { id:4, product, expiry:today, precision:'DAN', qty:5 }
];

test('Ljubljana midnight, leap day and 30-day alert boundary', () => {
  assert.equal(warehouseDay(new Date('2028-06-30T22:30:00Z')), '2028-07-01');
  assert.equal(expiryDay('2028-02-01','MESEC'), '2028-02-29');
  assert.equal(expiryStatus(today,today), 'soon');
  assert.equal(expiryStatus('2028-03-21',today), 'soon');
  assert.equal(expiryStatus('2028-03-22',today), 'later');
  assert.equal(expiryStatus('2028-02-19',today), 'expired');
  assert.equal(expiryStatus(null,today), 'unknown');
});

test('one shared pool, valid lots first by actual expiry, original balances preserved', () => {
  const lines = [{ id:11, slot:1, product, planned:8 }];
  const plan = planPick(lines,slots,lots,today);
  assert.deepEqual(plan.allocations[0].batches.map(lot => [lot.id, lot.qty]), [[4,5],[1,3]]);
  assert.equal(plan.allocations.length, 1);
  assert.equal(lots[0].qty, 7);
  assert.equal(planPick(lines,slots,[...lots].reverse(),today).stamp, plan.stamp);
  assert.notEqual(planPick(lines,slots,lots.slice(0,3),today).stamp, plan.stamp);
  assert.deepEqual(usableLots(lots,'2028-03-01'), []);
});

test('scanned lines share the same lot and cannot allocate an expired or unknown balance', () => {
  const lines = [1,2].map(slot => ({ id:slot, slot, product, planned:8 }));
  const plan = planPick(lines, slots, lots, today);
  assert.deepEqual(plan.allocations.map(item => item.missing), [0,4]);
  assert.equal(planPick(lines,slots.slice(1),lots,today).allocations[0].invalid,true);
});


test('only scanned units enter the draft, even with multiple empty spirals', () => {
  const targets = [{ ...slots[0], product: 'P002' }, ...slots.slice(1)];
  assert.deepEqual(planPick([], targets, lots, today).allocations, []);
  assert.deepEqual(scanChanges(product, 1, targets, []), [{slot:2, planned:1}]);
  const existing = [{id:15, product, slot:2, planned:1}];
  assert.deepEqual(scanChanges(product, 1, targets, existing), [{slot:2, planned:2}]);
  assert.deepEqual(scanChanges(product, 12, targets, existing), [{slot:2, planned:10}, {slot:3, planned:3}]);
  assert.throws(() => scanChanges(product, 20, targets, existing), PickError);
  assert.throws(() => scanChanges('P003', 1, targets, existing), PickError);
  assert.notEqual(scanStamp(1,existing),scanStamp(1,[{...existing[0], planned:2}]));
  assert.notEqual(scanStamp(1,existing),scanStamp(2,existing));
});
