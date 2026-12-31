import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import type { ConfluenceClient } from '../clients/confluence.ts';
import { textToStorage } from '../format/storage.ts';
import { text } from './fields.ts';
import { registerChangeTool, registerReadTool } from './tool.ts';

const pageId = z.string().regex(/^\d+$/, 'A page id is a number, such as 9001').describe('The number in the page URL');
const spaceKey = text('Key of the space, for example QA');
const title = text('Title of the page').max(255, 'At most 255 characters');
const content = text('The text of the page');
const contentFormat = z
  .enum(['text', 'html'])
  .default('text')
  .describe('text: signs such as < are shown as they are. html: for headings, tables and links, as valid XHTML');

const toStorage = (value: string, format: 'text' | 'html'): string =>
  format === 'html' ? value : textToStorage(value);

export const registerConfluenceTools = (server: McpServer, confluence: ConfluenceClient, isDryRun: boolean): void => {
  registerReadTool(
    server,
    'confluence_get_page',
    {
      title: 'Read a Confluence page',
      description:
        'Reads a page with its content and the list of pages below it. ' +
        'Give page_id, or the exact title with or without space_key.',
      input: { page_id: pageId.optional(), title: title.optional(), space_key: spaceKey.optional() }
    },
    async ({ page_id, title: wantedTitle, space_key }) => {
      if (page_id) {
        const [page, child_pages] = await Promise.all([confluence.getPage(page_id), confluence.getChildren(page_id)]);
        return { ...page, child_pages };
      }
      if (!wantedTitle) throw new Error('Give page_id or title.');

      const pages = await confluence.findPages(wantedTitle, space_key);
      const [page] = pages;
      if (!page) throw new Error(`There is no page with the exact title "${wantedTitle}".`);
      if (pages.length > 1) return { more_than_one_page: pages.map(({ id, url }) => ({ id, url })) };
      return { ...page, child_pages: await confluence.getChildren(page.id) };
    }
  );

  registerChangeTool(
    server,
    isDryRun,
    'confluence_create_page',
    {
      title: 'Create a Confluence page',
      description: 'Creates a page that everybody in the space can see. Confluence allows each title once in a space.',
      input: {
        space_key: spaceKey,
        title,
        content,
        format: contentFormat,
        parent_page_id: pageId.optional().describe('Put the new page below this page')
      }
    },
    async ({ space_key, title: newTitle, content: body, format, parent_page_id }) => {
      const spaceId = await confluence.findSpaceId(space_key);
      const parent = parent_page_id ? await confluence.getPage(parent_page_id) : undefined;
      const place = parent ? `below "${parent.title}"` : 'at the top level';
      return {
        intent: `create the page "${newTitle}" in space ${space_key}, ${place}`,
        run: async () => {
          const page = await confluence.createPage({
            spaceId,
            title: newTitle,
            content: toStorage(body, format),
            parentId: parent?.id
          });
          return `Page "${page.title}" created with id ${page.id}: ${page.url}`;
        }
      };
    }
  );

  registerChangeTool(
    server,
    isDryRun,
    'confluence_update_page',
    {
      title: 'Update a Confluence page',
      description:
        'Adds content to the end of a page. With append false it replaces the whole content, ' +
        'so read the page first. Old versions stay in the page history.',
      overwrites: true,
      input: {
        page_id: pageId,
        content,
        format: contentFormat,
        append: z.boolean().default(true).describe('false: replace everything on the page'),
        title: title.optional().describe('A new title. Leave it out to keep the title')
      }
    },
    async ({ page_id, content: body, format, append, title: newTitle }) => {
      const page = await confluence.getPage(page_id);
      const added = toStorage(body, format);
      return {
        intent: `${append ? 'add content to' : 'REPLACE all content of'} the page "${page.title}"`,
        run: async () => {
          await confluence.updatePage({
            id: page.id,
            title: newTitle ?? page.title,
            content: append ? page.content + added : added,
            version: page.version + 1
          });
          return `Page "${newTitle ?? page.title}" updated to version ${page.version + 1}: ${page.url}`;
        }
      };
    }
  );
};
