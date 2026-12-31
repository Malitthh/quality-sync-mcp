import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATALOGUE_CASES } from '../mock/data.ts';
import { CYCLE, TEST_CASE } from './support/inputs.ts';
import { openSession } from './support/session.ts';

interface TestCases {
  readonly total: number;
  readonly shown: number;
  readonly test_cases: readonly { readonly key: string }[];
}

interface Results {
  readonly total: number;
  readonly results: readonly { readonly result: string; readonly count: number; readonly share: string }[];
  readonly needs_attention: readonly { readonly key: string; readonly result: string }[];
  readonly cycles: readonly { readonly key: string; readonly total: number }[];
}

const inFolder = (folder_path: string, max_results = 50) => ({ project_key: 'SHOP', folder_path, max_results });

test('[R5] a folder is read with its subfolders and past the first page', async (t) => {
  const { read } = await openSession(t);

  const checkout = await read<TestCases>('qmetry_get_test_cases', inFolder('checkout'));
  const catalogue = await read<TestCases>('qmetry_get_test_cases', inFolder('Catalogue', 500));
  const some = await read<TestCases>('qmetry_get_test_cases', inFolder('Catalogue', 10));

  assert.deepEqual(
    checkout.test_cases.map(({ key }) => key),
    ['SHOP-TC-1', 'SHOP-TC-2', 'SHOP-TC-3']
  );
  assert.equal(new Set(catalogue.test_cases.map(({ key }) => key)).size, CATALOGUE_CASES);
  assert.deepEqual([some.total, some.shown], [CATALOGUE_CASES, 10]);
});

test('[R1] a test case is saved with all its parts in the right folder', async (t) => {
  const { call, mock } = await openSession(t);
  const step = { action: 'Use SAVE10', test_data: 'SAVE10', expected_result: 'The total is 27.00' };

  await call('qmetry_create_test_case', {
    ...TEST_CASE,
    project_key: 'SHOP',
    folder_path: 'Checkout/Coupons',
    precondition: 'A lamp is in the cart',
    priority: 'high',
    labels: ['Smoke', 'coupon'],
    steps: [step]
  });

  const created = mock.data.testCases.at(-1);
  assert.equal(created?.folderId, 101);
  assert.deepEqual(created.details.steps, [
    { stepDetails: step.action, testData: step.test_data, expectedResult: step.expected_result }
  ]);
  assert.equal(created.details.precondition, 'A lamp is in the cart');
  assert.equal(created.details.priority, 11);
  assert.deepEqual(created.details.labels, [31, 32], 'the known label is used again, the new one is created');
  assert.equal(mock.data.labels[1]?.name, 'coupon');
});

test('[R4] when one of three test cases fails, the answer says which ones to send again', async (t) => {
  const { fail, mock } = await openSession(t);
  mock.failOnce('POST /rest/api/latest/testcases', { status: 500, body: { message: 'Internal server error' } });
  const test_cases = ['First', 'Second', 'Third'].map((summary) => ({ ...TEST_CASE, summary }));

  const error = await fail('qmetry_create_test_cases_bulk', {
    project_key: 'SHOP',
    folder_path: 'Returns',
    test_cases
  });

  assert.match(error, /Created 2 of 3[^]*: Second[^]*: Third[^]*only these again:\nFirst \(QMetry answered 500/);
});

test('[R2] a wrong name in a list creates nothing at all', async (t) => {
  const { fail, mock } = await openSession(t);
  const test_cases = [TEST_CASE, { ...TEST_CASE, priority: 'Urgent' }];
  const input = { project_key: 'SHOP', folder_path: 'Returns', test_cases };

  const wrongPriority = await fail('qmetry_create_test_cases_bulk', input);
  const wrongFolder = await fail('qmetry_create_test_cases_bulk', { ...input, folder_path: 'Checkout/Vouchers' });
  const wrongProject = await fail('qmetry_create_test_cases_bulk', { ...input, project_key: 'SHO' });

  assert.match(wrongPriority, /no priority "Urgent"\. Available: High, Medium, Low/);
  assert.match(wrongFolder, /no folder "Vouchers"\. Available: Coupons/);
  assert.match(wrongProject, /no project "SHO"/);
  assert.deepEqual(mock.changes, []);
});

test('[R2] a new status goes to the exact test case and its latest version', async (t) => {
  const { call, mock } = await openSession(t);

  await call('qmetry_update_tc_status', { tc_key: 'SHOP-TC-1', status: 'done' });

  assert.deepEqual(mock.changes, ['PUT /rest/api/latest/testcases/case-1/versions/2']);
  assert.deepEqual(
    mock.data.testCases.filter(({ statusId }) => statusId === 23).map(({ key }) => key),
    ['SHOP-TC-1']
  );
});

test('[R5] a cycle gets every test case of the folder, the person and the dates', async (t) => {
  const { call, mock } = await openSession(t);

  await call('qmetry_create_test_cycle', {
    project_key: 'SHOP',
    name: 'Catalogue - Regression',
    folder_path: 'Catalogue',
    assignee: 'Ada Lind',
    planned_start_date: '2027-03-05',
    planned_end_date: '2027-03-05'
  });

  const cycle = mock.data.cycles.at(-1);
  assert.equal(cycle?.results.length, CATALOGUE_CASES);
  assert.equal(cycle.details.assignee, 'person-1');
  assert.equal(cycle.details.plannedStartDate, '05/Mar/2027 00:00');
});

test('[R2] a cycle takes the latest version of a chosen test case, and only once', async (t) => {
  const { call, mock } = await openSession(t);

  // SHOP-TC-1 has two versions. The sample server refuses to link the old one.
  await call('qmetry_create_test_cycle', { ...CYCLE, tc_keys: ['SHOP-TC-1', 'shop-tc-1'] });

  assert.deepEqual(mock.data.cycles.at(-1)?.results, [{ testCaseId: 'case-1', result: 'Not Executed' }]);
});

test('[R2] a cycle with a mistake in its input is not created', async (t) => {
  const { fail, mock } = await openSession(t);
  const mistakes: readonly (readonly [object, RegExp])[] = [
    [{ tc_keys: ['SHOP-TC-1', 'SHOP-TC-999'] }, /no test case SHOP-TC-999/],
    [{ folder_path: 'Checkout' }, /either folder_path or tc_keys/],
    [{ tc_keys: undefined }, /either folder_path or tc_keys/],
    [{ tc_keys: undefined, folder_path: 'Returns' }, /has no test cases/],
    [{ planned_start_date: '2027-03-05', planned_end_date: '2027-03-04' }, /end_date is before/],
    [{ planned_start_date: '2027-02-30' }, /Use a real date/]
  ];

  for (const [mistake, message] of mistakes) {
    assert.match(await fail('qmetry_create_test_cycle', { ...CYCLE, ...mistake }), message);
  }
  assert.deepEqual(mock.changes, []);
});

test('[R4] a cycle that was created but stayed empty is reported', async (t) => {
  const { fail, mock } = await openSession(t);
  mock.failOnce('POST /rest/api/latest/testcycles/cycle-3/testcases', { status: 500 });

  assert.match(await fail('qmetry_create_test_cycle', CYCLE), /SHOP-TR-3 exists now, but it is empty/);
});

test('[R5] cycle results count every execution and list what needs attention', async (t) => {
  const { read } = await openSession(t);

  const { total, results, needs_attention } = await read<Results>('qmetry_get_cycle_results', {
    cycle_key: 'SHOP-TR-2'
  });

  assert.equal(total, CATALOGUE_CASES);
  assert.deepEqual(results, [
    { result: 'Pass', count: 103, share: '98%' },
    { result: 'Fail', count: 2, share: '1.9%' }
  ]);
  assert.deepEqual(
    needs_attention.map(({ key }) => key),
    ['SHOP-TC-107', 'SHOP-TC-108'],
    'both failures are on the second page'
  );
});

test('[R5] a new plan adds up the results of its cycles', async (t) => {
  const { call, read } = await openSession(t);
  const cycle_keys = ['SHOP-TR-1', 'SHOP-TR-2', 'SHOP-TR-1'];

  await call('qmetry_create_test_plan', { project_key: 'SHOP', name: 'Release 2.5', cycle_keys });
  const plan = await read<Results>('qmetry_get_plan_results', { plan_key: 'SHOP-TP-2' });

  assert.equal(plan.total, CATALOGUE_CASES + 3);
  assert.equal(plan.results.find(({ result }) => result === 'Fail')?.count, 3);
  assert.deepEqual(
    plan.cycles.map(({ key, total }) => [key, total]),
    [
      ['SHOP-TR-1', 3],
      ['SHOP-TR-2', CATALOGUE_CASES]
    ]
  );
});
