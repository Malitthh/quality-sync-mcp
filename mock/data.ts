/** Sample data about "Corner Shop", a shop that does not exist. Every server starts with a fresh copy. */
import type { AdfNode } from '../src/format/adf.ts';

const text = (value: string): AdfNode => ({ type: 'text', text: value });
const paragraph = (...content: AdfNode[]): AdfNode => ({ type: 'paragraph', content });
const item = (value: string): AdfNode => ({ type: 'listItem', content: [paragraph(text(value))] });
const cell = (value: string): AdfNode => ({ type: 'tableCell', content: [paragraph(text(value))] });

/** Built with every kind of block that people use in Jira, because the end of a ticket matters most. */
const COUPON_BUG: AdfNode = {
  type: 'doc',
  version: 1,
  content: [
    paragraph(text('A coupon is taken off twice when the customer goes back to the cart.')),
    { type: 'heading', attrs: { level: 3 }, content: [text('Steps to reproduce')] },
    {
      type: 'orderedList',
      content: [item('Add a lamp to the cart'), item('Use the coupon SAVE10'), item('Go back and open checkout again')]
    },
    {
      type: 'table',
      content: [
        { type: 'tableRow', content: [cell('Expected'), cell('Actual')] },
        { type: 'tableRow', content: [cell('27.00'), cell('24.30')] }
      ]
    },
    { type: 'codeBlock', attrs: { language: 'text' }, content: [text('POST /cart/coupon 200')] },
    paragraph(text('Seen by '), { type: 'mention', attrs: { id: 'person-2', text: '@Ben Ortiz' } })
  ]
};

export const PEOPLE = [
  { accountId: 'person-1', displayName: 'Ada Lind', emailAddress: 'ada@example.com' },
  { accountId: 'person-2', displayName: 'Ben Ortiz', emailAddress: 'ben@example.com' },
  { accountId: 'person-3', displayName: 'Ben Okoro', emailAddress: 'okoro@example.com' }
] as const;

type Person = (typeof PEOPLE)[number];

export interface SampleIssue {
  readonly key: string;
  readonly summary: string;
  readonly type: string;
  readonly priority: string;
  readonly labels: readonly string[];
  readonly description: AdfNode | null;
  readonly inOpenSprint: boolean;
  readonly comments: { readonly author: Person; readonly created: string; readonly body: AdfNode }[];
  status: string;
  assignee: Person | null;
}

export interface SamplePage {
  readonly id: string;
  readonly spaceId: string;
  readonly parentId: string | undefined;
  title: string;
  content: string;
  version: number;
}

export interface SampleTestCase {
  readonly id: string;
  readonly key: string;
  readonly folderId: number | undefined;
  readonly details: Readonly<Record<string, unknown>>;
  readonly versionNo: number;
  statusId: number;
}

export interface SampleCycle {
  readonly id: string;
  readonly key: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly results: { readonly testCaseId: string; readonly result: string }[];
}

export interface SamplePlan {
  readonly id: string;
  readonly key: string;
  readonly summary: string;
  readonly cycleIds: readonly string[];
}

const issue = (
  number: number,
  summary: string,
  [type, status, priority]: readonly [string, string, string],
  more: Partial<SampleIssue> = {}
): SampleIssue => ({
  key: `SHOP-${number}`,
  summary,
  type,
  status,
  priority,
  labels: [],
  description: null,
  inOpenSprint: true,
  comments: [],
  assignee: null,
  ...more
});

const comment = (author: Person, day: number, value: string) => ({
  author,
  created: `2027-03-0${day}T09:00:00.000+0000`,
  body: { type: 'doc', version: 1, content: [paragraph(text(value))] }
});

/** More than one page of 100, so a tool that forgets the second page gets caught. */
export const CATALOGUE_CASES = 105;

const testCase = (number: number, folderId: number, summary: string): SampleTestCase => ({
  id: `case-${number}`,
  key: `SHOP-TC-${number}`,
  folderId,
  details: { summary, priority: 12 },
  versionNo: number === 1 ? 2 : 1,
  statusId: 21
});

export const createSampleData = () => {
  const testCases = [
    testCase(1, 100, 'Pay with a valid card'),
    testCase(2, 101, 'A coupon is taken off once'),
    testCase(3, 101, 'An expired coupon is refused'),
    ...Array.from({ length: CATALOGUE_CASES }, (_, index) =>
      testCase(index + 4, 102, `Open the page of product ${index + 1}`)
    )
  ];
  const catalogueResults = testCases
    .slice(3)
    .map(({ id }, index) => ({ testCaseId: id, result: index < 103 ? 'Pass' : 'Fail' }));

  return {
    issues: [
      issue(1, 'Coupon is taken off twice', ['Bug', 'In Review', 'High'], {
        labels: ['checkout'],
        description: COUPON_BUG,
        assignee: PEOPLE[1],
        comments: [
          comment(PEOPLE[0], 1, 'I can reproduce it with SAVE10.'),
          comment(PEOPLE[1], 2, 'Fixed. The coupon is now stored once per cart.')
        ]
      }),
      issue(2, 'Pay as a guest', ['Story', 'In Progress', 'Medium'], { assignee: PEOPLE[0] }),
      issue(3, 'Search ignores accents', ['Bug', 'To Do', 'Low']),
      issue(4, 'Show the delivery date', ['Story', 'To Do', 'Medium']),
      issue(5, 'Empty cart shows an error', ['Bug', 'Done', 'High']),
      issue(6, 'Photos load slowly', ['Bug', 'To Do', 'Medium'], { inOpenSprint: false }),
      issue(7, 'Remember the last address', ['Story', 'To Do', 'Low'], { inOpenSprint: false })
    ],
    spaces: [
      { id: '500', key: 'QA' },
      { id: '501', key: 'DOCS' }
    ],
    pages: [
      { id: '9000', spaceId: '500', parentId: undefined, title: 'Test Reports', content: '<p>All reports.</p>' },
      {
        id: '9001',
        spaceId: '500',
        parentId: '9000',
        title: 'Test Report - Sprint 11',
        content: '<h2>Result</h2><p>41 of 42 passed.</p>'
      },
      { id: '9002', spaceId: '501', parentId: undefined, title: 'Test Reports', content: '<p>Moved to QA.</p>' }
    ].map((page): SamplePage => ({ ...page, version: 1 })),
    folders: [
      { id: 100, name: 'Checkout', children: [{ id: 101, name: 'Coupons', children: [] }] },
      { id: 102, name: 'Catalogue', children: [] },
      { id: 103, name: 'Returns', children: [] }
    ],
    priorities: [
      { id: 11, name: 'High' },
      { id: 12, name: 'Medium' },
      { id: 13, name: 'Low' }
    ],
    statuses: [
      { id: 21, name: 'To Do' },
      { id: 22, name: 'In Progress' },
      { id: 23, name: 'Done' }
    ],
    labels: [{ id: 31, name: 'smoke' }],
    testCases,
    cycles: [
      {
        id: 'cycle-1',
        key: 'SHOP-TR-1',
        details: { summary: 'Checkout - Smoke' },
        results: [
          { testCaseId: 'case-1', result: 'Pass' },
          { testCaseId: 'case-2', result: 'Fail' },
          { testCaseId: 'case-3', result: 'Blocked' }
        ]
      },
      { id: 'cycle-2', key: 'SHOP-TR-2', details: { summary: 'Catalogue - Regression' }, results: catalogueResults }
    ] as SampleCycle[],
    plans: [
      { id: 'plan-1', key: 'SHOP-TP-1', summary: 'Release 2.4', cycleIds: ['cycle-1', 'cycle-2'] }
    ] as SamplePlan[]
  };
};

export type SampleData = ReturnType<typeof createSampleData>;
