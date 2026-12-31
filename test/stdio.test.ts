/** Starts the server as its own process, exactly as Claude Code does. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { startMockServer } from '../mock/server.ts';

const COMMANDS = '.claude/commands';
const TOOL_NAME = /\b(?:jira|confluence|qmetry)_[a-z_]+\b/g;

interface ProjectConfig {
  readonly mcpServers: { readonly 'quality-sync': { readonly args: readonly string[] } };
}

const connect = async (t: TestContext, env: Record<string, string>) => {
  const config = JSON.parse(readFileSync('.mcp.json', 'utf8')) as ProjectConfig;
  // Without the .env file: the test must not depend on the settings of the person who runs it.
  const args = config.mcpServers['quality-sync'].args.filter((arg) => !arg.startsWith('--env-file'));
  const client = new Client({ name: 'test', version: '1.0.0' });
  const protocolErrors: Error[] = [];
  client.onerror = (error) => protocolErrors.push(error);
  await client.connect(new StdioClientTransport({ command: process.execPath, args, env }));
  t.after(() => client.close());
  return { client, protocolErrors };
};

test('[R8] the server starts the way .mcp.json says and answers over standard output', async (t) => {
  const mock = await startMockServer();
  t.after(() => mock.close());
  const { client, protocolErrors } = await connect(t, mock.environment);

  const result = await client.callTool({ name: 'jira_get_ticket', arguments: { ticket_key: 'SHOP-1' } });

  assert.match(JSON.stringify(result.content), /Coupon is taken off twice/);
  assert.deepEqual(protocolErrors, []);
});

test('[R8] without settings the server still starts, and a call explains what is missing', async (t) => {
  const { client } = await connect(t, {});

  const { tools } = await client.listTools();
  const result = await client.callTool({ name: 'jira_get_ticket', arguments: { ticket_key: 'SHOP-1' } });

  assert.equal(tools.length, 18);
  assert.equal(result.isError, true);
  assert.match(JSON.stringify(result.content), /Missing settings: JIRA_BASE_URL.*\.env\.example/);
});

test('[R8] the slash commands and the README use only tools that exist', async (t) => {
  const { client } = await connect(t, {});
  const { tools } = await client.listTools();
  const existing = new Set(tools.map(({ name }) => name));
  const files = [...readdirSync(COMMANDS).map((name) => `${COMMANDS}/${name}`), 'README.md'];

  const mentioned = new Set(files.flatMap((file) => readFileSync(file, 'utf8').match(TOOL_NAME) ?? []));

  assert.deepEqual([...mentioned.difference(existing)], [], 'mentioned, but the server does not have it');
  assert.deepEqual([...existing.difference(mentioned)], [], 'the server has it, but nobody mentions it');
});
