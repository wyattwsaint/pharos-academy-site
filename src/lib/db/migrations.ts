/**
 * The schema, as statements.
 *
 * Applied by `npm run db:migrate` against Neon, and automatically against the
 * ephemeral PGlite database the tests and a laptop with no `DATABASE_URL` run
 * on. One list, both drivers, so "it works in the tests" means the same DDL
 * production got.
 *
 * Rules for adding one: append, never edit or reorder — an applied id is
 * recorded in `_migrations` and is never re-run. Each statement must be
 * independently safe to re-run (`if not exists`, `on conflict do nothing`),
 * because a half-applied migration is otherwise unrecoverable without hands on
 * the database.
 */
import {
  SEEDED_ANNOUNCEMENTS,
  type SeedAnnouncement,
} from '../announcements/announcement.js';
import { SEEDED_EVENTS, type SeedEvent } from '../calendar/event.js';
import { SEEDED_SCHOOL_YEAR, type Closure, type Term } from '../calendar/year.js';
import { DAY_TRACKS } from '../courses/schedule.js';
import { CATALOGUE, LETTER_OF_THE_WEEK_NOTES } from '../courses/catalogue.js';
import { ENROLMENT_UNITS, type Course } from '../courses/course.js';
import { SEEDED_MONEY_SETTINGS, type MoneySettings } from '../money/settings.js';
import { PEOPLE, seededName, type SeedPerson } from '../people/person.js';
import { SEEDED_POLICIES, type SeedPolicy } from '../policies/policy.js';

export type Migration = {
  /** Stable, unique, ordered by string comparison. */
  id: string;
  /** Executed one at a time, in order. */
  statements: string[];
};

/**
 * The details the school publishes today, lifted from `docs/mirror/`.
 *
 * Seeded rather than left blank so the footer is correct from the first
 * deploy — an empty address rendering as a gap is how a placeholder ships to
 * production. Jill overwrites any of it from the admin.
 */
export const SEEDED_SCHOOL_DETAILS = {
  address: '9 Sherwood Drive\nEnola, PA 17025',
  phone: '717-497-0896',
  email: 'jkilker@enolacog.com',
  // Fall 2026 first class date, Monday track (#18 §9).
  schoolYearStart: '2026-08-31',
  mission:
    'Partnering with parents to provide academic rigor and mentoring, while deepening students’ relationships with Christ, developing a Biblical world view, and pursuing goodness, truth, and beauty in a loving church environment.',
  vision:
    'Preparing students to, “honor Christ the Lord as holy, always being prepared to make a defense for the hope that is within,” (1 Peter 3:15) while loving and impacting the world for God.',
  // Pharos's own Vanco organisation, `L-ZZ7H` (#302). It replaces the host
  // church's org, which was an explicit placeholder written while the school
  // had no merchant account of its own. There is no general giving campaign on
  // the new account, so this is the organisation's home page — the shape the
  // seed had before a campaign was pasted over it. Being a value in a row is
  // still the point: the next move is a field, not a deploy.
  giveUrl: 'https://secure.myvanco.com/L-ZZ7H/home',
  /*
   * The three campaigns in the school's own Vanco organisation (#303,
   * ADR-0023), seeded rather than left blank for the office to fill in. A blank
   * link renders the check instruction for that fee, so shipping blank would
   * silently withdraw online payment from the site until somebody logged into
   * the admin — the wrong failure mode for a cutover.
   *
   * The study hall is stored and rendered nowhere: the site has never charged
   * it on the application page, and the handbook contradicts itself about the
   * amount (#51). Capturing the URL now is cheaper than finding it again later.
   */
  registrationFeesUrl: 'https://secure.myvanco.com/L-ZZ7H/campaign/C-16GQ2',
  classFeesUrl: 'https://secure.myvanco.com/L-ZZ7H/campaign/C-16GQ0',
  studyHallFeesUrl: 'https://secure.myvanco.com/L-ZZ7H/campaign/C-16GQ4',
} as const;

export const MIGRATIONS: readonly Migration[] = [
  {
    id: '0001-admin-and-school-details',
    statements: [
      `create table if not exists admin_users (
         id uuid primary key default gen_random_uuid(),
         username text not null unique,
         display_name text not null,
         password_hash text not null,
         created_at timestamptz not null default now()
       )`,
      `create table if not exists admin_sessions (
         token_hash text primary key,
         user_id uuid references admin_users(id) on delete cascade,
         break_glass boolean not null default false,
         created_at timestamptz not null default now(),
         expires_at timestamptz not null
       )`,
      `create index if not exists admin_sessions_user_id_idx on admin_sessions (user_id)`,
      `create table if not exists school_details (
         id integer primary key,
         address text not null,
         phone text not null,
         email text not null,
         school_year_start date not null,
         mission text not null,
         vision text not null,
         give_url text not null,
         last_edited_by text,
         last_edited_at timestamptz,
         constraint school_details_singleton check (id = 1)
       )`,
      `insert into school_details (id, address, phone, email, school_year_start, mission, vision, give_url)
       values (
         1,
         ${literal(SEEDED_SCHOOL_DETAILS.address)},
         ${literal(SEEDED_SCHOOL_DETAILS.phone)},
         ${literal(SEEDED_SCHOOL_DETAILS.email)},
         ${literal(SEEDED_SCHOOL_DETAILS.schoolYearStart)},
         ${literal(SEEDED_SCHOOL_DETAILS.mission)},
         ${literal(SEEDED_SCHOOL_DETAILS.vision)},
         ${literal(SEEDED_SCHOOL_DETAILS.giveUrl)}
       )
       on conflict (id) do nothing`,
    ],
  },
  {
    id: '0002-courses',
    statements: [
      `create table if not exists courses (
         slug text primary key,
         title text not null,
         description text not null,
         stages text[] not null,
         days text[] not null,
         start_time text not null,
         end_time text not null,
         enrolment text not null,
         weeks integer not null,
         dates text[] not null,
         age_label text not null,
         age_min integer,
         age_max integer,
         rate_tier text not null,
         credit text,
         required_text text,
         optional_text text,
         materials_to_buy text,
         materials_fee integer,
         materials_fee_note text,
         assessment_fee integer,
         assessment_fee_note text,
         prerequisites text not null,
         instructor text not null,
         constraint courses_age_range_is_whole check (
           (age_min is null) = (age_max is null) and (age_min is null or age_min <= age_max)
         )
       )`,
      // Note what the check constraint says: a course either publishes a whole
      // numeric range or publishes none. Half a range — a minimum with no
      // maximum — is the shape that would let a course fall out of every age
      // band, which is the failure #22 AC 5 exists to prevent.
      insertCourses(CATALOGUE),
    ],
  },
  {
    /*
     * People, and the catalogue pointing at them instead of at typed names
     * (#26, ADR-0004).
     *
     * 0002 wrote each course's instructor as a string, and by the rule at the
     * top of this file that statement is not edited — it has already run
     * against Neon. So this migration adds the column that replaces it,
     * backfills it by matching those names, and then drops the old one. After
     * it, the only place a person's name exists is the `people` row Jill can
     * edit.
     */
    id: '0003-people',
    statements: [
      `create table if not exists people (
         slug text primary key,
         name text not null,
         role text not null,
         bio text,
         photo text,
         leadership_rank integer,
         last_edited_by text,
         last_edited_at timestamptz
       )`,
      insertPeople(PEOPLE),
      `alter table courses add column if not exists instructor_slug text references people(slug)`,
      /*
       * The backfill, guarded on the old column still being there.
       *
       * Each statement in a migration has to be independently safe to re-run,
       * and this is the one that is not naturally: a run that died between the
       * drop below and recording the migration id would come back to a
       * `courses.instructor` that no longer exists. The guard makes the retry a
       * no-op instead of a wedged database with nobody's hands on it.
       */
      `do $$
       begin
         if exists (
           select 1 from information_schema.columns
           where table_name = 'courses' and column_name = 'instructor'
         ) then
           update courses set instructor_slug = mapping.slug
           from (values ${nameToSlugPairs(PEOPLE)}) as mapping(name, slug)
           where courses.instructor_slug is null and courses.instructor = mapping.name;
         end if;
       end $$`,
      `alter table courses alter column instructor_slug set not null`,
      `alter table courses drop column if exists instructor`,
    ],
  },
  {
    /*
     * Announcements (#27).
     *
     * Note what is *not* here: no board-update column, no "is pinned" flag, no
     * second table for the file. A board update is a row with a PDF attached,
     * so the slot that reads as stale by October has nowhere to come back.
     *
     * The two check constraints say the same thing twice about two different
     * pairs: a link is a URL *and* a name for it, and an attachment is a
     * filename *and* its bytes. Half of either is the shape that renders as a
     * link with no text or a download button that serves nothing.
     */
    id: '0004-announcements',
    statements: [
      `create table if not exists announcements (
         slug text primary key,
         headline text not null,
         body text not null,
         posted_on date not null,
         link_url text,
         link_label text,
         attachment_filename text,
         attachment_bytes bytea,
         last_edited_by text,
         last_edited_at timestamptz,
         constraint announcements_link_is_whole check ((link_url is null) = (link_label is null)),
         constraint announcements_attachment_is_whole
           check ((attachment_filename is null) = (attachment_bytes is null))
       )`,
      insertAnnouncements(SEEDED_ANNOUNCEMENTS),
    ],
  },
  {
    /*
     * Policy documents, and every version of every one of them (#28).
     *
     * The version table is append-only and the composite key says so: a second
     * upload is `(slug, 2)`, not an update of `(slug, 1)`. There is no
     * `on delete` path that a policy row could take without taking its
     * versions with it, which is the only deletion this schema allows at all.
     *
     * `policies_current_is_whole` is the same shape of check as the
     * announcements' attachment one: a policy either has a current version —
     * number, filename and the date it was uploaded — or has none of the three.
     * Two of three is a policies page linking a download that is not there.
     */
    id: '0005-policies',
    statements: [
      `create table if not exists policies (
         slug text primary key,
         title text not null,
         description text not null default '',
         position integer not null,
         signed boolean not null default false,
         current_version integer,
         current_filename text,
         updated_at timestamptz,
         last_edited_by text,
         last_edited_at timestamptz,
         constraint policies_current_is_whole check (
           (current_version is null) = (current_filename is null)
           and (current_version is null) = (updated_at is null)
         )
       )`,
      `create table if not exists policy_versions (
         policy_slug text not null references policies(slug) on delete cascade,
         version integer not null,
         filename text not null,
         bytes bytea not null,
         uploaded_at timestamptz not null default now(),
         uploaded_by text,
         primary key (policy_slug, version)
       )`,
      insertPolicies(SEEDED_POLICIES),
    ],
  },
  {
    /*
     * Money settings, and the terms a family agreed to (#29).
     *
     * Two tables that hold the same columns, and the duplication is the whole
     * decision (ADR-0006). `agreed_terms` copies the numbers rather than
     * pointing at the settings row, so a fee corrected in October cannot reach
     * back and change what an August family agreed to pay.
     *
     * The singleton check is the same shape as `school_details`': there is one
     * school, and there is one set of numbers it charges.
     */
    id: '0006-money-settings',
    statements: [
      `create table if not exists money_settings (
         id integer primary key,
         standard_rate integer not null,
         high_school_credit_rate integer not null,
         registration_fee integer not null,
         class_deposit integer not null,
         late_fee integer not null,
         study_hall_fee integer not null,
         instalment_dates text[] not null,
         refund_terms text not null,
         deposit_credited_against_tuition boolean not null default true,
         notification_addresses text[] not null,
         last_edited_by text,
         last_edited_at timestamptz,
         constraint money_settings_singleton check (id = 1),
         constraint money_settings_amounts_are_sane check (
           standard_rate > 0 and high_school_credit_rate > 0
           and registration_fee >= 0 and class_deposit >= 0
           and late_fee >= 0 and study_hall_fee >= 0
         ),
         constraint money_settings_four_instalments
           check (array_length(instalment_dates, 1) = ${SEEDED_MONEY_SETTINGS.instalmentDates.length}),
         constraint money_settings_has_a_recipient
           check (array_length(notification_addresses, 1) >= 1)
       )`,
      insertMoneySettings(SEEDED_MONEY_SETTINGS),
      `create table if not exists agreed_terms (
         id uuid primary key default gen_random_uuid(),
         family_name text not null,
         agreed_at timestamptz not null default now(),
         standard_rate integer not null,
         high_school_credit_rate integer not null,
         registration_fee integer not null,
         class_deposit integer not null,
         late_fee integer not null,
         study_hall_fee integer not null,
         instalment_dates text[] not null,
         refund_terms text not null,
         deposit_credited_against_tuition boolean not null,
         notification_addresses text[] not null
       )`,
    ],
  },
  {
    /*
     * The school year, and the one-off events beside it (#23).
     *
     * Three tables for the year rather than one wide row, and the shape is the
     * ticket: a term is one track's own start date and week count, a closure is
     * a date with no track at all, and the 112 meeting dates are computed from
     * the two (`calendar/year.ts`). A stored list of dates would be the five
     * hand-made PDFs again, in a database.
     *
     * Seeded with the 2026–27 year the school has already published, like the
     * courses and the policies are — with the two corrections its own sheets
     * need, both recorded beside the data in `calendar/year.ts`.
     */
    id: '0007-school-year-and-events',
    statements: [
      `create table if not exists school_year (
         id integer primary key,
         label text not null,
         last_edited_by text,
         last_edited_at timestamptz,
         constraint school_year_singleton check (id = 1)
       )`,
      `create table if not exists school_year_terms (
         semester text not null,
         track text not null,
         first_class_date date not null,
         weeks integer not null,
         primary key (semester, track),
         constraint school_year_terms_semester check (semester in ('fall', 'spring')),
         constraint school_year_terms_track
           check (track in (${DAY_TRACKS.map(literal).join(', ')})),
         constraint school_year_terms_has_weeks check (weeks >= 1)
       )`,
      `create table if not exists school_year_closures (
         closed_on date primary key,
         label text not null,
         constraint school_year_closures_is_named check (length(trim(label)) > 0)
       )`,
      `create table if not exists calendar_events (
         slug text primary key,
         held_on date not null,
         title text not null,
         start_time text,
         place text,
         note text,
         last_edited_by text,
         last_edited_at timestamptz,
         constraint calendar_events_time_is_a_time
           check (start_time is null or start_time ~ '^[0-2][0-9]:[0-5][0-9]$')
       )`,
      `insert into school_year (id, label) values (1, ${literal(SEEDED_SCHOOL_YEAR.label)})
       on conflict (id) do nothing`,
      insertTerms(SEEDED_SCHOOL_YEAR.terms),
      insertClosures(SEEDED_SCHOOL_YEAR.closures),
    ],
  },
  {
    /*
     * The course editor (#24): the ticked enrolment units, and the stamp.
     *
     * `enrolment_units` is what a family may actually buy, as distinct from the
     * existing `enrolment` — the course's *shape*, which drives pricing and the
     * duration line. The backfill is deliberately conservative: every course
     * starts purchasable only as its own shape, so the nine year courses that
     * publish a semester price get `['year']` until Jill ticks the semesters
     * herself. Admin data, not inference — the site must not guess a $420
     * offering into existence.
     *
     * The stamp columns arrive here because this is the migration that makes
     * courses editable at all; before it, every row was the seed's.
     */
    id: '0008-course-editor',
    statements: [
      `alter table courses add column if not exists enrolment_units text[]`,
      `update courses set enrolment_units = array[enrolment] where enrolment_units is null`,
      `alter table courses alter column enrolment_units set not null`,
      /*
       * Guarded the way 0003's backfill is: `add constraint` has no
       * `if not exists`, and each statement must survive a re-run.
       */
      `do $$
       begin
         if not exists (
           select 1 from pg_constraint where conname = 'courses_enrolment_units_are_units'
         ) then
           -- cardinality, not array_length: array_length('{}', 1) is null, and
           -- a null check passes — the empty list would slip straight through.
           alter table courses add constraint courses_enrolment_units_are_units check (
             enrolment_units <@ array[${ENROLMENT_UNITS.map(literal).join(', ')}]::text[]
             and cardinality(enrolment_units) >= 1
           );
         end if;
       end $$`,
      `alter table courses add column if not exists last_edited_by text`,
      `alter table courses add column if not exists last_edited_at timestamptz`,
    ],
  },
  {
    /*
     * The inquiries (#25).
     *
     * A table rather than an email alone, because an email is not a store: the
     * school's copy has to survive a spam filter, and the application flow
     * pre-fills from these rows. The four delivery columns are what make a
     * failed notification visible on the admin screen rather than only in a log.
     */
    id: '0009-inquiries',
    statements: [
      `create table if not exists inquiries (
         id uuid primary key default gen_random_uuid(),
         name text not null,
         email text not null,
         ages text not null,
         message text not null default '',
         received_at timestamptz not null default now(),
         notified_at timestamptz,
         notification_error text,
         confirmed_at timestamptz,
         confirmation_error text
       )`,
      // The one read this table has is "newest first", on every render of the
      // admin screen.
      `create index if not exists inquiries_received_at_idx on inquiries (received_at desc)`,
    ],
  },
  {
    /*
     * The applications (#31).
     *
     * Read the column list for what it does **not** have: no date of birth, no
     * address, no allergies, no medical conditions, no evaluation history, no
     * custody arrangement. Six things the school's live Google Form asks for
     * and this table refuses, because the site collects a name, an age and the
     * classes and the rest is paper signed at enrolment. A migration that adds
     * one of them back is the change to argue about, which is why they are
     * named here rather than merely absent — and the argument is ADR-0007's.
     *
     * `agreed_terms_id` is the join #29 built `agreed_terms` for: the fees this
     * family applied at, frozen in the same submit that wrote this row.
     *
     * The children are a second table because a child has fields and one of
     * them is itself a list. `on delete cascade`, so a deleted application
     * takes its children with it rather than leaving them behind — the one
     * deletion path this schema allows anywhere.
     */
    id: '0010-applications',
    statements: [
      `create table if not exists applications (
         id uuid primary key default gen_random_uuid(),
         family_name text not null,
         email text not null,
         received_at timestamptz not null default now(),
         flagged boolean not null default false,
         objections text not null default '',
         statement_version text not null,
         faith text[] not null,
         agreed_terms_id uuid references agreed_terms(id)
       )`,
      `create table if not exists application_children (
         application_id uuid not null references applications(id) on delete cascade,
         position integer not null,
         name text not null,
         age text not null,
         offering_keys text[] not null,
         primary key (application_id, position)
       )`,
      // The one read this table has is "newest first", on the admin screen.
      `create index if not exists applications_received_at_idx on applications (received_at desc)`,
    ],
  },
  {
    /*
     * The school's side of the application (#32).
     *
     * Two axes, and the column list is where that decision becomes structural.
     * `status` is where the application is; the three `payment_*` columns are
     * where the money is; nothing joins them, so moving one cannot move the
     * other.
     *
     * **There is no `overdue` written anywhere.** A cheque past its grace
     * period is overdue because `payment_since` says so, computed on read
     * (`paymentStatusNow`). The alternative is a nightly job that writes the
     * word, and a nightly job that stops running leaves the school looking at a
     * screen that says every cheque is fine (ADR-0008).
     *
     * There is also **no `supersedes` column**, and its absence is the AC 1
     * decision: a second application is reconciled in the tally, by family,
     * child and course, at read time. A pointer written at submission would
     * decide "is this the same family?" once, on the family's own spelling of
     * their name, and be wrong for ever after.
     *
     * The defaults backfill the rows #31 already wrote: every one of them was a
     * real submission awaiting a real cheque, and `payment_since` starts at the
     * day they applied.
     */
    id: '0011-application-lifecycle',
    statements: [
      `alter table applications add column if not exists status text not null default 'submitted'`,
      `alter table applications add column if not exists payment_mode text not null default 'cheque'`,
      `alter table applications add column if not exists payment_status text not null default 'awaiting'`,
      `alter table applications add column if not exists payment_since timestamptz`,
      `alter table applications add column if not exists notified_at timestamptz`,
      `alter table applications add column if not exists notification_error text`,
      `alter table applications add column if not exists confirmed_at timestamptz`,
      `alter table applications add column if not exists confirmation_error text`,
      `update applications set payment_since = received_at where payment_since is null`,
    ],
  },
  {
    /*
     * The Code of Conduct and Handbook agreements (#71).
     *
     * One column, and an array like `faith` rather than four columns, because
     * an unanswered question has to be able to be absent: a null column would
     * read as a "no", which is an answer the family did not give.
     * Each cell carries the policy version it was answered against, so the
     * question "what did the family who enrolled in August sign?" survives the
     * next upload.
     *
     * The default backfills every row #31 and #32 wrote: none of them were ever
     * asked, and an empty array says exactly that.
     */
    id: '0012-application-agreements',
    statements: [
      `alter table applications add column if not exists agreements text[] not null default '{}'`,
    ],
  },
  {
    /*
     * The four staff portraits the school supplied (#99).
     *
     * 0003 seeded every person with a null photo, and `insertPeople` is
     * `on conflict do nothing`, so re-running it would not fill them in — the
     * rows already exist. This is an update, appended, because the live
     * database has Jill's edits in it and the seed is only the starting point.
     *
     * Guarded on the photo still being null so it cannot overwrite a portrait
     * swapped from the admin later: the seed's path is the default, not the
     * truth. Matched on slug, one statement, idempotent on re-run.
     *
     * A fresh database gets the same four paths one migration earlier, out of
     * `insertPeople(PEOPLE)`, and then finds nothing to do here. That is the
     * point of the guard rather than a coincidence: the two databases agree
     * whichever route they took.
     */
    id: '0013-staff-portraits',
    statements: [updatePhotos(PEOPLE)],
  },
  {
    /*
     * The one seeded sentence that reads British (#114).
     *
     * The house style is that the words a family reads are American, and the
     * Weis Markets announcement 0004 seeded says "you are in the programme for
     * the school year". Correcting `SEEDED_ANNOUNCEMENTS` alone would fix a
     * fresh database and leave Neon reading the old word for ever: 0004 is
     * `on conflict do nothing`, and its row is already there. So the correction
     * is appended here, the way the portraits were, rather than edited into a
     * migration that has already run.
     *
     * A `replace` of the word rather than an overwrite of the body, because
     * this is Jill's row to edit: rewriting the whole sentence would throw away
     * whatever she has since typed into it. Matched on slug, idempotent — a
     * second run finds no "programme" left to replace, and so does a fresh
     * database, which got the American wording out of the seed one migration
     * earlier.
     */
    id: '0014-announcement-house-style',
    statements: [
      // The slug interpolates last on purpose. The scanner reads a template
      // literal in the segments its `${…}` holes leave behind, and a trailing
      // `and body like …` is three plain words with no SQL keyword in front of
      // them — prose, as far as it can tell, holding the very word this
      // statement exists to remove.
      `update announcements
         set body = replace(body, 'programme', 'program')
         where body like '%programme%'
           and slug = ${literal('2026-07-01-fundraising-for-pharos-through-weis-markets')}`,
    ],
  },
  {
    /*
     * The seeded dates, in American order (#112).
     *
     * The same argument 0014 makes about a word, made about a date. 0004 is
     * `on conflict do nothing`, so rewording `SEEDED_ANNOUNCEMENTS` fixes a
     * fresh database and leaves every migrated one saying "met on 1 July" and
     * "Monday 31 August" — an order no spelling scan can see, because there is
     * no British *word* in it.
     *
     * `replace` rather than an overwrite, and guarded on the old text still
     * being there, because these are Jill's rows to edit: a sentence she has
     * since retyped is hers and not this migration's to discard.
     *
     * The Senators slug moves with its headline, because
     * `announcementSlug(postedOn, headline)` is what a slug *is* here and
     * `announcement.test.ts` holds the seed to that. Nothing published links to
     * the old address: the slug is an anchor and a PDF path on the news page,
     * and that row has no file.
     */
    id: '0015-announcement-dates-in-american-order',
    statements: [
      `update announcements
         set body = replace(replace(body, 'met on 1 July', 'met on July 1'),
                            'Monday 31 August', 'Monday, August 31')
       where slug = '2026-07-01-school-board-update-july-2026'
         and body like '%met on 1 July%'`,
      `update announcements
         set slug = '2026-07-01-senators-game-fundraiser-july-24',
             headline = 'Senators game fundraiser, July 24',
             body = replace(body, 'game on 24 July', 'game on July 24')
       where slug = '2026-07-01-senators-game-fundraiser-24-july'
         and headline = 'Senators game fundraiser, 24 July'`,
    ],
  },
  {
    /*
     * The home page's announcement banner (#15).
     *
     * Four columns on the singleton the office already edits, rather than a
     * table: there is one banner, and school details is the screen whose save
     * path already revalidates every published page — which is the whole point
     * of the ticket, a change visible without a deploy.
     *
     * Defaulted off with empty words, so the migration lands on the live
     * database without putting a bar on the home page a moment before anyone
     * has written one. The date is the one column with no default: null is
     * "never used", and a placeholder date is a date somebody ships.
     */
    id: '0016-home-banner',
    statements: [
      `alter table school_details add column if not exists banner_enabled boolean not null default false`,
      `alter table school_details add column if not exists banner_message text not null default ''`,
      `alter table school_details add column if not exists banner_date date`,
      `alter table school_details add column if not exists banner_link text not null default ''`,
    ],
  },
  {
    /*
     * Paying the registration fee online (#111).
     *
     * Empty rather than seeded with the church's Vanco org, which is what
     * `give_url` already holds: giving and registration are two destinations
     * inside one Vanco account, and guessing the second from the first is how
     * a family's registration fee lands in the offering. The Apply page shows
     * no online option until the office pastes the page in, which is the
     * behaviour the ticket asks for and also the safe one.
     */
    id: '0017-registration-payment-url',
    statements: [
      `alter table school_details add column if not exists registration_url text not null default ''`,
    ],
  },
  {
    /*
     * The Chick-fil-A fundraiser, and the Texas Roadhouse night it replaced
     * (#146).
     *
     * An insert and a delete, and the delete is the unusual one: nothing else on
     * this site removes an announcement, because an announcement that has aged
     * out is only history (`calendar/store.ts`). This row is not history. It
     * announces a Texas Roadhouse night "planned for August" that the school
     * replaced with the fundraiser above — a future event that is not happening,
     * which is the one thing a notice can become that leaving it up would make
     * the site say. Deleted rather than reworded, because the replacement is an
     * event on the calendar and not a second announcement.
     *
     * The delete is unconditional, where every other statement in this file is
     * guarded so an admin edit survives. That is deliberate and it is the
     * uncomfortable half: if Jill has since reworded the row, this discards her
     * wording. A guard on the stamp would leave an edited notice for an event
     * that is not happening standing on the news page, which is the failure the
     * ticket exists to fix — and the wording is not lost work, because what she
     * would have been editing is a notice the school withdrew.
     *
     * **A second event is a second migration, not a second entry in
     * `SEEDED_EVENTS`.** This statement is generated from that array, and the id
     * below is already recorded against Neon: appending to the array would hand
     * a fresh database an event the live one never receives, and the two would
     * disagree for ever. The same hazard 0014 and 0015 describe for the
     * announcements, said here before anybody reaches for the shorter route.
     *
     * Both statements survive a re-run: the insert conflicts on its slug, and
     * the delete finds nothing the second time. A fresh database never had the
     * Texas Roadhouse row at all — `SEEDED_ANNOUNCEMENTS` no longer carries it —
     * and finds nothing to delete, which is the same end state Neon reaches by
     * the longer route.
     */
    id: '0018-chick-fil-a-replaces-texas-roadhouse',
    statements: [
      insertEvents(SEEDED_EVENTS),
      `delete from announcements
       where slug = ${literal('2026-07-01-texas-roadhouse-night-and-bake-sale-in-august')}`,
    ],
  },
  {
    /*
     * The instructor biography the school supplied (#150).
     *
     * The same shape as 0013, and for the same reason: 0003 seeded Mandy Saint
     * with a null bio, `insertPeople` is `on conflict do nothing`, and her row
     * is already in Neon — so putting the text in `PEOPLE` alone would publish
     * it to a fresh database and leave the live one blank for ever.
     *
     * Guarded on the bio still being null, so a paragraph Jill has since typed
     * into the admin is hers and not this migration's to overwrite. The seed's
     * text is the default, not the truth. Read out of `PEOPLE` rather than
     * pasted here, so the two copies cannot drift.
     *
     * A fresh database gets the same paragraph one migration earlier and finds
     * nothing to do here, which is the point of the guard rather than an
     * accident of it.
     */
    id: '0019-mandy-saint-biography',
    statements: [updateBio(PEOPLE, 'mandy-saint')],
  },
  {
    /*
     * The school's Google calendar, mirrored (#153).
     *
     * A table of its own rather than a `source` column on `calendar_events`,
     * argued in ADR-0012. The short of it: the sync replaces the whole of this
     * table every run, and keeping it separate is what makes "the sync never
     * overwrites what an admin typed" structural rather than a `where` clause.
     *
     * Created empty, and deliberately: there is nothing to seed, because the
     * rows are a mirror of a calendar that is read at runtime. A database with
     * this table empty is a database whose sync has not run yet, which is a
     * true and ordinary state — the calendar page shows the admin's own events
     * and says nothing about Google either way.
     *
     * `synced_at` is not null and is not a stamp. Nobody saved these rows, so
     * there is no actor to name; what the column records is when the calendar
     * was last read, which is what tells an operator whether the mirror is
     * fresh. The same check on `start_time` that `calendar_events` carries,
     * because the two feed one list on one page.
     */
    id: '0020-synced-google-calendar-events',
    statements: [
      `create table if not exists synced_events (
         uid text primary key,
         held_on date not null,
         title text not null,
         start_time text,
         place text,
         note text,
         synced_at timestamptz not null,
         constraint synced_events_is_titled check (length(trim(title)) > 0),
         constraint synced_events_time_is_a_time
           check (start_time is null or start_time ~ '^[0-2][0-9]:[0-5][0-9]$')
       )`,
      // The page and the feed both read this in date order and nothing reads it
      // by uid but the sync itself.
      `create index if not exists synced_events_held_on on synced_events (held_on)`,
    ],
  },
  {
    /*
     * The seeded Chick-fil-A row, withdrawn in favour of the school's own (#153).
     *
     * The school's Google calendar holds the same fundraiser on the same day,
     * and holds it better: `20260819T210000Z` is five in the afternoon in Enola,
     * which is the hour a family actually needs and the hour the seed had to
     * leave blank. Once the sync runs, keeping both would put two Chick-fil-A
     * entries on one date on the calendar page — the contradictory pair AC 5 is
     * about — and nothing dedupes them, because two fundraisers in a fortnight
     * is an ordinary week at this school and a rule that hid the second would
     * hide it invisibly.
     *
     * **Guarded on "still exactly as seeded".** Every column is matched against
     * what 0018 inserted and the stamp must still be null. If Jill has touched
     * this row it is hers, this finds nothing, and the duplicate is one she can
     * see and remove herself — in the admin, which is the half she owns. That is
     * the opposite guard from 0018's own delete, and deliberately: 0018 removed
     * a notice that had become *false*, where this removes one that has merely
     * been superseded by a better copy of the same true thing.
     *
     * Re-running finds nothing the second time. A database seeded after this
     * migration lands still receives the row from 0018 and still loses it here,
     * which is the same end state by the longer route.
     */
    id: '0021-google-supersedes-the-seeded-fundraiser',
    statements: [deleteUneditedSeededEvent(SEEDED_EVENTS, '2026-08-19-chick-fil-a-dine-to-donate')],
  },
  {
    /*
     * The online payment link covers tuition too (#187, ADR-0013).
     *
     * A rename, not a new column: the address in it is already the right
     * address — the church's Vanco page — and only what it is understood to
     * cover has changed. Adding `pay_online_url` beside `registration_url`
     * would leave the office with two boxes for one link and the site with a
     * choice about which to believe.
     *
     * Renamed rather than left alone because the column name is the claim.
     * `registration_url` says the link is the registration fee's and nothing
     * else's, which is exactly the sentence #187 exists to stop the site
     * repeating; a name that asserts the old flow puts it back on the page the
     * next time somebody reads the schema for the truth.
     *
     * Guarded on both sides so a re-run is a no-op and a fresh database — which
     * reaches this having just created `registration_url` in 0017 — takes the
     * same route the live one does.
     */
    id: '0022-one-online-payment-covers-tuition',
    statements: [
      `do $$
       begin
         if exists (
              select 1 from information_schema.columns
              where table_schema = current_schema()
                and table_name = 'school_details' and column_name = 'registration_url'
            ) and not exists (
              select 1 from information_schema.columns
              where table_schema = current_schema()
                and table_name = 'school_details' and column_name = 'pay_online_url'
            )
         then
           alter table school_details rename column registration_url to pay_online_url;
         end if;
       end $$`,
      // Belt and braces, for a database that somehow has neither column: the
      // page reads this row on every render and a missing column is a 500.
      `alter table school_details add column if not exists pay_online_url text not null default ''`,
    ],
  },
  {
    /*
     * What the family was shown, frozen onto the application (#259).
     *
     * The Applications screen and the class tally read a child's classes out of
     * the live catalogue, so a course renamed changed a submitted application
     * and a course removed made one vanish out of it. This column is the freeze
     * that ends that: written once at submit, never updated.
     *
     * Existing rows default to empty and are **not** backfilled — there is no
     * honest title to recover for them, and the reader falls back to the slug
     * out of the key.
     */
    id: '0023-application-offering-titles',
    statements: [
      `alter table application_children
         add column if not exists offering_titles text[] not null default array[]::text[]`,
    ],
  },
  {
    /*
     * A policy's documents survive the policy (#260, ADR-0021).
     *
     * 0005 gave `policy_versions` a foreign key to `policies` with
     * `on delete cascade`, and said in as many words that no `on delete` path
     * could take a policy without taking its versions too. That is now the one
     * thing standing between the admin and a delete it is entitled to have, and
     * it is standing there in the most damaging possible way: an application
     * records its agreements as text — `handbook=parent@3`, no foreign key — so
     * a cascade would silently destroy the document a family was given while
     * leaving the record that names it intact.
     *
     * So the constraint goes entirely rather than being softened. `set null` is
     * unavailable to a not-null column that is half the primary key, and
     * `no action` would refuse exactly the delete the school is asking for. A
     * version row is the same kind of thing an agreement cell already is: a
     * permanent record naming a slug and a number, which goes on resolving
     * whether or not anything still owns that slug.
     *
     * **This ships in the same commit as the delete on purpose.** Dropping the
     * cascade alone is inert; a delete alone destroys retained documents on the
     * first press. Neither half can arrive without the other.
     *
     * Dropped by lookup rather than by name because the constraint was created
     * unnamed, so its name is whatever Postgres minted — and the loop makes the
     * statement a no-op on a second run and on a database that never had it.
     * Narrowed to keys pointing at `policies` rather than to every foreign key
     * on the table: there is only one today, and a migration that says "drop
     * whatever is there" would quietly take a later one with it.
     */
    id: '0024-a-policys-documents-survive-the-policy',
    statements: [
      `do $$
       declare
         orphaning text;
       begin
         for orphaning in
           select con.conname
             from pg_constraint con
             join pg_class rel on rel.oid = con.conrelid
             join pg_namespace nsp on nsp.oid = rel.relnamespace
            where con.contype = 'f'
              and rel.relname = 'policy_versions'
              and nsp.nspname = current_schema()
              and con.confrelid = to_regclass('policies')
         loop
           execute format('alter table policy_versions drop constraint %I', orphaning);
         end loop;
       end $$`,
    ],
  },
  {
    /*
     * A course may name no instructor (#257).
     *
     * 0002 created the column as a name and 0003 made it a `not null` foreign
     * key, which left the school unable to type in a class it means to run and
     * has not staffed yet. Dropping the constraint is the whole migration: no
     * row is touched, so every course keeps the instructor it has, and null
     * becomes what it should always have been — a class the school has not
     * decided about, rendered as an absence rather than as a name.
     *
     * Preview, Production and Development are one Neon endpoint here, so this
     * runs against the live database the moment it is applied. It is safe in
     * both directions, which is what makes shipping it beside the code that
     * reads a null honest rather than lucky: dropping a constraint only widens
     * what the column accepts, every existing row keeps the instructor it has,
     * and the first null appears only when somebody in the admin saves a class
     * without one — which the deployed code by then already renders.
     *
     * `drop not null` on a column that is already nullable is a no-op rather
     * than an error, so the statement survives a re-run unguarded.
     */
    id: '0025-a-course-may-name-no-instructor',
    statements: [`alter table courses alter column instructor_slug drop not null`],
  },
  {
    /*
     * Retiring a course, and — one ticket later — a person (#263).
     *
     * One nullable timestamp on each of the two tables, in one migration,
     * because they are one column asked of two records: the school is not
     * running this class now, the school is not listing this instructor now.
     * Retiring the person is a separate ticket and reads this same column; it
     * arrives here so that ticket ships without a second migration against a
     * live database, which is the half of a schema change that has to be
     * watched.
     *
     * A timestamp rather than a flag, and nullable rather than defaulted,
     * because both halves carry meaning that a boolean throws away: **when**
     * the school stopped is the question the office asks, and null is the live
     * state — so every row either table already holds is live, which is exactly
     * what they all are. There is no backfill for the same reason.
     *
     * Nothing is dropped, renamed or made not-null, so a re-run is a no-op and
     * a rollback is a column nobody reads.
     */
    id: '0026-retiring-a-course-or-a-person',
    statements: [
      `alter table courses add column if not exists retired_at timestamptz`,
      `alter table people add column if not exists retired_at timestamptz`,
    ],
  },
  {
    /*
     * The giving page, with the family's figures on it (#265).
     *
     * Empty for every existing row and empty for new ones, which is the state
     * this ships in — the link the Apply page renders is unchanged until the
     * office pastes a template in.
     */
    id: '0027-the-giving-link-carries-the-amount',
    statements: [
      `alter table school_details
         add column if not exists giving_link_template text not null default ''`,
    ],
  },
  {
    /*
     * The name of a deleted policy, so its documents are not orphans (#269).
     *
     * 0024 made a policy's versions outlive the policy, which is the behaviour
     * the school needs and which leaves the export shipping PDFs under a slug
     * nothing in the archive names. This table holds the two facts that make
     * them attributable — the title and the slug — written by the delete.
     *
     * The second statement is for the policies already deleted between 0024 and
     * this: their titles went with their rows and cannot be recovered, so the
     * slug stands in for one. A made-up sentence would be worse than a slug,
     * and no name at all is what this ticket exists to stop. It touches only
     * slugs that have versions and have no policy, so it is a no-op on every
     * database where nobody has deleted a policy yet — which is all of them
     * unless somebody has.
     */
    id: '0028-the-export-names-a-deleted-policy',
    statements: [
      `create table if not exists retired_policies (
         slug text primary key,
         title text not null,
         retired_at timestamptz not null default now()
       )`,
      `insert into retired_policies (slug, title)
         select distinct v.policy_slug, v.policy_slug
           from policy_versions v
          where not exists (select 1 from policies p where p.slug = v.policy_slug)
       on conflict (slug) do nothing`,
    ],
  },
  {
    /*
     * The Give link moves to the school's own Vanco organisation (#302).
     *
     * The seed above now names `L-ZZ7H`, which settles every database stood up
     * from here on and settles nothing about the live one, where a donation
     * from the footer or the support page still lands in the host church's
     * account. That is the bug, and a seed cannot reach it.
     *
     * **Guarded on the organisation and not on the exact address**, which is
     * the one judgement in here. The live row does not hold what 0001 seeded:
     * somebody pasted a campaign inside the church's org over it in August,
     * so a guard demanding the seeded home page character for character would
     * have matched nothing and shipped the bug. What every address under
     * `/YH8R/` has in common is the thing this ticket is about — it is the
     * wrong merchant account — so the organisation is what the guard asks
     * about.
     *
     * A link pointing anywhere else is left alone: that is the office having
     * chosen a destination, and the whole argument for this being a column is
     * that they can. A re-run finds nothing, and so does a fresh database,
     * which reaches here already holding the new address.
     *
     * The fee links are **not** touched. `pay_online_url` holds an address in
     * the same wrong organisation, but it is a different destination with its
     * own campaigns and its own ticket (#303); moving it from here would guess
     * a campaign path from an organisation id, which is how a registration fee
     * lands in the offering.
     */
    id: '0029-the-give-link-moves-to-the-schools-own-account',
    statements: [
      `update school_details
          set give_url = ${literal(SEEDED_SCHOOL_DETAILS.giveUrl)}
        where give_url like 'https://secure.myvanco.com/YH8R/%'
           or give_url = 'https://secure.myvanco.com/YH8R'`,
    ],
  },
  {
    /**
     * One fee, one campaign (#303, ADR-0023).
     *
     * `pay_online_url` held one address covering registration, deposits and
     * tuition together, in a campaign belonging to the host church. The school
     * now has its own organisation with a campaign per fee, so the column
     * becomes the class-fee link and two more join it.
     *
     * **Renamed rather than dropped and re-added**, so the live value survives
     * the migration and can be looked at by the guard below rather than being
     * replaced sight unseen. The class fees are what the old column was mostly
     * about — the deposits and the tuition are the bulk of what a family owed
     * through it — so that is where it lands.
     *
     * The three links are then **written**, not left for the office. A blank
     * link renders the check instruction for that fee, so shipping blank would
     * take online payment off the site until somebody logged into the admin.
     *
     * Guarded the way 0029 guarded the Give link: an address in the church's
     * organisation, or an empty box, is overwritten; anything else is the
     * office having chosen a destination, and the argument for these being
     * columns is that they can. A re-run finds nothing to do, and so does a
     * fresh database, which reaches here already holding the new addresses.
     *
     * `giving_link_template` is left exactly as it is. It is empty in
     * production, so nothing today puts an amount on a link, and restructuring
     * one template to cover three campaigns is its own piece of work.
     */
    id: '0030-each-fee-is-paid-into-its-own-campaign',
    statements: [
      // Guarded on both sides, as 0022's rename was, so a re-run is a no-op and
      // a fresh database takes the same route the live one does.
      `do $$
       begin
         if exists (
              select 1 from information_schema.columns
              where table_schema = current_schema()
                and table_name = 'school_details' and column_name = 'pay_online_url'
            ) and not exists (
              select 1 from information_schema.columns
              where table_schema = current_schema()
                and table_name = 'school_details' and column_name = 'class_fees_url'
            ) then
           alter table school_details rename column pay_online_url to class_fees_url;
         end if;
       end $$`,
      `alter table school_details
         add column if not exists class_fees_url text not null default ''`,
      `alter table school_details
         add column if not exists registration_fees_url text not null default ''`,
      `alter table school_details
         add column if not exists study_hall_fees_url text not null default ''`,
      ...[
        ['class_fees_url', SEEDED_SCHOOL_DETAILS.classFeesUrl],
        ['registration_fees_url', SEEDED_SCHOOL_DETAILS.registrationFeesUrl],
        ['study_hall_fees_url', SEEDED_SCHOOL_DETAILS.studyHallFeesUrl],
      ].map(
        ([column, url]) => `update school_details
            set ${column} = ${literal(url!)}
          where ${column} = ''
             or ${column} like 'https://secure.myvanco.com/YH8R/%'
             or ${column} = 'https://secure.myvanco.com/YH8R'`,
      ),
    ],
  },
  {
    /*
     * The inquiry's phone number (#311, ADR-0024).
     *
     * Nullable, and no backfill. Every inquiry taken before this migration has
     * no number and never will — an inquiry is a record of what a family sent,
     * not a row the school edits — so the old rows stay null and the admin
     * renders a dash for them. A default would be inventing a phone number,
     * and a not-null column would need one.
     */
    id: '0031-the-inquiry-captures-a-phone-number',
    statements: [`alter table inquiries add column if not exists phone text`],
  },
  {
    /*
     * The application's phone and household address (#312, ADR-0024).
     *
     * Six nullable columns and no backfill, for #0031's reason: an application
     * is a record of what a family sent, nothing edits one, and the rows taken
     * before this migration have no number and no address and never will. The
     * admin renders a dash for them.
     *
     * **On `applications` and not on `application_children`.** The address is a
     * fact about a household, in the same class as the email column beside it;
     * the per-child bar of ADR-0007 is untouched, and the test in
     * `store.test.ts` still fails on any of these words appearing on the child
     * table.
     */
    id: '0032-the-application-captures-a-phone-and-an-address',
    statements: [
      `alter table applications add column if not exists phone text`,
      `alter table applications add column if not exists street text`,
      `alter table applications add column if not exists street2 text`,
      `alter table applications add column if not exists city text`,
      `alter table applications add column if not exists state text`,
      `alter table applications add column if not exists zip text`,
    ],
  },
  {
    /*
     * Which inquiry an application was filled from (#319, ADR-0025).
     *
     * One nullable column with a foreign key, and no backfill. The join it
     * makes is one the school asks out loud — "did the Marshes ever apply?" —
     * and could not answer since #317 put the pre-filled link in every
     * inquirer's confirmation: most applications now come from an inquiry and
     * nothing said which.
     *
     * **Nullable is not "arrived cold".** Every application taken before this
     * migration has no inquiry recorded and never will, and so does one from a
     * family who typed the form themselves; the two are the same null on
     * purpose, and the admin says nothing rather than claiming either.
     *
     * A real foreign key, because the id is only ever written after the link
     * opened the row it names — an application pointing at an inquiry that
     * does not exist would be a worse answer than no answer.
     */
    id: '0033-the-application-records-the-inquiry-it-came-from',
    statements: [
      `alter table applications add column if not exists inquiry_id uuid references inquiries (id)`,
    ],
  },
  {
    /**
     * #328: the office can mark a class as one the site highlights — a "New
     * this term" badge, the Classes page's box and the home page's section.
     * A boolean, default false, so every existing row is unmarked until ticked.
     * Then the four classes new this spring (Jill's email, 2026-11-30) are
     * ticked once; Drawing and Painting is the Grades 5–8 class only, per the
     * maintainer's ruling. From here on the office ticks and unticks them.
     */
    id: '0034-a-course-can-be-highlighted',
    statements: [
      `alter table courses add column if not exists highlighted boolean not null default false`,
      `update courses set highlighted = true where slug in ('drawing-and-painting-grades-5-8', 'pilgrims-progress-for-kids', 'insect-explorers', 'what-is-a-community')`,
    ],
  },
  {
    /**
     * #329: a course can carry an office-written enrolment note — one line on
     * its card and class page, and one under the offering on the application.
     * Two nullable texts, null rendering nothing. Letter of the Week gets its
     * rolling-enrolment notes once, here; every other course stays without.
     * Copy only: no price or total reads either column.
     */
    id: '0035-a-course-can-carry-an-enrolment-note',
    statements: [
      `alter table courses add column if not exists enrolment_note text`,
      `alter table courses add column if not exists application_note text`,
      `update courses set
         enrolment_note = ${literal(LETTER_OF_THE_WEEK_NOTES.enrolmentNote)},
         application_note = ${literal(LETTER_OF_THE_WEEK_NOTES.applicationNote)}
       where slug = ${literal(LETTER_OF_THE_WEEK_NOTES.slug)}`,
    ],
  },
  {
    /**
     * #330: the office can mark a class closed for this year. It stays listed
     * everywhere, marked as coming back, and the application offers none of
     * its units. A boolean, default false, so every existing row stays open;
     * the office closes classes itself after deploy, so there is no data step.
     */
    id: '0036-a-course-can-be-closed-for-the-year',
    statements: [
      `alter table courses add column if not exists closed boolean not null default false`,
    ],
  },
  {
    /**
     * #334, ADR-0026: a course can prorate for late joiners, and an
     * application freezes the meeting counts it was priced at.
     *
     * The course flag is a boolean, default false; Letter of the Week is
     * switched on once here, and from then on it is the office's box.
     *
     * The counts are one jsonb object per application, `<slug>:<unit>` to
     * `{ remaining, total }`, for the prorated offerings only. Default empty,
     * no backfill: every application sent before this owes full price, which is
     * what an empty object prices to.
     */
    id: '0037-a-course-can-prorate-for-late-joiners',
    statements: [
      `alter table courses add column if not exists prorate boolean not null default false`,
      `update courses set prorate = true where slug = ${literal(LETTER_OF_THE_WEEK_NOTES.slug)}`,
      `alter table applications add column if not exists meeting_counts jsonb not null default '{}'::jsonb`,
    ],
  },
];

/**
 * One seeded biography, as an update rather than an insert.
 *
 * Narrow on purpose: an `updatePhotos`-style sweep of every bio would re-land
 * Jill's, George's and Kathy's alongside it, and those three have been on the
 * live site — and editable in the admin — since 0003.
 */
function updateBio(people: readonly SeedPerson[], slug: string): string {
  const person = people.find((candidate) => candidate.slug === slug);
  if (!person) throw new Error(`No seeded person with the slug "${slug}".`);
  if (person.bio === null) throw new Error(`"${slug}" has no seeded bio to publish.`);

  return `update people set bio = ${literal(person.bio)}
    where slug = ${literal(person.slug)} and bio is null`;
}

/** The events the school has already published, idempotent like every other seed. */
function insertEvents(events: readonly SeedEvent[]): string {
  const values = events
    .map(
      (event) =>
        `(${[
          literal(event.slug),
          literal(event.heldOn),
          literal(event.title),
          nullable(event.startTime),
          nullable(event.place),
          nullable(event.note),
        ].join(', ')})`,
    )
    .join(', ');

  return `insert into calendar_events (slug, held_on, title, start_time, place, note)
    values ${values}
    on conflict (slug) do nothing`;
}

/**
 * Remove a seeded event, but only while it is still exactly what was seeded.
 *
 * Every column is compared against the seed and the stamp must still be null,
 * so the statement is a no-op the moment an admin has edited the row — an edit
 * is the school taking the row over, and a migration that discarded it would be
 * the site overwriting somebody's work on a schedule.
 *
 * `is not distinct from` rather than `=` throughout, because three of the six
 * columns are null in the seed and `null = null` is null, which deletes nothing
 * and would make the guard silently permanent.
 */
function deleteUneditedSeededEvent(events: readonly SeedEvent[], slug: string): string {
  const seeded = events.find((event) => event.slug === slug);
  if (!seeded) throw new Error(`No seeded event with the slug "${slug}".`);

  const matches = [
    `slug = ${literal(seeded.slug)}`,
    `held_on = ${literal(seeded.heldOn)}::date`,
    `title = ${literal(seeded.title)}`,
    `start_time is not distinct from ${nullable(seeded.startTime)}`,
    `place is not distinct from ${nullable(seeded.place)}`,
    `note is not distinct from ${nullable(seeded.note)}`,
    `last_edited_by is null`,
    `last_edited_at is null`,
  ];

  return `delete from calendar_events where ${matches.join(' and ')}`;
}

/**
 * The seeded photographs, as an update rather than an insert.
 *
 * Only the people who have one appear: an entry per null photo would be a
 * statement that says `set photo = null where photo is null`.
 */
function updatePhotos(people: readonly SeedPerson[]): string {
  const photographed = people.filter((person) => person.photo !== null);
  const values = photographed
    .map((person) => `(${literal(person.slug)}, ${nullable(person.photo)})`)
    .join(', ');

  return `update people set photo = supplied.photo
    from (values ${values}) as supplied(slug, photo)
    where people.slug = supplied.slug and people.photo is null`;
}

/** The eight terms of the published year, idempotent like every other seed. */
function insertTerms(terms: readonly Term[]): string {
  const values = terms
    .map(
      (term) =>
        `(${[
          literal(term.semester),
          literal(term.track),
          literal(term.firstClassDate),
          String(term.weeks),
        ].join(', ')})`,
    )
    .join(', ');

  return `insert into school_year_terms (semester, track, first_class_date, weeks)
    values ${values}
    on conflict (semester, track) do nothing`;
}

/** The days the school is closed, as published — see `calendar/year.ts`. */
function insertClosures(closures: readonly Closure[]): string {
  const values = closures
    .map((closure) => `(${literal(closure.date)}, ${literal(closure.label)})`)
    .join(', ');

  return `insert into school_year_closures (closed_on, label)
    values ${values}
    on conflict (closed_on) do nothing`;
}

/** The school's own figures, seeded like everything else it already publishes. */
function insertMoneySettings(settings: MoneySettings): string {
  return `insert into money_settings (
      id, standard_rate, high_school_credit_rate, registration_fee, class_deposit,
      late_fee, study_hall_fee, instalment_dates, refund_terms,
      deposit_credited_against_tuition, notification_addresses
    ) values (
      1,
      ${settings.rates.standard},
      ${settings.rates.highSchoolCredit},
      ${settings.registrationFee},
      ${settings.classDeposit},
      ${settings.lateFee},
      ${settings.studyHallFee},
      ${textArray(settings.instalmentDates)},
      ${literal(settings.refundTerms)},
      ${settings.depositCreditedAgainstTuition},
      ${textArray(settings.notificationAddresses)}
    )
    on conflict (id) do nothing`;
}

/**
 * The four published policies, seeded without their files.
 *
 * Bytes stay out of the migration for the same reason the board update's do:
 * 564 KB of base64 across four documents would be read into memory on every
 * cold start of the server bundle. `npm run db:seed` attaches them from
 * `docs/mirror/pdf/`, which is where the school's own published PDFs already
 * are, and does it as version 1 with a real upload date.
 *
 * Until it runs, the four rows exist and the policies page shows none of them
 * — a policy is published by its file, not by its row (`publishedPolicies`).
 */
function insertPolicies(list: readonly SeedPolicy[]): string {
  const values = list
    .map(
      (policy) =>
        `(${[
          literal(policy.slug),
          literal(policy.title),
          literal(policy.description),
          String(policy.position),
          policy.signed ? 'true' : 'false',
        ].join(', ')})`,
    )
    .join(', ');

  return `insert into policies (slug, title, description, position, signed)
    values ${values}
    on conflict (slug) do nothing`;
}

/**
 * The school's own six, seeded like the courses and the people are.
 *
 * Without bytes. The board update's PDF is 105 KB and would be a base64 blob in
 * the server bundle read on every cold start; `npm run db:seed` attaches it
 * from `docs/mirror/`, on a machine where that directory exists.
 */
function insertAnnouncements(list: readonly SeedAnnouncement[]): string {
  const values = list
    .map(
      (announcement) =>
        `(${[
          literal(announcement.slug),
          literal(announcement.headline),
          literal(announcement.body),
          literal(announcement.postedOn),
          nullable(announcement.linkUrl),
          nullable(announcement.linkLabel),
        ].join(', ')})`,
    )
    .join(', ');

  return `insert into announcements (slug, headline, body, posted_on, link_url, link_label)
    values ${values}
    on conflict (slug) do nothing`;
}

/** Every person as one idempotent insert, for the same reason the courses are. */
function insertPeople(people: readonly SeedPerson[]): string {
  const values = people
    .map(
      (person) =>
        `(${[
          literal(person.slug),
          literal(person.name),
          literal(person.role),
          nullable(person.bio),
          nullable(person.photo),
          number(person.leadershipRank),
        ].join(', ')})`,
    )
    .join(', ');

  return `insert into people (slug, name, role, bio, photo, leadership_rank)
    values ${values}
    on conflict (slug) do nothing`;
}

/** `('Mrs. Mandy Saint', 'mandy-saint'), …` — the backfill's lookup table. */
function nameToSlugPairs(people: readonly SeedPerson[]): string {
  return people.map((person) => `(${literal(person.name)}, ${literal(person.slug)})`).join(', ');
}

/**
 * The whole catalogue as one idempotent insert.
 *
 * Generated from `CATALOGUE` rather than written out as SQL: the seed is
 * authored TypeScript that the tests check against the capture of the live
 * site, and a hand-written copy of it in this file would be a whole-catalogue
 * transcription nobody would ever diff again.
 *
 * One statement rather than one per course because this runs against a fresh
 * in-process PGlite for **every** integration test — a round trip per course per
 * test is a slow suite bought for nothing.
 *
 * `on conflict do nothing`, like every other statement here, so re-running the
 * migration cannot overwrite an edit made to the store.
 */
function insertCourses(courses: readonly Course[]): string {
  return `insert into courses (
      slug, title, description, stages, days, start_time, end_time, enrolment, weeks, dates,
      age_label, age_min, age_max, rate_tier, credit, required_text, optional_text,
      materials_to_buy, materials_fee, materials_fee_note, assessment_fee, assessment_fee_note,
      prerequisites, instructor
    ) values ${courses.map(courseValues).join(', ')}
    on conflict (slug) do nothing`;
}

/** One course as a `values` row, in the column order above. */
function courseValues(course: Course): string {
  const values = [
    literal(course.slug),
    literal(course.title),
    literal(course.description),
    textArray(course.stages),
    textArray(course.days),
    literal(course.start),
    literal(course.end),
    literal(course.enrolment),
    String(course.weeks),
    textArray(course.dates),
    literal(course.ageLabel),
    number(course.ageMin),
    number(course.ageMax),
    literal(course.rateTier),
    nullable(course.credit),
    nullable(course.requiredText),
    nullable(course.optionalText),
    nullable(course.materialsToBuy),
    number(course.materialsFee),
    nullable(course.materialsFeeNote),
    number(course.assessmentFee),
    nullable(course.assessmentFeeNote),
    literal(course.prerequisites),
    /*
     * The name, not the slug — 0002 created an `instructor text` column and
     * this generates the statement that fills it. The catalogue moved to slugs
     * in #26; the seed's own name table is what turns one back into the other,
     * so the SQL 0002 produces is byte-for-byte what Neon already applied.
     * 0003 replaces the column a moment later.
     */
    literal(seededName(seededInstructorOf(course))),
  ];

  return `(${values.join(', ')})`;
}

/**
 * The instructor of a seeded course, which every one of them has.
 *
 * A course may name none since #257, but 0002's column was `not null` and the
 * statement this feeds is the one Neon already applied — so a seed added
 * without an instructor is a fault here rather than a null written into a
 * column that cannot take one.
 */
function seededInstructorOf(course: Course): string {
  if (course.instructorSlug === null) {
    throw new Error(`The seeded course "${course.slug}" names no instructor, and 0002 requires one.`);
  }
  return course.instructorSlug;
}

/** A single-quoted SQL string literal. Only ever called on constants above. */
function literal(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function nullable(value: string | null): string {
  return value === null ? 'null' : literal(value);
}

function number(value: number | null): string {
  return value === null ? 'null' : String(value);
}

function textArray(values: readonly string[]): string {
  return values.length === 0 ? `array[]::text[]` : `array[${values.map(literal).join(', ')}]::text[]`;
}

/** The bookkeeping table the runner uses to decide what still needs applying. */
export const MIGRATIONS_TABLE_DDL = `create table if not exists _migrations (
  id text primary key,
  applied_at timestamptz not null default now()
)`;
