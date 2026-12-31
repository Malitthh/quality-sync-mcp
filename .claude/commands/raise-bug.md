---
description: Report a bug in Jira with everything a developer needs
argument-hint: coupon is taken off twice in checkout, high
---

Report this bug: $ARGUMENTS

1. **Is it known?** Search with `jira_query_board`: `project = KEY AND issuetype = Bug AND summary ~ "one important word"`.
   The project key is in CLAUDE.md. If a ticket looks the same, show it and ask before you create a second one.
2. **Collect the facts.** You need: steps, expected result, actual result, severity, environment and affected users.
   Ask for what is missing. Never invent a step or a result.
3. **Check the severity** with the list in CLAUDE.md. If the user chose another one, say why you disagree, in one sentence.
4. **Show the bug** by calling `jira_create_bug` with `dry_run: true`, together with the steps. Wait for a yes.
5. **Create it** and give the key and the link.

A good summary says what is broken and where: "Coupon is taken off twice after going back to the cart".
