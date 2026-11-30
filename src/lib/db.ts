import 'server-only';
import { createPrismaClient, type DbClient } from './prisma-client';

const globalForPrisma = globalThis as unknown as { prisma?: DbClient };

export const prisma: DbClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
