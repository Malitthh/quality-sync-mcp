# Contributing

1. Fork this repository and clone your fork.
2. Follow the Quick start in the [README](README.md) and make sure `npm test` is green.
3. Create a branch: `git checkout -b feat/what-you-add`
4. Make your change. A new tool needs: an entry in the README, a test for its risk, and, when it changes data, one valid
   input in `test/support/inputs.ts`. The rules are in [docs/CODE-GUIDE.md](docs/CODE-GUIDE.md).
5. Run `npm run format` and `npm run quality-gate`.
6. Commit, push to your fork and open a pull request to `master`.

Never add a real ticket, name, address or key, not even in a test. Use the sample shop.

## Commit messages

`type: what changed`, for example `feat: add a tool that links two tickets`.
Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `revert`.

Questions? [Open an issue](https://github.com/Malitthh/quality-sync-mcp/issues).
