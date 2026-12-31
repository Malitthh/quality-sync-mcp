/** One test, one fresh sample server and one connected client. Nothing is shared, so tests can run in any order. */
import type { TestContext } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { type MockServer, startMockServer } from '../../mock/server.ts';
import { createServer } from '../../src/server.ts';

type Input = Readonly<Record<string, unknown>>;

interface Options {
  readonly env?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
}

export interface Session {
  readonly client: Client;
  readonly mock: MockServer;
  /** The text of a successful answer. */
  readonly call: (tool: string, input: Input) => Promise<string>;
  /** The same answer, read as JSON. */
  readonly read: <T>(tool: string, input: Input) => Promise<T>;
  /** The text of an error. The test fails when the tool succeeds. */
  readonly fail: (tool: string, input: Input) => Promise<string>;
}

export const openSession = async (context: TestContext, { env = {}, timeoutMs }: Options = {}): Promise<Session> => {
  const mock = await startMockServer();
  const server = createServer({ ...mock.environment, ...env }, timeoutMs);
  const client = new Client({ name: 'test', version: '1.0.0' });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  context.after(async () => {
    await client.close();
    await mock.close();
  });

  const send = async (tool: string, input: Input) => {
    const { content, isError = false } = await client.callTool({ name: tool, arguments: { ...input } });
    return { text: (content as { text: string }[])[0]?.text ?? '', isError };
  };
  const call: Session['call'] = async (tool, input) => {
    const { text, isError } = await send(tool, input);
    if (isError) throw new Error(`${tool} failed: ${text}`);
    return text;
  };

  return {
    client,
    mock,
    call,
    read: async <T>(tool: string, input: Input) => JSON.parse(await call(tool, input)) as T,
    fail: async (tool, input) => {
      const { text, isError } = await send(tool, input);
      if (!isError) throw new Error(`${tool} should fail, but it answered: ${text}`);
      return text;
    }
  };
};
