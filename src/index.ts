import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.ts';

// Standard output belongs to the protocol. Anything else printed there breaks the connection.
await createServer(process.env).connect(new StdioServerTransport());
