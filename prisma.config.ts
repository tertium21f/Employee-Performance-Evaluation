import 'dotenv/config';
import { defineConfig } from 'prisma/config';
import { resolveMigrationUrl } from './prisma/database-url';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: resolveMigrationUrl(process.env),
  },
});
