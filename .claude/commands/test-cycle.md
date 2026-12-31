---
description: Create test cycles and plans, or read their results
argument-hint: create Checkout regression | plan Release 2.4 with SHOP-TR-1 | results SHOP-TR-1
---

Work with QMetry test cycles: $ARGUMENTS

The project key, the folders and the naming rule are in CLAUDE.md.

## Create a cycle

1. Test case keys in the request: use exactly these (`tc_keys`). An area: use its folder (`folder_path`).
2. Call `qmetry_create_test_cycle` with `dry_run: true`. Show the name and the number of test cases. Wait for a yes.
3. Create it and give the key. Set dates and a person only when the user gave them.

## Create a plan

Use `qmetry_create_test_plan` with the keys of the cycles.

## Read results

Use `qmetry_get_cycle_results` for a cycle (SHOP-TR-1) and `qmetry_get_plan_results` for a plan (SHOP-TP-1). Show:

- a table with result, count and share, exactly as the tool gives them
- every failed and blocked test case with its key
- one sentence that says if this is ready. Test cases that were not executed are an open risk, not a pass.

Then offer to save the report with `/confluence`.
