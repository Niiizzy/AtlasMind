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

test('resolverError maps CONFLICT and attaches only the whitelisted conflict sibling', () => {
  const error = appError('CONFLICT', 'internal race detail');
  error.conflict = {
    reason: 'STALE_VERSION',
    decisionId: 'decision-1',
    expectedVersion: 2,
    actualVersion: 3,
    serverStatus: 'accepted',
    updatedAt: '2026-12-14T12:00:00.000Z',
    correlationId: 'abc123',
    // Not whitelisted — must never reach the client.
    storedStatement: 'confidential decision text',
  };

  const response = resolverError(error);
  assert.equal(response.error.code, 'CONFLICT');
  assert.match(response.error.message, /changed since you opened it/);
  assert.deepEqual(response.conflict, {
    reason: 'STALE_VERSION',
    decisionId: 'decision-1',
    expectedVersion: 2,
    actualVersion: 3,
    serverStatus: 'accepted',
    updatedAt: '2026-12-14T12:00:00.000Z',
    correlationId: 'abc123',
  });
  assert.equal('storedStatement' in response.conflict, false);
});

test('resolverError omits the conflict sibling for non-conflict codes', () => {
  assert.equal('conflict' in resolverError(appError('INVALID_INPUT', 'bad')), false);
  // A CONFLICT without structured detail stays a plain envelope.
  assert.deepEqual(resolverError(appError('CONFLICT', 'nope')), {
    error: {
      code: 'CONFLICT',
      message: 'This decision changed since you opened it. Reload and try again.',
    },
  });
});
