/**
 * PROTOTYPE (#331) — throwaway, never merge.
 *
 * Three placements of the Language Arts tutoring offer, switchable with
 * `?variant=a|b|c` on /classes (and /classes/tutoring for A). No `?variant`
 * is the Classes page as it is today. Static copy; the phone is School details.
 *
 *   a  Own page — /classes/tutoring, linked from the Classes header and the footer.
 *   b  End of Classes — a full section after the age bands.
 *   c  Top of Classes — a short strip under the header with the call button in it.
 */
export type ProtoVariant = 'a' | 'b' | 'c';

export const PROTO_VARIANTS: { key: ProtoVariant; name: string }[] = [
  { key: 'a', name: 'Own page' },
  { key: 'b', name: 'End of Classes' },
  { key: 'c', name: 'Top of Classes' },
];

/** The variant asked for, or null for today's page. Dev server only. */
export function protoVariant(url: URL): ProtoVariant | null {
  if (!import.meta.env.DEV) return null;
  const asked = url.searchParams.get('variant')?.toLowerCase();
  return asked === 'a' || asked === 'b' || asked === 'c' ? asked : null;
}

export const TUTORING_PATH = '/classes/tutoring';

export const TUTORING_AREAS = ['Writing', 'Speech', 'Literature', 'Grammar'] as const;
