/** Small helpers for the sample server: errors, routes and checks of the request. */

export class HttpError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown) {
    super(`HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

export interface Request {
  /** The parts of the path that stand for a value, such as the key of a ticket. */
  readonly params: readonly string[];
  readonly query: URLSearchParams;
  readonly body: Readonly<Record<string, unknown>>;
}

export interface Route {
  readonly method: string;
  readonly path: RegExp;
  /** True for a route that changes data. The server keeps a list of these calls. */
  readonly isChange: boolean;
  readonly handle: (request: Request) => unknown;
}

const route =
  (isChange: boolean) =>
  (method: string, path: string, handle: Route['handle']): Route => ({
    method,
    path: new RegExp(`^${path.replaceAll('*', '([^/]+)')}$`),
    isChange,
    handle
  });

export const reads = route(false);
export const changes = route(true);

export const page = <T>(items: readonly T[], query: URLSearchParams) => {
  const startAt = Number(query.get('startAt') ?? 0);
  const maxResults = Math.min(Number(query.get('maxResults') ?? 50), 100);
  return { startAt, maxResults, total: items.length, data: items.slice(startAt, startAt + maxResults) };
};
