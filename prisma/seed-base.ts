/**
 * Base data every installation needs (safe to re-run; never overwrites admin edits):
 * permissions, default roles, DEFAULT grading scale v1, settings defaults, first Super Admin.
 * Usage: pnpm db:seed:base  (reads INITIAL_ADMIN_USERNAME / INITIAL_ADMIN_PASSWORD)
 */
import 'dotenv/config';
import { isMainModule } from '../scripts/is-main';
import type { Prisma } from '@/generated/prisma/client';
import { DEFAULT_GRADING_ITEMS } from '@/modules/grading';
import { hashPassword } from '@/modules/auth/password';
import { DEFAULT_ROLES, PERMISSIONS } from '@/modules/rbac/permissions';
import { SETTINGS_DEFAULTS } from '@/modules/settings/schemas';
import { createPrismaClient, type DbClient } from '@/lib/prisma-client';

export interface SeedBaseOptions {
  adminUsername?: string;
  adminPassword?: string;
}

const MIN_ADMIN_PASSWORD = 10;

export async function seedBase(db: DbClient, opts: SeedBaseOptions): Promise<void> {
  for (const p of PERMISSIONS) {
    await db.permission.upsert({
      where: { code: p.code },
      create: { code: p.code, module: p.module, action: p.action, description: p.descriptionTh },
      update: { module: p.module, action: p.action, description: p.descriptionTh },
    });
  }
  const permissionIds = new Map(
    (await db.permission.findMany({ select: { id: true, code: true } })).map((p) => [p.code, p.id]),
  );

  for (const role of DEFAULT_ROLES) {
    const existing = await db.role.findUnique({ where: { code: role.code } });
    if (existing) continue; // roles may have been customised by Super Admin
    await db.role.create({
      data: {
        code: role.code,
        name: role.name,
        isSystem: true,
        permissions: {
          create: role.permissions.map((code) => ({ permissionId: permissionIds.get(code)! })),
        },
      },
    });
  }

  const scale = await db.gradingScale.upsert({
    where: { code: 'DEFAULT' },
    create: { code: 'DEFAULT', name: 'เกณฑ์เกรดมาตรฐาน' },
    update: {},
  });
  if ((await db.gradingScaleVersion.count({ where: { scaleId: scale.id } })) === 0) {
    await db.gradingScaleVersion.create({
      data: {
        scaleId: scale.id,
        versionNo: 1,
        note: 'ค่าเริ่มต้นตาม Requirements §5.5',
        items: {
          create: DEFAULT_GRADING_ITEMS.map((item, i) => ({
            sortOrder: i + 1,
            code: item.code,
            label: item.label,
            minScore: item.minScore,
            minInclusive: item.minInclusive,
          })),
        },
      },
    });
  }

  await db.systemSetting.createMany({
    data: Object.entries(SETTINGS_DEFAULTS).map(([key, value]) => ({
      key,
      value: value as Prisma.InputJsonValue,
    })),
    skipDuplicates: true,
  });

  const username = opts.adminUsername || 'admin';
  if (!(await db.user.findUnique({ where: { username } }))) {
    if (!opts.adminPassword)
      throw new Error('INITIAL_ADMIN_PASSWORD is required to create the first admin');
    if (opts.adminPassword.length < MIN_ADMIN_PASSWORD) {
      throw new Error(`INITIAL_ADMIN_PASSWORD must be at least ${MIN_ADMIN_PASSWORD} characters`);
    }
    const superAdmin = await db.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await db.user.create({
      data: {
        username,
        displayName: 'Super Admin',
        passwordHash: await hashPassword(opts.adminPassword),
        dataScope: 'ALL',
        mustChangePassword: true,
        roles: { create: [{ roleId: superAdmin.id }] },
      },
    });
  }
}

async function main() {
  const db = createPrismaClient();
  try {
    await seedBase(db, {
      adminUsername: process.env.INITIAL_ADMIN_USERNAME,
      adminPassword: process.env.INITIAL_ADMIN_PASSWORD,
    });
    console.log('Base seed complete');
  } finally {
    await db.$disconnect();
  }
}

if (isMainModule(import.meta.url, process.argv[1])) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
