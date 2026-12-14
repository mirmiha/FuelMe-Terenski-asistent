import { defineConfig } from 'prisma/config';

// Client generation does not connect to a database. No migration or push script.
export default defineConfig({ schema: 'prisma/schema.prisma' });
