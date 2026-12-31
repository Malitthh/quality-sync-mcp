import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adfToText } from '../src/format/adf.ts';
import { BUG } from './support/inputs.ts';
import { openSession } from './support/session.ts';

interface Ticket {
  readonly key: string;
  readonly description: string;
  readonly comments_in_total: number;
  readonly latest_comments: readonly { readonly author: string; readonly text: string }[];
}

interface Board {
  readonly total: number;
  readonly shown: number;
  readonly tickets: readonly { readonly key: string }[];
}

test('[R1] a ticket is read to the end: steps, table, code and people', async (t) => {
  const { read } = await openSession(t);

  const { description } = await read<Ticket>('jira_get_ticket', { ticket_key: 'SHOP-1' });

  for (const part of [
    'taken off twice',
    '2. Use the coupon SAVE10',
    '| 27.00 | 24.30 |',
    'POST /cart/coupon 200',
    '@Ben Ortiz'
  ]) {
    assert.ok(description.includes(part), `"${part}" is missing in: ${description}`);
  }
});

test('[R1] the latest comments come first, with the total number', async (t) => {
  const { read, call } = await openSession(t);
  for (const number of [3, 4, 5, 6]) {
    await call('jira_add_comment', { ticket_key: 'SHOP-1', comment: `Comment ${number}` });
  }

  const ticket = await read<Ticket>('jira_get_ticket', { ticket_key: 'SHOP-1' });

  assert.equal(ticket.comments_in_total, 6);
  assert.deepEqual(
    ticket.latest_comments.map((comment) => comment.text),
    ['Comment 6', 'Comment 5', 'Comment 4', 'Comment 3', 'Fixed. The coupon is now stored once per cart.']
  );
});

test('[R4] one ticket that cannot be read does not hide the others', async (t) => {
  const { read } = await openSession(t);

  const { tickets, not_read } = await read<{ tickets: Ticket[]; not_read: { key: string; reason: string }[] }>(
    'jira_get_tickets',
    { ticket_keys: ['SHOP-1', 'SHOP-999', 'shop-2'] }
  );

  assert.deepEqual(
    tickets.map(({ key }) => key),
    ['SHOP-1', 'SHOP-2']
  );
  assert.equal(not_read[0]?.key, 'SHOP-999');
  assert.match(not_read[0]?.reason ?? '', /404.*does not exist/i);
});

test('[R5] a search follows the pages and says how many tickets match', async (t) => {
  const { read } = await openSession(t);
  const jql = 'project = SHOP ORDER BY key';

  const all = await read<Board>('jira_query_board', { jql });
  const some = await read<Board>('jira_query_board', { jql, max_results: 2 });

  assert.deepEqual([all.total, all.shown], [7, 7]);
  assert.equal(new Set(all.tickets.map(({ key }) => key)).size, 7);
  assert.deepEqual([some.total, some.shown], [7, 2]);
});

test('[R2] a ticket moves only to the status with exactly this name', async (t) => {
  const { call, fail, mock } = await openSession(t);

  // "Not Done" stands before "Done" in the workflow. A search for a part of the name takes the wrong one.
  assert.match(
    await call('jira_update_status', { ticket_key: 'SHOP-1', status: 'done' }),
    /from "In Review" to "Done"/
  );
  assert.equal(mock.data.issues[0]?.status, 'Done');

  const error = await fail('jira_update_status', { ticket_key: 'SHOP-2', status: 'Done' });
  assert.match(error, /cannot move to "Done".*"In Review", "To Do"/);
  assert.equal(mock.data.issues[1]?.status, 'In Progress');
});

test('[R2] the name on the button works too', async (t) => {
  const { call } = await openSession(t);

  assert.match(await call('jira_update_status', { ticket_key: 'SHOP-1', status: 'Approve' }), /to "Done"/);
});

test('[R2] a ticket is assigned only when exactly one person fits', async (t) => {
  const { call, fail, mock } = await openSession(t);
  const assign = (assignee: string) => ({ ticket_key: 'SHOP-3', assignee });

  assert.match(await fail('jira_assign_ticket', assign('Ben')), /more than one person: Ben Ortiz .*Ben Okoro/);
  assert.match(await fail('jira_assign_ticket', assign('Zoe')), /Nobody called "Zoe"/);
  assert.deepEqual(mock.changes, []);

  await call('jira_assign_ticket', assign('okoro@example.com'));
  assert.equal(mock.data.issues[2]?.assignee?.displayName, 'Ben Okoro');
});

test('[R6] a bug arrives in Jira complete and readable', async (t) => {
  const { call, mock } = await openSession(t);

  const answer = await call('jira_create_bug', { ...BUG, labels: ['Cart Page'] });

  const created = mock.data.issues.at(-1);
  assert.equal(created?.summary, BUG.summary);
  assert.deepEqual(created.labels, ['cart-page']);
  assert.match(adfToText(created.description), /1\. Add 3 lamps\n2\. Open the cart[^]*90\.00[^]*120\.00[^]*guests/);
  assert.ok(answer.includes(`${mock.url}/browse/${created.key}`));
});

test('[R2] the severity of a bug decides its priority', async (t) => {
  const { call, mock } = await openSession(t);
  const expected = { Critical: 'Highest', High: 'High', Medium: 'Medium', Low: 'Low' };

  for (const [severity, priority] of Object.entries(expected)) {
    await call('jira_create_bug', { ...BUG, severity });
    assert.equal(mock.data.issues.at(-1)?.priority, priority, severity);
  }
});
