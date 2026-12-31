import type { AtlassianSettings } from '../config.ts';
import { adfToText, type AdfNode } from '../format/adf.ts';
import { atlassianConnection } from './atlassian.ts';
import { createHttpClient } from './http.ts';

interface Named {
  readonly name: string;
}

interface Person {
  readonly accountId: string;
  readonly displayName: string;
  readonly emailAddress?: string;
}

interface IssueFields {
  readonly summary: string;
  readonly description?: AdfNode | null;
  readonly status: Named;
  readonly issuetype: Named;
  readonly priority?: Named | null;
  readonly assignee?: Person | null;
  readonly reporter?: Person | null;
  readonly labels?: readonly string[];
}

interface Issue {
  readonly key: string;
  readonly fields: IssueFields;
}

interface Transition {
  readonly id: string;
  readonly name: string;
  readonly to: Named;
}

interface CommentPage {
  readonly total: number;
  readonly comments: readonly { readonly author?: Person; readonly created: string; readonly body: AdfNode }[];
}

const LIST_FIELDS = ['summary', 'status', 'issuetype', 'priority', 'assignee', 'labels'] as const;
const DETAIL_FIELDS = [...LIST_FIELDS, 'reporter', 'description'] as const;
const LATEST_COMMENTS = 5;

const toRow = ({ key, fields }: Issue) => ({
  key,
  summary: fields.summary,
  status: fields.status.name,
  type: fields.issuetype.name,
  priority: fields.priority?.name ?? 'None',
  assignee: fields.assignee?.displayName ?? 'Unassigned',
  labels: fields.labels ?? []
});

const same = (left: string, right: string): boolean => left.trim().toLowerCase() === right.trim().toLowerCase();

const quoted = (names: readonly string[]): string => [...new Set(names)].map((name) => `"${name}"`).join(', ');

export type JiraClient = ReturnType<typeof createJiraClient>;

export const createJiraClient = (settings: () => AtlassianSettings, timeoutMs?: number) => {
  const http = createHttpClient('Jira', atlassianConnection(settings, '/rest/api/3'), timeoutMs);

  const getTicket = async (key: string) => {
    const [issue, page] = await Promise.all([
      http.get<Issue>(`/issue/${key}`, { fields: DETAIL_FIELDS.join(',') }),
      http.get<CommentPage>(`/issue/${key}/comment`, { orderBy: '-created', maxResults: LATEST_COMMENTS })
    ]);
    return {
      ...toRow(issue),
      reporter: issue.fields.reporter?.displayName ?? 'Unknown',
      description: adfToText(issue.fields.description) || 'No description',
      comments_in_total: page.total,
      latest_comments: page.comments.map(({ author, created, body }) => ({
        author: author?.displayName ?? 'Unknown',
        created,
        text: adfToText(body)
      })),
      url: ticketUrl(key)
    };
  };

  const ticketUrl = (key: string): string => `${settings().baseUrl}/browse/${key}`;

  /** Jira may send fewer tickets than we ask for, so we follow the pages. */
  const search = async (jql: string, limit: number) => {
    const issues: Issue[] = [];
    let nextPageToken: string | undefined;
    do {
      const page = await http.post<{ issues: Issue[]; nextPageToken?: string }>('/search/jql', {
        jql,
        maxResults: limit - issues.length,
        fields: LIST_FIELDS,
        nextPageToken
      });
      issues.push(...page.issues);
      nextPageToken = page.nextPageToken;
    } while (nextPageToken && issues.length < limit);

    const total = nextPageToken
      ? (await http.post<{ count: number }>('/search/approximate-count', { jql })).count
      : issues.length;
    return { total, tickets: issues.map(toRow) };
  };

  /** Matches the full name of the status or of the button. "Done" must never become "Not done". */
  const findTransition = async (key: string, wanted: string) => {
    const { transitions } = await http.get<{ transitions: Transition[] }>(`/issue/${key}/transitions`);
    const matches = transitions.filter(({ name, to }) => same(to.name, wanted) || same(name, wanted));
    const match = matches.find(({ to }) => same(to.name, wanted)) ?? matches[0];
    if (!match) {
      const available = quoted(transitions.map(({ to }) => to.name)) || 'nothing';
      throw new Error(`${key} cannot move to "${wanted}". From here it can move to: ${available}.`);
    }
    return { id: match.id, status: match.to.name };
  };

  /** Finds one person who may work on a ticket or in a project. Never guesses between two people. */
  const findPerson = async (nameOrEmail: string, scope: { issueKey: string } | { project: string }) => {
    const people = await http.get<Person[]>('/user/assignable/search', { query: nameOrEmail, ...scope });
    const exact = people.filter(
      ({ displayName, emailAddress = '' }) => same(displayName, nameOrEmail) || same(emailAddress, nameOrEmail)
    );
    const candidates = exact.length > 0 ? exact : people;
    const [person] = candidates;
    if (!person) throw new Error(`Nobody called "${nameOrEmail}" can be assigned here. Check the name in Jira.`);
    if (candidates.length > 1) {
      const names = candidates.map(({ displayName, emailAddress }) => `${displayName} <${emailAddress ?? 'hidden'}>`);
      throw new Error(`"${nameOrEmail}" fits more than one person: ${names.join(', ')}. Use the full name or email.`);
    }
    return { accountId: person.accountId, name: person.displayName };
  };

  return {
    getTicket,
    ticketUrl,
    search,
    findTransition,
    findPerson,
    getStatus: async (key: string) =>
      (await http.get<Issue>(`/issue/${key}`, { fields: 'status,summary' })).fields.status.name,
    addComment: (key: string, body: AdfNode) => http.post<{ id: string }>(`/issue/${key}/comment`, { body }),
    applyTransition: (key: string, id: string) =>
      http.post<undefined>(`/issue/${key}/transitions`, { transition: { id } }),
    assign: (key: string, accountId: string) => http.put(`/issue/${key}/assignee`, { accountId }),
    createIssue: (fields: Readonly<Record<string, unknown>>) => http.post<{ key: string }>('/issue', { fields })
  };
};
