# ADR-0026 — Proration freezes the meeting count, not the price

**Status:** accepted, not yet built
**Date:** 2026-11-30
**Context:** [#334](https://github.com/wyattwsaint/pharos-academy-site/issues/334), split from
[#329](https://github.com/wyattwsaint/pharos-academy-site/issues/329); decided in a triage
grilling session.
**Relates to:** [ADR-0006](0006-agreed-terms-are-copied-not-referenced.md) (agreed terms are a frozen
copy), [ADR-0019](0019-the-browser-totals-the-money.md) (one implementation of the totals).

## Context

The school asked for Letter of the Week to take new students at any time, "with prices
prorated to just the cost of the remaining weeks". A prorated price depends on a date: the
same class costs less in March than in October.

The site stores no prices (`schema.ts`: "a stored price is exactly how nine artefacts
drift"). Every figure is recomputed from the course and the family's **agreed terms**, and
the admin applications screen recomputes each family's cost every time it opens. Two things
follow if proration is just "recompute with a date":

- Recomputed with the **viewing** date, a January applicant's figure shrinks each week they
  sit in the list.
- Recomputed with the **submission** date, the figure is stable until the office edits the
  calendar. A closure added in February, or the course's prorate setting switched off,
  silently changes what a family who applied in January owes.

Both break the rule the agreed terms exist to keep: the price a family applied at is the
price they pay.

## Decision

**At submission, the application records for each prorated offering the meetings remaining
and the total meetings. Nothing later changes them.** The price is still computed, never
stored: from the course, the frozen agreed terms and the frozen counts.

- Two counts, not a price. The "no stored price" rule stands: the rate still comes from the
  agreed terms, and the course's contact hours from the course.
- An application without counts (every row written before proration, and every offering
  that does not prorate) is priced in full, exactly as today.
- The application's own form computes the counts from the day it renders and re-counts at
  POST. The server's count is the one recorded.

## Alternatives rejected

- **Store the prorated price.** Simplest, and exactly the drift the schema refuses: a stored
  price disagrees with the course page the moment a rate or hour changes, with no way to
  tell which is right.
- **Recompute from the submission date, store nothing.** Stable until the calendar changes,
  then wrong without anyone noticing. Calendar edits are routine (snow days), so the rewrite
  is not a corner case.
- **Freeze a ratio (a decimal).** It loses the "N of M meetings" the family was shown, and
  invites rounding disagreements between the stored ratio and the displayed counts.

## Consequences

- One new frozen field on the application, written once, like the agreed terms.
- The cost function gains an optional per-offering `{ remaining, total }`. Browser and server
  share it (ADR-0019), so the browser's live total and the recorded figure cannot disagree.
- Turning a course's prorate setting off affects only future applications. That is the
  intended reading, not a bug to fix later.
