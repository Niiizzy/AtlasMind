import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertDecisionVersion,
  assertExpectedVersion,
  isDecisionVersion,
  nextDecisionVersion,
} from '../domain/decision/decision-version.js';

test('expectedVersion validation rejects malformed preconditions as INVALID_INPUT', () => {
  const malformed = [
    undefined,
    null,
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    '3',
    true,
    {},
    [],
    Number.MAX_SAFE_INTEGER + 1,
  ];
  for (const value of malformed) {
    assert.throws(() => assertExpectedVersion(value), { code: 'INVALID_INPUT' }, `value ${String(value)}`);
  }
});

test('expectedVersion validation accepts positive safe integers', () => {
  assert.equal(assertExpectedVersion(1), 1);
  assert.equal(assertExpectedVersion(42), 42);
  assert.equal(assertExpectedVersion(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);
});

test('decision versions are positive safe integers and increment by exactly one', () => {
  assert.equal(isDecisionVersion(1), true);
  assert.equal(isDecisionVersion(0), false);
  assert.equal(isDecisionVersion(2.5), false);
  assert.equal(isDecisionVersion(Number.MAX_SAFE_INTEGER + 1), false);
  assert.equal(nextDecisionVersion(1), 2);
  assert.equal(nextDecisionVersion(41), 42);
  assert.throws(() => nextDecisionVersion(0), { code: 'INVALID_INPUT' });
  assert.throws(() => assertDecisionVersion(NaN), { code: 'INVALID_INPUT' });
});
