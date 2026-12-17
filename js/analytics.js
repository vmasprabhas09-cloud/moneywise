(function (root, factory) {
  if (typeof module === 'object' && module !== null && typeof module.exports === 'object') {
    module.exports = factory(require('./validators'));
  } else {
    root.MoneyWise = root.MoneyWise || {};
    root.MoneyWise.analytics = factory(root.MoneyWise.validators);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (validators) {
  'use strict';

  var CATEGORY_COLORS = Object.freeze([
    '#0f766e',
    '#d97706',
    '#2563eb',
    '#dc2626',
    '#7c3aed',
    '#059669',
    '#db2777',
    '#4f46e5'
  ]);

  function resolveToday(todayStr) {
    return typeof todayStr === 'string' && validators.isValidLocalDate(todayStr)
      ? todayStr
      : validators.formatLocalDate();
  }

  function dayLabel(n) {
    return String(n) + ' ' + (n === 1 ? 'day' : 'days');
  }

  function sortTransactionsNewestFirst(transactions) {
    if (!Array.isArray(transactions)) {
      return [];
    }
    return transactions.slice().sort(function (a, b) {
      var dateA = a && typeof a.date === 'string' ? a.date : '';
      var dateB = b && typeof b.date === 'string' ? b.date : '';
      if (dateA !== dateB) {
        return dateB < dateA ? -1 : 1;
      }

      var createdA = a && Number.isFinite(a.createdAt) ? a.createdAt : 0;
      var createdB = b && Number.isFinite(b.createdAt) ? b.createdAt : 0;
      if (createdA !== createdB) {
        return createdB - createdA;
      }

      var idA = a && a.id != null ? String(a.id) : '';
      var idB = b && b.id != null ? String(b.id) : '';
      if (idA !== idB) {
        return idB < idA ? -1 : 1;
      }
      return 0;
    });
  }

  function filterTransactions(transactions, filters) {
    var list = Array.isArray(transactions) ? transactions : [];
    var f = filters && typeof filters === 'object' ? filters : {};

    var type =
      typeof f.type === 'string' && f.type.trim() !== '' ? f.type.trim() : 'all';
    var category =
      typeof f.category === 'string' && f.category.trim() !== ''
        ? f.category.trim()
        : 'all';

    var rawFrom = typeof f.fromDate === 'string' ? f.fromDate.trim() : '';
    var rawTo = typeof f.toDate === 'string' ? f.toDate.trim() : '';
    var fromDate = validators.isValidLocalDate(rawFrom) ? rawFrom : '';
    var toDate = validators.isValidLocalDate(rawTo) ? rawTo : '';

    if (fromDate && toDate && fromDate > toDate) {
      return { items: [], dateRangeInverted: true };
    }

    var search = typeof f.search === 'string' ? f.search.trim().toLowerCase() : '';

    var filtered = list.filter(function (tx) {
      if (!tx || typeof tx !== 'object') {
        return false;
      }
      if (type !== 'all' && tx.type !== type) {
        return false;
      }
      if (category !== 'all' && tx.category !== category) {
        return false;
      }
      if (fromDate && (typeof tx.date !== 'string' || tx.date < fromDate)) {
        return false;
      }
      if (toDate && (typeof tx.date !== 'string' || tx.date > toDate)) {
        return false;
      }
      if (search !== '') {
        var noteStr = String(tx.note || '').toLowerCase();
        var catStr = String(tx.category || '').toLowerCase();
        var typeStr = String(tx.type || '').toLowerCase();
        var dateStr = String(tx.date || '').toLowerCase();
        var rawAmtStr = String(tx.amount).toLowerCase();
        var formattedAmtStr = validators.formatINR(tx.amount).toLowerCase();

        var matches =
          noteStr.indexOf(search) !== -1 ||
          catStr.indexOf(search) !== -1 ||
          typeStr.indexOf(search) !== -1 ||
          dateStr.indexOf(search) !== -1 ||
          rawAmtStr.indexOf(search) !== -1 ||
          formattedAmtStr.indexOf(search) !== -1;

        if (!matches) {
          return false;
        }
      }
      return true;
    });

    return {
      items: sortTransactionsNewestFirst(filtered),
      dateRangeInverted: false
    };
  }

  function computeSummaryTotals(transactions, todayStr) {
    var list = Array.isArray(transactions) ? transactions : [];
    var weekEndDate = resolveToday(todayStr);
    var weekStartDate = validators.addDaysLocal(weekEndDate, -6);

    var rawTotalReceived = 0;
    var rawTotalSpent = 0;
    var rawWeeklyReceived = 0;
    var rawWeeklySpent = 0;

    for (var i = 0; i < list.length; i += 1) {
      var tx = list[i];
      if (!tx || typeof tx !== 'object') {
        continue;
      }
      var amt = Number(tx.amount);
      if (!Number.isFinite(amt) || amt <= 0) {
        continue;
      }
      var inWeek =
        typeof tx.date === 'string' &&
        tx.date >= weekStartDate &&
        tx.date <= weekEndDate;

      if (tx.type === 'received') {
        rawTotalReceived += amt;
        if (inWeek) {
          rawWeeklyReceived += amt;
        }
      } else if (tx.type === 'spent') {
        rawTotalSpent += amt;
        if (inWeek) {
          rawWeeklySpent += amt;
        }
      }
    }

    var totalReceived = validators.roundCurrency(rawTotalReceived);
    var totalSpent = validators.roundCurrency(rawTotalSpent);
    var currentBalance = validators.roundCurrency(totalReceived - totalSpent);
    var weeklyReceived = validators.roundCurrency(rawWeeklyReceived);
    var weeklySpent = validators.roundCurrency(rawWeeklySpent);
    var weeklyNet = validators.roundCurrency(weeklyReceived - weeklySpent);

    return {
      totalReceived: totalReceived,
      totalSpent: totalSpent,
      currentBalance: currentBalance,
      weeklyReceived: weeklyReceived,
      weeklySpent: weeklySpent,
      weeklyNet: weeklyNet,
      weekStartDate: weekStartDate,
      weekEndDate: weekEndDate
    };
  }

  function computeCategoryBreakdown(transactions) {
    var list = Array.isArray(transactions) ? transactions : [];
    var buckets = Object.create(null);
    var rawTotalSpent = 0;

    for (var i = 0; i < list.length; i += 1) {
      var tx = list[i];
      if (!tx || typeof tx !== 'object' || tx.type !== 'spent') {
        continue;
      }
      var amt = Number(tx.amount);
      if (!Number.isFinite(amt) || amt <= 0) {
        continue;
      }
      var cat =
        typeof tx.category === 'string' && tx.category.trim() !== ''
          ? tx.category.trim()
          : 'Other Expense';

      if (!buckets[cat]) {
        buckets[cat] = { category: cat, rawAmount: 0, count: 0 };
      }
      buckets[cat].rawAmount += amt;
      buckets[cat].count += 1;
      rawTotalSpent += amt;
    }

    var totalSpent = validators.roundCurrency(rawTotalSpent);
    var entries = Object.keys(buckets).map(function (key) {
      var b = buckets[key];
      return {
        category: b.category,
        amount: validators.roundCurrency(b.rawAmount),
        count: b.count
      };
    });

    entries.sort(function (a, b) {
      if (b.amount !== a.amount) {
        return b.amount - a.amount;
      }
      if (a.category < b.category) {
        return -1;
      }
      if (a.category > b.category) {
        return 1;
      }
      return 0;
    });

    var categories = entries.map(function (item, idx) {
      var percent =
        totalSpent > 0
          ? validators.roundCurrency((item.amount / totalSpent) * 100)
          : 0;
      return {
        category: item.category,
        amount: item.amount,
        percent: percent,
        count: item.count,
        color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length]
      };
    });

    return {
      totalSpent: totalSpent,
      categories: categories
    };
  }

  function computeGoalProgress(currentBalance, goal, todayStr) {
    var resolvedToday = resolveToday(todayStr);
    var numBalance = Number(currentBalance);
    var balance = validators.roundCurrency(
      Number.isFinite(numBalance) ? numBalance : 0
    );

    if (
      !goal ||
      typeof goal !== 'object' ||
      !validators.isValidLocalDate(goal.targetDate) ||
      !Number.isFinite(Number(goal.targetAmount)) ||
      Number(goal.targetAmount) <= 0
    ) {
      return {
        hasGoal: false,
        title: '',
        targetAmount: 0,
        targetDate: '',
        currentBalance: balance,
        savedAmount: Math.max(0, balance),
        remainingAmount: 0,
        progressPercent: 0,
        daysRemaining: 0,
        isAchieved: false,
        isTargetToday: false,
        isOverdue: false
      };
    }

    var targetAmount = validators.roundCurrency(Number(goal.targetAmount));
    var savedAmount = Math.max(0, balance);
    var remainingAmount = Math.max(
      0,
      validators.roundCurrency(targetAmount - balance)
    );
    var progressPercent =
      targetAmount > 0
        ? Math.min(
            100,
            Math.max(0, validators.roundCurrency((balance / targetAmount) * 100))
          )
        : 0;
    var daysRemaining = validators.diffDaysLocal(resolvedToday, goal.targetDate);
    var isAchieved = balance >= targetAmount;
    var isTargetToday = daysRemaining === 0;
    var isOverdue = daysRemaining < 0;

    return {
      hasGoal: true,
      title:
        typeof goal.title === 'string' && goal.title.trim() !== ''
          ? goal.title.trim()
          : 'Savings Goal',
      targetAmount: targetAmount,
      targetDate: goal.targetDate,
      currentBalance: balance,
      savedAmount: savedAmount,
      remainingAmount: remainingAmount,
      progressPercent: progressPercent,
      daysRemaining: daysRemaining,
      isAchieved: isAchieved,
      isTargetToday: isTargetToday,
      isOverdue: isOverdue
    };
  }

  function computeSmartAlerts(params) {
    var input = params && typeof params === 'object' ? params : {};
    var totals = input.totals || {
      totalReceived: 0,
      totalSpent: 0,
      currentBalance: 0,
      weeklyReceived: 0,
      weeklySpent: 0
    };
    var categoryBreakdown = input.categoryBreakdown || {
      totalSpent: 0,
      categories: []
    };
    var goalProgress = input.goalProgress || { hasGoal: false };

    // Alert 1: goal-pace (date-based)
    var goalAlert;
    if (!goalProgress.hasGoal) {
      goalAlert = {
        id: 'goal-pace',
        kind: 'goal',
        severity: 'info',
        title: 'Savings Goal Pace',
        message:
          'Set a dated savings goal to see how much you need to save each day.'
      };
    } else if (goalProgress.isAchieved) {
      goalAlert = {
        id: 'goal-pace',
        kind: 'goal',
        severity: 'success',
        title: 'Goal Reached',
        message:
          'Goal reached! You have saved enough for your ' +
          validators.formatINR(goalProgress.targetAmount) +
          ' goal.'
      };
    } else if (goalProgress.isOverdue) {
      goalAlert = {
        id: 'goal-pace',
        kind: 'goal',
        severity: 'warning',
        title: 'Goal Target Passed',
        message:
          'Target date passed ' +
          dayLabel(Math.abs(goalProgress.daysRemaining)) +
          ' ago. You still need ' +
          validators.formatINR(goalProgress.remainingAmount) +
          ' — adjust your target date or add savings.'
      };
    } else if (goalProgress.isTargetToday) {
      goalAlert = {
        id: 'goal-pace',
        kind: 'goal',
        severity: 'warning',
        title: 'Goal Due Today',
        message:
          'Your target date is today! You need ' +
          validators.formatINR(goalProgress.remainingAmount) +
          ' more to reach your goal.'
      };
    } else {
      var dailyNeeded = Math.ceil(
        goalProgress.remainingAmount / goalProgress.daysRemaining
      );
      goalAlert = {
        id: 'goal-pace',
        kind: 'goal',
        severity: 'info',
        title: 'Daily Savings Pace',
        message:
          'Save ' +
          validators.formatINR(dailyNeeded) +
          ' a day to reach your goal in ' +
          dayLabel(goalProgress.daysRemaining) +
          '.'
      };
    }

    // Alert 2: category-share
    var categoryAlert;
    if (
      !categoryBreakdown ||
      categoryBreakdown.totalSpent === 0 ||
      !Array.isArray(categoryBreakdown.categories) ||
      categoryBreakdown.categories.length === 0
    ) {
      categoryAlert = {
        id: 'category-share',
        kind: 'category',
        severity: 'info',
        title: 'Top Spending Category',
        message:
          'No expenses logged yet — log spending to see which category takes the largest share.'
      };
    } else {
      var top = categoryBreakdown.categories[0];
      var sharePercent = Math.round(top.percent);
      categoryAlert = {
        id: 'category-share',
        kind: 'category',
        severity: sharePercent >= 45 ? 'warning' : 'info',
        title: 'Top Spending Category',
        message:
          top.category +
          ' is ' +
          sharePercent +
          '% of your spending (' +
          validators.formatINR(top.amount) +
          ' of ' +
          validators.formatINR(categoryBreakdown.totalSpent) +
          ').'
      };
    }

    // Alert 3: weekly-pace
    var weeklyAlert;
    if (totals.currentBalance < 0) {
      weeklyAlert = {
        id: 'weekly-pace',
        kind: 'weekly',
        severity: 'danger',
        title: 'Balance Health',
        message:
          'Your balance is negative (' +
          validators.formatINR(totals.currentBalance) +
          '). Review expenses or log pocket money received.'
      };
    } else if (totals.weeklySpent > totals.weeklyReceived && totals.weeklySpent > 0) {
      weeklyAlert = {
        id: 'weekly-pace',
        kind: 'weekly',
        severity: 'warning',
        title: 'Weekly Spending Pace',
        message:
          'This week you spent ' +
          validators.formatINR(totals.weeklySpent) +
          ' vs ' +
          validators.formatINR(totals.weeklyReceived) +
          ' received.'
      };
    } else {
      weeklyAlert = {
        id: 'weekly-pace',
        kind: 'weekly',
        severity: 'info',
        title: 'Weekly Activity',
        message:
          'This week (last 7 days): ' +
          validators.formatINR(totals.weeklyReceived) +
          ' received and ' +
          validators.formatINR(totals.weeklySpent) +
          ' spent.'
      };
    }

    return [goalAlert, categoryAlert, weeklyAlert];
  }

  function computeStudentBonuses(transactions, goalProgress, todayStr) {
    var list = Array.isArray(transactions) ? transactions : [];
    var resolvedToday = resolveToday(todayStr);

    var noSpendStreakDays = 0;
    if (list.length > 0) {
      var earliestTxDate = null;
      var spentDates = Object.create(null);

      for (var i = 0; i < list.length; i += 1) {
        var tx = list[i];
        if (!tx || typeof tx !== 'object' || !validators.isValidLocalDate(tx.date)) {
          continue;
        }
        if (earliestTxDate === null || tx.date < earliestTxDate) {
          earliestTxDate = tx.date;
        }
        if (tx.type === 'spent') {
          spentDates[tx.date] = true;
        }
      }

      if (earliestTxDate !== null && earliestTxDate <= resolvedToday) {
        for (var step = 0; step < 365; step += 1) {
          var checkDate = validators.addDaysLocal(resolvedToday, -step);
          if (checkDate < earliestTxDate) {
            break;
          }
          if (spentDates[checkDate]) {
            break;
          }
          noSpendStreakDays += 1;
        }
      }
    }

    var hasGoal = Boolean(goalProgress && goalProgress.hasGoal);
    var progressPercent = hasGoal ? goalProgress.progressPercent : 0;
    var isAchieved = Boolean(hasGoal && goalProgress.isAchieved);

    var badges = [
      {
        id: 'first-entry',
        label: 'First Step',
        unlocked: list.length >= 1,
        description: 'Log your first pocket money or expense entry.'
      },
      {
        id: 'goal-setter',
        label: 'Goal Setter',
        unlocked: hasGoal,
        description: 'Set a dated savings goal.'
      },
      {
        id: 'halfway-there',
        label: 'Halfway There',
        unlocked: hasGoal && progressPercent >= 50,
        description: 'Reach at least 50% of your savings goal.'
      },
      {
        id: 'goal-crusher',
        label: 'Goal Crusher',
        unlocked: isAchieved,
        description: 'Reach 100% of your savings goal.'
      }
    ];

    return {
      noSpendStreakDays: noSpendStreakDays,
      badges: badges
    };
  }

  return {
    CATEGORY_COLORS: CATEGORY_COLORS,
    sortTransactionsNewestFirst: sortTransactionsNewestFirst,
    filterTransactions: filterTransactions,
    computeSummaryTotals: computeSummaryTotals,
    computeCategoryBreakdown: computeCategoryBreakdown,
    computeGoalProgress: computeGoalProgress,
    computeSmartAlerts: computeSmartAlerts,
    computeStudentBonuses: computeStudentBonuses
  };
});
