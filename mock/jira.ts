/** The part of the Jira Cloud REST API v3 that the tools use, with the checks that Jira makes. */
import type { AdfNode } from '../src/format/adf.ts';
import { PEOPLE, type SampleData, type SampleIssue } from './data.ts';
import { changes, HttpError, reads, type Route } from './http.ts';

/** Fewer than people ask for, because Jira does not promise full pages. */
const PAGE_SIZE = 4;

const WORKFLOW: Readonly<Record<string, readonly string[]>> = {
  'To Do': ['In Progress'],
  'In Progress': ['In Review', 'To Do'],
  'In Review': ['Not Done', 'Done', 'In Progress'],
  'Not Done': ['In Progress'],
  Done: ['In Progress']
};
const BUTTONS: Readonly<Record<string, string>> = { Done: 'Approve', 'Not Done': 'Reject' };

const refuse = (...errorMessages: string[]): never => {
  throw new HttpError(400, { errorMessages, errors: {} });
};

const CATEGORY: Readonly<Record<string, string>> = { 'To Do': 'To Do', Done: 'Done' };

const VALUES_OF: Readonly<Record<string, (issue: SampleIssue) => readonly string[]>> = {
  project: () => ['SHOP'],
  status: ({ status }) => [status],
  statuscategory: ({ status }) => [CATEGORY[status] ?? 'In Progress'],
  issuetype: ({ type }) => [type],
  priority: ({ priority }) => [priority],
  assignee: ({ assignee }) => [assignee?.displayName ?? 'EMPTY'],
  labels: ({ labels }) => labels,
  summary: ({ summary }) => [summary]
};

/** Understands "field = value", "!=", "~" (contains) and open sprints, joined with AND. */
const matches = (jql: string) => {
  const [conditions = ''] = jql.split(/\s*ORDER BY /i);
  if (conditions.trim() === '') return refuse('Unbounded JQL queries are not allowed here. Add a condition.');

  const checks = conditions.split(/\s+AND\s+/i).map((condition) => {
    if (/^sprint in openSprints\(\)$/i.test(condition)) return (issue: SampleIssue) => issue.inOpenSprint;
    const [, field = '', operator, value = ''] = /^(\w+)\s*(!?=|~)\s*"?([^"]+?)"?$/.exec(condition) ?? [];
    const read = VALUES_OF[field.toLowerCase()];
    if (!read) return refuse(`The sample server does not understand "${condition}".`);
    const wanted = value.toLowerCase();
    return (issue: SampleIssue) => {
      const values = read(issue).map((text) => text.toLowerCase());
      if (operator === '~') return values.some((text) => text.includes(wanted));
      return values.includes(wanted) === (operator === '=');
    };
  });
  return (issue: SampleIssue): boolean => checks.every((check) => check(issue));
};

const isDocument = (value: unknown): boolean => {
  const document = value as AdfNode | undefined;
  const hasEmptyText = (node: AdfNode): boolean =>
    (node.type === 'text' && !node.text) || (node.content ?? []).some(hasEmptyText);
  return document?.type === 'doc' && document.version === 1 && !hasEmptyText(document);
};

const toJson = (issue: SampleIssue) => ({
  key: issue.key,
  fields: {
    summary: issue.summary,
    status: { name: issue.status },
    issuetype: { name: issue.type },
    priority: { name: issue.priority },
    labels: issue.labels,
    assignee: issue.assignee,
    reporter: PEOPLE[0],
    description: issue.description
  }
});

export const jiraRoutes = (data: SampleData): Route[] => {
  const find = (key: string | undefined): SampleIssue => {
    const issue = data.issues.find((candidate) => candidate.key === key);
    if (!issue) throw new HttpError(404, { errorMessages: ['Issue does not exist.'], errors: {} });
    return issue;
  };
  const transitionsOf = ({ status }: SampleIssue) =>
    (WORKFLOW[status] ?? []).map((name) => ({ id: `to-${name}`, name: BUTTONS[name] ?? name, to: { name } }));

  return [
    reads('GET', '/rest/api/3/issue/*', ({ params }) => toJson(find(params[0]))),
    reads('GET', '/rest/api/3/issue/*/comment', ({ params, query }) => {
      const { comments } = find(params[0]);
      const sorted = query.get('orderBy') === '-created' ? comments.toReversed() : comments;
      return { total: comments.length, comments: sorted.slice(0, Number(query.get('maxResults') ?? 50)) };
    }),
    reads('GET', '/rest/api/3/issue/*/transitions', ({ params }) => ({ transitions: transitionsOf(find(params[0])) })),
    reads('POST', '/rest/api/3/search/jql', ({ body }) => {
      const found = data.issues.filter(matches(String(body.jql)));
      const start = Number(body.nextPageToken ?? 0);
      const end = start + Math.min(Number(body.maxResults ?? 50), PAGE_SIZE);
      const isLast = end >= found.length;
      return { issues: found.slice(start, end).map(toJson), isLast, ...(isLast ? {} : { nextPageToken: `${end}` }) };
    }),
    reads('POST', '/rest/api/3/search/approximate-count', ({ body }) => ({
      count: data.issues.filter(matches(String(body.jql))).length
    })),
    reads('GET', '/rest/api/3/user/assignable/search', ({ query }) => {
      if (query.has('issueKey')) find(query.get('issueKey') ?? '');
      else if (query.get('project') !== 'SHOP') refuse('Give a project or an issue key.');
      const wanted = (query.get('query') ?? '').toLowerCase();
      return PEOPLE.filter((person) => `${person.displayName} ${person.emailAddress}`.toLowerCase().includes(wanted));
    }),

    changes('POST', '/rest/api/3/issue/*/comment', ({ params, body }) => {
      const issue = find(params[0]);
      if (!isDocument(body.body)) refuse('Comment body is not valid!');
      issue.comments.push({ author: PEOPLE[0], created: new Date().toISOString(), body: body.body as AdfNode });
      return { id: `${issue.comments.length}` };
    }),
    changes('POST', '/rest/api/3/issue/*/transitions', ({ params, body }) => {
      const issue = find(params[0]);
      const { id } = body.transition as { id: string };
      const target = transitionsOf(issue).find((transition) => transition.id === id);
      if (!target) return refuse('The transition is not allowed from this status.');
      issue.status = target.to.name;
      return undefined;
    }),
    changes('PUT', '/rest/api/3/issue/*/assignee', ({ params, body }) => {
      const person = PEOPLE.find(({ accountId }) => accountId === body.accountId);
      if (!person) return refuse('The user does not exist.');
      find(params[0]).assignee = person;
      return undefined;
    }),
    changes('POST', '/rest/api/3/issue', ({ body }) => {
      const fields = body.fields as Record<string, never> & {
        project: { key: string };
        summary: string;
        labels: string[];
        priority: { name: string };
        issuetype: { name: string };
        description: AdfNode;
      };
      if (fields.project.key !== 'SHOP') {
        throw new HttpError(400, { errorMessages: [], errors: { project: 'Specify a valid project ID or key' } });
      }
      if (fields.labels.some((label) => /\s/.test(label))) refuse('A label must not contain spaces.');
      if (!isDocument(fields.description)) refuse('Description is not valid!');

      const key = `SHOP-${data.issues.length + 1}`;
      const { summary, labels, description } = fields;
      const more = { summary, labels, description, type: fields.issuetype.name, priority: fields.priority.name };
      data.issues.push({ key, ...more, status: 'To Do', assignee: null, inOpenSprint: false, comments: [] });
      return { id: key, key };
    })
  ];
};
