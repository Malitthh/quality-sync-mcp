/** The part of the "QMetry for Jira Cloud" Open API that the tools use, with its checks. */
import type { SampleData } from './data.ts';
import { changes, HttpError, page, reads, type Route } from './http.ts';

const PROJECT = { id: 10_000, key: 'SHOP', name: 'Corner Shop' } as const;
const API = '/rest/api/latest';
const DATE = /^\d{2}\/[A-Z][a-z]{2}\/\d{4} \d{2}:\d{2}$/;

const refuse = (status: number, message: string): never => {
  throw new HttpError(status, { message });
};

const checkProject = (id: unknown): void => {
  if (Number(id) !== PROJECT.id) refuse(404, 'Resource Not Found - Project does not exist');
};

type Filter = Readonly<Record<string, unknown>>;

export const qmetryRoutes = (data: SampleData): Route[] => {
  const nameOf = (list: readonly { id: number; name: string }[], id: unknown) => list.find((entry) => entry.id === id);
  const cycleOf = (idOrKey: string | undefined) =>
    data.cycles.find(({ id, key }) => id === idOrKey || key === idOrKey) ?? refuse(404, 'Resource Not Found');
  const planOf = (idOrKey: string | undefined) =>
    data.plans.find(({ id, key }) => id === idOrKey || key === idOrKey) ?? refuse(404, 'Resource Not Found');
  const cycleJson = ({ id, key, details }: SampleData['cycles'][number]) => ({
    id,
    key,
    summary: details.summary,
    status: data.statuses[1]
  });

  return [
    reads('POST', `${API}/projects`, ({ body, query }) =>
      page(
        [PROJECT, { id: 10_001, key: 'SHOPX', name: 'Other' }].filter(({ key }) => key.includes(`${body.search}`)),
        query
      )
    ),
    reads('GET', `${API}/projects/*/testcase-folders`, () => ({ total: data.folders.length, data: data.folders })),
    reads('GET', `${API}/projects/*/priorities`, () => data.priorities),
    reads('GET', `${API}/projects/*/testcase-statuses`, () => data.statuses),
    reads('GET', `${API}/projects/*/labels`, () => data.labels),
    reads('POST', `${API}/testcases/search`, ({ body, query }) => {
      const { projectId, folderId, key } = body.filter as Filter;
      checkProject(projectId);
      const found = data.testCases
        .filter((testCase) => folderId === undefined || testCase.folderId === folderId)
        .filter((testCase) => key === undefined || testCase.key.includes(`${key}`));
      return page(
        found.map((testCase) => ({
          id: testCase.id,
          key: testCase.key,
          summary: testCase.details.summary,
          priority: nameOf(data.priorities, testCase.details.priority),
          status: nameOf(data.statuses, testCase.statusId),
          version: { versionNo: testCase.versionNo, isLatestVersion: true }
        })),
        query
      );
    }),
    reads('GET', `${API}/testcycles/*`, ({ params }) => ({ data: cycleJson(cycleOf(params[0])) })),
    reads('POST', `${API}/testcycles/*/testcases/search`, ({ params, query }) => {
      const executions = cycleOf(params[0]).results.map(({ testCaseId, result }) => {
        const testCase = data.testCases.find(({ id }) => id === testCaseId);
        return { key: testCase?.key, summary: testCase?.details.summary, executionResult: { name: result } };
      });
      return page(executions, query);
    }),
    reads('POST', `${API}/testcycles/*/testcases/summary`, ({ params }) => {
      const groups = Map.groupBy(cycleOf(params[0]).results, ({ result }) => result);
      return { data: [...groups].map(([name, list]) => ({ executionResult: { name }, count: list.length })) };
    }),
    reads('GET', `${API}/testplans/*`, ({ params }) => {
      const { id, key, summary } = planOf(params[0]);
      return { data: { id, key, summary, status: data.statuses[1] } };
    }),
    reads('POST', `${API}/testplans/*/testcycles`, ({ params, query }) =>
      page(
        planOf(params[0]).cycleIds.map((id) => cycleJson(cycleOf(id))),
        query
      )
    ),

    changes('POST', `${API}/projects/*/labels`, ({ body }) => {
      const id = 31 + data.labels.length;
      data.labels.push({ id, name: String(body.name) });
      return { id };
    }),
    changes('POST', `${API}/testcases`, ({ body }) => {
      checkProject(body.projectId);
      const { labels, steps } = body as { labels: number[]; steps: { stepDetails?: string }[] };
      if (!nameOf(data.priorities, body.priority)) refuse(400, 'Priority does not exist.');
      if (!labels.every((id) => nameOf(data.labels, id))) refuse(400, 'Label does not exist.');
      if (!steps.every(({ stepDetails }) => stepDetails)) refuse(400, 'stepDetails is blank.');

      const number = data.testCases.length + 1;
      const created = { id: `case-${number}`, key: `SHOP-TC-${number}`, versionNo: 1 };
      data.testCases.push({ ...created, folderId: body.folderId as number, details: body, statusId: 21 });
      return { ...created, summary: body.summary };
    }),
    changes('PUT', `${API}/testcases/*/versions/*`, ({ params: [id, versionNo], body }) => {
      const testCase = data.testCases.find((candidate) => candidate.id === id);
      if (!testCase || testCase.versionNo !== Number(versionNo)) return refuse(404, 'Resource Not Found');
      if (!nameOf(data.statuses, body.status)) refuse(400, 'Status does not exist.');
      testCase.statusId = body.status as number;
      return undefined;
    }),
    changes('POST', `${API}/testcycles`, ({ body }) => {
      checkProject(body.projectId);
      for (const date of [body.plannedStartDate, body.plannedEndDate]) {
        if (date !== undefined && !DATE.test(String(date))) refuse(400, 'Accepted date format: dd/MMM/yyyy HH:mm');
      }
      const number = data.cycles.length + 1;
      const cycle = { id: `cycle-${number}`, key: `SHOP-TR-${number}`, details: body, results: [] };
      data.cycles.push(cycle);
      return { id: cycle.id, key: cycle.key };
    }),
    changes('POST', `${API}/testcycles/*/testcases`, ({ params, body }) => {
      const cycle = cycleOf(params[0]);
      for (const { id, versionNo } of body.testCases as { id: string; versionNo: number }[]) {
        if (!data.testCases.some((testCase) => testCase.id === id && testCase.versionNo === versionNo)) {
          refuse(400, 'Test case version does not exist.');
        }
        cycle.results.push({ testCaseId: id, result: 'Not Executed' });
      }
      return undefined;
    }),
    changes('POST', `${API}/testplans`, ({ body }) => {
      checkProject(body.projectId);
      const { testcycleIds } = body.testcycles as { testcycleIds: string[] };
      for (const id of testcycleIds) cycleOf(id);
      const number = data.plans.length + 1;
      const plan = { id: `plan-${number}`, key: `SHOP-TP-${number}` };
      data.plans.push({ ...plan, summary: String(body.summary), cycleIds: testcycleIds });
      return plan;
    })
  ];
};
