import { inflateRawSync } from 'node:zlib';
import { AppError } from '@/lib/errors';

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

const reject = (message = 'ไฟล์ไม่ถูกต้องหรือมีข้อมูลมากเกินกว่าที่ระบบรองรับ') => {
  throw new AppError('VALIDATION', message);
};

/**
 * Defends against zip bombs before ExcelJS inflates a workbook into memory: inflates every entry
 * ourselves with a hard output cap, so the real (not declared) size is what gets checked.
 */
export function assertZipWithinLimits(bytes: Uint8Array, maxTotalBytes: number): void {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65_535); i--) {
    if (buf.readUInt32LE(i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) reject('ไม่สามารถอ่านไฟล์ได้ กรุณาใช้ไฟล์ Excel (.xlsx) จากแบบฟอร์มของระบบ');

  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  let budget = maxTotalBytes;
  for (let n = 0; n < count; n++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== CENTRAL) reject();
    const method = buf.readUInt16LE(offset + 10);
    const compressed = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    if (compressed === 0xffffffff || localOffset === 0xffffffff) reject(); // ZIP64 is never needed here

    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== LOCAL) reject();
    const dataStart =
      localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28);
    const data = buf.subarray(dataStart, dataStart + compressed);
    if (data.length !== compressed) reject();

    let size: number;
    if (method === 0) size = compressed;
    else if (method === 8) {
      try {
        size = inflateRawSync(data, { maxOutputLength: budget + 1 }).length;
      } catch {
        return reject();
      }
    } else return reject();
    budget -= size;
    if (budget < 0) reject();
    offset += 46 + nameLen + extraLen + commentLen;
  }
}
