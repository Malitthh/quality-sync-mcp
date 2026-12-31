---
description: Check a fixed ticket in the browser and write down the result
argument-hint: SHOP-1 SHOP-3
---

Retest these tickets: $ARGUMENTS

Read all of them with `jira_get_tickets` (one: `jira_get_ticket`). Then for each ticket:

1. Read the description **and** the comments. The latest comment often says what was changed.
2. Open the test environment from CLAUDE.md in the browser. If a login is needed, ask the user to sign in.
   Without a browser, ask the user to do the steps and to tell you what they see.
3. Follow the steps of the ticket exactly. Compare with the expected result.
4. Check two things next to the fix that could be broken by it.
5. Show the comment below and the new status. Wait for a yes.
6. Save the comment with `jira_add_comment` and move the ticket with `jira_update_status`.
   Passed: the status that means finished. Failed: back to the developer.

```text
RETEST: PASS or FAIL

Steps:
1. what you did

Result: what you saw

Also checked:
- first thing next to the fix

Tested by: name from CLAUDE.md, date, environment and browser
```

Write PASS only when you saw the right result yourself. If a step was not possible, the result is NOT TESTED, with the reason.

End with a table: Ticket, Summary, Result.
