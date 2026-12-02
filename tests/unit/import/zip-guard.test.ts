import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { assertZipWithinLimits } from '@/modules/organization/import/zip-guard';

/** Minimal single-entry zip builder (deflate), optionally lying about the uncompressed size. */
function zip(name: string, content: Buffer, declaredSize?: number): Uint8Array {
  const data = deflateRawSync(content);
  const nameBuf = Buffer.from(name);
  const size = declaredSize ?? content.length;
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(size, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(size, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(0, 42);
  const cdOffset = local.length + nameBuf.length + data.length;
  const cdSize = central.length + nameBuf.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(cdSize, 12);
  end.writeUInt32LE(cdOffset, 16);
  return new Uint8Array(Buffer.concat([local, nameBuf, data, central, nameBuf, end]));
}

describe('assertZipWithinLimits', () => {
  it('accepts a small archive', () => {
    expect(() =>
      assertZipWithinLimits(zip('xl/worksheets/sheet1.xml', Buffer.from('<x/>')), 1024),
    ).not.toThrow();
  });

  it('rejects an entry that inflates beyond the limit (zip bomb)', () => {
    const bomb = zip('xl/worksheets/sheet1.xml', Buffer.alloc(5_000_000, 'a'));
    expect(bomb.byteLength).toBeLessThan(20_000);
    expect(() => assertZipWithinLimits(bomb, 1_000_000)).toThrow(
      expect.objectContaining({ code: 'VALIDATION' }),
    );
  });

  it('measures real inflated size even when the header lies', () => {
    const liar = zip('xl/worksheets/sheet1.xml', Buffer.alloc(5_000_000, 'a'), 10);
    expect(() => assertZipWithinLimits(liar, 1_000_000)).toThrow(
      expect.objectContaining({ code: 'VALIDATION' }),
    );
  });

  it('rejects data that is not a zip archive', () => {
    expect(() => assertZipWithinLimits(new TextEncoder().encode('a,b,c'), 1024)).toThrow(
      expect.objectContaining({ code: 'VALIDATION' }),
    );
  });
});
