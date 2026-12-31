# Test strategy

What we test, why, and what we leave out. Read this before you add a tool.

## The product and its users

A tester asks an assistant to read and change things in Jira, Confluence and QMetry. The assistant never sees these
products. It only sees what this server answers. If an answer is incomplete, the assistant decides on wrong facts and
sounds just as sure. If a change is wrong, a whole team sees it.

## Risks

| Risk                          | What could go wrong                                                                                   | How bad | Tests |
| ----------------------------- | ----------------------------------------------------------------------------------------------------- | ------- | ----- |
| **R1** Half the truth         | Only the first line of a ticket is read. The steps are missing, and the retest checks the wrong thing | High    | 6     |
| **R2** The wrong change       | "Done" becomes "Not Done", the wrong Ben gets the ticket, a page loses its content                    | High    | 11    |
| **R3** A change nobody wanted | The assistant acts too early, and there was no way to look first                                      | High    | 4     |
| **R4** Silent failure         | An error looks like success, or the message does not help                                             | High    | 8     |
| **R5** Incomplete numbers     | Only the first page of 100 is counted, and the report says that all is fine                           | High    | 5     |
| **R6** Broken documents       | A `<` in a text breaks the page, or a list arrives as one long line                                   | Medium  | 4     |
| **R7** Leaked key             | A key appears in an error message or travels over plain http                                          | High    | 2     |
| **R8** It does not start      | The client cannot connect, or a slash command calls a tool that does not exist                        | High    | 3     |

The name of each test starts with its risk. Two tests per number is not the goal. Each test must be able to fail for a
reason that a user would feel.

## Levels

| Level          | What runs                                                                 | Example                                                  |
| -------------- | ------------------------------------------------------------------------- | -------------------------------------------------------- |
| Pure functions | No server, no network                                                     | Text goes to the Jira format and back and stays the same |
| Tool           | A real MCP client, the real server and the sample server, in one process  | A ticket that cannot move to "Done" stays where it is    |
| Process        | The server starts as its own process, with the arguments from `.mcp.json` | Without settings it starts and explains what is missing  |

Most tests are on the tool level. That is what the assistant uses, so we can change the inside freely.

## Techniques

| Technique           | Example in this repo                                                                  |
| ------------------- | ------------------------------------------------------------------------------------- |
| Decision table      | Severity of a bug to priority, and all failures of a service with their advice        |
| Boundaries          | A cycle that starts and ends on the same day is fine, one day earlier is refused      |
| Equivalence classes | A name fits nobody, one person or two people                                          |
| State change        | From "In Progress" there is no way to "Done", so the answer lists the ways that exist |
| Trap in the data    | "Not Done" stands before "Done". Both failed tests of the big cycle are on page two   |
| Failure on purpose  | `failOnce` lets one call fail: 401, 409, 429, 500, no answer, a redirect              |
| Partial failure     | One of three test cases fails. The answer names the two that exist                    |
| One rule for all    | Every tool that changes data goes through the same dry run test                       |

## The sample server

It is written from the official API descriptions of Atlassian and QMetry, and it refuses what they refuse: a wrong key, a
label with a space, a page that is not valid XHTML, a version that is not the next one, a date in the wrong form.

This matters. A stand-in that accepts everything makes every test green and proves nothing.

## Not tested, and why

- **The real Jira, Confluence and QMetry.** There is no public test site, and a test must not write into someone's
  project. The sample server can be wrong where the documentation is wrong. Check a new version once by hand with
  `DRY_RUN=true`, then with one ticket in a test project.
- **What the assistant makes of an answer.** That changes from day to day. We test the facts it gets.
- **The slash commands word by word.** We only check that they call tools that exist.
- **Special fields.** Some projects ask for more fields in a bug. Jira then says which field is missing, and this server
  passes the message on.

## Known limits

- Jira counts large searches roughly. `total` can be off by a few when it is larger than `shown`.
- `confluence_get_page` finds a page by its exact title. To look around, read the parent page and its `child_pages`.
- `confluence_update_page` replaces the content that it read a moment before. If somebody saves in between, Confluence
  refuses the update, and nothing is lost.

## Exit rule

`npm run quality-gate` is green: format, code rules, types, all tests and the demo. A new tool is done when it has a test
for its risk, a line in the README and, if it changes data, a dry run that was tested.
