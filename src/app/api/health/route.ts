import { connection } from 'next/server';
import { prisma } from '@/lib/db';
import { healthResponse } from '@/lib/health';

export async function GET() {
  await connection(); // always evaluate at request time, never prerender
  return healthResponse(prisma);
}
