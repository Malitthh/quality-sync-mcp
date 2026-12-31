/**
 * QMetry Test Management for Jira Cloud, Open API.
 * The API works with internal ids. People work with names and keys, so this client translates.
 */
import type { QMetrySettings } from '../config.ts';
import { createHttpClient } from './http.ts';

interface Named {
  readonly id: number;
  readonly name: string;
}

interface Folder extends Named {
  readonly children?: readonly Folder[];
}

interface Page<T> {
  readonly total: number;
  readonly data: readonly T[];
}

interface TestCase {
  readonly id: string;
  readonly key: string;
  readonly summary: string;
  readonly priority?: Named | null;
  readonly status?: Named | null;
  readonly version: { readonly versionNo: number };
}

interface Execution {
  readonly key: string;
  readonly summary: string;
  readonly executionResult?: Named | null;
}

interface Summary {
  readonly id: string;
  readonly key: string;
  readonly summary: string;
  readonly status?: Named | null;
}

export interface TestStep {
  readonly action: string;
  readonly test_data?: string | undefined;
  readonly expected_result: string;
}

export interface NewTestCase {
  readonly projectId: number;
  readonly folderId?: number | undefined;
  readonly summary: string;
  readonly description: string;
  readonly precondition?: string | undefined;
  readonly priority: number;
  readonly labels: readonly number[];
  readonly steps: readonly TestStep[];
}

const PAGE_SIZE = 100;
const NOT_EXECUTED = 'Not Executed';

const byName = <T extends Named>(kind: string, name: string, items: readonly T[]): T => {
  const match = items.find((item) => item.name.toLowerCase() === name.trim().toLowerCase());
  if (!match) throw new Error(`There is no ${kind} "${name}". Available: ${items.map((i) => i.name).join(', ')}.`);
  return match;
};

const withSubfolders = (folder: Folder): number[] => [folder.id, ...(folder.children ?? []).flatMap(withSubfolders)];

export type QMetryClient = ReturnType<typeof createQMetryClient>;

export const createQMetryClient = (settings: () => QMetrySettings, timeoutMs?: number) => {
  const connect = () => {
    const { baseUrl, apiKey } = settings();
    return { baseUrl: `${baseUrl}/rest/api/latest`, headers: { apiKey } };
  };
  const http = createHttpClient('QMetry', connect, timeoutMs);

  /** Reads page after page. A list that stops at the first page looks complete and is wrong. */
  const readAll = async <T>(path: string, body: object, limit = Infinity): Promise<{ total: number; items: T[] }> => {
    const items: T[] = [];
    let total: number;
    do {
      const maxResults = Math.min(PAGE_SIZE, limit - items.length);
      const page = await http.post<Page<T>>(path, body, { startAt: items.length, maxResults });
      total = page.total;
      items.push(...page.data);
      if (page.data.length === 0) break;
    } while (items.length < Math.min(total, limit));
    return { total, items };
  };

  const findProjectId = async (key: string): Promise<number> => {
    const { items } = await readAll<Named & { key: string }>('/projects', { search: key, qmetryEnabled: true });
    const project = items.find((item) => item.key === key);
    if (!project) throw new Error(`QMetry has no project "${key}", or QMetry is not switched on for it.`);
    return project.id;
  };

  const findFolder = async (projectId: number, path: string): Promise<Folder> => {
    const { data } = await http.get<Page<Folder>>(`/projects/${projectId}/testcase-folders`);
    let level: readonly Folder[] = data;
    let folder: Folder | undefined;
    for (const name of path.split('/')) {
      folder = byName('folder', name, level);
      level = folder.children ?? [];
    }
    return folder as Folder;
  };

  const searchTestCases = async (projectId: number, folderPath: string | undefined, limit = Infinity) => {
    if (!folderPath) return readAll<TestCase>('/testcases/search', { filter: { projectId } }, limit);

    const found = new Map<string, TestCase>();
    for (const folderId of withSubfolders(await findFolder(projectId, folderPath))) {
      const { items } = await readAll<TestCase>('/testcases/search', { filter: { projectId, folderId } });
      for (const item of items) found.set(item.id, item);
    }
    const items = [...found.values()];
    return { total: items.length, items: items.slice(0, limit) };
  };

  const findTestCase = async (projectId: number, key: string): Promise<TestCase> => {
    const { items } = await readAll<TestCase>('/testcases/search', { filter: { projectId, key } });
    const match = items.find((item) => item.key === key);
    if (!match) throw new Error(`There is no test case ${key}.`);
    return match;
  };

  const countResults = async (cycleId: string): Promise<Record<string, number>> => {
    const { data } = await http.post<{ data: { executionResult?: Named | null; count: number }[] }>(
      `/testcycles/${cycleId}/testcases/summary`,
      { filter: {} }
    );
    return Object.fromEntries(data.map(({ executionResult, count }) => [executionResult?.name ?? NOT_EXECUTED, count]));
  };

  return {
    findProjectId,
    findFolder,
    searchTestCases,
    findTestCase,
    countResults,
    findPriorityId: async (projectId: number, name: string) =>
      byName('priority', name, await http.get<Named[]>(`/projects/${projectId}/priorities`)).id,
    findStatusId: async (projectId: number, name: string) =>
      byName('test case status', name, await http.get<Named[]>(`/projects/${projectId}/testcase-statuses`)).id,
    getLabels: (projectId: number) => http.get<Named[]>(`/projects/${projectId}/labels`),
    createLabel: async (projectId: number, name: string) =>
      (await http.post<{ id: number }>(`/projects/${projectId}/labels`, { name })).id,

    createTestCase: ({ steps, ...testCase }: NewTestCase) =>
      http.post<{ key: string }>('/testcases', {
        ...testCase,
        steps: steps.map((step) => ({
          stepDetails: step.action,
          testData: step.test_data,
          expectedResult: step.expected_result
        }))
      }),
    setTestCaseStatus: ({ id, version }: TestCase, status: number) =>
      http.put(`/testcases/${id}/versions/${version.versionNo}`, { status }),

    createCycle: (cycle: Readonly<Record<string, unknown>>) =>
      http.post<{ id: string; key: string }>('/testcycles', cycle),
    linkTestCases: (cycleId: string, testCases: readonly TestCase[]) =>
      http.post<undefined>(`/testcycles/${cycleId}/testcases`, {
        testCases: testCases.map(({ id, version }) => ({ id, versionNo: version.versionNo }))
      }),
    getCycle: async (key: string) => (await http.get<{ data: Summary }>(`/testcycles/${key}`)).data,
    getExecutions: async (cycleId: string) => {
      const { items } = await readAll<Execution>(`/testcycles/${cycleId}/testcases/search`, { filter: {} });
      return items.map(({ key, summary, executionResult }) => ({
        key,
        summary,
        result: executionResult?.name ?? NOT_EXECUTED
      }));
    },

    createPlan: (plan: Readonly<Record<string, unknown>>) => http.post<{ id: string; key: string }>('/testplans', plan),
    getPlan: async (key: string) => (await http.get<{ data: Summary }>(`/testplans/${key}`)).data,
    getPlanCycles: async (planId: string) =>
      (await readAll<Summary>(`/testplans/${planId}/testcycles`, { filter: {} })).items
  };
};
