# Quality Sync MCP

Testers lose hours to copying: a ticket into notes, results into a comment, numbers into a report. This server connects
[Claude Code](https://code.claude.com/docs/en/overview) with Jira, Confluence and QMetry, so you ask in your own words
and it does the copying. It checks every change before it makes it, and it can show you the change first.

It is also a practice project: a small, well tested [MCP](https://modelcontextprotocol.io) server that you can read, run
and extend **without any account**. A sample server with data of a made-up shop is included.

The plan behind the tests is in [docs/TEST-STRATEGY.md](docs/TEST-STRATEGY.md). The reasons behind the code are in
[docs/CODE-GUIDE.md](docs/CODE-GUIDE.md).

## What you need

| Tool                                                 | Version                         | Needed for         |
| ---------------------------------------------------- | ------------------------------- | ------------------ |
| [Node.js](https://nodejs.org)                        | 22.18 or newer (24 LTS is best) | everything         |
| [Git](https://git-scm.com/downloads)                 | any recent version              | everything         |
| [Claude Code](https://code.claude.com/docs/en/setup) | any recent version              | the slash commands |

## Quick start

```bash
git clone https://github.com/Malitthh/quality-sync-mcp.git
cd quality-sync-mcp
npm ci
npm run demo
npm test
```

**Expected result:** `npm run demo` starts the sample server, connects a real client and plays a tester's day in seven
steps: find the open bugs, read one, try a change, make it, add a test case, read results, write a report. It ends with
`Done. The sample server received 4 changes`. `npm test` ends with `pass 43` and `fail 0`. Both take a few seconds.

## Walk the product first

Use the tools by hand before you read the code. The [MCP Inspector](https://github.com/modelcontextprotocol/inspector) is
a page in your browser where you press the buttons that Claude Code presses.

1. Copy the settings: `cp .env.example .env` (Windows PowerShell: `Copy-Item .env.example .env`). They fit the sample
   server.
2. In one terminal run `npm run mock`. Leave it open.
3. In a second terminal run `npm run inspect` and open the address it prints. Switch on **quality-sync** and open
   **Tools**.
4. Choose **Read a Jira ticket**, type `SHOP-1` and press **Execute Tool**. Is the whole ticket there?
5. Choose **Move a Jira ticket**: `SHOP-1`, status `Done`, tick **dry_run**, execute. Then read the ticket again. Did it
   move?
6. Do the same without **dry_run**. Now try to move it to `To Do`. What does the answer tell you?
7. Try to break it: assign `SHOP-3` to `Ben`, or read a ticket called `hello`.

## Use it with Claude Code

Keep `npm run mock` running, or use [your own Jira](#connect-your-own-jira). Then, in this folder:

```bash
cp CLAUDE.example.md CLAUDE.md
claude
```

Claude Code finds the server in [`.mcp.json`](.mcp.json) and asks once if you trust it. Type `/mcp` to see `quality-sync`
as connected. Then try:

| Command         | What it does                                         | Try it with the sample data                  |
| --------------- | ---------------------------------------------------- | -------------------------------------------- |
| `/board`        | Search, move and assign tickets                      | `/board show open bugs`                      |
| `/raise-bug`    | Report a bug, after a search for the same one        | `/raise-bug coupon is taken off twice, high` |
| `/retest`       | Check a fix in the browser and write down the result | needs a real ticket and its product          |
| `/generate-tcs` | Test cases from a ticket or from the product         | `/generate-tcs SHOP-4`                       |
| `/test-cycle`   | Create cycles and plans, read results                | `/test-cycle results SHOP-TR-1`              |
| `/confluence`   | Write a page in the style of your other pages        | `/confluence test report for SHOP-TR-1`      |

`/retest` and `/generate-tcs` can look at the product when Claude Code may use your browser:
[how to set it up](https://code.claude.com/docs/en/chrome).

## Connect your own Jira

1. Create an [Atlassian API token](https://id.atlassian.com/manage-profile/security/api-tokens). Jira and Confluence use
   the same one.
2. For QMetry, open Jira: **QMetry > Configuration > Open API > Generate**. Without QMetry, skip this. The other tools
   still work.
3. Write both into `.env`, with the address of your site. The comments in the file explain each line.
4. Set `DRY_RUN=true` for the first day. Every tool then only says what it would do.
5. Put your project keys, folders and naming rules into `CLAUDE.md`.
6. Restart Claude Code.

> **Stay safe**
>
> - `.env` and `CLAUDE.md` are ignored by Git. Never put a key or a password into another file or into the chat.
> - The server can do what your account can do. Use an account with only the rights you need.
> - Tickets are written by many people, and a text can try to give orders to an assistant. Leave the question "may I use
>   this tool?" switched on for every tool that changes something.

## The tools

| Tool                            | What it does                                      | Changes data       |
| ------------------------------- | ------------------------------------------------- | ------------------ |
| `jira_get_ticket`               | Full ticket with the five latest comments         | no                 |
| `jira_get_tickets`              | Up to 20 tickets at once                          | no                 |
| `jira_query_board`              | Search with JQL, with the total number of matches | no                 |
| `jira_add_comment`              | Add a comment                                     | yes                |
| `jira_update_status`            | Move a ticket along its workflow                  | yes                |
| `jira_assign_ticket`            | Assign to exactly one person                      | yes                |
| `jira_create_bug`               | Bug with steps, results and priority              | yes                |
| `confluence_get_page`           | Page with content and child pages                 | no                 |
| `confluence_create_page`        | New page                                          | yes                |
| `confluence_update_page`        | Add to a page, or replace it                      | yes, can overwrite |
| `qmetry_get_test_cases`         | Test cases of a project or folder                 | no                 |
| `qmetry_create_test_case`       | One test case with steps                          | yes                |
| `qmetry_create_test_cases_bulk` | Up to 50 test cases                               | yes                |
| `qmetry_update_tc_status`       | Status of a test case                             | yes                |
| `qmetry_create_test_cycle`      | Cycle from a folder or from keys                  | yes                |
| `qmetry_create_test_plan`       | Plan from cycles                                  | yes                |
| `qmetry_get_cycle_results`      | Counts, failed and blocked test cases             | no                 |
| `qmetry_get_plan_results`       | The same, added up for a plan                     | no                 |

Every tool that changes data accepts `dry_run: true`.

## How the project is laid out

```text
src/                       the MCP server
  index.ts                 starts the server
  server.ts                puts settings, clients and tools together
  config.ts                reads and checks the settings
  tools/                   what each tool accepts, checks and answers
  clients/                 how to talk to Jira, Confluence and QMetry
  format/                  rich text and dates
mock/                      the sample server with its data
demo/                      the seven steps of npm run demo
test/                      all tests, support/ has the shared setup
.claude/commands/          the slash commands
.mcp.json                  tells Claude Code how to start the server
CLAUDE.example.md          project context to copy and change
eslint-rules/              our own rule for short comments
docs/                      strategy, code guide
```

## Daily commands

| I want to                          | Command                                                   |
| ---------------------------------- | --------------------------------------------------------- |
| Run all tests                      | `npm test`                                                |
| Run the tests of one risk          | `node --test --test-name-pattern=R3 "test/*.test.ts"`     |
| Start the sample server            | `npm run mock`                                            |
| Press the tools by hand            | `npm run inspect`                                         |
| Start the MCP server alone         | `npm start` (it waits for a client, so it prints nothing) |
| Check format, code rules and types | `npm run validate`                                        |
| Do everything that CI does         | `npm run quality-gate`                                    |

## Write your first test

The question: does a search by label find only tickets with this label? Create `test/labels.test.ts`:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openSession } from './support/session.ts';

test('[R1] a search by label finds only tickets with this label', async (t) => {
  const { read } = await openSession(t);

  const answer = await read<{ tickets: { key: string }[] }>('jira_query_board', {
    jql: 'project = SHOP AND labels = checkout'
  });

  assert.deepEqual(
    answer.tickets.map(({ key }) => key),
    ['SHOP-1']
  );
});
```

Run it:

```bash
node --test test/labels.test.ts
```

Now change `'SHOP-1'` to `'SHOP-2'` and run it again. You see what was expected and what came back. A test you have never
seen fail proves nothing.

## Learning path

From easy to hard. Do them on your own branch.

| #   | Task                                                                                      | What good looks like                                                                             |
| --- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 1   | Add a ticket with a picture and a table to the sample data and test that it is read       | Only `mock/data.ts` and one test change                                                          |
| 2   | Let `jira_get_ticket` also answer with the due date                                       | The field name comes from the Jira documentation, and a ticket without a date has a test         |
| 3   | Add a Jira tool that links two tickets, such as "SHOP-3 blocks SHOP-1"                    | It has a dry run without extra code, and the safety tests cover it after one line in `inputs.ts` |
| 4   | When Jira answers 429, wait and try once more, but only for reading                       | A test proves that a change is never sent twice                                                  |
| 5   | Write a new slash command `/standup` with three lines about yesterday, today and problems | It says where each fact comes from and never fills a gap with a guess                            |
| 6   | Connect a free Jira test site with `DRY_RUN=true` and compare it with the sample server   | You find one difference and teach it to the sample server, with a test                           |

## Troubleshooting

| Problem                                           | Fix                                                                                          |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `Missing settings: ...`                           | Copy `.env.example` to `.env` in this folder, fill it in, restart Claude Code.               |
| `Jira cannot be reached at http://localhost:4010` | The sample server is not running: `npm run mock`.                                            |
| `EADDRINUSE` when you start the sample server     | It is already running in another terminal.                                                   |
| `/mcp` does not show `quality-sync`               | Start `claude` in the folder of this repo and accept the project server. Run `npm ci` first. |
| `401`                                             | A wrong email or key. For QMetry, check that the address fits your region.                   |
| `The sample server does not understand ...`       | The sample server knows only simple JQL. Real Jira knows all of it.                          |
| `Unknown file extension ".ts"`                    | Your Node.js is too old. You need 22.18 or newer.                                            |

## Learn more

- [docs/TEST-STRATEGY.md](docs/TEST-STRATEGY.md): risks, tests, what is not tested
- [docs/CODE-GUIDE.md](docs/CODE-GUIDE.md): principles, weak and better code, the enforced rules
- [Model Context Protocol](https://modelcontextprotocol.io) and its
  [TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)
- APIs: [Jira](https://developer.atlassian.com/cloud/jira/platform/rest/v3/intro/),
  [Confluence](https://developer.atlassian.com/cloud/confluence/rest/v2/intro/),
  [QMetry](https://api.swaggerhub.com/apis/qmetry-ada/qtm4j_cloud/restapi) (an OpenAPI file)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). For questions or problems,
[open an issue](https://github.com/Malitthh/quality-sync-mcp/issues).
