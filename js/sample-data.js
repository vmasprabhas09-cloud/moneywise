(function (root, factory) {
  if (typeof module === 'object' && module !== null && typeof module.exports === 'object') {
    module.exports = factory(require('./validators'));
  } else {
    root.MoneyWise = root.MoneyWise || {};
    root.MoneyWise.sampleData = factory(root.MoneyWise.validators);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (validators) {
  'use strict';

  function createSampleData(todayStr) {
    var resolvedToday =
      typeof todayStr === 'string' && validators.isValidLocalDate(todayStr)
        ? todayStr
        : validators.formatLocalDate();

    var parsedToday = validators.parseLocalDate(resolvedToday);
    var baseMs = Date.UTC(
      parsedToday.year,
      parsedToday.month - 1,
      parsedToday.day,
      12,
      0,
      0
    );

    var templates = [
      {
        offsetDays: -15,
        type: 'received',
        category: 'Pocket Money',
        amount: 2000,
        note: 'Monthly pocket money from home'
      },
      {
        offsetDays: -12,
        type: 'spent',
        category: 'Books & Stationery',
        amount: 420,
        note: 'Lab notebook and graph sheets'
      },
      {
        offsetDays: -9,
        type: 'received',
        category: 'Allowance / Chores',
        amount: 600,
        note: 'Weekend study notes and errands allowance'
      },
      {
        offsetDays: -5,
        type: 'spent',
        category: 'Food & Snacks',
        amount: 340,
        note: 'Canteen lunch and samosas'
      },
      {
        offsetDays: -3,
        type: 'received',
        category: 'Pocket Money',
        amount: 500,
        note: 'Mid-month pocket money top-up'
      },
      {
        offsetDays: -3,
        type: 'spent',
        category: 'Travel',
        amount: 180,
        note: 'Metro and bus pass recharge'
      },
      {
        offsetDays: -1,
        type: 'received',
        category: 'Gift / Cashback',
        amount: 300,
        note: 'Cashback reward on stationery purchase'
      },
      {
        offsetDays: -1,
        type: 'spent',
        category: 'Entertainment',
        amount: 280,
        note: 'Weekend matinee movie ticket'
      },
      {
        offsetDays: 0,
        type: 'spent',
        category: 'Food & Snacks',
        amount: 320,
        note: 'Evening snacks and cold coffee'
      }
    ];

    var transactions = templates.map(function (item, index) {
      var dateStr = validators.addDaysLocal(resolvedToday, item.offsetDays);
      var timestamp = baseMs + item.offsetDays * 86400000 + index * 60000;
      return {
        id: 'tx_sample_' + String(index + 1).padStart(2, '0'),
        date: dateStr,
        type: item.type,
        category: item.category,
        amount: validators.roundCurrency(item.amount),
        note: item.note,
        createdAt: timestamp,
        updatedAt: timestamp
      };
    });

    var goal = {
      title: 'Headphones & Study Kit',
      targetAmount: 3000,
      targetDate: validators.addDaysLocal(resolvedToday, 20),
      updatedAt: baseMs
    };

    return {
      transactions: transactions,
      goal: goal
    };
  }

  return {
    createSampleData: createSampleData
  };
});
