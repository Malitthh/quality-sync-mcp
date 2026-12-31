import type { AtlassianSettings } from '../config.ts';
import { atlassianConnection } from './atlassian.ts';
import { createHttpClient } from './http.ts';

interface Links {
  readonly webui?: string;
}

interface PageResponse {
  readonly id: string;
  readonly title: string;
  readonly spaceId: string;
  readonly version: { readonly number: number };
  readonly body?: { readonly storage?: { readonly value: string } };
  readonly _links?: Links;
}

interface Results<T> {
  readonly results: readonly T[];
}

export interface Page {
  readonly id: string;
  readonly title: string;
  readonly version: number;
  readonly url: string;
  readonly content: string;
}

export type ConfluenceClient = ReturnType<typeof createConfluenceClient>;

export const createConfluenceClient = (settings: () => AtlassianSettings, timeoutMs?: number) => {
  const http = createHttpClient('Confluence', atlassianConnection(settings, '/wiki/api/v2'), timeoutMs);

  const toPage = ({ id, title, version, body, _links }: PageResponse): Page => ({
    id,
    title,
    version: version.number,
    url: `${settings().baseUrl}/wiki${_links?.webui ?? `/pages/${id}`}`,
    content: body?.storage?.value ?? ''
  });

  const findSpaceId = async (key: string): Promise<string> => {
    const { results } = await http.get<Results<{ id: string }>>('/spaces', { keys: key });
    const [space] = results;
    if (!space) throw new Error(`There is no Confluence space "${key}", or your account may not see it.`);
    return space.id;
  };

  return {
    findSpaceId,
    getPage: async (id: string) => toPage(await http.get<PageResponse>(`/pages/${id}`, { 'body-format': 'storage' })),
    findPages: async (title: string, spaceKey?: string) => {
      const spaceId = spaceKey ? await findSpaceId(spaceKey) : undefined;
      const { results } = await http.get<Results<PageResponse>>('/pages', {
        title,
        'space-id': spaceId,
        'body-format': 'storage'
      });
      return results.map(toPage);
    },
    getChildren: async (id: string) => {
      const { results } = await http.get<Results<{ id: string; title: string }>>(`/pages/${id}/direct-children`);
      return results.map((child) => ({ id: child.id, title: child.title }));
    },
    createPage: async (page: { spaceId: string; title: string; content: string; parentId?: string | undefined }) =>
      toPage(
        await http.post<PageResponse>('/pages', {
          spaceId: page.spaceId,
          status: 'current',
          title: page.title,
          parentId: page.parentId,
          body: { representation: 'storage', value: page.content }
        })
      ),
    /** The version is the one we read plus one. Confluence refuses it when somebody else was faster. */
    updatePage: (page: { id: string; title: string; content: string; version: number }) =>
      http.put(`/pages/${page.id}`, {
        id: page.id,
        status: 'current',
        title: page.title,
        body: { representation: 'storage', value: page.content },
        version: { number: page.version }
      })
  };
};
