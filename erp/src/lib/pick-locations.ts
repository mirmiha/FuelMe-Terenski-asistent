const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('sl');
const collator = new Intl.Collator('sl', { numeric: true, sensitivity: 'base' });

export function filterMachines<T extends { name: string; code: string; address: string; openCount: number }>(
  machines: T[], query: string, onlyOpen: boolean
): T[] {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  return machines.filter(machine => {
    const searchable = normalize(`${machine.name} ${machine.code} ${machine.address}`);
    return (!onlyOpen || machine.openCount > 0) && words.every(word => searchable.includes(word));
  }).sort((a, b) => collator.compare(a.name, b.name) || collator.compare(a.code, b.code));
}
