/** The part of the Confluence Cloud REST API v2 that the tools use, with the checks that Confluence makes. */
import type { SampleData, SamplePage } from './data.ts';
import { changes, HttpError, reads, type Route } from './http.ts';

const refuse = (status: number, title: string): never => {
  throw new HttpError(status, { errors: [{ status, code: 'INVALID_REQUEST', title, detail: null }] });
};

interface Body {
  readonly representation?: string;
  readonly value?: string;
}

/** A rough check for XHTML: every "<" starts a tag, every "&" starts an entity, all tags are closed. */
const contentOf = ({ representation, value = '' }: Body): string => {
  if (representation !== 'storage') refuse(400, 'The body must use the storage format');
  const withoutTags = value.replace(/<\/?[a-z][^<>]*>/gi, '').replace(/&(?:\w+|#\d+);/g, '');
  const open = value.match(/<[a-z][^<>/]*>/gi)?.length ?? 0;
  const closed = value.match(/<\/[a-z]/gi)?.length ?? 0;
  if (/[<>&]/.test(withoutTags) || open !== closed) refuse(400, 'Error parsing xhtml');
  return value;
};

const toJson = ({ id, title, spaceId, version, content }: SamplePage) => ({
  id,
  title,
  spaceId,
  status: 'current',
  version: { number: version },
  body: { storage: { representation: 'storage', value: content } },
  _links: { webui: `/spaces/${spaceId}/pages/${id}` }
});

export const confluenceRoutes = (data: SampleData): Route[] => {
  const find = (id: string | undefined): SamplePage =>
    data.pages.find((page) => page.id === id) ?? refuse(404, 'Not Found');

  return [
    reads('GET', '/wiki/api/v2/spaces', ({ query }) => ({
      results: data.spaces.filter(({ key }) => key === query.get('keys'))
    })),
    reads('GET', '/wiki/api/v2/pages', ({ query }) => ({
      results: data.pages
        .filter(({ title }) => title === query.get('title'))
        .filter(({ spaceId }) => !query.has('space-id') || spaceId === query.get('space-id'))
        .map(toJson)
    })),
    reads('GET', '/wiki/api/v2/pages/*', ({ params }) => toJson(find(params[0]))),
    reads('GET', '/wiki/api/v2/pages/*/direct-children', ({ params }) => ({
      results: data.pages
        .filter(({ parentId }) => parentId === find(params[0]).id)
        .map(({ id, title }) => ({ id, title }))
    })),

    changes('POST', '/wiki/api/v2/pages', ({ body }) => {
      const { spaceId, title, parentId } = body as { spaceId: string; title: string; parentId?: string };
      if (!data.spaces.some(({ id }) => id === spaceId)) refuse(404, 'Space not found');
      if (data.pages.some((page) => page.spaceId === spaceId && page.title === title)) {
        refuse(400, 'A page with this title already exists: A page already exists with the same TITLE in this space');
      }
      const id = `${9000 + data.pages.length}`;
      const page = { id, spaceId, parentId, title, content: contentOf(body.body as Body), version: 1 };
      data.pages.push(page);
      return toJson(page);
    }),
    changes('PUT', '/wiki/api/v2/pages/*', ({ params, body }) => {
      const page = find(params[0]);
      const { number } = body.version as { number: number };
      if (body.id !== page.id || body.status !== 'current' || !body.title)
        refuse(400, 'id, status and title are needed');
      if (number !== page.version + 1) refuse(409, 'Version must be incremented on update');
      page.content = contentOf(body.body as Body);
      page.title = String(body.title);
      page.version = number;
      return toJson(page);
    })
  ];
};
