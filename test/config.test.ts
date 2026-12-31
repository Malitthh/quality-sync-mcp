import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readAtlassianSettings, readDryRun, readQMetrySettings } from '../src/config.ts';

const ATLASSIAN = { JIRA_BASE_URL: 'https://shop.example.com/', JIRA_EMAIL: 'a@example.com', JIRA_API_TOKEN: 'token' };

test('[R4] missing settings are all named in one message', () => {
  assert.throws(() => readAtlassianSettings({ JIRA_EMAIL: 'a@example.com', JIRA_API_TOKEN: '  ' }), {
    message: /JIRA_BASE_URL, JIRA_API_TOKEN\. Copy \.env\.example to \.env/
  });
  assert.throws(() => readQMetrySettings({}), /QMETRY_BASE_URL, QMETRY_API_KEY/);
});

test('[R7] a key is never sent over plain http, except to this computer', () => {
  const read = (JIRA_BASE_URL: string) => readAtlassianSettings({ ...ATLASSIAN, JIRA_BASE_URL }).baseUrl;

  assert.equal(read('https://shop.example.com/'), 'https://shop.example.com');
  assert.equal(read('http://localhost:4010'), 'http://localhost:4010');
  for (const address of ['http://shop.example.com', 'http://localhost.example.com', 'ftp://localhost']) {
    assert.throws(() => read(address), /must start with https/, address);
  }
  assert.throws(() => read('shop.example.com'), /not a web address/);
});

test('[R3] a typing mistake in DRY_RUN stops the server instead of switching the protection off', () => {
  assert.equal(readDryRun({}), false);
  assert.equal(readDryRun({ DRY_RUN: ' TRUE ' }), true);
  assert.throws(() => readDryRun({ DRY_RUN: 'yes' }), /must be true or false/);
});
