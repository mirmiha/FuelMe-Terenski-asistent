import test from 'node:test';
import assert from 'node:assert/strict';
import { filterMachines } from '../src/lib/pick-locations';

const machines = [
  { name: 'Žaga', code: 'A10', address: 'Šolska cesta 3', openCount: 0 },
  { name: 'Črnuče', code: 'B2', address: 'Dunajska 10', openCount: 2 },
  { name: 'Žaga', code: 'A2', address: 'Šolska cesta 3', openCount: 1 },
  { name: 'Bor', code: 'B1', address: 'Ljubljana', openCount: 0 }
];

test('išče več besed po imenu, oznaki in naslovu brez šumnikov in razlik v velikosti črk', () => {
  assert.deepEqual(filterMachines(machines, '  ZAGA  a2 SOLSKA ', false), [machines[2]]);
  assert.deepEqual(filterMachines(machines, 'dunajska CRNUCE', false), [machines[1]]);
  assert.deepEqual(filterMachines(machines, 'ni zadetka', false), []);
});

test('filtrira odprte in slovensko numerično razvršča brez mutacije', () => {
  const original = [...machines];
  assert.deepEqual(filterMachines(machines, '', false), [machines[3], machines[1], machines[2], machines[0]]);
  assert.deepEqual(filterMachines(machines, '', true), [machines[1], machines[2]]);
  assert.deepEqual(filterMachines(machines, 'zaga', true), [machines[2]]);
  assert.deepEqual(machines, original);
});
