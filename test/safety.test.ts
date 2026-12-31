import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_LOGIN } from '../mock/server.ts';
import { CHANGES } from './support/inputs.ts';
import { openSession } from './support/session.ts';

test('[R3] a dry run of any tool changes nothing and says what it would do', async (t) => {
  const { call, mock } = await openSession(t);

  for (const [tool, input] of Object.entries(CHANGES)) {
    assert.match(
      await call(tool, { ...input, dry_run: true }),
      /^Dry run: this would [^]+Nothing was changed\.$/,
      tool
    );
  }
  assert.deepEqual(mock.changes, []);
});

test('[R3] DRY_RUN in the settings wins over the wish of the caller', async (t) => {
  const { call, mock } = await openSession(t, { env: { DRY_RUN: 'true' } });

  for (const [tool, input] of Object.entries(CHANGES)) await call(tool, { ...input, dry_run: false });

  assert.deepEqual(mock.changes, []);
});

test('[R3] every tool tells the client whether it only reads, changes or overwrites', async (t) => {
  const { client } = await openSession(t);
  const { tools } = await client.listTools();

  const changing = tools.filter(({ annotations }) => !annotations?.readOnlyHint).map(({ name }) => name);
  const overwriting = tools.filter(({ annotations }) => annotations?.destructiveHint).map(({ name }) => name);

  assert.deepEqual(changing.toSorted(), Object.keys(CHANGES).toSorted());
  assert.deepEqual(overwriting, ['confluence_update_page']);
});

test('[R4] an input that breaks the rules never reaches the service', async (t) => {
  const { fail, mock } = await openSession(t);
  const mistakes: readonly (readonly [string, object, RegExp])[] = [
    ['jira_add_comment', { ticket_key: 'SHOP-1/../2' }, /must look like SHOP-1/],
    ['jira_add_comment', { comment: '   ' }, /must not be empty/],
    ['jira_add_comment', { coment: 'typo' }, /Unrecognized key/],
    ['jira_create_bug', { summary: 'x'.repeat(256) }, /At most 255/],
    ['jira_create_bug', { summary: 'two\nlines' }, /One line only/],
    ['jira_create_bug', { severity: 'Urgent' }, /Critical/],
    ['qmetry_create_test_cases_bulk', { test_cases: [] }, /test_cases/]
  ];

  for (const [tool, mistake, message] of mistakes) {
    assert.match(await fail(tool, { ...CHANGES[tool], ...mistake }), message);
  }
  assert.deepEqual(mock.changes, []);
});

test('[R4] every failure of a service becomes a sentence with advice', async (t) => {
  const { fail, mock } = await openSession(t);
  const call = 'GET /rest/api/3/issue/SHOP-1';
  const failures = [
    [{ status: 401 }, /401.*Check the key and the email/],
    [{ status: 403 }, /403.*Ask an administrator/],
    [{ status: 429, headers: { 'retry-after': '7' } }, /Wait 7 seconds/],
    [{ status: 503, body: 'down' }, /503.*Try again later/],
    [{ status: 302, headers: { location: 'https://example.com' } }, /sent us to another address/],
    [{ status: 200, body: undefined }, /did not answer with JSON/]
  ] as const;

  for (const [failure, message] of failures) {
    mock.failOnce(call, failure);
    assert.match(await fail('jira_get_ticket', { ticket_key: 'SHOP-1' }), message);
  }
});

test('[R4] a service that does not answer is not waited for forever', async (t) => {
  const { fail, mock } = await openSession(t, { timeoutMs: 100 });
  mock.failOnce('GET /rest/api/3/issue/SHOP-1', { status: 200, delayMs: 1_000 });
  assert.match(await fail('jira_get_ticket', { ticket_key: 'SHOP-1' }), /did not answer within 0\.1 seconds/);

  await mock.close();
  assert.match(await fail('jira_get_ticket', { ticket_key: 'SHOP-1' }), /cannot be reached/);
});

test('[R7] an error never shows the key', async (t) => {
  const { fail } = await openSession(t, { env: { JIRA_API_TOKEN: 'secret-one', QMETRY_API_KEY: 'secret-two' } });

  const errors = [
    await fail('jira_get_ticket', { ticket_key: 'SHOP-1' }),
    await fail('confluence_get_page', { page_id: '9000' }),
    await fail('qmetry_get_test_cases', { project_key: 'SHOP' })
  ].join('\n');

  assert.equal(errors.match(/401/g)?.length, 3);
  const login = Buffer.from(`${SAMPLE_LOGIN.email}:secret-one`).toString('base64');
  for (const secret of ['secret-one', 'secret-two', login]) assert.ok(!errors.includes(secret));
});
