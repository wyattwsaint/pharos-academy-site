import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { SUPPORTERS } from './supporters.js';

/**
 * The supporters thanked on Give and Volunteer (#333). The logo is the
 * school's PDF converted to a committed PNG: a PDF is never served, and the
 * listed size is the file's own, so the page reserves the right box.
 */
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe('the supporters list', () => {
  it('holds Cohick and Associates', () => {
    expect(SUPPORTERS.map((s) => s.name)).toContain('Cohick and Associates');
  });

  it.each(SUPPORTERS.map((s) => [s.name, s] as const))(
    "%s's logo is a committed PNG under /supporters/ at its listed size",
    (_name, supporter) => {
      expect(supporter.logo).toMatch(/^\/supporters\/[a-z0-9-]+\.png$/);
      const file = readFileSync(`public${supporter.logo}`);
      expect([...file.subarray(0, 8)]).toEqual(PNG_SIGNATURE);
      // IHDR: width then height, big-endian, straight after the chunk header.
      expect(file.readUInt32BE(16)).toBe(supporter.width);
      expect(file.readUInt32BE(20)).toBe(supporter.height);
    },
  );

  it('names each firm in its logo alt text', () => {
    for (const s of SUPPORTERS) expect(s.alt).toContain(s.name);
  });

  it("names Cohick and Associates' logo exactly", () => {
    const cohick = SUPPORTERS.find((s) => s.name === 'Cohick and Associates');
    expect(cohick).toMatchObject({
      logo: '/supporters/cohick-and-associates.png',
      width: 640,
      height: 602,
      alt: 'Cohick and Associates logo',
    });
  });
});
