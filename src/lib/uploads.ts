import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

export type ImageKind = 'jpeg' | 'png' | 'webp';
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

const startsWith = (b: Uint8Array, sig: number[], offset = 0) =>
  sig.every((v, i) => b[offset + i] === v);

/** Identifies an image by its magic bytes — never by file name or client-declared type. */
export function detectImageKind(bytes: Uint8Array): ImageKind | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8))
    return 'webp';
  return null;
}

export function uploadRoot(): string {
  return resolve(/* turbopackIgnore: true */ process.env.UPLOAD_DIR || './data/uploads');
}

/** Resolves a stored relative path, refusing anything that escapes the upload root. */
export function resolveUpload(relativePath: string): string | null {
  const root = uploadRoot();
  const full = resolve(root, relativePath);
  return full.startsWith(root + sep) ? full : null;
}

export async function writeUpload(
  folder: string,
  extension: string,
  bytes: Uint8Array,
): Promise<string> {
  const relative = `${folder}/${randomUUID()}.${extension}`;
  const full = resolveUpload(relative);
  if (!full) throw new Error('invalid upload path');
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, bytes, { mode: 0o640 });
  return relative;
}

export async function readUpload(relativePath: string): Promise<Uint8Array | null> {
  const full = resolveUpload(relativePath);
  if (!full) return null;
  try {
    return new Uint8Array(await readFile(full));
  } catch {
    return null;
  }
}

export async function removeUpload(relativePath: string | null | undefined): Promise<void> {
  if (!relativePath) return;
  const full = resolveUpload(relativePath);
  if (full) await rm(full, { force: true });
}
