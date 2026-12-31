import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import type { JiraClient } from '../clients/jira.ts';
import type { NewTestCase, QMetryClient } from '../clients/qmetry.ts';
import { toQMetryDate } from '../format/dates.ts';
import { cycleKey, planKey, projectKey, projectOf, summary, testCaseKey, text } from './fields.ts';
import { messageOf, registerChangeTool, registerReadTool } from './tool.ts';

const MAX_TEST_CASES_AT_ONCE = 50;
const MAX_LISTED_TEST_CASES = 500;
const RESULTS_THAT_NEED_ATTENTION: readonly string[] = ['Fail', 'Blocked'];

const folderPath = text('Path of the folder from the top, for example Checkout/Payment');
const isoDate = z.iso.date('Use a real date in the form 2027-03-05');

const testCaseFields = {
  summary: summary('What the test proves, in one line'),
  description: text('Why this test exists: the rule or the risk it covers'),
  precondition: text('What must be true before the first step').optional(),
  priority: text('Name of a priority in the project, for example High').default('Medium'),
  labels: z.array(text('Labels that do not exist yet are created')).default([]),
  steps: z
    .array(
      z.strictObject({
        action: text('What the tester does'),
        test_data: text('The values to use').optional(),
        expected_result: text('What the tester must see')
      })
    )
    .min(1, 'A test case needs at least one step')
};

type TestCaseInput = z.output<z.ZodObject<typeof testCaseFields>>;

/** Rounds down: one failure in a thousand must not look like 100%. */
const percent = (part: number, total: number): string => `${Math.floor((part * 1000) / total) / 10}%`;

const describeCounts = (counts: Readonly<Record<string, number>>) => {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const results = Object.entries(counts).map(([result, count]) => ({ result, count, share: percent(count, total) }));
  return { total, results };
};

const countBy = (names: readonly string[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const name of names) counts[name] = (counts[name] ?? 0) + 1;
  return counts;
};

export const registerQMetryTools = (
  server: McpServer,
  { qmetry, jira }: { readonly qmetry: QMetryClient; readonly jira: JiraClient },
  isDryRun: boolean
): void => {
  /** Resolves every name before the first test case is created, so a wrong name creates nothing. */
  const prepareTestCases = async (key: string, folder: string | undefined, testCases: readonly TestCaseInput[]) => {
    const projectId = await qmetry.findProjectId(key);
    const folderId = folder ? (await qmetry.findFolder(projectId, folder)).id : undefined;
    const labelIds = new Map((await qmetry.getLabels(projectId)).map(({ name, id }) => [name.toLowerCase(), id]));
    const priorityIds = new Map<string, number>();
    for (const name of new Set(testCases.map(({ priority }) => priority))) {
      priorityIds.set(name, await qmetry.findPriorityId(projectId, name));
    }

    const labelId = async (name: string): Promise<number> => {
      const known = labelIds.get(name.toLowerCase());
      if (known !== undefined) return known;
      const id = await qmetry.createLabel(projectId, name);
      labelIds.set(name.toLowerCase(), id);
      return id;
    };

    return async (testCase: TestCaseInput): Promise<string> => {
      const labels: number[] = [];
      for (const name of testCase.labels) labels.push(await labelId(name));
      const priority = priorityIds.get(testCase.priority) as NewTestCase['priority'];
      return (await qmetry.createTestCase({ ...testCase, projectId, folderId, priority, labels })).key;
    };
  };

  registerReadTool(
    server,
    'qmetry_get_test_cases',
    {
      title: 'List QMetry test cases',
      description: 'Lists the test cases of a project, or of one folder and the folders below it.',
      input: {
        project_key: projectKey,
        folder_path: folderPath.optional(),
        max_results: z.int().min(1).max(MAX_LISTED_TEST_CASES).default(50)
      }
    },
    async ({ project_key, folder_path, max_results }) => {
      const projectId = await qmetry.findProjectId(project_key);
      const { total, items } = await qmetry.searchTestCases(projectId, folder_path, max_results);
      const test_cases = items.map(({ key, summary: name, priority, status }) => ({
        key,
        summary: name,
        priority: priority?.name ?? 'None',
        status: status?.name ?? 'None'
      }));
      return { total, shown: test_cases.length, test_cases };
    }
  );

  registerChangeTool(
    server,
    isDryRun,
    'qmetry_create_test_case',
    {
      title: 'Create a QMetry test case',
      description: 'Creates one test case with steps. For more than one use qmetry_create_test_cases_bulk.',
      input: { project_key: projectKey, folder_path: folderPath.optional(), ...testCaseFields }
    },
    async ({ project_key, folder_path, ...testCase }) => {
      const create = await prepareTestCases(project_key, folder_path, [testCase]);
      return {
        intent: `create the test case "${testCase.summary}" in ${folder_path ?? project_key}`,
        run: async () => `Test case ${await create(testCase)} created: ${testCase.summary}`
      };
    }
  );

  registerChangeTool(
    server,
    isDryRun,
    'qmetry_create_test_cases_bulk',
    {
      title: 'Create several QMetry test cases',
      description:
        'Creates up to 50 test cases in one folder. When some fail, the answer lists ' +
        'the created and the failed ones. Then send only the failed ones again.',
      input: {
        project_key: projectKey,
        folder_path: folderPath,
        test_cases: z.array(z.strictObject(testCaseFields)).min(1).max(MAX_TEST_CASES_AT_ONCE)
      }
    },
    async ({ project_key, folder_path, test_cases }) => {
      const create = await prepareTestCases(project_key, folder_path, test_cases);
      const names = test_cases.map((testCase) => `- ${testCase.summary}`).join('\n');
      return {
        intent: `create ${test_cases.length} test cases in ${folder_path}:\n${names}\n`,
        run: async () => {
          const created: string[] = [];
          const failed: string[] = [];
          // One after the other: the keys follow the order of the list, and the service gets no burst.
          for (const testCase of test_cases) {
            try {
              created.push(`${await create(testCase)}: ${testCase.summary}`);
            } catch (error) {
              failed.push(`${testCase.summary} (${messageOf(error)})`);
            }
          }
          const report = `Created ${created.length} of ${test_cases.length} test cases.\n${created.join('\n')}`;
          if (failed.length === 0) return report;
          throw new Error(`${report}\nFailed, send only these again:\n${failed.join('\n')}`);
        }
      };
    }
  );

  registerChangeTool(
    server,
    isDryRun,
    'qmetry_update_tc_status',
    {
      title: 'Change the status of a test case',
      description: 'Changes the status of the latest version of a test case, for example to Done.',
      input: { tc_key: testCaseKey, status: text('Name of a test case status in the project') }
    },
    async ({ tc_key, status }) => {
      const projectId = await qmetry.findProjectId(projectOf(tc_key));
      const testCase = await qmetry.findTestCase(projectId, tc_key);
      const statusId = await qmetry.findStatusId(projectId, status);
      return {
        intent: `change ${tc_key} from "${testCase.status?.name ?? 'None'}" to "${status}"`,
        run: async () => {
          await qmetry.setTestCaseStatus(testCase, statusId);
          return `${tc_key} is now "${status}".`;
        }
      };
    }
  );

  registerChangeTool(
    server,
    isDryRun,
    'qmetry_create_test_cycle',
    {
      title: 'Create a QMetry test cycle',
      description:
        'Creates a test cycle with all test cases of a folder (folder_path) or with chosen ones (tc_keys). ' +
        'Give exactly one of the two.',
      input: {
        project_key: projectKey,
        name: summary('Name of the cycle, for example Checkout - Regression'),
        description: text('What this cycle covers').optional(),
        folder_path: folderPath.optional(),
        tc_keys: z.array(testCaseKey).min(1).optional(),
        assignee: text('Full name or email of the person who runs the cycle').optional(),
        planned_start_date: isoDate.optional(),
        planned_end_date: isoDate.optional()
      }
    },
    async ({
      project_key,
      name,
      description,
      folder_path,
      tc_keys,
      assignee,
      planned_start_date,
      planned_end_date
    }) => {
      if (Boolean(folder_path) === Boolean(tc_keys)) throw new Error('Give either folder_path or tc_keys.');
      if (planned_start_date && planned_end_date && planned_end_date < planned_start_date) {
        throw new Error('planned_end_date is before planned_start_date.');
      }
      const projectId = await qmetry.findProjectId(project_key);
      const testCases = tc_keys
        ? await Promise.all([...new Set(tc_keys)].map((key) => qmetry.findTestCase(projectId, key)))
        : (await qmetry.searchTestCases(projectId, folder_path)).items;
      if (testCases.length === 0) throw new Error(`The folder ${folder_path} has no test cases.`);
      const person = assignee ? await jira.findPerson(assignee, { project: project_key }) : undefined;

      return {
        intent: `create the test cycle "${name}" with ${testCases.length} test cases`,
        run: async () => {
          const cycle = await qmetry.createCycle({
            projectId,
            summary: name,
            description,
            assignee: person?.accountId,
            plannedStartDate: planned_start_date && toQMetryDate(planned_start_date),
            plannedEndDate: planned_end_date && toQMetryDate(planned_end_date)
          });
          try {
            await qmetry.linkTestCases(cycle.id, testCases);
          } catch (error) {
            throw new Error(`Cycle ${cycle.key} exists now, but it is empty. ${messageOf(error)}`, { cause: error });
          }
          return `Test cycle ${cycle.key} created with ${testCases.length} test cases: ${name}`;
        }
      };
    }
  );

  registerChangeTool(
    server,
    isDryRun,
    'qmetry_create_test_plan',
    {
      title: 'Create a QMetry test plan',
      description: 'Creates a test plan that groups test cycles, for example for one release.',
      input: {
        project_key: projectKey,
        name: summary('Name of the plan, for example Release 2.4'),
        description: text('What this plan covers').optional(),
        cycle_keys: z.array(cycleKey).min(1)
      }
    },
    async ({ project_key, name, description, cycle_keys }) => {
      const projectId = await qmetry.findProjectId(project_key);
      const cycles = await Promise.all([...new Set(cycle_keys)].map((key) => qmetry.getCycle(key)));
      return {
        intent: `create the test plan "${name}" with ${cycles.map(({ key }) => key).join(', ')}`,
        run: async () => {
          const testcycles = { testcycleIds: cycles.map(({ id }) => id) };
          const plan = await qmetry.createPlan({ projectId, summary: name, description, testcycles });
          return `Test plan ${plan.key} created with ${cycles.length} test cycles: ${name}`;
        }
      };
    }
  );

  registerReadTool(
    server,
    'qmetry_get_cycle_results',
    {
      title: 'Read the results of a test cycle',
      description: 'Counts the results of a test cycle and lists every failed and blocked test case.',
      input: { cycle_key: cycleKey }
    },
    async ({ cycle_key }) => {
      const cycle = await qmetry.getCycle(cycle_key);
      const executions = await qmetry.getExecutions(cycle.id);
      return {
        key: cycle_key,
        name: cycle.summary,
        status: cycle.status?.name ?? 'None',
        ...describeCounts(countBy(executions.map(({ result }) => result))),
        needs_attention: executions.filter(({ result }) => RESULTS_THAT_NEED_ATTENTION.includes(result))
      };
    }
  );

  registerReadTool(
    server,
    'qmetry_get_plan_results',
    {
      title: 'Read the results of a test plan',
      description: 'Adds up the results of all test cycles in a plan and shows them per cycle.',
      input: { plan_key: planKey }
    },
    async ({ plan_key }) => {
      const plan = await qmetry.getPlan(plan_key);
      const cycles = await qmetry.getPlanCycles(plan.id);
      const counts = await Promise.all(cycles.map(({ id }) => qmetry.countResults(id)));

      const all: Record<string, number> = {};
      for (const [result, count] of counts.flatMap((cycle) => Object.entries(cycle))) {
        all[result] = (all[result] ?? 0) + count;
      }
      return {
        key: plan_key,
        name: plan.summary,
        status: plan.status?.name ?? 'None',
        ...describeCounts(all),
        cycles: cycles.map(({ key, summary: name }, index) => ({ key, name, ...describeCounts(counts[index] ?? {}) }))
      };
    }
  );
};
