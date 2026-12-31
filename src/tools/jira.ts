import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import type { JiraClient } from '../clients/jira.ts';
import { adfDocument, heading, numberedList, paragraph, textToAdf } from '../format/adf.ts';
import { projectKey, summary, text, ticketKey } from './fields.ts';
import { messageOf, registerChangeTool, registerReadTool } from './tool.ts';

const MAX_TICKETS_AT_ONCE = 20;
const MAX_SEARCH_RESULTS = 200;

/** How bad the bug is for users decides how soon we look at it. */
const PRIORITY_OF_SEVERITY = { Critical: 'Highest', High: 'High', Medium: 'Medium', Low: 'Low' } as const;

/** Jira labels must not contain spaces. */
const toLabel = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, '-');

export const registerJiraTools = (server: McpServer, jira: JiraClient, isDryRun: boolean): void => {
  registerReadTool(
    server,
    'jira_get_ticket',
    {
      title: 'Read a Jira ticket',
      description: 'Reads one ticket: the full description, status, people, labels and the five latest comments.',
      input: { ticket_key: ticketKey }
    },
    ({ ticket_key }) => jira.getTicket(ticket_key)
  );

  registerReadTool(
    server,
    'jira_get_tickets',
    {
      title: 'Read several Jira tickets',
      description: 'Reads up to 20 tickets with full details. Tickets that cannot be read are listed separately.',
      input: { ticket_keys: z.array(ticketKey).min(1).max(MAX_TICKETS_AT_ONCE) }
    },
    async ({ ticket_keys }) => {
      const results = await Promise.allSettled(ticket_keys.map((key) => jira.getTicket(key)));
      return {
        tickets: results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : [])),
        not_read: results.flatMap((result, index) =>
          result.status === 'rejected' ? [{ key: ticket_keys[index], reason: messageOf(result.reason) }] : []
        )
      };
    }
  );

  registerReadTool(
    server,
    'jira_query_board',
    {
      title: 'Search Jira tickets',
      description:
        'Searches tickets with JQL. The query must name at least a project. ' +
        'The answer says how many tickets match in total, also when it shows fewer.',
      input: {
        jql: text('For example: project = SHOP AND sprint in openSprints() ORDER BY status'),
        max_results: z.int().min(1).max(MAX_SEARCH_RESULTS).default(20)
      }
    },
    async ({ jql, max_results }) => {
      const { total, tickets } = await jira.search(jql, max_results);
      return { total, shown: tickets.length, tickets };
    }
  );

  registerChangeTool(
    server,
    isDryRun,
    'jira_add_comment',
    {
      title: 'Comment on a Jira ticket',
      description: 'Adds a comment that everybody on the ticket can see. Other comments stay as they are.',
      input: {
        ticket_key: ticketKey,
        comment: text('Plain text. An empty line starts a paragraph, "1. " and "- " make lists')
      }
    },
    async ({ ticket_key, comment }) => {
      await jira.getStatus(ticket_key);
      return {
        intent: `add this comment to ${ticket_key}:\n${comment}\n`,
        run: async () => {
          await jira.addComment(ticket_key, textToAdf(comment));
          return `Comment added to ${ticket_key}: ${jira.ticketUrl(ticket_key)}`;
        }
      };
    }
  );

  registerChangeTool(
    server,
    isDryRun,
    'jira_update_status',
    {
      title: 'Move a Jira ticket',
      description:
        'Moves a ticket to another status. Give the full name of the status. ' +
        'When the workflow does not allow it, the answer lists where the ticket can go.',
      input: { ticket_key: ticketKey, status: text('For example In Progress or Done') }
    },
    async ({ ticket_key, status }) => {
      const [current, target] = await Promise.all([
        jira.getStatus(ticket_key),
        jira.findTransition(ticket_key, status)
      ]);
      return {
        intent: `move ${ticket_key} from "${current}" to "${target.status}"`,
        run: async () => {
          await jira.applyTransition(ticket_key, target.id);
          return `${ticket_key} moved from "${current}" to "${target.status}".`;
        }
      };
    }
  );

  registerChangeTool(
    server,
    isDryRun,
    'jira_assign_ticket',
    {
      title: 'Assign a Jira ticket',
      description: 'Assigns a ticket to one person. It stops when the name fits nobody or more than one person.',
      input: { ticket_key: ticketKey, assignee: text('Full name or email of the person') }
    },
    async ({ ticket_key, assignee }) => {
      const person = await jira.findPerson(assignee, { issueKey: ticket_key });
      return {
        intent: `assign ${ticket_key} to ${person.name}`,
        run: async () => {
          await jira.assign(ticket_key, person.accountId);
          return `${ticket_key} is now assigned to ${person.name}.`;
        }
      };
    }
  );

  registerChangeTool(
    server,
    isDryRun,
    'jira_create_bug',
    {
      title: 'Report a bug in Jira',
      description:
        'Creates a bug with steps, expected and actual result. The severity decides the priority. ' +
        'Search for the same bug with jira_query_board first.',
      input: {
        project_key: projectKey,
        summary: summary('What is broken, and where, in one line'),
        steps_to_reproduce: z.array(text('One step, without its number')).min(1),
        expected_result: text('What should happen'),
        actual_result: text('What happens instead'),
        severity: z.enum(['Critical', 'High', 'Medium', 'Low']),
        environment: text('Where you saw it, for example Staging, Chrome 150'),
        affected_users: text('Who has the problem, for example guests or administrators'),
        labels: z.array(text('Spaces become dashes')).default([])
      }
    },
    (bug) => {
      const priority = PRIORITY_OF_SEVERITY[bug.severity];
      const description = adfDocument([
        heading('Steps to reproduce'),
        numberedList(bug.steps_to_reproduce),
        heading('Expected result'),
        paragraph(bug.expected_result),
        heading('Actual result'),
        paragraph(bug.actual_result),
        heading('Details'),
        paragraph(`Severity: ${bug.severity}\nEnvironment: ${bug.environment}\nAffected users: ${bug.affected_users}`)
      ]);
      return Promise.resolve({
        intent: `create a bug in ${bug.project_key} with priority ${priority}: "${bug.summary}"`,
        run: async () => {
          const { key } = await jira.createIssue({
            project: { key: bug.project_key },
            issuetype: { name: 'Bug' },
            summary: bug.summary,
            priority: { name: priority },
            labels: bug.labels.map(toLabel),
            description
          });
          return `Bug ${key} created: ${jira.ticketUrl(key)}`;
        }
      });
    }
  );
};
