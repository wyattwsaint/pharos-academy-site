/**
 * PROTOTYPE (#333) — throwaway, never merge.
 *
 * Three placements of the "thank you to our supporters" section on Give and
 * Volunteer, switchable with `?variant=a|b|c`. No `?variant` is the page as it
 * is today.
 *
 *   a  Closing band — its own band after Volunteering, centred, seal mid-size.
 *   b  Inside Giving — a small row under the Give button, seal small.
 *   c  Feature split — its own band straight after the page header, seal large.
 */
export type ProtoVariant = 'a' | 'b' | 'c';

export const PROTO_VARIANTS: { key: ProtoVariant; name: string }[] = [
  { key: 'a', name: 'Closing band' },
  { key: 'b', name: 'Inside Giving' },
  { key: 'c', name: 'Feature split' },
];

/** The variant asked for, or null for today's page. Dev server only. */
export function protoVariant(url: URL): ProtoVariant | null {
  if (!import.meta.env.DEV) return null;
  const asked = url.searchParams.get('variant')?.toLowerCase();
  return asked === 'a' || asked === 'b' || asked === 'c' ? asked : null;
}

/** A list of one, so a second supporter is one more entry. */
export const SUPPORTERS: { name: string; logo: string; width: number; height: number }[] = [
  {
    name: 'Cohick and Associates',
    logo: '/supporters/cohick-and-associates.png',
    width: 640,
    height: 602,
  },
];
