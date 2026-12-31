/**
 * A small local stand-in for Jira, Confluence and QMetry with sample data.
 * It follows the official API descriptions and refuses what the real services refuse.
 */
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';
import { confluenceRoutes } from './confluence.ts';
import { createSampleData } from './data.ts';
import { HttpError } from './http.ts';
import { jiraRoutes } from './jira.ts';
import { qmetryRoutes } from './qmetry.ts';

export const SAMPLE_LOGIN = { email: 'tester@example.com', token: 'sample-token', apiKey: 'sample-key' } as const;

const BASIC_LOGIN = `Basic ${Buffer.from(`${SAMPLE_LOGIN.email}:${SAMPLE_LOGIN.token}`).toString('base64')}`;

export interface Failure {
  readonly status: number;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
  readonly delayMs?: number;
}

const isQMetry = (path: string): boolean => path.startsWith('/rest/api/latest/');

const checkLogin = (request: IncomingMessage, path: string): void => {
  if (isQMetry(path) && request.headers.apikey !== SAMPLE_LOGIN.apiKey) {
    throw new HttpError(401, { message: 'Unauthorized access - Either apiKey is invalid or not passed in header' });
  }
  if (!isQMetry(path) && request.headers.authorization !== BASIC_LOGIN) {
    throw new HttpError(401, { errorMessages: ['Client must be authenticated to access this resource.'], errors: {} });
  }
};

const readBody = async (request: IncomingMessage): Promise<Record<string, unknown>> => {
  const chunks = await Array.fromAsync(request as AsyncIterable<Buffer>);
  const text = Buffer.concat(chunks).toString('utf8');
  return text === '' ? {} : (JSON.parse(text) as Record<string, unknown>);
};

export const startMockServer = async (port = 0) => {
  const data = createSampleData();
  const routes = [...jiraRoutes(data), ...confluenceRoutes(data), ...qmetryRoutes(data)];
  const changes: string[] = [];
  const failures = new Map<string, Failure>();

  const answer = async (request: IncomingMessage, url: URL): Promise<unknown> => {
    checkLogin(request, url.pathname);
    const body = await readBody(request);
    const route = routes.find(({ method, path }) => method === request.method && path.test(url.pathname));
    if (!route) throw new HttpError(404, { message: `The sample server has no ${request.method} ${url.pathname}` });

    const params = (route.path.exec(url.pathname) ?? []).slice(1).map(decodeURIComponent);
    const result = route.handle({ params, query: url.searchParams, body });
    if (route.isChange) changes.push(`${request.method} ${url.pathname}`);
    return result;
  };

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const send = (status: number, body: unknown, headers: Readonly<Record<string, string>> = {}): void => {
      response.writeHead(body === undefined && status === 200 ? 204 : status, headers);
      response.end(body === undefined ? undefined : JSON.stringify(body));
    };

    const failure = failures.get(`${request.method} ${url.pathname}`);
    if (failure) {
      failures.delete(`${request.method} ${url.pathname}`);
      void wait(failure.delayMs ?? 0).then(() => send(failure.status, failure.body, failure.headers));
      return;
    }
    answer(request, url)
      .then((body) => send(200, body))
      .catch((error: unknown) => {
        if (error instanceof HttpError) send(error.status, error.body);
        else send(500, { message: String(error) });
      });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });

  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url,
    data,
    /** Every call that changed something, in order. A dry run must leave this empty. */
    changes: changes as readonly string[],
    /** Settings that make the MCP server talk to this server. */
    environment: {
      JIRA_BASE_URL: url,
      JIRA_EMAIL: SAMPLE_LOGIN.email,
      JIRA_API_TOKEN: SAMPLE_LOGIN.token,
      QMETRY_BASE_URL: url,
      QMETRY_API_KEY: SAMPLE_LOGIN.apiKey
    },
    /** The next call to this method and path fails like this. */
    failOnce: (call: string, failure: Failure): void => void failures.set(call, failure),
    close: (): Promise<void> => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(() => resolve()));
    }
  };
};

export type MockServer = Awaited<ReturnType<typeof startMockServer>>;
