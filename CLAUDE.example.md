# Project context

Copy this file to `CLAUDE.md` and change it for your project. Claude Code reads `CLAUDE.md` at the start of each session.
Git ignores it. Do not write passwords or keys here: sign in to your test site in the browser yourself.

The values below fit the sample server, so you can try all commands before you change anything.

## About me

- Name: Ada Lind
- Role: tester

## Keys

- Jira and QMetry project key: SHOP
- Confluence space key: QA
- Parent page for test reports: 9000 (Test Reports)

## Product under test

- Test environment: <https://www.saucedemo.com>
- Users: guest, customer, administrator

## Test case folders

- Checkout, with the subfolder Coupons
- Catalogue
- Returns

## How we write things

- Test case summary: what the test proves, for example "An expired coupon is refused"
- Test cycle name: area - type, for example "Checkout - Regression"
- Report title: "Test Report - Sprint 12"

## Severity of bugs

- Critical: data loss, wrong payment, security problem, nobody can work
- High: an important feature is broken for many users
- Medium: a feature is partly broken, but there is another way
- Low: small visual or text problem
