import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openSession } from './support/session.ts';

interface Page {
  readonly id: string;
  readonly content: string;
  readonly child_pages: readonly { readonly title: string }[];
}

test('[R1] a page is read with its content and the pages below it', async (t) => {
  const { read } = await openSession(t);

  const page = await read<Page>('confluence_get_page', { title: 'Test Reports', space_key: 'QA' });

  assert.equal(page.content, '<p>All reports.</p>');
  assert.deepEqual(
    page.child_pages.map(({ title }) => title),
    ['Test Report - Sprint 11']
  );
});

test('[R2] the same title in two spaces gives a choice, not a guess', async (t) => {
  const { read } = await openSession(t);

  const answer = await read<{ more_than_one_page: { id: string }[] }>('confluence_get_page', { title: 'Test Reports' });

  assert.deepEqual(
    answer.more_than_one_page.map(({ id }) => id),
    ['9000', '9002']
  );
});

test('[R6] a new page lands in the right place, and special signs stay as they are', async (t) => {
  const { call, mock } = await openSession(t);

  await call('confluence_create_page', {
    space_key: 'QA',
    parent_page_id: '9000',
    title: 'Sprint 12',
    content: 'Total < 30 & paid'
  });

  const page = mock.data.pages.at(-1);
  assert.deepEqual([page?.spaceId, page?.parentId], ['500', '9000']);
  assert.equal(page?.content, '<p>Total &lt; 30 &amp; paid</p>');
});

test('[R2] an update adds to the page, and replaces it only when asked', async (t) => {
  const { call, mock } = await openSession(t);
  const page = mock.data.pages[1];
  const before = page?.content ?? '';

  await call('confluence_update_page', { page_id: '9001', content: 'Retest passed' });
  assert.equal(page?.content, `${before}<p>Retest passed</p>`);
  assert.equal(page.title, 'Test Report - Sprint 11');

  await call('confluence_update_page', { page_id: '9001', content: '<h2>New</h2>', format: 'html', append: false });
  assert.equal(page.content, '<h2>New</h2>');
});

test('[R2] an update stops when somebody else saved the page first', async (t) => {
  const { fail, mock } = await openSession(t);
  mock.failOnce('PUT /wiki/api/v2/pages/9001', { status: 409, body: { errors: [{ title: 'Version conflict' }] } });

  const error = await fail('confluence_update_page', { page_id: '9001', content: 'My line' });

  assert.match(error, /409.*Version conflict.*Read it again/);
});

test('[R4] Confluence explains why it refuses a page', async (t) => {
  const { fail } = await openSession(t);
  const page = { space_key: 'QA', title: 'Test Reports', content: 'Again' };

  assert.match(await fail('confluence_create_page', page), /title already exists/);
  assert.match(await fail('confluence_create_page', { ...page, space_key: 'NOPE' }), /no Confluence space "NOPE"/);
  assert.match(await fail('confluence_get_page', { title: 'Missing' }), /no page with the exact title "Missing"/);
});
