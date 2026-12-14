import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../../../generated/prisma/client';

function schema(env: NodeJS.ProcessEnv) {
  const name = env.FUELME_DB_NAME;
  if (!name || !/^[a-zA-Z0-9_]+_picklist_catalog$/.test(name)) {
    throw new Error('FUELME_DB_NAME mora označevati ločeno bazo *_picklist_catalog.');
  }
  return name;
}

export function createTestDatabase(env: NodeJS.ProcessEnv = process.env) {
  const { FUELME_DB_USER: user, FUELME_DB_PASSWORD: password } = env;
  if (!user || !password) throw new Error('FUELME_DB_USER in FUELME_DB_PASSWORD sta obvezna.');

  const adapter = new PrismaMariaDb({
    host: env.FUELME_DB_HOST || 'localhost',
    port: Number(env.FUELME_DB_PORT || 3306),
    database: schema(env),
    user,
    password,
    connectionLimit: 2,
    connectTimeout: 5000,
    acquireTimeout: 8000
  });
  return new PrismaClient({ adapter });
}

export async function verifyTestDatabase(db: ReturnType<typeof createTestDatabase>) {
  const rows = await db.$queryRaw<{ ime: string }[]>`SELECT DATABASE() AS ime`;
  if (rows[0]?.ime !== schema(process.env)) throw new Error('Izbrana baza ni FuelMe testna baza.');
  // Check read permission and schema, without retrieving product or stock records.
  await db.$queryRaw`SELECT id, naziv, aktiven FROM izdelki LIMIT 0`;
  await db.$queryRaw`SELECT mesto_id, serija_id, kosov FROM stanje_zaloge LIMIT 0`;
}
