import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(testDir, '../..');
const publicDir = path.join(frontendRoot, 'public');

describe('CareerTrack Favicon Assets & HTML References', () => {
  it('references custom CareerTrack favicons and exact CareerTrack title in index.html without obsolete Vite assets', () => {
    const html = fs.readFileSync(path.join(frontendRoot, 'index.html'), 'utf8');

    expect(html).toContain('<title>CareerTrack</title>');
    expect(html).toContain('href="/favicon.ico"');
    expect(html).toContain('href="/favicon.svg"');
    expect(html).toContain('href="/favicon-32x32.png"');
    expect(html).toContain('href="/favicon-16x16.png"');
    expect(html).toContain('href="/apple-touch-icon.png"');
    expect(html).toContain('name="theme-color" content="#0f172a"');
    expect(html).not.toContain('vite.svg');
    expect(html).not.toContain('icons.svg');
  });

  it('provides valid SVG, PNG, ICO, and Apple Touch Icon files matching CareerTrack branding', () => {
    const svg = fs.readFileSync(path.join(publicDir, 'favicon.svg'), 'utf8');
    expect(svg).toContain('#0F172A');
    expect(svg).toContain('#60A5FA');
    expect(svg).not.toContain('#863bff');

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const filename of ['favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon.png']) {
      const buf = fs.readFileSync(path.join(publicDir, filename));
      expect(buf.subarray(0, 8).equals(pngHeader)).toBe(true);
    }

    const icoBuf = fs.readFileSync(path.join(publicDir, 'favicon.ico'));
    // ICO header: reserved=0, type=1, count=3 (16, 32, 48)
    expect(icoBuf.readUInt16LE(0)).toBe(0);
    expect(icoBuf.readUInt16LE(2)).toBe(1);
    expect(icoBuf.readUInt16LE(4)).toBe(3);

    expect(fs.existsSync(path.join(publicDir, 'icons.svg'))).toBe(false);
  });
});
