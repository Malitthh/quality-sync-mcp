/**
 * Shows the server at work without any account. It starts the sample server, connects a real MCP client
 * the same way as Claude Code does, and plays one working day of a tester.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { startMockServer } from '../mock/server.ts';

const mock = await startMockServer();
const client = new Client({ name: 'demo', version: '1.0.0' });

const call = async (step: string, name: string, input: Record<string, unknown>): Promise<void> => {
  const result = await client.callTool({ name, arguments: input });
  const [first] = result.content as { text: string }[];
  console.log(`\n${step}\n> ${name} ${JSON.stringify(input)}\n${first?.text ?? ''}`);
  if (result.isError) throw new Error(`${name} failed`);
};

try {
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: ['src/index.ts'], env: mock.environment })
  );
  const { tools } = await client.listTools();
  console.log(`Connected. The server offers ${tools.length} tools:`);
  for (const { name, title } of tools) console.log(`  ${name.padEnd(30)} ${title ?? ''}`);

  await call('1. What is still open in this sprint?', 'jira_query_board', {
    jql: 'project = SHOP AND issuetype = Bug AND status != Done AND sprint in openSprints()'
  });
  await call('2. Read the bug that is ready for a retest', 'jira_get_ticket', { ticket_key: 'SHOP-1' });
  await call('3. Try the next step first. Nothing changes in a dry run', 'jira_update_status', {
    ticket_key: 'SHOP-1',
    status: 'Done',
    dry_run: true
  });
  await call('4. Now for real', 'jira_update_status', { ticket_key: 'SHOP-1', status: 'Done' });
  await call('5. Keep the check as a test case', 'qmetry_create_test_case', {
    project_key: 'SHOP',
    folder_path: 'Checkout/Coupons',
    summary: 'A coupon stays the same after going back to the cart',
    description: 'Covers the bug SHOP-1',
    priority: 'High',
    labels: ['regression'],
    steps: [{ action: 'Use SAVE10, go back, open checkout again', expected_result: 'The total is 27.00' }]
  });
  await call('6. How did the last test cycle go?', 'qmetry_get_cycle_results', { cycle_key: 'SHOP-TR-1' });
  await call('7. Tell the team', 'confluence_create_page', {
    space_key: 'QA',
    parent_page_id: '9000',
    title: 'Test Report - Sprint 12',
    content: 'SHOP-1 is fixed & retested.\n\nCheckout smoke test: 1 of 3 passed, see SHOP-TR-1.'
  });
  console.log(`\nDone. The sample server received ${mock.changes.length} changes:\n  ${mock.changes.join('\n  ')}`);
} finally {
  await client.close();
  await mock.close();
}
