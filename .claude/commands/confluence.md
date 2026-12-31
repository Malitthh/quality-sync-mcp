---
description: Create or update a Confluence page that looks like the ones you already have
argument-hint: test report for sprint 12 | add to "Test Report - Sprint 11"
---

Write in Confluence: $ARGUMENTS

The space key and the parent pages are in CLAUDE.md.

1. **Find the place.** Read the parent page with `confluence_get_page`. Its `child_pages` are the pages that exist.
2. **Learn the style.** Read the newest similar page. Use the same title pattern and the same headings.
   If there is none, propose headings and wait for a yes.
3. **Collect facts** with the other tools, for example `qmetry_get_cycle_results`. Never fill a gap with a guess.
4. **Create** with `confluence_create_page`, or **add** with `confluence_update_page`.
   Use `format: html` for headings, tables and links. Write `&lt;` for `<` and `&amp;` for `&` in the text.
5. Give the title and the link.

To replace a whole page (`append: false`), show what will be lost and wait for a yes.

A test report has: the goal, what was tested, a table with the results, failed test cases with bug keys,
what was not tested, and a clear "ready" or "not ready" with the reason.
