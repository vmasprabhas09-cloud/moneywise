'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const validators = require('../js/validators.js');
const sampleData = require('../js/sample-data.js');
const analytics = require('../js/analytics.js');
const storage = require('../js/storage.js');

function makeMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    snapshot() {
      return Object.fromEntries(store.entries());
    },
  };
}

function makeTx(overrides = {}) {
  return {
    id: overrides.id || 'tx_1',
    date: overrides.date || '2026-12-17',
    type: overrides.type || 'spent',
    category: overrides.category || 'Food & Snacks',
    amount: overrides.amount !== undefined ? overrides.amount : 100,
    note: overrides.note !== undefined ? overrides.note : 'Canteen snack',
    createdAt: overrides.createdAt !== undefined ? overrides.createdAt : 1700000000000,
    updatedAt: overrides.updatedAt !== undefined ? overrides.updatedAt : 1700000000000,
  };
}

describe('validators.js — exports & constants', () => {
  it('exports canonical categories and length limits', () => {
    assert.equal(validators.MAX_NOTE_LENGTH, 120);
    assert.equal(validators.MAX_GOAL_TITLE_LENGTH, 60);
    assert.ok(validators.RECEIVED_CATEGORIES.includes('Pocket Money'));
    assert.ok(validators.SPENT_CATEGORIES.includes('Food & Snacks'));
    assert.ok(validators.SPENT_CATEGORIES.includes('Travel'));
    assert.ok(validators.SPENT_CATEGORIES.includes('Books & Stationery'));
    assert.ok(validators.SPENT_CATEGORIES.includes('Entertainment'));
    assert.deepEqual(
      validators.ALL_CATEGORIES,
      [...validators.RECEIVED_CATEGORIES, ...validators.SPENT_CATEGORIES]
    );
  });
});

describe('validators.js — local date helpers', () => {
  it('formats local dates with zero-padding', () => {
    assert.equal(validators.formatLocalDate(new Date(2026, 0, 5)), '2026-01-05');
    assert.equal(validators.formatLocalDate(new Date(2026, 11, 17)), '2026-12-17');
  });

  it('accepts valid calendar dates including leap days', () => {
    for (const validDate of ['2024-02-29', '2028-02-29', '2026-12-17', '1900-01-01', '2100-12-31']) {
      const parsed = validators.parseLocalDate(validDate);
      assert.ok(parsed, `Expected ${validDate} to parse`);
      assert.equal(validators.isValidLocalDate(validDate), true);
      assert.equal(validators.formatLocalDate(parsed.date), validDate);
    }
  });

  it('rejects impossible calendar dates and non-date inputs', () => {
    const invalidDates = [
      '2026-02-30',
      '2025-02-29',
      '2026-04-31',
      '2026-13-01',
      '2026-00-10',
      '2026-2-5',
      '1899-12-31',
      '2101-01-01',
      'invalid',
      '',
      '   ',
      null,
      undefined,
      12345,
      {},
    ];
    for (const bad of invalidDates) {
      assert.equal(validators.parseLocalDate(bad), null, `Expected parseLocalDate(${String(bad)}) === null`);
      assert.equal(validators.isValidLocalDate(bad), false, `Expected isValidLocalDate(${String(bad)}) === false`);
    }
  });

  it('adds and diffs calendar days cleanly across month/year/leap boundaries', () => {
    assert.equal(validators.addDaysLocal('2026-03-01', -1), '2026-02-28');
    assert.equal(validators.addDaysLocal('2024-03-01', -1), '2024-02-29');
    assert.equal(validators.addDaysLocal('2026-12-31', 1), '2027-01-01');
    assert.equal(validators.addDaysLocal('2026-12-17', -6), '2026-12-11');

    assert.equal(validators.diffDaysLocal('2026-12-17', '2026-12-17'), 0);
    assert.equal(validators.diffDaysLocal('2026-12-17', '2027-01-06'), 20);
    assert.equal(validators.diffDaysLocal('2026-12-17', '2026-12-16'), -1);
    assert.equal(validators.diffDaysLocal('2026-03-07', '2026-03-09'), 2);
  });
});

describe('validators.js — currency, numeric parser & form validation', () => {
  it('rounds currency safely and formats INR cleanly', () => {
    assert.equal(validators.roundCurrency(0.1 + 0.2), 0.3);
    assert.equal(validators.roundCurrency(10.005), 10.01);
    assert.equal(validators.formatINR(1250), '₹1,250');
    assert.equal(validators.formatINR(100000), '₹1,00,000');
    assert.equal(validators.formatINR(55.5), '₹55.50');
    assert.equal(validators.formatINR(-250), '-₹250');
    assert.equal(validators.formatINR(-55.5), '-₹55.50');
    assert.equal(validators.formatINR(0), '₹0');
  });

  it('parsePositiveAmount accepts positive numbers and rejects non-positive/malformed inputs', () => {
    assert.deepEqual(validators.parsePositiveAmount(100), { valid: true, value: 100 });
    assert.deepEqual(validators.parsePositiveAmount(' 45.5 '), { valid: true, value: 45.5 });
    assert.deepEqual(validators.parsePositiveAmount('.5'), { valid: true, value: 0.5 });
    assert.deepEqual(validators.parsePositiveAmount(0.01), { valid: true, value: 0.01 });

    const badAmounts = [
      0,
      '0',
      -10,
      '-10',
      0.004,
      '0.004',
      'abc',
      '12abc',
      '1e3',
      '0x10',
      'NaN',
      'Infinity',
      '₹50',
      '',
      '   ',
      null,
      undefined,
      true,
      false,
      [10],
      { amount: 10 },
      NaN,
      Infinity,
      -Infinity,
    ];
    for (const raw of badAmounts) {
      const res = validators.parsePositiveAmount(raw);
      assert.equal(res.valid, false, `Expected parsePositiveAmount(${JSON.stringify(raw)}) to be invalid`);
    }
  });

  it('validateTransactionInput validates all fields and enforces note length', () => {
    const ok = validators.validateTransactionInput({
      date: '2024-02-29',
      type: 'spent',
      category: '  Food & Snacks  ',
      amount: '125.5',
      note: '  Lunch box  ',
    });
    assert.equal(ok.valid, true);
    assert.deepEqual(ok.value, {
      date: '2024-02-29',
      type: 'spent',
      category: 'Food & Snacks',
      amount: 125.5,
      note: 'Lunch box',
    });

    const okEmptyNote = validators.validateTransactionInput({
      date: '2026-12-17',
      type: 'received',
      category: 'Pocket Money',
      amount: 500,
      note: null,
    });
    assert.equal(okEmptyNote.valid, true);
    assert.equal(okEmptyNote.value.note, '');

    const bad = validators.validateTransactionInput({
      date: '2026-02-30',
      type: 'other',
      category: '   ',
      amount: 0.004,
      note: 'x'.repeat(121),
    });
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.date);
    assert.ok(bad.errors.type);
    assert.ok(bad.errors.category);
    assert.ok(bad.errors.amount);
    assert.ok(bad.errors.note);

    const maxNoteOk = validators.validateTransactionInput({
      date: '2026-12-17',
      type: 'spent',
      category: 'Travel',
      amount: 40,
      note: 'a'.repeat(120),
    });
    assert.equal(maxNoteOk.valid, true);
  });

  it('validateGoalInput validates targetAmount, targetDate, and title defaults/limits', () => {
    const okDefault = validators.validateGoalInput({
      title: '   ',
      targetAmount: '3000',
      targetDate: '2027-01-10',
    });
    assert.equal(okDefault.valid, true);
    assert.equal(okDefault.value.title, 'Savings Goal');
    assert.equal(okDefault.value.targetAmount, 3000);

    const pastDateAllowed = validators.validateGoalInput({
      title: 'Past Goal',
      targetAmount: 1000,
      targetDate: '2020-01-15',
    });
    assert.equal(pastDateAllowed.valid, true);

    const badGoal = validators.validateGoalInput({
      title: 't'.repeat(61),
      targetAmount: -10,
      targetDate: '2025-02-29',
    });
    assert.equal(badGoal.valid, false);
    assert.ok(badGoal.errors.title);
    assert.ok(badGoal.errors.targetAmount);
    assert.ok(badGoal.errors.targetDate);

    const maxTitleOk = validators.validateGoalInput({
      title: 't'.repeat(60),
      targetAmount: 500,
      targetDate: '2026-12-31',
    });
    assert.equal(maxTitleOk.valid, true);
  });
});

describe('sample-data.js', () => {
  it('creates valid fictional student sample data anchored to todayStr', () => {
    const today = '2026-12-17';
    const data = sampleData.createSampleData(today);

    assert.ok(Array.isArray(data.transactions) && data.transactions.length >= 6);
    const ids = new Set();
    for (const tx of data.transactions) {
      assert.ok(typeof tx.id === 'string' && tx.id.length > 0);
      assert.equal(ids.has(tx.id), false, 'Sample transaction IDs must be unique');
      ids.add(tx.id);
      assert.ok(Number.isFinite(tx.createdAt));
      assert.ok(Number.isFinite(tx.updatedAt));
      const check = validators.validateTransactionInput(tx);
      assert.equal(check.valid, true, `Sample tx ${tx.id} should be valid`);
    }

    const goalCheck = validators.validateGoalInput(data.goal);
    assert.equal(goalCheck.valid, true);
    assert.ok(validators.diffDaysLocal(today, data.goal.targetDate) > 0);

    const totals = analytics.computeSummaryTotals(data.transactions, today);
    assert.ok(totals.totalReceived > totals.totalSpent);
    assert.ok(totals.weeklyReceived > 0 || totals.weeklySpent > 0);

    const serialized = JSON.stringify(data);
    assert.equal(serialized.includes('@'), false);
  });
});

describe('analytics.js — sorting, totals, 7-day week & filtering', () => {
  it('sortTransactionsNewestFirst orders by date desc, then createdAt desc, then id desc without mutating', () => {
    const input = [
      makeTx({ id: 'a', date: '2026-12-15', createdAt: 300 }),
      makeTx({ id: 'b', date: '2026-12-17', createdAt: 100 }),
      makeTx({ id: 'c', date: '2026-12-17', createdAt: 200 }),
      makeTx({ id: 'd', date: '2026-12-17', createdAt: 200 }),
    ];
    const snapshot = input.map((t) => t.id);
    const sorted = analytics.sortTransactionsNewestFirst(input);

    assert.deepEqual(input.map((t) => t.id), snapshot, 'Must not mutate input array');
    assert.deepEqual(
      sorted.map((t) => t.id),
      ['d', 'c', 'b', 'a']
    );
  });

  it('computeSummaryTotals enforces exact 7-day "This week" boundary [today-6, today]', () => {
    const today = '2026-12-17';
    const txs = [
      makeTx({ id: '1', date: '2026-12-17', type: 'received', amount: 500 }), // today -> IN
      makeTx({ id: '2', date: '2026-12-11', type: 'spent', amount: 120 }),    // today - 6 -> IN
      makeTx({ id: '3', date: '2026-12-10', type: 'spent', amount: 300 }),    // today - 7 -> OUT
      makeTx({ id: '4', date: '2026-12-10', type: 'received', amount: 400 }), // today - 7 -> OUT
      makeTx({ id: '5', date: '2026-12-18', type: 'spent', amount: 90 }),     // today + 1 -> OUT
    ];

    const totals = analytics.computeSummaryTotals(txs, today);
    assert.equal(totals.weekStartDate, '2026-12-11');
    assert.equal(totals.weekEndDate, '2026-12-17');
    assert.equal(totals.totalReceived, 900);
    assert.equal(totals.totalSpent, 510);
    assert.equal(totals.currentBalance, 390);
    assert.equal(totals.weeklyReceived, 500);
    assert.equal(totals.weeklySpent, 120);
    assert.equal(totals.weeklyNet, 380);
  });

  it('filterTransactions handles type, category, date range, inverted range, and search', () => {
    const txs = [
      makeTx({ id: '1', date: '2026-12-10', type: 'received', category: 'Pocket Money', amount: 1500, note: 'Monthly allowance' }),
      makeTx({ id: '2', date: '2026-12-12', type: 'spent', category: 'Food & Snacks', amount: 180, note: 'Canteen samosa' }),
      makeTx({ id: '3', date: '2026-12-15', type: 'spent', category: 'Travel', amount: 90, note: 'Metro card topup' }),
      makeTx({ id: '4', date: '2026-12-17', type: 'spent', category: 'Food & Snacks', amount: 220, note: 'Juice & sandwich' }),
    ];

    const byType = analytics.filterTransactions(txs, { type: 'spent' });
    assert.equal(byType.dateRangeInverted, false);
    assert.deepEqual(byType.items.map((t) => t.id), ['4', '3', '2']);

    const byCatAndDate = analytics.filterTransactions(txs, {
      category: 'Food & Snacks',
      fromDate: '2026-12-12',
      toDate: '2026-12-14',
    });
    assert.deepEqual(byCatAndDate.items.map((t) => t.id), ['2']);

    const inverted = analytics.filterTransactions(txs, {
      fromDate: '2026-12-16',
      toDate: '2026-12-12',
    });
    assert.equal(inverted.dateRangeInverted, true);
    assert.deepEqual(inverted.items, []);

    const bySearchNote = analytics.filterTransactions(txs, { search: '  SAMOSA ' });
    assert.deepEqual(bySearchNote.items.map((t) => t.id), ['2']);

    const bySearchINR = analytics.filterTransactions(txs, { search: '₹1,500' });
    assert.deepEqual(bySearchINR.items.map((t) => t.id), ['1']);
  });
});

describe('analytics.js — breakdown, goal progress, smart alerts & bonuses', () => {
  it('computeCategoryBreakdown sorts descending and handles zero spending', () => {
    const empty = analytics.computeCategoryBreakdown([
      makeTx({ type: 'received', category: 'Pocket Money', amount: 500 }),
    ]);
    assert.equal(empty.totalSpent, 0);
    assert.deepEqual(empty.categories, []);

    const bd = analytics.computeCategoryBreakdown([
      makeTx({ id: '1', type: 'spent', category: 'Travel', amount: 100 }),
      makeTx({ id: '2', type: 'spent', category: 'Food & Snacks', amount: 200 }),
      makeTx({ id: '3', type: 'spent', category: 'Books & Stationery', amount: 100 }),
    ]);
    assert.equal(bd.totalSpent, 400);
    assert.deepEqual(
      bd.categories.map((c) => [c.category, c.amount, c.percent]),
      [
        ['Food & Snacks', 200, 50],
        ['Books & Stationery', 100, 25],
        ['Travel', 100, 25],
      ]
    );
  });

  it('computeGoalProgress clamps negative balance savedAmount to 0 and computes status flags', () => {
    const today = '2026-12-17';

    const noGoal = analytics.computeGoalProgress(500, null, today);
    assert.equal(noGoal.hasGoal, false);

    const negative = analytics.computeGoalProgress(
      -250,
      { title: 'Headphones', targetAmount: 1000, targetDate: '2026-12-27' },
      today
    );
    assert.equal(negative.hasGoal, true);
    assert.equal(negative.savedAmount, 0);
    assert.equal(negative.progressPercent, 0);
    assert.equal(negative.remainingAmount, 1250);
    assert.equal(negative.daysRemaining, 10);
    assert.equal(negative.isAchieved, false);

    const achieved = analytics.computeGoalProgress(
      1200,
      { title: 'Headphones', targetAmount: 1000, targetDate: '2026-12-27' },
      today
    );
    assert.equal(achieved.progressPercent, 100);
    assert.equal(achieved.remainingAmount, 0);
    assert.equal(achieved.isAchieved, true);

    const dueToday = analytics.computeGoalProgress(
      600,
      { title: 'Headphones', targetAmount: 1000, targetDate: today },
      today
    );
    assert.equal(dueToday.isTargetToday, true);
    assert.equal(dueToday.isOverdue, false);

    const overdue = analytics.computeGoalProgress(
      600,
      { title: 'Headphones', targetAmount: 1000, targetDate: '2026-12-16' },
      today
    );
    assert.equal(overdue.isOverdue, true);
    assert.equal(overdue.daysRemaining, -1);
  });

  it('computeSmartAlerts covers all goal, category, weekly, and singular/plural day branches', () => {
    const today = '2026-12-17';

    // 1) No goal, zero spending, healthy weekly
    const alertsNoGoal = analytics.computeSmartAlerts({
      totals: { totalReceived: 500, totalSpent: 0, currentBalance: 500, weeklyReceived: 500, weeklySpent: 0 },
      categoryBreakdown: { totalSpent: 0, categories: [] },
      goalProgress: analytics.computeGoalProgress(500, null, today),
    });
    assert.equal(alertsNoGoal.length, 3);
    assert.equal(alertsNoGoal[0].id, 'goal-pace');
    assert.equal(alertsNoGoal[0].severity, 'info');
    assert.equal(alertsNoGoal[1].id, 'category-share');
    assert.equal(alertsNoGoal[1].severity, 'info');
    assert.equal(alertsNoGoal[2].id, 'weekly-pace');
    assert.equal(alertsNoGoal[2].severity, 'info');

    // 2) Future singular day ("1 day") + >=45% category warning + negative balance danger
    const alertsSingularDanger = analytics.computeSmartAlerts({
      totals: { totalReceived: 100, totalSpent: 200, currentBalance: -100, weeklyReceived: 100, weeklySpent: 200 },
      categoryBreakdown: {
        totalSpent: 200,
        categories: [{ category: 'Food & Snacks', amount: 120, percent: 60, count: 2 }],
      },
      goalProgress: analytics.computeGoalProgress(
        -100,
        { title: 'Goal', targetAmount: 500, targetDate: '2026-12-18' },
        today
      ),
    });
    assert.ok(alertsSingularDanger[0].message.includes('1 day.'));
    assert.ok(alertsSingularDanger[0].message.includes('₹600'));
    assert.equal(alertsSingularDanger[1].severity, 'warning');
    assert.ok(alertsSingularDanger[1].message.includes('60%'));
    assert.equal(alertsSingularDanger[2].severity, 'danger');

    // 3) Future plural days ("20 days") + <45% category info + weeklySpent > weeklyReceived warning
    const alertsPluralWarn = analytics.computeSmartAlerts({
      totals: { totalReceived: 1000, totalSpent: 900, currentBalance: 100, weeklyReceived: 100, weeklySpent: 300 },
      categoryBreakdown: {
        totalSpent: 900,
        categories: [{ category: 'Travel', amount: 360, percent: 40, count: 3 }],
      },
      goalProgress: analytics.computeGoalProgress(
        100,
        { title: 'Goal', targetAmount: 1200, targetDate: '2027-01-06' },
        today
      ),
    });
    assert.ok(alertsPluralWarn[0].message.includes('20 days.'));
    assert.ok(alertsPluralWarn[0].message.includes('₹55'));
    assert.equal(alertsPluralWarn[1].severity, 'info');
    assert.equal(alertsPluralWarn[2].severity, 'warning');

    // 4) Overdue singular ("1 day ago") vs plural ("3 days ago"), target today, achieved
    const overdue1 = analytics.computeSmartAlerts({
      totals: { totalReceived: 500, totalSpent: 0, currentBalance: 500, weeklyReceived: 0, weeklySpent: 0 },
      categoryBreakdown: { totalSpent: 0, categories: [] },
      goalProgress: analytics.computeGoalProgress(
        500,
        { title: 'G', targetAmount: 1000, targetDate: '2026-12-16' },
        today
      ),
    });
    assert.equal(overdue1[0].severity, 'warning');
    assert.ok(overdue1[0].message.includes('1 day ago'));

    const overdue3 = analytics.computeSmartAlerts({
      totals: { totalReceived: 500, totalSpent: 0, currentBalance: 500, weeklyReceived: 0, weeklySpent: 0 },
      categoryBreakdown: { totalSpent: 0, categories: [] },
      goalProgress: analytics.computeGoalProgress(
        500,
        { title: 'G', targetAmount: 1000, targetDate: '2026-12-14' },
        today
      ),
    });
    assert.ok(overdue3[0].message.includes('3 days ago'));

    const targetToday = analytics.computeSmartAlerts({
      totals: { totalReceived: 500, totalSpent: 0, currentBalance: 500, weeklyReceived: 0, weeklySpent: 0 },
      categoryBreakdown: { totalSpent: 0, categories: [] },
      goalProgress: analytics.computeGoalProgress(
        500,
        { title: 'G', targetAmount: 1000, targetDate: today },
        today
      ),
    });
    assert.equal(targetToday[0].severity, 'warning');
    assert.ok(targetToday[0].message.toLowerCase().includes('today'));

    const achieved = analytics.computeSmartAlerts({
      totals: { totalReceived: 1200, totalSpent: 0, currentBalance: 1200, weeklyReceived: 0, weeklySpent: 0 },
      categoryBreakdown: { totalSpent: 0, categories: [] },
      goalProgress: analytics.computeGoalProgress(
        1200,
        { title: 'G', targetAmount: 1000, targetDate: '2026-12-25' },
        today
      ),
    });
    assert.equal(achieved[0].severity, 'success');
    assert.ok(achieved[0].message.includes('Goal reached!'));
  });

  it('computeStudentBonuses handles empty, future-only guard, and no-spend streaks', () => {
    const today = '2026-12-17';
    const noGoal = analytics.computeGoalProgress(0, null, today);

    const empty = analytics.computeStudentBonuses([], noGoal, today);
    assert.equal(empty.noSpendStreakDays, 0);

    const futureOnly = analytics.computeStudentBonuses(
      [makeTx({ date: '2026-12-20', type: 'received', amount: 500 })],
      noGoal,
      today
    );
    assert.equal(futureOnly.noSpendStreakDays, 0);

    const streakTxs = [
      makeTx({ id: '1', date: '2026-12-14', type: 'spent', amount: 50 }),
      makeTx({ id: '2', date: '2026-12-15', type: 'received', amount: 200 }),
    ];
    const streak = analytics.computeStudentBonuses(streakTxs, noGoal, today);
    // 17th, 16th, 15th have no spent; 14th has spent -> 3 days
    assert.equal(streak.noSpendStreakDays, 3);
    assert.equal(streak.badges.length, 4);
    assert.equal(streak.badges.find((b) => b.id === 'first-entry').unlocked, true);
  });
});

describe('storage.js — first-run seeding, delete-all, corrupt recovery & adapter errors', () => {
  it('seeds sample data ONLY on true first run (meta === null && transactions === null)', () => {
    const mem = makeMemoryStorage();
    const state = storage.loadState('2026-12-17', mem);

    assert.ok(state.transactions.length > 0);
    assert.ok(state.goal !== null);
    assert.equal(state.meta.initialized, true);
    assert.equal(state.meta.schemaVersion, 1);

    // Persisted into adapter
    assert.ok(mem.getItem(storage.STORAGE_KEYS.meta) !== null);
    assert.ok(mem.getItem(storage.STORAGE_KEYS.transactions) !== null);
  });

  it('persists Clear All across reload without re-seeding sample data', () => {
    const mem = makeMemoryStorage();
    storage.loadState('2026-12-17', mem);

    const cleared = storage.clearAllData(mem);
    assert.deepEqual(cleared.transactions, []);
    assert.equal(cleared.goal, null);
    assert.equal(cleared.meta.initialized, true);

    const reloaded = storage.loadState('2026-12-17', mem);
    assert.deepEqual(reloaded.transactions, []);
    assert.equal(reloaded.goal, null);
    assert.equal(reloaded.meta.initialized, true);
  });

  it('recovers gracefully from corrupt non-null JSON without re-seeding', () => {
    const mem = makeMemoryStorage({
      [storage.STORAGE_KEYS.transactions]: '{corrupt-json',
      [storage.STORAGE_KEYS.goal]: '{bad-goal',
      [storage.STORAGE_KEYS.meta]: '{bad-meta',
    });

    const recovered = storage.loadState('2026-12-17', mem);
    assert.deepEqual(recovered.transactions, []);
    assert.equal(recovered.goal, null);
    assert.equal(recovered.meta.initialized, true);

    // Even if meta is null, non-null transactions must NOT trigger sample re-seeding
    const memTxOnly = makeMemoryStorage({
      [storage.STORAGE_KEYS.transactions]: 'not-json',
    });
    const recoveredTxOnly = storage.loadState('2026-12-17', memTxOnly);
    assert.deepEqual(recoveredTxOnly.transactions, []);
  });

  it('filters invalid entries out of stored transactions while keeping valid ones', () => {
    const validTx = makeTx({ id: 'tx_valid', date: '2026-12-15', amount: 150 });
    const badDateTx = makeTx({ id: 'tx_bad_date', date: '2026-02-30', amount: 50 });
    const badAmountTx = makeTx({ id: 'tx_bad_amt', date: '2026-12-15', amount: -20 });

    const mem = makeMemoryStorage({
      [storage.STORAGE_KEYS.meta]: JSON.stringify({ schemaVersion: 1, initialized: true }),
      [storage.STORAGE_KEYS.transactions]: JSON.stringify([validTx, badDateTx, badAmountTx]),
      [storage.STORAGE_KEYS.goal]: JSON.stringify({ title: 'Bad', targetAmount: 0, targetDate: '2026-02-30' }),
    });

    const state = storage.loadState('2026-12-17', mem);
    assert.equal(state.transactions.length, 1);
    assert.equal(state.transactions[0].id, 'tx_valid');
    assert.equal(state.goal, null);
  });

  it('resetToSampleData restores sample data and handles SecurityError/QuotaExceededError safely', () => {
    const mem = makeMemoryStorage();
    storage.clearAllData(mem);
    const reset = storage.resetToSampleData('2026-12-17', mem);
    assert.ok(reset.transactions.length > 0);
    assert.ok(reset.goal !== null);

    const throwingAdapter = {
      getItem() {
        const err = new Error('Access denied');
        err.name = 'SecurityError';
        throw err;
      },
      setItem() {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      },
    };

    const safeState = storage.loadState('2026-12-17', throwingAdapter);
    assert.ok(Array.isArray(safeState.transactions));
    assert.doesNotThrow(() => storage.saveTransactions([], throwingAdapter));
    assert.doesNotThrow(() => storage.saveGoal(null, throwingAdapter));
    assert.doesNotThrow(() => storage.clearAllData(throwingAdapter));
  });
});
