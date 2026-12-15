import { DatabaseSync } from 'node:sqlite';
import { createTestDatabase, verifyTestDatabase } from '../src/lib/server/database';
import { ImportError, inspect, transfer } from './prenos';

async function main() {
  const [file, option, name, extra] = process.argv.slice(2);
  if (!file || extra || (option && (option !== '--zapisi' || !name || name !== process.env.FUELME_DB_NAME))) {
    throw new ImportError('Podaj datoteko .sqlite. Za zapis dodaj --zapisi in točno ime nastavljene baze.');
  }
  const source = new DatabaseSync(file, {readOnly: true});
  try {
    source.exec('BEGIN');
    inspect(source);
    if (!option) {
      console.log('Vmesna baza je berljiva. Brez povezave z MariaDB.');
      return;
    }
    const db = createTestDatabase();
    try {
      await verifyTestDatabase(db);
      console.log(await db.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM pick_zaklep WHERE id=1 FOR UPDATE`;
        return transfer(source, {
          read: statement => tx.$queryRaw<Record<string, unknown>[]>(statement),
          write: statement => tx.$executeRaw(statement)
        });
      }, { timeout: 120000, isolationLevel: 'Serializable' }));
    } finally {
      await db.$disconnect();
    }
  } finally {
    source.close();
  }
}

main().catch(error => {
  // Izjeme odjemalca lahko vsebujejo vrednosti parametrov.
  console.error(error instanceof ImportError ? error.message :
    'Prenos ni potrjen. Preveri vmesno bazo, povezavo, migracijo 008 in dostop.');
  process.exitCode = 1;
});
