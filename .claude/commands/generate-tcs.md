---
description: Write test cases from a ticket or from the running product
argument-hint: SHOP-2 | Checkout | SHOP-2 Checkout
---

Write test cases for: $ARGUMENTS

1. **Learn.** For a ticket, read it with `jira_get_ticket`. For an area, look at the product in the browser.
   Test cases that come from guesses are worthless: if you can see neither, stop and say so.
2. **Look at what exists** with `qmetry_get_test_cases` for the folder. Do not write the same test twice.
3. **Find the risks.** What would hurt a user or the business here? List three to five.
4. **Choose tests** that cover these risks. Use:
   - one normal journey
   - the edges of every limit: just below, on it, just above
   - wrong and missing input
   - users without permission
   - what happens after a failure or a step back
5. **Show a table** with summary, risk and priority. Wait for a yes.
6. **Create them** with `qmetry_create_test_cases_bulk` (one: `qmetry_create_test_case`) in the folder from CLAUDE.md.
   If some fail, send only the failed ones again.

Every step has one action and one result that a tester can see. "Works correctly" is not a result.

To change the status of a finished test case later, use `qmetry_update_tc_status`.
