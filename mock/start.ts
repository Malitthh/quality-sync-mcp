import { startMockServer } from './server.ts';

const PORT = 4010;

const { url } = await startMockServer(PORT);
console.log(`The sample server for Jira, Confluence and QMetry runs at ${url}`);
console.log('Copy .env.example to .env to use it. Stop it with Ctrl+C.');
