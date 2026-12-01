# ADR-0019 — The browser totals the money, from figures the page hands it

**Status:** accepted, built in #281
**Date:** 2026-08-15
**Context:** the Apply page's totals, agreed in conversation on 2026-08-15;
tickets to follow

## Context

Every figure on the Apply page is computed on the server by `applicationCost`
and printed into the HTML. A family ticking a class sees nothing move. The only
way to make the numbers agree with the form is **Check these choices** — a
submit that re-renders the page and writes nothing.

That button is being removed. A page whose totals answer a button is a page
where the totals are wrong most of the time a family is looking at them, and the
grand total is the figure they are about to type into the church's giving page.

The obstacle is a boundary the codebase defends deliberately.
`src/lib/application/validation.ts` is a **leaf**: the browser gate imports it
and nothing else, and `validation.test.ts` asserts both ends of that — what
`validation.ts` reaches, and what every `<script>` block in `apply.astro`
reaches. Its comment names this exact temptation: "one `import { applicationCost
}` added there for a total or a clash sentence would put the rate card, the
catalogue, the timetable and the Statement of Faith on the wire".

## Decision

**The browser computes the totals, and the page hands it the figures.** Nothing
about the catalogue, the timetable, the rate card or the Statement of Faith
crosses the boundary.

- Each offering's checkbox carries its own price as `data-price`. The price is
  already resolved server-side against the rate card; what ships is one number
  per control the family can tick.
- The form carries the three settings the arithmetic needs — the registration
  fee, the class deposit, and whether deposits are credited against tuition — as
  one small `data-money` JSON object.
- The arithmetic moves to a new leaf, `src/lib/money/live.ts`, imported by
  **both** the browser script and `owed.ts`. One implementation, tested once.
  Two implementations of "what a family owes" is the failure this ADR is most
  concerned with, and it is worse than the bundle it saves.
- `formatMoney` is reused from `money/settings.ts`, which imports nothing.

Every figure on the page updates: the four-line totals list, the total beside
**Pay online**, the "please enter $X yourself" sentence, the check-fallback
amount, and the per-child figures. A figure left stale is the one a family
types into Vanco.

The grand total sits in a `aria-live="polite"` region on its own. The four-line
list is not live: re-reading four figures on every tick is noise, and "All of
it: $1,340" is the fact.

## What this reverses, and what it does not

`validation.test.ts`'s import-graph assertions stay — they are the reason this
is safe. The expected set grows by `money/live.ts` (and `money/settings.ts` for
the formatter), and by nothing else. A future change that reaches for
`applicationCost`, `offerings.ts` or `application.ts` from the browser still
fails the test, and should.

What is reversed is only the sentence "the rules are a leaf" being read as "the
browser knows no money". The browser now knows the prices of the classes on
screen and three numbers from the rate card. It still does not know the
catalogue, the timetable, the clash rule, or the eleven articles.

## Consequences

- **Check these choices is removed** (its own decision, same conversation). The
  server keeps handling `intent=check`, so a family with scripting off still
  gets totals and clash warnings by round trip — one POST behind, as they
  already were. The confirmation section's lead-in stops describing a button
  that is gone.
- **Totals are live for everyone with scripting on, and correct for everyone.**
  The server still renders the same figures on first paint and on every POST,
  from `applicationCost`. The browser's copy is an enhancement, never the
  source: a family with scripting off is told the same numbers, later.
- **Clash warnings do not move.** They need the timetable, which is exactly what
  stays off the wire. They are still server-rendered, and still appear on the
  confirmation page where they cannot be missed.
- **Prefilling the giving page depends on this**
  ([ADR-0020](0020-yes-or-no-replaces-who-agrees.md) is unrelated; the prefill
  is ticketed separately). A link carrying an amount is only safe if the amount
  on screen is current at the moment it is clicked, which is precisely what the
  removed button could not promise.
- **The e2e suite gains one spec that ticks a class and asserts every on-page
  figure moved.** The unit tests cover the arithmetic; the e2e covers the
  figure somebody forgot to wire up, which is the real failure mode.
