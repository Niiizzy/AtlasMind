import test from 'node:test';
import assert from 'node:assert/strict';
import { appError, resolverError } from '../shared/errors.js';

test('appError preserves a stable code and user-safe message', () => {
  const error = appError('INVALID_INPUT', 'Issue key is required.');
  assert.equal(error.code, 'INVALID_INPUT');
  assert.equal(error.message, 'Issue key is required.');
});

test('resolverError maps known errors and hides unknown internal details', () => {
  assert.match(resolverError(appError('INVALID_ISSUE_CONTEXT', 'private detail')).error.message, /identify this Jira issue/);
  const safe = resolverError(new Error('database password or stack detail'));
  assert.equal(safe.error.code, 'INTERNAL');
  assert.doesNotMatch(safe.error.message, /password|stack detail/);
});
