import { describe, expect, it } from 'vitest';

import type { Mail } from '../backup/monthly.js';
import { CATALOGUE } from '../courses/catalogue.js';
import { SEEDED_MONEY_SETTINGS } from '../money/settings.js';
import {
  applicationCost,
  faithKey,
  type ApplicationFields,
  type PaymentMethod,
} from './application.js';
import type { FeePaymentLinks } from '../money/payment-lines.js';
import { offeringsOf } from './offerings.js';
import { captureOfferingTitles, decodeOfferingTitles } from './chosen-classes.js';
import { classTally } from './tally.js';
import {
  applicationNotification,
  deliverApplication,
  refusedSubmissionNotice,
  type ApplicationSubmission,
} from './notices.js';
import { REFERENCE_PATTERN, applicationReference } from './reference.js';

/**
 * What leaves the site when an application arrives (#32 AC 4, 5, 6).
 *
 * The school's own copy is asserted against what #18 §11 says it receives —
 * the selections with units and prices, the Statement of Faith record, the
 * amount owed, the conversation flag and the tally — because "the school was
 * notified" is not the criterion; being able to act on the notification is.
 */

const OFFERINGS = offeringsOf(CATALOGUE);
const POST_TO = '9 Sherwood Drive\nEnola, PA 17025';
/**
 * The two campaigns in the school's own Vanco organisation (#303, ADR-0023),
 * and a deployment with neither of them configured.
 */
const REGISTRATION_AT = 'https://secure.myvanco.com/L-ZZ7H/campaign/C-16GQ2';
const CLASSES_AT = 'https://secure.myvanco.com/L-ZZ7H/campaign/C-16GQ0';
const PAY_LINKS = { registrationFees: REGISTRATION_AT, classFees: CLASSES_AT };
const NOWHERE = { registrationFees: '', classFees: '' };
/** A row, and what it calls itself — the emails carry the code, never the uuid (#218). */
const ROW_ID = '0f8b3a41-6c2d-4f7e-9a10-b5c6d7e8f901';
const REFERENCE = applicationReference(ROW_ID);

function fields(over: Partial<ApplicationFields> = {}): ApplicationFields {
  return {
    familyName: 'Okonkwo',
    email: 'okonkwo@example.com',
    phone: '717-555-0142',
    address: { street: '12 Oak Lane', street2: '', city: 'Gettysburg', state: 'PA', zip: '17325' },
    children: [{ name: 'Ada', age: '13', offeringKeys: ['algebra-1:year'] }],
    faith: { [faithKey('Father', 'read')]: 'yes', [faithKey('Mother', 'agree')]: 'no' },
    objections: '',
    agreements: {},
    // The emails read the submission's own `paymentMethod`, never this field.
    paymentMethod: '',
    ...over,
  };
}

function submission(over: Partial<ApplicationSubmission> = {}): ApplicationSubmission {
  const values = over.values ?? fields();
  return {
    values,
    cost: applicationCost(values, OFFERINGS, SEEDED_MONEY_SETTINGS),
    settings: SEEDED_MONEY_SETTINGS,
    tally: classTally(
      [
        {
          id: 'a1',
          familyName: values.familyName,
          receivedAt: new Date('2026-09-01T10:00:00Z'),
          state: 'submitted',
          // As the row reads back: the classes are named out of what the
          // submit captured, never out of today's catalogue (#259).
          children: values.children.map((child) => ({
            ...child,
            offeringTitles: decodeOfferingTitles(
              captureOfferingTitles(OFFERINGS, child.offeringKeys),
            ),
          })),
        },
      ],
      OFFERINGS,
    ),
    flagged: false,
    reference: REFERENCE,
    paymentMethod: 'check',
    ...over,
  };
}

/**
 * One submission, delivered, with both messages read back.
 *
 * The two emails are asserted together rather than one per test because the
 * thing #221 is actually about is that they agree: a school told to expect an
 * envelope and a family told to pay online is the same submission saying two
 * things, and a test that opens only one of them cannot see it.
 */
async function delivered(
  method: PaymentMethod,
  options: { payLinks?: FeePaymentLinks; over?: Partial<ApplicationSubmission> } = {},
): Promise<{ toSchool: Mail; toFamily: Mail }> {
  const mailer = recorder();
  await deliverApplication(submission({ paymentMethod: method, ...options.over }), {
    sender: mailer.send,
    to: ['jill@example.com'],
    from: 'site@example.com',
    postTo: POST_TO,
    payLinks: options.payLinks ?? PAY_LINKS,
    schoolEmail: 'school@example.com',
    site: 'https://pharosacademy.net',
  });

  return {
    toSchool: mailer.sent.find((mail) => mail.to === 'jill@example.com')!,
    toFamily: mailer.sent.find((mail) => mail.to === 'okonkwo@example.com')!,
  };
}

/** A sender that keeps what it was handed, and one that refuses everything. */
function recorder(): { sent: Mail[]; send: (mail: Mail) => Promise<void> } {
  const sent: Mail[] = [];
  return {
    sent,
    send: async (mail) => {
      sent.push(mail);
    },
  };
}

/** The amount at the end of an itemized line, and the column it ends at. */
function amountColumns(text: string): number[] {
  return text
    .split('\n')
    .filter((line) => /^ {2}\S.*\s\$[\d,.]+$|^ {2}\S.*\s-\$[\d,.]+$/.test(line))
    .map((line) => line.length);
}

/**
 * The family's own contact details, in both emails (#312, ADR-0024).
 *
 * Both, because they are there for different reasons and either one alone is a
 * gap: the school's copy is what lets somebody acting from their inbox dial the
 * family or address an envelope without opening the admin, and the family's
 * copy is what lets them spot a mistyped digit — an application is never
 * edited, so seeing it said back is the only correction route they have.
 */
describe('how the school will reach this family', () => {
  const both = async () => delivered('check');

  it('carries the phone and the address to the school', async () => {
    const { toSchool } = await both();

    expect(toSchool.text).toContain('717-555-0142');
    expect(toSchool.text).toContain('12 Oak Lane');
    expect(toSchool.text).toContain('Gettysburg, PA 17325');
  });

  it('says both back to the family', async () => {
    const { toFamily } = await both();

    expect(toFamily.text).toContain('717-555-0142');
    expect(toFamily.text).toContain('12 Oak Lane');
    expect(toFamily.text).toContain('Gettysburg, PA 17325');
    expect(toFamily.text).toContain('write back and we will correct it');
  });

  it('says nothing at all about either on an application from before #312', async () => {
    // A labelled line with nothing after it reads as a fault, and there is no
    // honest value to recover — the columns are nullable and there is no
    // backfill.
    const mailer = recorder();
    await deliverApplication(
      submission({
        values: fields({
          phone: '',
          address: { street: '', street2: '', city: '', state: '', zip: '' },
        }),
      }),
      {
        sender: mailer.send,
        to: ['jill@example.com'],
        from: 'site@example.com',
        postTo: POST_TO,
        payLinks: PAY_LINKS,
        schoolEmail: 'school@example.com',
        site: 'https://pharosacademy.net',
      },
    );

    for (const mail of mailer.sent) {
      expect(mail.text).not.toContain('Phone:');
      expect(mail.text).not.toContain('Where to post to:');
      expect(mail.text).not.toContain('How we will reach you:');
    }
  });
});

describe('the school’s copy', () => {
  it('carries the selections with their units and prices, and the amount owed', () => {
    const mail = applicationNotification(submission(), {
      to: 'jill@example.com',
      from: 'site@example.com',
      payLinks: NOWHERE,
    });

    expect(mail.to).toBe('jill@example.com');
    expect(mail.text).toContain('Algebra 1 (full year)');
    // $15/hour × 1 hour × 56 meetings across the two day tracks, from the
    // seeded settings — the figure the family was shown, not one this module
    // knows.
    expect(mail.text).toMatch(/^ {2}Tuition {2,}\$840$/m);
    // The credit is shown taking the deposits off, rather than the tuition
    // arriving already netted: a family reading $740 with no line explaining it
    // cannot check the arithmetic, and neither can the office.
    expect(mail.text).toMatch(/^ {2}Registration {2,}\$25$/m);
    expect(mail.text).toMatch(/^ {2}Deposits \(1 class\) {2,}\$100$/m);
    expect(mail.text).toMatch(/^ {2}Deposit credit against tuition {2,}-\$100$/m);
    // One total: $25 + $100 + $840 − $100.
    expect(mail.text).toMatch(/^ {2}TOTAL {2,}\$865$/m);
    expect(mail.text).toContain('Envelope to expect: $865 — the whole amount.');
  });

  it('itemizes a prorated class at the frozen counts it was priced at (#334)', () => {
    const values = fields();
    const counts = { 'algebra-1:year': { remaining: 16, total: 28 } };
    const mail = applicationNotification(
      submission({ cost: applicationCost(values, OFFERINGS, SEEDED_MONEY_SETTINGS, counts) }),
      { to: 'jill@example.com', from: 'site@example.com', payLinks: NOWHERE },
    );

    // 16 of 28 meetings of the $840 year: the line and the tuition agree.
    expect(mail.text).toContain('Algebra 1 (full year) — $480');
    expect(mail.text).toMatch(/^ {2}Tuition {2,}\$480$/m);
  });

  it('carries the Statement of Faith record, answered cells only', () => {
    const mail = applicationNotification(submission(), {
      to: 'jill@example.com',
      from: 'site@example.com',
      payLinks: NOWHERE,
    });

    expect(mail.text).toContain('Father: read — yes');
    expect(mail.text).toContain('Mother: agree — no');
    // A household with no legal guardian left that column alone; the email says
    // nothing about it rather than printing three "not answered" lines.
    expect(mail.text).not.toContain('Legal guardian');
  });

  it('reads each agreement as a sentence, never as a bare Yes or No (#255)', () => {
    const mail = applicationNotification(
      submission({
        values: fields({
          agreements: {
            'code-of-conduct': { answer: 'yes', version: 2 },
            handbook: { answer: 'no', version: 5 },
          },
        }),
      }),
      { to: 'jill@example.com', from: 'site@example.com', payLinks: NOWHERE },
    );

    expect(mail.text).toContain('Code of Conduct: Family agrees (version 2)');
    expect(mail.text).toContain('Handbook: Family does not agree (version 5)');
  });

  it('says nothing about the agreements when the school published neither', () => {
    const mail = applicationNotification(submission(), {
      to: 'jill@example.com',
      from: 'site@example.com',
      payLinks: NOWHERE,
    });

    // An unasked question printed as "not answered" reads as a family who
    // skipped something.
    expect(mail.text).not.toContain('THE TWO AGREEMENTS');
  });

  it('raises the conversation flag where it will be read (AC 5)', () => {
    const flagged = submission({
      values: fields({ objections: 'Article 9, on baptism.' }),
      flagged: true,
    });
    const mail = applicationNotification(flagged, {
      to: 'jill@example.com',
      from: 'site@example.com',
      payLinks: NOWHERE,
    });

    expect(mail.subject).toContain('conversation flag');
    expect(mail.text.indexOf('CONVERSATION FLAG')).toBeLessThan(mail.text.indexOf('has applied'));
    expect(mail.text).toContain('Article 9, on baptism.');
    // And it is not a rejection, in the words the school reads.
    expect(mail.text).toContain('not a refusal');
  });

  it('carries the tally this application is counted in (AC 1)', () => {
    const mail = applicationNotification(submission(), {
      to: 'jill@example.com',
      from: 'site@example.com',
      payLinks: NOWHERE,
    });

    expect(mail.text).toContain('THE CLASS TALLY');
    expect(mail.text).toContain('Algebra 1: 1');
  });

  /**
   * The office matches a Vanco payment to an application by hand (ADR-0013), so
   * the code in this email is the one the family typed into the giving page —
   * which it can only be if it is also the code their own email carries (#218).
   */
  it('names the application by the code the family was given, not by its uuid', async () => {
    const mailer = recorder();
    await deliverApplication(submission(), {
      sender: mailer.send,
      to: ['jill@example.com'],
      from: 'site@example.com',
      postTo: POST_TO,
      payLinks: NOWHERE,
      schoolEmail: 'school@example.com',
      site: 'https://pharosacademy.net',
    });

    const toSchool = mailer.sent.find((mail) => mail.to === 'jill@example.com')!;
    const toFamily = mailer.sent.find((mail) => mail.to === 'okonkwo@example.com')!;
    expect(REFERENCE).toMatch(REFERENCE_PATTERN);
    expect(toSchool.text).toContain(`Reference:  ${REFERENCE}`);
    // On the family's invoice, under the total the reference belongs to (#221).
    expect(toFamily.text).toContain(`Reference: ${REFERENCE}`);
    for (const mail of [toSchool, toFamily]) expect(mail.text).not.toContain(ROW_ID);
  });

  it('says loudly when the email is the only copy that exists', () => {
    const lost = applicationNotification(submission({ reference: null }), {
      to: 'jill@example.com',
      from: 'site@example.com',
      payLinks: NOWHERE,
    });

    expect(lost.text).toContain('could NOT be saved');
  });
});

describe('what the family is told', () => {
  it('goes to every address in the settings list, and only those (AC 6)', async () => {
    const mailer = recorder();
    await deliverApplication(submission(), {
      sender: mailer.send,
      to: ['jill@example.com', 'george@example.com'],
      from: 'site@example.com',
      postTo: POST_TO,
      payLinks: NOWHERE,
      schoolEmail: 'school@example.com',
      site: 'https://pharosacademy.net',
    });

    expect(mailer.sent.filter((mail) => mail.subject.startsWith('Application')).map((mail) => mail.to)).toEqual([
      'jill@example.com',
      'george@example.com',
    ]);
  });

  it('confirms a stored application with what to post and where', async () => {
    const mailer = recorder();
    const outcome = await deliverApplication(submission(), {
      sender: mailer.send,
      to: ['jill@example.com'],
      from: 'site@example.com',
      postTo: POST_TO,
      payLinks: NOWHERE,
      schoolEmail: 'school@example.com',
      site: 'https://pharosacademy.net',
    });

    expect(outcome.familyWasTold).toBe('confirmation');
    // A configured sender is a delivered send, with nothing to report (#136):
    // this is the direction the two failures below are measured against.
    expect(outcome.notified).toBe(true);
    expect(outcome.notificationError).toBeUndefined();
    expect(outcome.confirmed).toBe(true);
    expect(outcome.confirmationError).toBeUndefined();

    const toFamily = mailer.sent.find((mail) => mail.to === 'okonkwo@example.com')!;
    expect(toFamily.text).toContain('9 Sherwood Drive');
    expect(toFamily.text).toContain('A place is held');
    // The email says "check" (#113). The scanner reads the source and this
    // reads the message, which is the half that catches a word rebuilt from
    // pieces the scanner sees separately.
    expect(toFamily.text).toContain('Please post a check');
    expect(toFamily.text).not.toMatch(/cheque/i);
    // No response-time promise, here or anywhere the school speaks (#9).
    expect(toFamily.text).not.toMatch(/\b(within|in) \d+ (hours|days|working days)\b/);
  });

  /**
   * The invoice, in the family's own copy (#221).
   *
   * The three amounts used to be three paragraphs of prose and no total
   * anywhere: a family scanning for "how much, and how do I pay it" had to
   * assemble a number the email never wrote down.
   */
  it('reads as an invoice — itemized, totalled, with the status and the reference', async () => {
    const { toFamily } = await delivered('check', { payLinks: NOWHERE });

    expect(toFamily.text).toMatch(/^ {2}Registration {2,}\$25$/m);
    expect(toFamily.text).toMatch(/^ {2}Deposits \(1 class\) {2,}\$100$/m);
    expect(toFamily.text).toMatch(/^ {2}Tuition {2,}\$840$/m);
    expect(toFamily.text).toMatch(/^ {2}Deposit credit against tuition {2,}-\$100$/m);
    expect(toFamily.text).toMatch(/^ {2}TOTAL {2,}\$865$/m);
    expect(toFamily.text).toContain('Due in full — you told us you are paying by check.');
    expect(toFamily.text).toContain(`Reference: ${REFERENCE}`);

    // Warm at the top and the tail; the invoice is the middle, not the message.
    expect(toFamily.text.startsWith('Thank you — we have your application, Okonkwo.')).toBe(true);
    expect(toFamily.text).toContain('A place is held');
  });

  /** In a plain-text client the alignment *is* the table, so it is asserted. */
  it('lines the amounts up so the block reads as a table', async () => {
    const { toFamily, toSchool } = await delivered('check', { payLinks: NOWHERE });

    for (const text of [toFamily.text, toSchool.text]) {
      const ends = amountColumns(text);
      expect(ends.length).toBeGreaterThanOrEqual(5);
      expect(new Set(ends).size).toBe(1);
    }
  });

  /**
   * A column wide enough for $865 is not a column, it is a coincidence. Four
   * children with a full year each runs the total into five figures, and a
   * table with one row hanging off the end of it is not a table.
   */
  it('keeps the column when the figures are large', async () => {
    const big = fields({
      children: [1, 2, 3, 4].map((n) => ({
        name: `Child ${n}`,
        age: '13',
        offeringKeys: ['algebra-1:year'],
      })),
    });
    const { toFamily } = await delivered('check', { payLinks: NOWHERE, over: { values: big } });

    const ends = amountColumns(toFamily.text);
    expect(ends.length).toBeGreaterThanOrEqual(5);
    expect(new Set(ends).size).toBe(1);
    expect(toFamily.text).toMatch(/^ {2}TOTAL {2,}\$3460$/m);
  });

  /**
   * One instruction, matching what the family chose (#221, #219).
   *
   * The email is the copy that outlives the confirmation screen, so a family
   * given both a link and an address for the same money is the school
   * contradicting itself in the half that gets kept.
   */
  it('gives a family paying online a payment per fee, with its own amount and no address', async () => {
    const { toFamily, toSchool } = await delivered('online');

    // Registration first, then the classes — the order the page lists them in
    // and the order the totals above them are set out.
    expect(toFamily.text).toMatch(new RegExp(`Registration — \\$25[\\s\\S]*${REGISTRATION_AT}`));
    expect(toFamily.text).toMatch(new RegExp(`Classes — \\$840[\\s\\S]*${CLASSES_AT}`));
    expect(toFamily.text.indexOf(REGISTRATION_AT)).toBeLessThan(
      toFamily.text.indexOf(CLASSES_AT),
    );
    expect(toFamily.text).toContain('Due in full — you told us you are paying online.');
    expect(toFamily.text).not.toContain('9 Sherwood Drive');
    expect(toFamily.text).not.toContain('Please post a check');
    expect(toFamily.text).not.toMatch(/cheque/i);
    expect(toFamily.text).not.toMatch(/\b(within|in) \d+ (hours|days|working days)\b/);

    // And the school is told the same thing, from the same writer.
    expect(toSchool.text).toMatch(/^ {2}TOTAL {2,}\$865$/m);
    // The same figures and the same method, in the pronoun the office belongs
    // in: the school is not the "you" who told anybody anything.
    expect(toSchool.text).toContain('Due in full — they told us they are paying online.');
    expect(toSchool.text).toContain(
      'Envelope to expect: nothing — the family said they are paying online.',
    );
  });

  /*
   * The memo, in Vanco's own word for the box (#265).
   *
   * No parameter Vanco accepts fills it in — `memo`, `memoline`, `memoLine`,
   * `memo_line` and `note` were each tried and each ignored — so however much
   * else the link carries, this one thing is typed by the family, and it is
   * the only thing joining their payment to their application (ADR-0016). The
   * Apply page says it in the same words.
   */
  it('names the Memo box when it asks for the reference, and never says it is filled in', async () => {
    const { toFamily } = await delivered('online');

    // **Each** payment, since the split (#303): the reference now has to be
    // typed more than once, and a family reading quickly will assume once is
    // enough — which leaves a payment the office cannot match to anybody.
    expect(toFamily.text).toContain(
      `type your reference, ${REFERENCE}, into the Memo box of each payment`,
    );
    expect(toFamily.text).not.toMatch(/memo.{0,40}(already|filled in|prefilled)/i);
  });

  /*
   * A half-finished admin save degrades **one fee** and never the section
   * (#303). The family pays what they can online and posts the rest, rather
   * than being told to write one check for everything because one box is empty.
   */
  it('posts the one fee with no campaign and pays the other online', async () => {
    const { toFamily, toSchool } = await delivered('online', {
      payLinks: { registrationFees: '', classFees: CLASSES_AT },
    });

    expect(toFamily.text).toContain(CLASSES_AT);
    expect(toFamily.text).toContain('Classes — $840');
    expect(toFamily.text).toContain('post a check for the registration — $25');
    expect(toFamily.text).toContain('9 Sherwood Drive');

    // And the office is told what the envelope will actually contain, so a
    // part payment does not read as a family who paid short.
    expect(toSchool.text).toContain('Envelope to expect: $25');
    expect(toSchool.text).toContain('no giving page set up');
  });

  it('gives a family paying by check the address and the whole total, and no link', async () => {
    const { toFamily, toSchool } = await delivered('check');

    // One amount, all of it, one envelope: splitting the fees is the school's
    // bookkeeping and not the family's problem (#303).
    expect(toFamily.text).toContain('Please post a check for $865');
    expect(toFamily.text).toContain('9 Sherwood Drive');
    expect(toFamily.text).not.toContain(REGISTRATION_AT);
    expect(toFamily.text).not.toContain(CLASSES_AT);
    // Never the deposits alone — the envelope is the whole amount or nothing.
    expect(toFamily.text).not.toContain('Please post a check for $100');

    expect(toSchool.text).toContain('Envelope to expect: $865 — the whole amount.');
    expect(toSchool.text).not.toContain('the deposits only');
  });

  /**
   * A giving page that does not exist cannot be the instruction, whatever the
   * family answered — the alternative is an email whose one instruction is a
   * blank line where a link should be.
   */
  it('falls back to a check when the school has configured no giving page at all', async () => {
    const { toFamily, toSchool } = await delivered('online', { payLinks: NOWHERE });

    expect(toFamily.text).toContain('Please post a check for $865');
    expect(toFamily.text).toContain('9 Sherwood Drive');
    expect(toSchool.text).toContain('Envelope to expect: $865 — the whole amount.');
  });

  it('asks a family who chose no classes for nothing at all', async () => {
    const noClasses = fields({ children: [{ name: 'Ada', age: '13', offeringKeys: [] }] });
    const { toFamily, toSchool } = await delivered('online', {
      payLinks: PAY_LINKS,
      over: { values: noClasses },
    });

    // "Pay $0 online" and "post a check for $0.00" are both an instruction to
    // do nothing, written as though it were something.
    expect(toFamily.text).toContain('Nothing is due yet');
    expect(toFamily.text).not.toContain(REGISTRATION_AT);
    expect(toFamily.text).not.toContain(CLASSES_AT);
    expect(toFamily.text).not.toContain('9 Sherwood Drive');
    expect(toFamily.text).not.toMatch(/check for \$0/);
    expect(toSchool.text).toContain('Envelope to expect: nothing');
    expect(toSchool.text).not.toMatch(/Envelope to expect: \$0/);
  });

  it('tells the family when the submission was refused, rather than letting it age out (AC 4)', async () => {
    const mailer = recorder();
    const outcome = await deliverApplication(submission({ reference: null }), {
      sender: mailer.send,
      to: ['jill@example.com'],
      from: 'site@example.com',
      postTo: POST_TO,
      payLinks: NOWHERE,
      schoolEmail: 'school@example.com',
      site: 'https://pharosacademy.net',
    });

    expect(outcome.familyWasTold).toBe('refusal');
    const toFamily = mailer.sent.find((mail) => mail.to === 'okonkwo@example.com')!;
    expect(toFamily.text).toContain('did not reach us');
    expect(toFamily.text).toContain('https://pharosacademy.net/admissions/apply');
    // What they chose, so sending it again is a copy rather than a memory test.
    expect(toFamily.text).toContain('Algebra 1');
    // And it still says nothing about money (#221): there is no application to
    // invoice, and asking a family to pay for one that did not reach us is the
    // one thing worse than the failure itself.
    expect(toFamily.text).not.toMatch(/\$\d/);
    expect(toFamily.text).not.toMatch(/TOTAL|check|giving page/);
  });

  it('still mentions the conversation flag gently, after the money (#221)', async () => {
    const { toFamily } = await delivered('online', {
      payLinks: PAY_LINKS,
      over: { values: fields({ objections: 'Article 9, on baptism.' }), flagged: true },
    });

    expect(toFamily.text).toContain('would like to talk about');
    expect(toFamily.text).toContain('does not hold your application up');
    // Gently: it is the tail of the message, not the headline the school's copy
    // leads with.
    expect(toFamily.text.indexOf('would like to talk about')).toBeGreaterThan(
      toFamily.text.indexOf('TOTAL'),
    );
  });

  it('reports a refused send instead of throwing, on either message', async () => {
    const outcome = await deliverApplication(submission(), {
      sender: async () => {
        throw new Error('Resend refused the email (422)');
      },
      to: ['jill@example.com'],
      from: 'site@example.com',
      postTo: POST_TO,
      payLinks: NOWHERE,
      schoolEmail: 'school@example.com',
      site: 'https://pharosacademy.net',
    });

    expect(outcome.notified).toBe(false);
    expect(outcome.notificationError).toContain('422');
    expect(outcome.confirmed).toBe(false);
    // Both errors, not just the school's: a thrown send is recorded against the
    // message it refused rather than swallowed (#136).
    expect(outcome.confirmationError).toContain('422');
    expect(outcome.confirmationError).toContain('okonkwo@example.com');
  });

  it('treats a deployment with no mailer as a school that was not told', async () => {
    const outcome = await deliverApplication(submission(), {
      sender: undefined,
      to: ['jill@example.com'],
      from: 'site@example.com',
      postTo: POST_TO,
      payLinks: NOWHERE,
      schoolEmail: 'school@example.com',
      site: 'https://pharosacademy.net',
    });

    expect(outcome.notified).toBe(false);
    expect(outcome.notificationError).toContain('RESEND_API_KEY');
    // And the family's own copy, which is the half that used to pass unnoticed:
    // an absent mailer is an undelivered confirmation with a stated reason, not
    // a quiet success (#136).
    expect(outcome.confirmed).toBe(false);
    expect(outcome.confirmationError).toContain('No mailer is configured');
    expect(outcome.confirmationError).toContain('GMAIL_APP_PASSWORD');
  });

  it('names the address to write to when nothing else worked', () => {
    const notice = refusedSubmissionNotice(submission({ reference: null }), {
      from: 'site@example.com',
      schoolEmail: 'jkilker@example.com',
      site: 'https://pharosacademy.net',
    });

    expect(notice.text).toContain('jkilker@example.com');
  });
});
