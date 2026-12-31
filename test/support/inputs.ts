/** Valid inputs. A test changes only the field it is about. */

export const STEP = { action: 'Use the coupon', expected_result: 'The total goes down' } as const;

export const TEST_CASE = {
  summary: 'A coupon works for guests',
  description: 'Guests use coupons too',
  steps: [STEP]
} as const;

export const BUG = {
  project_key: 'SHOP',
  summary: 'Total is wrong for 3 < 4 lamps',
  steps_to_reproduce: ['Add 3 lamps', 'Open the cart'],
  expected_result: '90.00',
  actual_result: '120.00',
  severity: 'High',
  environment: 'Staging, Chrome',
  affected_users: 'guests'
} as const;

export const CYCLE = { project_key: 'SHOP', name: 'Checkout - Regression', tc_keys: ['SHOP-TC-1'] } as const;

/** One valid call for every tool that changes something. */
export const CHANGES: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  jira_add_comment: { ticket_key: 'SHOP-1', comment: 'Retest passed' },
  jira_update_status: { ticket_key: 'SHOP-1', status: 'Done' },
  jira_assign_ticket: { ticket_key: 'SHOP-3', assignee: 'Ada Lind' },
  jira_create_bug: BUG,
  confluence_create_page: { space_key: 'QA', title: 'Release notes', content: 'Hello' },
  confluence_update_page: { page_id: '9001', content: 'One more line' },
  qmetry_create_test_case: { project_key: 'SHOP', labels: ['new-label'], ...TEST_CASE },
  qmetry_create_test_cases_bulk: { project_key: 'SHOP', folder_path: 'Returns', test_cases: [TEST_CASE] },
  qmetry_update_tc_status: { tc_key: 'SHOP-TC-1', status: 'Done' },
  qmetry_create_test_cycle: CYCLE,
  qmetry_create_test_plan: { project_key: 'SHOP', name: 'Release 2.5', cycle_keys: ['SHOP-TR-1'] }
};
