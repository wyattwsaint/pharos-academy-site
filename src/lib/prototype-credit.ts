/**
 * PROTOTYPE (#332) — throwaway, never merge.
 *
 * Three placements of the MWA Forge "Website by" credit in the footer,
 * switchable with `?variant=a|b|c` on any page. No `?variant` is the footer as
 * it is today.
 *
 *   a  Bottom bar — copyright left, "Website by" + wordmark right, one row.
 *   b  In the line — "© year Pharos Academy · Website by" + wordmark, one sentence.
 *   c  Sign-off — its own centred block under the copyright, wordmark larger.
 */
export type ProtoVariant = 'a' | 'b' | 'c';

export const PROTO_VARIANTS: { key: ProtoVariant; name: string }[] = [
  { key: 'a', name: 'Bottom bar' },
  { key: 'b', name: 'In the line' },
  { key: 'c', name: 'Sign-off' },
];

/** The variant asked for, or null for today's footer. Dev server only. */
export function protoVariant(url: URL): ProtoVariant | null {
  if (!import.meta.env.DEV) return null;
  const asked = url.searchParams.get('variant')?.toLowerCase();
  return asked === 'a' || asked === 'b' || asked === 'c' ? asked : null;
}

export const MWA_FORGE_URL = 'https://mwaforge.com/';
