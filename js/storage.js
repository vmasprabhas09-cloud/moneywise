(function (root, factory) {
  if (typeof module === 'object' && module !== null && typeof module.exports === 'object') {
    module.exports = factory(require('./validators'), require('./sample-data'));
  } else {
    root.MoneyWise = root.MoneyWise || {};
    root.MoneyWise.storage = factory(
      root.MoneyWise.validators,
      root.MoneyWise.sampleData
    );
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (validators, sampleData) {
  'use strict';

  var STORAGE_KEYS = Object.freeze({
    transactions: 'moneywise.transactions.v1',
    goal: 'moneywise.goal.v1',
    meta: 'moneywise.meta.v1'
  });

  var DEFAULT_META = Object.freeze({
    schemaVersion: 1,
    initialized: true
  });

  function createMeta() {
    return {
      schemaVersion: DEFAULT_META.schemaVersion,
      initialized: DEFAULT_META.initialized
    };
  }

  function resolveToday(todayStr) {
    return typeof todayStr === 'string' && validators.isValidLocalDate(todayStr)
      ? todayStr
      : validators.formatLocalDate();
  }

  function getAdapter(storageAdapter) {
    if (storageAdapter !== undefined) {
      return storageAdapter;
    }
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
    return null;
  }

  function safeGetItem(adapter, key) {
    if (!adapter || typeof adapter.getItem !== 'function') {
      return { ok: false, value: null };
    }
    try {
      return { ok: true, value: adapter.getItem(key) };
    } catch (_err) {
      return { ok: false, value: null };
    }
  }

  function safeSetItem(adapter, key, value) {
    if (!adapter || typeof adapter.setItem !== 'function') {
      return false;
    }
    try {
      adapter.setItem(key, value);
      return true;
    } catch (_err) {
      return false;
    }
  }

  function normalizeTransactionsList(rawList) {
    if (!Array.isArray(rawList)) {
      return [];
    }
    var now = Date.now();
    var seenIds = Object.create(null);
    var normalized = [];

    for (var i = 0; i < rawList.length; i += 1) {
      var item = rawList[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        continue;
      }
      var res = validators.validateTransactionInput(item);
      if (!res.valid) {
        continue;
      }

      var baseId =
        typeof item.id === 'string' && item.id.trim() !== ''
          ? item.id.trim()
          : 'tx_recovered_' + String(i) + '_' + String(now);
      var id = baseId;
      if (seenIds[id]) {
        id = baseId + '_' + String(i);
      }
      seenIds[id] = true;

      var createdAt =
        typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
          ? Math.trunc(item.createdAt)
          : now + i;
      var updatedAt =
        typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
          ? Math.trunc(item.updatedAt)
          : createdAt;

      normalized.push({
        id: id,
        date: res.value.date,
        type: res.value.type,
        category: res.value.category,
        amount: res.value.amount,
        note: res.value.note,
        createdAt: createdAt,
        updatedAt: updatedAt
      });
    }

    return normalized;
  }

  function normalizeGoal(rawGoal) {
    if (!rawGoal || typeof rawGoal !== 'object' || Array.isArray(rawGoal)) {
      return null;
    }
    var res = validators.validateGoalInput(rawGoal);
    if (!res.valid) {
      return null;
    }
    var updatedAt =
      typeof rawGoal.updatedAt === 'number' && Number.isFinite(rawGoal.updatedAt)
        ? Math.trunc(rawGoal.updatedAt)
        : Date.now();

    return {
      title: res.value.title,
      targetAmount: res.value.targetAmount,
      targetDate: res.value.targetDate,
      updatedAt: updatedAt
    };
  }

  function loadState(todayStr, storageAdapter) {
    var resolvedToday = resolveToday(todayStr);
    var adapter = getAdapter(storageAdapter);

    if (!adapter) {
      return {
        transactions: [],
        goal: null,
        meta: createMeta()
      };
    }

    var metaRead = safeGetItem(adapter, STORAGE_KEYS.meta);
    var txRead = safeGetItem(adapter, STORAGE_KEYS.transactions);

    if (!metaRead.ok || !txRead.ok) {
      return {
        transactions: [],
        goal: null,
        meta: createMeta()
      };
    }

    var rawMeta = metaRead.value;
    var rawTransactions = txRead.value;

    // Strict first-run seeding check: ONLY when both meta and transactions are strictly null
    if (rawMeta === null && rawTransactions === null) {
      var sample = sampleData.createSampleData(resolvedToday);
      var initialMeta = createMeta();
      safeSetItem(
        adapter,
        STORAGE_KEYS.transactions,
        JSON.stringify(sample.transactions)
      );
      safeSetItem(adapter, STORAGE_KEYS.goal, JSON.stringify(sample.goal));
      safeSetItem(adapter, STORAGE_KEYS.meta, JSON.stringify(initialMeta));
      return {
        transactions: sample.transactions,
        goal: sample.goal,
        meta: initialMeta
      };
    }

    var parsedTransactions = [];
    if (typeof rawTransactions === 'string' && rawTransactions.trim() !== '') {
      try {
        parsedTransactions = JSON.parse(rawTransactions);
      } catch (_err) {
        parsedTransactions = [];
      }
    }
    var transactions = normalizeTransactionsList(parsedTransactions);

    var goal = null;
    var goalRead = safeGetItem(adapter, STORAGE_KEYS.goal);
    if (
      goalRead.ok &&
      typeof goalRead.value === 'string' &&
      goalRead.value.trim() !== ''
    ) {
      try {
        var parsedGoal = JSON.parse(goalRead.value);
        goal = normalizeGoal(parsedGoal);
      } catch (_err) {
        goal = null;
      }
    }

    var meta = createMeta();
    if (rawMeta === null) {
      safeSetItem(adapter, STORAGE_KEYS.meta, JSON.stringify(meta));
    }

    return {
      transactions: transactions,
      goal: goal,
      meta: meta
    };
  }

  function saveTransactions(transactions, storageAdapter) {
    var adapter = getAdapter(storageAdapter);
    if (!adapter) {
      return;
    }
    var normalized = normalizeTransactionsList(transactions);
    safeSetItem(adapter, STORAGE_KEYS.transactions, JSON.stringify(normalized));
    safeSetItem(adapter, STORAGE_KEYS.meta, JSON.stringify(createMeta()));
  }

  function saveGoal(goal, storageAdapter) {
    var adapter = getAdapter(storageAdapter);
    if (!adapter) {
      return;
    }
    var normalized = goal == null ? null : normalizeGoal(goal);
    safeSetItem(adapter, STORAGE_KEYS.goal, JSON.stringify(normalized));
    safeSetItem(adapter, STORAGE_KEYS.meta, JSON.stringify(createMeta()));
  }

  function resetToSampleData(todayStr, storageAdapter) {
    var resolvedToday = resolveToday(todayStr);
    var adapter = getAdapter(storageAdapter);
    var sample = sampleData.createSampleData(resolvedToday);
    var meta = createMeta();

    if (adapter) {
      safeSetItem(
        adapter,
        STORAGE_KEYS.transactions,
        JSON.stringify(sample.transactions)
      );
      safeSetItem(adapter, STORAGE_KEYS.goal, JSON.stringify(sample.goal));
      safeSetItem(adapter, STORAGE_KEYS.meta, JSON.stringify(meta));
    }

    return {
      transactions: sample.transactions,
      goal: sample.goal,
      meta: meta
    };
  }

  function clearAllData(storageAdapter) {
    var adapter = getAdapter(storageAdapter);
    var meta = createMeta();

    if (adapter) {
      safeSetItem(adapter, STORAGE_KEYS.transactions, JSON.stringify([]));
      safeSetItem(adapter, STORAGE_KEYS.goal, JSON.stringify(null));
      safeSetItem(adapter, STORAGE_KEYS.meta, JSON.stringify(meta));
    }

    return {
      transactions: [],
      goal: null,
      meta: meta
    };
  }

  return {
    STORAGE_KEYS: STORAGE_KEYS,
    loadState: loadState,
    saveTransactions: saveTransactions,
    saveGoal: saveGoal,
    resetToSampleData: resetToSampleData,
    clearAllData: clearAllData
  };
});
