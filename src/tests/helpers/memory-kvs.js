/**
 * In-memory stand-in for the parts of `@forge/kvs` that Phase 2B uses.
 *
 * It mirrors the real transaction contract: conditions are evaluated against the
 * pre-transaction state for every checked key, and only when all conditions hold
 * are the sets/deletes applied — all-or-nothing. This lets the repository tests
 * exercise the real adapter logic without the Forge runtime.
 */

// The real API filters by an attribute, so absence means the field is not stored.
function evaluateItem(item, entityValue) {
  const { property, condition, values } = item;
  const fieldPresent = entityValue !== undefined
    && entityValue !== null
    && Object.prototype.hasOwnProperty.call(entityValue, property);
  if (condition === 'NOT_EXISTS') return !fieldPresent;
  if (condition === 'EXISTS') return fieldPresent;
  if (condition === 'EQUAL_TO') return fieldPresent && entityValue[property] === values[0];
  if (condition === 'GREATER_THAN_EQUAL_TO') return fieldPresent && entityValue[property] >= values[0];
  if (condition === 'LESS_THAN') return fieldPresent && entityValue[property] < values[0];
  throw new Error(`Unsupported test-double condition: ${condition}`);
}

export function createMemoryKvsStorage() {
  const entities = new Map();
  const calls = [];

  function bucket(entityName) {
    if (!entities.has(entityName)) entities.set(entityName, new Map());
    return entities.get(entityName);
  }

  function checkPasses(check) {
    const { key, entity } = check;
    const entityName = entity?.entityName;
    const conditions = entity?.conditions;
    if (typeof entityName !== 'string' || !conditions) {
      throw new Error('Transaction checks require an entity name and conditions.');
    }
    const items = typeof conditions.filters === 'function' ? conditions.filters() : conditions.items;
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('Transaction checks require at least one condition.');
    }
    const operator = typeof conditions.operator === 'function' ? conditions.operator() : 'and';
    const value = bucket(entityName).get(key);
    const results = items.map((item) => evaluateItem(item, value));
    return operator === 'and' ? results.every(Boolean) : results.some(Boolean);
  }

  return {
    calls,
    entity(name) {
      return {
        async set(key, value, options) {
          calls.push({ operation: 'set', entityName: name, key, options });
          if (options?.keyPolicy === 'FAIL_IF_EXISTS' && bucket(name).has(key)) {
            const error = new Error('The key already exists.');
            error.code = 'KEY_ALREADY_EXISTS';
            throw error;
          }
          bucket(name).set(key, structuredClone(value));
        },
        async get(key) {
          calls.push({ operation: 'get', entityName: name, key });
          const value = bucket(name).get(key);
          return value === undefined ? undefined : structuredClone(value);
        },
        async delete(key) {
          calls.push({ operation: 'delete', entityName: name, key });
          bucket(name).delete(key);
        },
        query() {
          const state = { indexName: null, partition: [], limit: 100, cursor: undefined, filters: undefined, where: undefined, sort: 'ASC' };
          const builder = {
            index(indexName, options = {}) { state.indexName = indexName; state.partition = options.partition ?? []; return builder; },
            limit(limit) { state.limit = limit; return builder; },
            cursor(cursor) { state.cursor = cursor; return builder; },
            sort(sort) { state.sort = sort; return builder; },
            filters(filters) { state.filters = filters; return builder; },
            where(condition) { state.where = condition; return builder; },
            async getMany() {
              calls.push({ operation: 'query', entityName: name, indexName: state.indexName, partition: state.partition, limit: state.limit });
              const indexedFields = {
                'by-site-issue-status-updated': ['siteId', 'issueKey', 'status'],
                'by-site-issue-updated': ['siteId', 'issueKey'],
                'by-site-project-status-updated': ['siteId', 'projectKey', 'status'],
                'by-site-project-updated': ['siteId', 'projectKey'],
                'by-site-decision': ['siteId', 'decisionId'],
              }[state.indexName] ?? [];
              const rows = [...bucket(name).entries()]
                .filter(([, value]) => indexedFields.every((field, index) => value[field] === state.partition[index]))
                .filter(([, value]) => !state.where || evaluateItem({ property: 'decisionUpdatedAt', ...state.where }, value))
                .filter(([, value]) => !state.filters || state.filters.filters().every((item) => evaluateItem(item, value)))
                .sort((left, right) => String(left[1].decisionUpdatedAt ?? '').localeCompare(String(right[1].decisionUpdatedAt ?? '')) * (state.sort === 'DESC' ? -1 : 1));
              const offset = state.cursor ? Number.parseInt(state.cursor, 10) : 0;
              const page = rows.slice(offset, offset + state.limit);
              const nextOffset = offset + page.length;
              return {
                results: page.map(([key, value]) => ({ key, value: structuredClone(value) })),
                ...(nextOffset < rows.length ? { nextCursor: String(nextOffset) } : {}),
              };
            },
          };
          return builder;
        },
      };
    },
    transact() {
      const sets = [];
      const deletes = [];
      const checks = [];
      const builder = {
        set(key, value, entity, options) {
          sets.push({ key, value, entity, options });
          return builder;
        },
        delete(key, entity) {
          deletes.push({ key, entity });
          return builder;
        },
        check(key, entity) {
          checks.push({ key, entity });
          return builder;
        },
        async execute() {
          calls.push({
            operation: 'transact',
            sets: sets.map((item) => ({
              key: item.key,
              entityName: item.entity?.entityName,
              ttl: item.options?.ttl,
              hasConditions: Boolean(item.entity?.conditions),
            })),
            deletes: deletes.map((item) => ({ key: item.key, entityName: item.entity?.entityName })),
            checks: checks.map((item) => ({ key: item.key, entityName: item.entity?.entityName })),
          });

          // Forge documents that "each key can only be used once in a transaction".
          const keys = [...sets, ...deletes, ...checks].map((item) => item.key);
          if (new Set(keys).size !== keys.length) {
            const error = new Error('Each key can only be used once in a transaction.');
            error.code = 'INVALID_TRANSACTION';
            throw error;
          }

          // Conditions are evaluated against the pre-transaction state, whether
          // they are attached inline on set()/delete() or declared via check().
          const guarded = [...checks, ...sets, ...deletes].filter((item) => item.entity?.conditions);
          if (!guarded.every(checkPasses)) {
            const error = new Error('A transaction condition was not met.');
            error.code = 'CONDITIONAL_CHECK_FAILED';
            throw error;
          }

          for (const item of sets) {
            bucket(item.entity?.entityName).set(item.key, structuredClone(item.value));
          }
          for (const item of deletes) {
            bucket(item.entity?.entityName).delete(item.key);
          }
        },
      };
      return builder;
    },
  };
}
