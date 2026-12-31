---
description: Search, move or assign Jira tickets
argument-hint: show my open bugs | move SHOP-1 to Done | assign SHOP-3 to Ada Lind
---

Work with the Jira board: $ARGUMENTS

The project key is in CLAUDE.md. Below it is written as KEY.

## Search

Use `jira_query_board`. Build the JQL from the request:

| Request          | JQL                                                                              |
| ---------------- | -------------------------------------------------------------------------------- |
| show sprint      | `project = KEY AND sprint in openSprints() ORDER BY status`                      |
| show in progress | `project = KEY AND statusCategory = "In Progress" ORDER BY assignee`             |
| show open bugs   | `project = KEY AND issuetype = Bug AND statusCategory != Done ORDER BY priority` |
| show X's tickets | `project = KEY AND assignee = "X" AND statusCategory != Done`                    |
| show a label     | `project = KEY AND labels = checkout AND statusCategory != Done`                 |

Show a table with Key, Summary, Status, Assignee and Priority. When `total` is larger than `shown`, say so.

## Change

- "move" means `jira_update_status`. Use the name of the status. When it is not allowed, show where the ticket can go and ask.
- "assign" means `jira_assign_ticket`. When the name fits more than one person, ask which one.
- For more than one ticket, call the tool with `dry_run: true` first, show the list and wait for a yes.
