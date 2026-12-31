/**
 * The only place that talks to the network. It adds the login, stops waiting after a time limit and
 * turns every failure into one sentence that says what went wrong and what to do.
 */

export interface Connection {
  readonly baseUrl: string;
  readonly headers: Readonly<Record<string, string>>;
}

export type Query = Readonly<Record<string, string | number | undefined>>;

export interface HttpClient {
  get<T>(path: string, query?: Query): Promise<T>;
  post<T>(path: string, body: unknown, query?: Query): Promise<T>;
  put(path: string, body: unknown): Promise<void>;
}

const DEFAULT_TIMEOUT_MS = 20_000;

const ADVICE: Readonly<Record<number, string>> = {
  401: 'Check the key and the email in your .env file.',
  403: 'Your account may not do this. Ask an administrator for permission.',
  404: 'It does not exist, or your account may not see it.',
  409: 'Somebody else changed it at the same moment. Read it again and repeat the change.'
};

/** Jira, Confluence and QMetry each describe an error in their own shape. */
const reasonFrom = (body: string): string => {
  try {
    const { errorMessages = [], errors = {}, message } = JSON.parse(body) as Record<string, unknown>;
    const details = Array.isArray(errors)
      ? errors.map((error: { title?: string }) => error.title)
      : Object.entries(errors as object).map(([field, text]) => `${field}: ${String(text)}`);
    return [...(errorMessages as string[]), ...details, message].filter(Boolean).join(' ');
  } catch {
    return '';
  }
};

const adviceFor = (response: Response): string => {
  if (response.status === 429) {
    return `Too many requests. Wait ${response.headers.get('retry-after') ?? '60'} seconds and try again.`;
  }
  if (response.status >= 500) return 'The service has a problem. Try again later.';
  return ADVICE[response.status] ?? '';
};

export const createHttpClient = (
  service: string,
  connect: () => Connection,
  timeoutMs = DEFAULT_TIMEOUT_MS
): HttpClient => {
  const send = async (method: string, path: string, body?: unknown, query: Query = {}): Promise<string> => {
    const { baseUrl, headers } = connect();
    const url = new URL(baseUrl + path);
    for (const [name, value] of Object.entries(query)) if (value !== undefined) url.searchParams.set(name, `${value}`);

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: { accept: 'application/json', 'content-type': 'application/json', ...headers },
        body: body === undefined ? null : JSON.stringify(body),
        // A redirect could carry the key to another host.
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === 'TimeoutError';
      const problem = isTimeout ? `did not answer within ${timeoutMs / 1000} seconds` : 'cannot be reached';
      throw new Error(`${service} ${problem} at ${url.origin}. Check the address and your connection.`, {
        cause: error
      });
    }

    const text = await response.text();
    if (response.ok) return text;
    if (response.status >= 300 && response.status < 400) {
      throw new Error(`${service} sent us to another address. Check the base URL in your .env file.`);
    }
    throw new Error(
      [`${service} answered ${response.status}.`, reasonFrom(text), adviceFor(response)].join(' ').trim()
    );
  };

  const parse = <T>(text: string): T => {
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new Error(`${service} did not answer with JSON. Check the base URL in your .env file.`);
    }
  };

  return {
    get: async (path, query) => parse(await send('GET', path, undefined, query)),
    post: async <T>(path: string, body: unknown, query?: Query) => {
      const text = await send('POST', path, body, query);
      return text === '' ? (undefined as T) : parse<T>(text);
    },
    put: async (path, body) => {
      await send('PUT', path, body);
    }
  };
};
