import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';

export type DbClient = PrismaClient;

/** Builds a client on the pg driver adapter. On Neon pass the pooled URL (D-15). */
export function createPrismaClient(connectionString = process.env.DATABASE_URL): DbClient {
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
