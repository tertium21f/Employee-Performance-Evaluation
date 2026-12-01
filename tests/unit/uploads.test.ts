import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { detectImageKind } from '@/lib/uploads';

const image = (format: 'jpeg' | 'png' | 'webp' | 'gif') =>
  sharp({ create: { width: 4, height: 4, channels: 3, background: '#0f766e' } })
    .toFormat(format)
    .toBuffer();

describe('detectImageKind', () => {
  it.each(['jpeg', 'png', 'webp'] as const)('recognizes real %s bytes', async (format) => {
    expect(detectImageKind(new Uint8Array(await image(format)))).toBe(format);
  });

  it('rejects gif, svg and renamed text', async () => {
    expect(detectImageKind(new Uint8Array(await image('gif')))).toBeNull();
    expect(
      detectImageKind(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')),
    ).toBeNull();
    expect(detectImageKind(new TextEncoder().encode('hello, I am a .jpg'))).toBeNull();
    expect(detectImageKind(new Uint8Array([]))).toBeNull();
  });
});
