import { asc, desc, eq, inArray, isNotNull } from 'drizzle-orm';

import type { HouseholdAddress } from '../address.js';
import type { FrozenCounts } from '../courses/proration.js';
import type { Db } from '../db/client.js';
import {
  applicationChildren,
  applications,
  inquiries,
  type ApplicationChildRow,
  type ApplicationRow,
} from '../db/schema.js';
import { decodeAgreements, encodeAgreements, type Agreements } from './agreements.js';
import type { ApplicationChild, ApplicationFields, FaithAnswer, FaithAnswers } from './application.js';
import { captureOfferingTitles, decodeOfferingTitles, type ChosenBy } from './chosen-classes.js';
import { splitOfferingKey, type Offering } from './offerings.js';
import {
  APPLICATION_STATES,
  RECORDED_PAYMENT_STATUSES,
  PAYMENT_MODES,
  nextApplicationState,
  nextPayment,
  paymentOnSubmission,
  type ApplicationEvent,
  type ApplicationState,
  type Payment,
  type PaymentEvent,
  type PaymentMode,
  type RecordedPaymentStatus,
} from './lifecycle.js';

/**
 * The applications, as rows (#31).
 *
 * One writer and one reader. The writer takes the family's own words and, with
 * them, two facts the parser cannot know: **which text of the Statement of
 * Faith they were shown**, and the id of the money terms frozen for them in the
 * same submit. Both exist so that nothing the school changes later can rewrite
 * what this family actually agreed to — the same construction `agreed_terms`
 * uses, for the same reason (ADR-0006).
 *
 * `flagged` travels in rather than being recomputed here. It is
 * `isFlagged(values)` at the moment of submission, and a row that recomputed it
 * on read would change its own meaning the day somebody edited the rule.
 *
 * **Nothing here rewrites what a family sent.** The three writers that came
 * with #32 move the two axes and record what became of the emails, and that is
 * the whole of what a second write may touch: the family's own words, their
 * children and their choices are written once and are the record of what they
 * asked for. An application is answered in a conversation, not by editing it.
 */

/**
 * A child on a recorded application: what the family typed, plus the classes
 * as they were **named at submission** (#259).
 *
 * The titles are a decoded `key → title` lookup rather than a list, because
 * that is how every reader wants them, and they are on the record rather than
 * on `ApplicationChild` because the form never posts them: they are a fact the
 * submit knew and the family did not type.
 */
export type RecordedChild = ApplicationChild &
  ChosenBy & {
    /** Empty for a row written before the capture existed. Not backfilled. */
    offeringTitles: Record<string, string>;
  };

/** The inquiry an application was filled from, as its readers name it (#319). */
export type FilledFromInquiry = {
  id: string;
  /** When the family first wrote in. The date the admin prints. */
  receivedAt: Date;
};

/** What was recorded, as the admin and the confirmation read it back. */
export type ApplicationRecord = {
  id: string;
  familyName: string;
  email: string;
  /** `###-###-####`, or empty for a row written before #312. Not backfilled. */
  phone: string;
  /** The household's postal address, or every part empty for a pre-#312 row. */
  address: HouseholdAddress;
  /**
   * The inquiry this application was filled from, or null (#319).
   *
   * The date rides with the id because every reader of the id wants it — the
   * admin names the inquiry an application grew from, and a screen holding a
   * bare uuid would have to go and ask. It is read from the inquiry each time
   * rather than frozen onto the application: nothing edits an inquiry, so there
   * is nothing here to freeze against, which is the opposite of the money terms
   * beside it.
   *
   * Null is the family who arrived without a working link **and** the family
   * who applied before #319 — the two are not distinguishable and neither is
   * "arrived cold". A reader may say which inquiry it came from; none may say
   * that it came from none.
   */
  inquiry: FilledFromInquiry | null;
  receivedAt: Date;
  flagged: boolean;
  objections: string;
  statementVersion: string;
  faith: FaithAnswers;
  /** The two agreements and the policy version each was given against (#71). */
  agreements: Agreements;
  children: RecordedChild[];
  agreedTermsId: string | null;
  /**
   * The meeting counts each prorated offering was priced at (#334, ADR-0026).
   * Empty for every row written before proration, which prices at full.
   */
  meetingCounts: FrozenCounts;
  /** Where the application itself is (#32). Never moved by the payment. */
  state: ApplicationState;
  /** Where the money is. Never moves the state. `overdue` is read, not stored. */
  payment: Payment;
  /** When the school was told. Null means it was not — and the admin says so. */
  notifiedAt: Date | null;
  notificationError: string | null;
  /** When the family was written to, with a confirmation or a refusal notice. */
  confirmedAt: Date | null;
  confirmationError: string | null;
};

/**
 * What the submit knows that the form does not.
 *
 * Not a **stamp** (CONTEXT.md): a stamp is the "last edited by" line an
 * editable record carries, and an application is never edited — the school
 * answers it in a conversation. These are facts true at submission and never
 * again, which is the opposite property.
 */
export type SubmissionFacts = {
  /** `statementVersion()` as the page rendered it, not as it is read back. */
  statementVersion: string;
  /** `isFlagged(values)`, decided at submission. */
  flagged?: boolean;
  /** The frozen money terms, when `recordAgreedTerms` got that far. */
  agreedTermsId?: string | null;
  /**
   * The inquiry the form was filled from, when the link opened one (#319).
   *
   * A submission fact rather than a posted field: the family typed no id, and
   * the page resolved the one in the URL against `getInquiry` before handing it
   * here. Omitted is the ordinary case — a family who arrived cold, or one
   * whose link had expired and who therefore filled the form themselves.
   */
  inquiryId?: string | null;
  /**
   * How the family **said** they would pay, when the form asked (#220).
   *
   * The stated method and nothing more — an `online` row opens awaiting, the
   * same as a cheque, because the giving page tells the site nothing. Omitted
   * means unstated, which reads as a cheque: the office watches the post, which
   * is what it did before anybody was asked.
   */
  paymentMode?: PaymentMode;
  /**
   * The catalogue as the family's picker drew it, for the title capture (#259).
   *
   * Passed in rather than read here, so the titles frozen onto the row are the
   * ones the page actually rendered the checkboxes from — a second read could
   * land on the other side of a republish and freeze a title nobody was shown.
   * Omitted captures nothing, and the reader falls back to the slug.
   */
  offerings?: readonly Offering[];
  /**
   * The meeting counts the server priced each prorated offering at (#334).
   * Frozen here so a later calendar edit never reprices the application.
   * Omitted records none, which reads back as full price.
   */
  meetingCounts?: FrozenCounts;
};

/** Write the application down. Answers with the row's id, which is the receipt. */
export async function createApplication(
  db: Db,
  values: ApplicationFields,
  facts: SubmissionFacts,
  now = new Date(),
): Promise<string> {
  const [row] = await db
    .insert(applications)
    .values({
      familyName: values.familyName,
      email: values.email,
      // As typed, on the application and never on a child (#312, ADR-0024).
      phone: values.phone,
      street: values.address.street,
      street2: values.address.street2,
      city: values.address.city,
      state: values.address.state,
      zip: values.address.zip,
      // Only ever the id of an inquiry the link actually opened (#319) — the
      // column has a foreign key, and an id that opened nothing was never
      // going to be one.
      inquiryId: facts.inquiryId ?? null,
      receivedAt: now,
      flagged: facts.flagged ?? false,
      objections: values.objections,
      statementVersion: facts.statementVersion,
      faith: encodeFaith(values.faith),
      agreements: encodeAgreements(values.agreements),
      agreedTermsId: facts.agreedTermsId ?? null,
      meetingCounts: facts.meetingCounts ?? {},
      /*
       * Submitted, and awaiting the money whichever way it was said to be
       * coming (#32, #220). `paymentOnSubmission` decides both columns, so a
       * row can never open claiming a payment nobody has seen — the office
       * records that by hand, and only after matching it.
       */
      status: 'submitted' satisfies ApplicationState,
      ...paymentColumns(paymentOnSubmission(now, facts.paymentMode)),
    })
    .returning();

  if (!row) throw new Error('The application was not written down.');

  if (values.children.length > 0) {
    await db.insert(applicationChildren).values(
      values.children.map((child, position) => ({
        applicationId: row.id,
        position,
        name: child.name,
        age: child.age,
        offeringKeys: child.offeringKeys,
        // Written here and by nothing else, ever (#259). No update in this
        // module touches this table at all, which is what makes "written once"
        // a property of the code rather than a promise about it.
        offeringTitles: captureOfferingTitles(facts.offerings ?? [], child.offeringKeys),
      })),
    );
  }

  return row.id;
}

/**
 * Every application, newest first, children attached.
 *
 * Newest first for the reason the inquiries are: this list is read to answer
 * today's families. Two queries rather than a join, because a join over a
 * one-to-many returns the parent once per child and the reassembly is the same
 * work with a wider result set.
 */
export async function listApplications(db: Db): Promise<ApplicationRecord[]> {
  const rows = await db.select().from(applications).orderBy(desc(applications.receivedAt));
  if (rows.length === 0) return [];

  const children = await db
    .select()
    .from(applicationChildren)
    .where(
      inArray(
        applicationChildren.applicationId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(applicationChildren.position));

  const inquiries = await inquiriesBehind(db, rows);

  return rows.map((row) => ({
    ...toRecord(row, inquiries),
    children: children.filter((child) => child.applicationId === row.id).map(toChild),
  }));
}

/**
 * The inquiries the given applications were filled from, by id (#319).
 *
 * A second query rather than a join, the way the children are fetched and for
 * the same reason: a join over a table this reads one column of would widen
 * every row of the result to carry a date. Only the ids actually recorded are
 * asked for, so a list with no prefilled applications in it asks nothing at all.
 */
async function inquiriesBehind(
  db: Db,
  rows: readonly ApplicationRow[],
): Promise<Map<string, FilledFromInquiry>> {
  const ids = [...new Set(rows.map((row) => row.inquiryId).filter((id) => id !== null))];
  if (ids.length === 0) return new Map();

  const found = await db
    .select({ id: inquiries.id, receivedAt: inquiries.receivedAt })
    .from(inquiries)
    .where(inArray(inquiries.id, ids));

  return new Map(found.map((row) => [row.id, row]));
}

/**
 * Move the application, and only the application (#32 AC 2).
 *
 * It writes one column. There is no payment argument, no payment default and
 * nothing in the update that could reach the money side — which is the reason
 * the two axes cannot be moved together by accident rather than a promise that
 * nobody will.
 *
 * Null when the move does not exist from where the application is standing: a
 * second click on "Enrol" is an ordinary thing for a person to do.
 */
export async function moveApplication(
  db: Db,
  id: string,
  event: ApplicationEvent,
): Promise<ApplicationState | null> {
  const row = await getApplicationRow(db, id);
  if (!row) return null;

  const state = nextApplicationState(applicationState(row.status), event);
  if (!state) return null;

  await db.update(applications).set({ status: state }).where(eq(applications.id, id));
  return state;
}

/**
 * Move the money, and only the money (#32 AC 2).
 *
 * The mirror of `moveApplication`, and deliberately as narrow: three columns,
 * none of them `status`. `since` is restamped on every move, which is what
 * gives a re-expected cheque its own grace period rather than making it overdue
 * the instant it is asked for again.
 */
export async function moveApplicationPayment(
  db: Db,
  id: string,
  event: PaymentEvent,
  now = new Date(),
): Promise<Payment | null> {
  const row = await getApplicationRow(db, id);
  if (!row) return null;

  const payment = nextPayment(paymentOf(row), event, now);
  if (!payment) return null;

  await db.update(applications).set(paymentColumns(payment)).where(eq(applications.id, id));
  return payment;
}

/**
 * Stamp the row with what became of the two emails.
 *
 * Swallows its own failure, exactly as the inquiry's does and for the same
 * reason: it runs after the application is already safe, and throwing here
 * would turn "the notification did not send" into "the family was told their
 * application was lost".
 */
export async function recordApplicationDelivery(
  db: Db,
  id: string,
  outcome: {
    notified: boolean;
    notificationError?: string;
    confirmed: boolean;
    confirmationError?: string;
  },
  now = new Date(),
): Promise<void> {
  try {
    await db
      .update(applications)
      .set({
        notifiedAt: outcome.notified ? now : null,
        notificationError: outcome.notificationError ?? null,
        confirmedAt: outcome.confirmed ? now : null,
        confirmationError: outcome.confirmationError ?? null,
      })
      .where(eq(applications.id, id));
  } catch {
    // Nothing to do and nothing to say: the application is stored and the
    // emails have already gone or already failed.
  }
}

/**
 * One application, children attached.
 *
 * The admin lists rather than drills in — an application is short enough to
 * read in the list — so this is the by-id reader a screen for one would use,
 * and today it is what the tests read a single row back through. Undefined for
 * anything that is not a row, **including an id that is not an id**, for the
 * reason `getInquiry` guards the same way: a malformed uuid is an error from
 * Postgres rather than an empty result.
 */
export async function getApplication(db: Db, id: string): Promise<ApplicationRecord | undefined> {
  const row = await getApplicationRow(db, id);
  if (!row) return undefined;

  const children = await db
    .select()
    .from(applicationChildren)
    .where(eq(applicationChildren.applicationId, id))
    .orderBy(asc(applicationChildren.position));

  return {
    ...toRecord(row, await inquiriesBehind(db, [row])),
    children: children.map(toChild),
  };
}

/**
 * What an inquiry became: the applications filled from each one (#319).
 *
 * The reverse of `inquiry_id`, asked once for a whole screen rather than once
 * per row, because the inquiries list renders every inquiry and a query each
 * would be a query per family the school has ever heard from.
 *
 * **A list per inquiry, not one application.** A family who applies twice —
 * the resubmission the tally already knows about — asked once, and an answer
 * shaped as a single application would silently drop the second. In the order
 * they were sent, oldest first, because two applications off one inquiry are
 * read as a sequence: the second is the correction, and it goes last.
 *
 * **Whatever became of them.** No filter on `status`: the question is whether
 * this inquiry produced an application at all, and a withdrawn one still did.
 * Filtering here would make the two admin screens disagree the day a state is
 * added.
 *
 * Deliberately narrow: an inquiry is answered on the inquiries screen with a
 * date and a name, and the whole application is a click away on the screen
 * built to read it. Returning records here would attach the children of every
 * application in the database to a screen about questions.
 */
export async function applicationsByInquiry(
  db: Db,
): Promise<Map<string, ApplicationFromInquiry[]>> {
  const rows = await db
    .select({
      id: applications.id,
      inquiryId: applications.inquiryId,
      familyName: applications.familyName,
      receivedAt: applications.receivedAt,
    })
    .from(applications)
    .where(isNotNull(applications.inquiryId))
    .orderBy(asc(applications.receivedAt));

  const byInquiry = new Map<string, ApplicationFromInquiry[]>();
  for (const row of rows) {
    // Narrowed by hand: the `is not null` above is the guarantee, and the
    // column's type does not carry it.
    if (!row.inquiryId) continue;
    const applied = byInquiry.get(row.inquiryId) ?? [];
    applied.push({ id: row.id, familyName: row.familyName, receivedAt: row.receivedAt });
    byInquiry.set(row.inquiryId, applied);
  }
  return byInquiry;
}

/** One application, as the inquiry that led to it names it (#319). */
export type ApplicationFromInquiry = {
  id: string;
  familyName: string;
  receivedAt: Date;
};

/**
 * How many applications named a course, in any unit and in any state (#267).
 *
 * The one question the course delete's confirmation asks, and it is asked of
 * **every** application rather than of the ones that count in the tally: a
 * withdrawn application is still a record of what that family sent, and the
 * sentence the confirmation is about to print — that their applications keep
 * the record of what they chose — is true of all of them.
 *
 * Applications rather than children, because that is what the school would say
 * out loud, and because two children of one family are one family's decision to
 * apply.
 *
 * **The match is made here rather than in SQL**, and the two columns this reads
 * are the whole of what it reads. An offering key is `<slug>:<unit>` inside a
 * text array, so a database-side match would be a `like` against a pattern
 * assembled from a slug — and `splitOfferingKey` is the one reader of that
 * shape everything else in the application already goes through. A pattern that
 * agreed with it today is a second parser waiting to disagree with it later.
 */
export async function countApplicationsForCourse(db: Db, courseSlug: string): Promise<number> {
  const rows = await db
    .select({
      applicationId: applicationChildren.applicationId,
      offeringKeys: applicationChildren.offeringKeys,
    })
    .from(applicationChildren);

  const named = new Set<string>();
  for (const row of rows) {
    const chose = row.offeringKeys.some(
      (key) => splitOfferingKey(key)?.courseSlug === courseSlug,
    );
    if (chose) named.add(row.applicationId);
  }
  return named.size;
}

/** A child row as the record reads it, the frozen titles decoded. */
function toChild(row: ApplicationChildRow): RecordedChild {
  return {
    name: row.name,
    age: row.age,
    offeringKeys: row.offeringKeys,
    offeringTitles: decodeOfferingTitles(row.offeringTitles),
  };
}

async function getApplicationRow(db: Db, id: string): Promise<ApplicationRow | undefined> {
  if (!UUID.test(id)) return undefined;
  const [row] = await db.select().from(applications).where(eq(applications.id, id)).limit(1);
  return row;
}

/** The shape `gen_random_uuid()` produces, which is the only shape worth querying. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A row as the record, minus the children the caller fetches its own way. */
function toRecord(
  row: ApplicationRow,
  inquiries: Map<string, FilledFromInquiry>,
): Omit<ApplicationRecord, 'children'> {
  return {
    id: row.id,
    familyName: row.familyName,
    email: row.email,
    /*
     * Empty rather than null for a row written before #312 (`textField`'s
     * stance: a missing field and a blank one are the same thing), so every
     * reader writes one check instead of two — and `formatAddress` returns
     * nothing for it, which is what puts the dash on the admin screen.
     */
    phone: row.phone ?? '',
    address: {
      street: row.street ?? '',
      street2: row.street2 ?? '',
      city: row.city ?? '',
      state: row.state ?? '',
      zip: row.zip ?? '',
    },
    inquiry: (row.inquiryId ? inquiries.get(row.inquiryId) : undefined) ?? null,
    receivedAt: row.receivedAt,
    flagged: row.flagged,
    objections: row.objections,
    statementVersion: row.statementVersion,
    faith: decodeFaith(row.faith),
    agreements: decodeAgreements(row.agreements),
    agreedTermsId: row.agreedTermsId,
    meetingCounts: row.meetingCounts ?? {},
    state: applicationState(row.status),
    payment: paymentOf(row),
    notifiedAt: row.notifiedAt,
    notificationError: row.notificationError,
    confirmedAt: row.confirmedAt,
    confirmationError: row.confirmationError,
  };
}

/** The payment axis as columns. The one place the three are written together. */
function paymentColumns(payment: Payment) {
  return {
    paymentMode: payment.mode,
    paymentStatus: payment.status,
    paymentSince: payment.since,
  };
}

/**
 * The payment axis as the domain shape.
 *
 * `payment_since` falls back to the day the application arrived, which is what
 * a row written before #32 holds — the cheque was awaited from the moment the
 * family applied, so the grace period was already running.
 */
function paymentOf(row: ApplicationRow): Payment {
  return {
    mode: PAYMENT_MODES.includes(row.paymentMode as PaymentMode)
      ? (row.paymentMode as PaymentMode)
      : 'cheque',
    status: RECORDED_PAYMENT_STATUSES.includes(row.paymentStatus as RecordedPaymentStatus)
      ? (row.paymentStatus as RecordedPaymentStatus)
      : 'awaiting',
    since: row.paymentSince ?? row.receivedAt,
  };
}

/**
 * A stored word as a state.
 *
 * A column of free text read back into a closed set, so a value the schema
 * could hold but the lifecycle does not know — a hand-edited row, a state
 * removed in a later version — reads as `submitted` rather than making every
 * screen that lists applications throw. Being visible and wrong beats being
 * absent.
 */
function applicationState(value: string): ApplicationState {
  return APPLICATION_STATES.includes(value as ApplicationState)
    ? (value as ApplicationState)
    : 'submitted';
}

/**
 * The answered cells as `key=value`, and only the answered ones.
 *
 * An unanswered cell is left out rather than stored as an empty string, because
 * the difference is the whole of why the grid is asked per person: a family with
 * no legal guardian did not answer that column, and a stored blank is a fact
 * about the form rather than about the family.
 */
function encodeFaith(answers: FaithAnswers): string[] {
  return Object.entries(answers)
    .filter(([, answer]) => answer === 'yes' || answer === 'no')
    .map(([key, answer]) => `${key}=${answer}`);
}

function decodeFaith(pairs: readonly string[]): FaithAnswers {
  const answers: FaithAnswers = {};
  for (const pair of pairs) {
    const at = pair.indexOf('=');
    if (at < 1) continue;
    const value = pair.slice(at + 1);
    if (value === 'yes' || value === 'no') answers[pair.slice(0, at)] = value as FaithAnswer;
  }
  return answers;
}
