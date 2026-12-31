import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';
import commentSize from './eslint-rules/comment-size.mjs';

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.strict,
  prettier,
  {
    // Last, because eslint-config-prettier switches max-len off.
    plugins: { local: { rules: { 'comment-size': commentSize } } },
    rules: {
      'local/comment-size': 'error',
      'max-len': ['error', { code: 120, ignoreUrls: true }],
      'no-warning-comments': ['error', { location: 'anywhere' }],
      'no-console': 'error'
    }
  },
  {
    // These two are command line programs. The server itself must never print.
    files: ['demo/**', 'mock/start.ts'],
    rules: { 'no-console': 'off' }
  }
);
