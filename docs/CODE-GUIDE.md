# Code guide

How the code is built, and why. The rules in the last section are checked by a tool, so nobody has to remember them.

## Principles, and where to see them

| Principle                        | In one sentence                                                                                         | Look at                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Single responsibility            | A client knows how to talk to a service, a tool knows what is allowed, a format file knows the text     | [`src/`](../src)                                                       |
| Do not repeat yourself           | Errors, time limits and logins are in one place, the dry run is in one place                            | [`http.ts`](../src/clients/http.ts), [`tool.ts`](../src/tools/tool.ts) |
| Dependency injection             | A client gets a function that gives its settings, so a test can use other settings                      | [`server.ts`](../src/server.ts)                                        |
| Fail fast with a helpful message | All names are looked up before the first change, and the error lists what exists                        | [`qmetry.ts`](../src/tools/qmetry.ts)                                  |
| Safe by default                  | A field with a typing mistake is refused, a redirect is not followed, a wrong `DRY_RUN` stops the start | [`config.ts`](../src/config.ts)                                        |
| Immutable data                   | Inputs and answers are `readonly`, only the sample server changes its data                              | [`jira.ts`](../src/clients/jira.ts)                                    |
| Arrange, act, assert             | Three blocks with empty lines, one question per test                                                    | [`confluence.test.ts`](../test/confluence.test.ts)                     |
| Tests stand alone                | Every test starts its own sample server with fresh data                                                 | [`session.ts`](../test/support/session.ts)                             |
| You are not going to need it     | No web framework, no build step: Node.js runs TypeScript and has `fetch` and a test runner              | [`package.json`](../package.json)                                      |

## From weak to better

The weak sides of 1 to 4 were in the first version of this repo.

### 1. Read everything, or say that you did not

```ts
// weak
description: f.description?.content?.[0]?.content?.[0]?.text || 'No description';
```

```ts
// better
description: adfToText(issue.fields.description) || 'No description';
```

Jira stores a ticket as a tree. The weak line takes the first words of the first paragraph. No error, no warning, and the
steps are gone.

### 2. Do not guess when you change something

```ts
// weak
transitions.find((t) => t.name.toLowerCase().includes(wanted.toLowerCase()));
```

```ts
// better
transitions.filter(({ name, to }) => same(to.name, wanted) || same(name, wanted));
```

"Not Done" includes "Done". When nothing fits, the better code answers with the list of what is possible, and the
assistant can ask.

### 3. Plan first, then act

```ts
// weak
const res = await client.post('/issue', { fields });
```

```ts
// better
return {
  intent: `move ${ticket_key} from "${current}" to "${target.status}"`,
  run: async () => {
    await jira.applyTransition(ticket_key, target.id);
    return `${ticket_key} moved from "${current}" to "${target.status}".`;
  }
};
```

A tool gives back a plan. The dry run shows it and stops. A new tool gets this for free, and nobody can forget it.

### 4. Follow the documentation, not your memory

```ts
// weak
text: `Found ${res.data.total} tickets`;
```

```ts
// better
const total = nextPageToken ? await approximateCount(jql) : issues.length;
```

The search of Jira Cloud has no `total` any more, so the weak line says "Found undefined tickets". The first version had
more of these: whole addresses that QMetry never had. Open the official description, and let the sample server check it.

### 5. An error is an answer too

```ts
// weak
catch (e) { return { key, error: e.message }; } // "Request failed with status code 403"
```

```ts
// better
throw new Error('Jira answered 403. Your account may not do this. Ask an administrator for permission.');
```

Say who answered, what happened and what to do next. The reader is an assistant that passes it on to a person.

## Rules checked by a tool

`npm run validate` checks the format, the code rules and the types. `npm test` checks the rest. GitHub Actions runs both.

| Rule                                                                              | Checked by                                                           |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Every tool that changes data has a dry run and says that it changes data          | [`safety.test.ts`](../test/safety.test.ts)                           |
| The commands and the README name exactly the tools that exist                     | [`stdio.test.ts`](../test/stdio.test.ts)                             |
| A comment has at most 2 lines. A file or class header may have 5                  | our own rule, [`comment-size.mjs`](../eslint-rules/comment-size.mjs) |
| Code and comments are at most 120 characters wide                                 | ESLint `max-len` and Prettier                                        |
| No TODO or FIXME, and the server never prints: its output belongs to the protocol | ESLint `no-warning-comments`, `no-console`                           |
| No unused code, strict types                                                      | TypeScript and `typescript-eslint` strict                            |
| No warnings: every finding stops the build                                        | `--max-warnings 0`                                                   |

A comment says **why**: a limit, a trap, a strange answer of a service. If it repeats the code, delete it. If it needs
more than two lines, the code is too hard to read, or the text belongs in `docs/`.
