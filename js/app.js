(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var lastCreatedAt = 0;
  var idSequence = 0;

  var state = {
    transactions: [],
    goal: null
  };

  function getMW() {
    return globalThis.MoneyWise || {};
  }

  function getTodayStr() {
    var mw = getMW();
    return mw.validators.formatLocalDate(new Date());
  }

  function generateTxId() {
    var now = Date.now();
    if (now <= lastCreatedAt) {
      now = lastCreatedAt + 1;
    }
    lastCreatedAt = now;
    idSequence += 1;
    var suffix = String(idSequence).padStart(4, '0');
    var rand = Math.random().toString(36).slice(2, 6);
    return { id: 'tx_' + now + '_' + suffix + '_' + rand, timestamp: now };
  }

  function dayLabel(count) {
    var abs = Math.abs(count);
    return abs + ' ' + (abs === 1 ? 'day' : 'days');
  }

  function createEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) {
      el.className = className;
    }
    if (text !== undefined && text !== null) {
      el.textContent = String(text);
    }
    return el;
  }

  function createSvgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      var keys = Object.keys(attrs);
      for (var i = 0; i < keys.length; i += 1) {
        el.setAttribute(keys[i], String(attrs[keys[i]]));
      }
    }
    return el;
  }

  document.addEventListener('DOMContentLoaded', function () {
    var mw = getMW();
    var validators = mw.validators;
    var analytics = mw.analytics;
    var storage = mw.storage;

    if (!validators || !analytics || !storage) {
      return;
    }

    var els = {
      btnLoadSample: document.getElementById('btn-load-sample'),
      btnClearAll: document.getElementById('btn-clear-all'),

      kpiBalance: document.getElementById('kpi-balance'),
      kpiReceived: document.getElementById('kpi-received'),
      kpiSpent: document.getElementById('kpi-spent'),
      kpiWeekReceived: document.getElementById('kpi-week-received'),
      kpiWeekSpent: document.getElementById('kpi-week-spent'),
      kpiWeekRange: document.getElementById('kpi-week-range'),

      smartAlerts: document.getElementById('smart-alerts'),
      noSpendStreak: document.getElementById('no-spend-streak'),
      bonusStrip: document.getElementById('bonus-strip'),

      txFormHeading: document.getElementById('tx-form-heading'),
      txForm: document.getElementById('transaction-form'),
      txEditingId: document.getElementById('tx-editing-id'),
      txTypeSpent: document.getElementById('tx-type-spent'),
      txTypeReceived: document.getElementById('tx-type-received'),
      txDate: document.getElementById('tx-date'),
      txAmount: document.getElementById('tx-amount'),
      txCategory: document.getElementById('tx-category'),
      txNote: document.getElementById('tx-note'),
      txSubmitBtn: document.getElementById('tx-submit-btn'),
      txCancelEditBtn: document.getElementById('tx-cancel-edit-btn'),
      txFormErrors: document.getElementById('tx-form-errors'),
      errTxDate: document.getElementById('err-tx-date'),
      errTxType: document.getElementById('err-tx-type'),
      errTxCategory: document.getElementById('err-tx-category'),
      errTxAmount: document.getElementById('err-tx-amount'),
      errTxNote: document.getElementById('err-tx-note'),

      goalActiveTitle: document.getElementById('goal-active-title'),
      goalProgressBar: document.getElementById('goal-progress-bar'),
      goalProgressFill: document.getElementById('goal-progress-fill'),
      goalProgressText: document.getElementById('goal-progress-text'),
      goalRemainingText: document.getElementById('goal-remaining-text'),
      goalForm: document.getElementById('goal-form'),
      goalTitle: document.getElementById('goal-title'),
      goalTargetAmount: document.getElementById('goal-target-amount'),
      goalTargetDate: document.getElementById('goal-target-date'),
      goalSaveBtn: document.getElementById('goal-save-btn'),
      goalClearBtn: document.getElementById('goal-clear-btn'),
      goalFormErrors: document.getElementById('goal-form-errors'),
      errGoalTitle: document.getElementById('err-goal-title'),
      errGoalAmount: document.getElementById('err-goal-amount'),
      errGoalDate: document.getElementById('err-goal-date'),

      chartTotalLabel: document.getElementById('chart-total-label'),
      categoryChart: document.getElementById('category-chart'),
      categoryLegend: document.getElementById('category-legend'),

      filterSearch: document.getElementById('filter-search'),
      filterCategory: document.getElementById('filter-category'),
      filterType: document.getElementById('filter-type'),
      filterDateFrom: document.getElementById('filter-date-from'),
      filterDateTo: document.getElementById('filter-date-to'),
      filterClearBtn: document.getElementById('filter-clear-btn'),
      filterCount: document.getElementById('filter-count'),
      transactionEmptyState: document.getElementById('transaction-empty-state'),
      transactionList: document.getElementById('transaction-list')
    };

    function getSelectedTxType() {
      if (els.txTypeReceived.checked) {
        return 'received';
      }
      if (els.txTypeSpent.checked) {
        return 'spent';
      }
      return '';
    }

    function populateTxCategoryOptions(type, extraCategory) {
      var list = type === 'received' ? validators.RECEIVED_CATEGORIES : validators.SPENT_CATEGORIES;
      var options = [];
      var seen = Object.create(null);

      for (var i = 0; i < list.length; i += 1) {
        var cat = list[i];
        if (!seen[cat]) {
          seen[cat] = true;
          options.push(cat);
        }
      }

      var trimmedExtra = typeof extraCategory === 'string' ? extraCategory.trim() : '';
      if (trimmedExtra && !seen[trimmedExtra]) {
        options.push(trimmedExtra);
      }

      var fragment = document.createDocumentFragment();
      for (var j = 0; j < options.length; j += 1) {
        var opt = document.createElement('option');
        opt.value = options[j];
        opt.textContent = options[j];
        fragment.appendChild(opt);
      }
      els.txCategory.replaceChildren(fragment);
    }

    function populateFilterCategoryOptions() {
      var previousValue = els.filterCategory.value || 'all';
      var seen = Object.create(null);
      var categories = [];

      for (var i = 0; i < validators.ALL_CATEGORIES.length; i += 1) {
        var c = validators.ALL_CATEGORIES[i];
        if (!seen[c]) {
          seen[c] = true;
          categories.push(c);
        }
      }

      for (var j = 0; j < state.transactions.length; j += 1) {
        var txCat = state.transactions[j].category;
        if (typeof txCat === 'string' && txCat.trim() && !seen[txCat.trim()]) {
          seen[txCat.trim()] = true;
          categories.push(txCat.trim());
        }
      }

      var fragment = document.createDocumentFragment();
      var allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = 'All Categories';
      fragment.appendChild(allOpt);

      for (var k = 0; k < categories.length; k += 1) {
        var opt = document.createElement('option');
        opt.value = categories[k];
        opt.textContent = categories[k];
        fragment.appendChild(opt);
      }

      els.filterCategory.replaceChildren(fragment);
      els.filterCategory.value = seen[previousValue] ? previousValue : 'all';
    }

    function setFieldError(errorEl, controlEl, message) {
      if (message) {
        errorEl.textContent = message;
        errorEl.hidden = false;
        if (controlEl) {
          controlEl.setAttribute('aria-invalid', 'true');
        }
      } else {
        errorEl.textContent = '';
        errorEl.hidden = true;
        if (controlEl) {
          controlEl.removeAttribute('aria-invalid');
        }
      }
    }

    function clearTxErrors() {
      els.txFormErrors.textContent = '';
      els.txFormErrors.hidden = true;
      setFieldError(els.errTxDate, els.txDate, '');
      setFieldError(els.errTxType, null, '');
      setFieldError(els.errTxCategory, els.txCategory, '');
      setFieldError(els.errTxAmount, els.txAmount, '');
      setFieldError(els.errTxNote, els.txNote, '');
    }

    function showTxErrors(errors) {
      setFieldError(els.errTxDate, els.txDate, errors.date || '');
      setFieldError(els.errTxType, null, errors.type || '');
      setFieldError(els.errTxCategory, els.txCategory, errors.category || '');
      setFieldError(els.errTxAmount, els.txAmount, errors.amount || '');
      setFieldError(els.errTxNote, els.txNote, errors.note || '');

      var messages = [];
      var keys = ['date', 'type', 'category', 'amount', 'note'];
      for (var i = 0; i < keys.length; i += 1) {
        if (errors[keys[i]]) {
          messages.push(errors[keys[i]]);
        }
      }
      if (messages.length > 0) {
        els.txFormErrors.textContent = messages.join(' ');
        els.txFormErrors.hidden = false;
      } else {
        els.txFormErrors.textContent = '';
        els.txFormErrors.hidden = true;
      }
    }

    function clearGoalErrors() {
      els.goalFormErrors.textContent = '';
      els.goalFormErrors.hidden = true;
      setFieldError(els.errGoalTitle, els.goalTitle, '');
      setFieldError(els.errGoalAmount, els.goalTargetAmount, '');
      setFieldError(els.errGoalDate, els.goalTargetDate, '');
    }

    function showGoalErrors(errors) {
      var titleErr = errors.title || '';
      var amountErr = errors.targetAmount || errors.amount || '';
      var dateErr = errors.targetDate || errors.date || '';

      setFieldError(els.errGoalTitle, els.goalTitle, titleErr);
      setFieldError(els.errGoalAmount, els.goalTargetAmount, amountErr);
      setFieldError(els.errGoalDate, els.goalTargetDate, dateErr);

      var messages = [];
      if (titleErr) {
        messages.push(titleErr);
      }
      if (amountErr) {
        messages.push(amountErr);
      }
      if (dateErr) {
        messages.push(dateErr);
      }

      if (messages.length > 0) {
        els.goalFormErrors.textContent = messages.join(' ');
        els.goalFormErrors.hidden = false;
      } else {
        els.goalFormErrors.textContent = '';
        els.goalFormErrors.hidden = true;
      }
    }

    function syncGoalInputsFromState() {
      if (state.goal) {
        els.goalTitle.value = state.goal.title || '';
        els.goalTargetAmount.value = String(state.goal.targetAmount);
        els.goalTargetDate.value = state.goal.targetDate;
      } else {
        els.goalTitle.value = '';
        els.goalTargetAmount.value = '';
        els.goalTargetDate.value = '';
      }
    }

    function enterEditMode(tx) {
      els.txEditingId.value = tx.id;
      if (tx.type === 'received') {
        els.txTypeReceived.checked = true;
        els.txTypeSpent.checked = false;
      } else {
        els.txTypeSpent.checked = true;
        els.txTypeReceived.checked = false;
      }

      populateTxCategoryOptions(tx.type, tx.category);
      els.txCategory.value = tx.category;
      els.txDate.value = tx.date;
      els.txAmount.value = String(tx.amount);
      els.txNote.value = tx.note || '';

      els.txSubmitBtn.textContent = 'Save Changes';
      els.txCancelEditBtn.hidden = false;
      els.txFormHeading.textContent = 'Edit Transaction';
      clearTxErrors();
      renderTransactionList();
    }

    function exitEditMode() {
      els.txEditingId.value = '';
      els.txTypeSpent.checked = true;
      els.txTypeReceived.checked = false;
      populateTxCategoryOptions('spent');
      els.txDate.value = getTodayStr();
      els.txAmount.value = '';
      els.txNote.value = '';
      els.txSubmitBtn.textContent = 'Add Transaction';
      els.txCancelEditBtn.hidden = true;
      els.txFormHeading.textContent = 'Log Transaction';
      clearTxErrors();
    }

    function renderKPIs(totals) {
      els.kpiBalance.textContent = validators.formatINR(totals.currentBalance);
      els.kpiBalance.classList.toggle('is-negative', totals.currentBalance < 0);
      els.kpiReceived.textContent = validators.formatINR(totals.totalReceived);
      els.kpiSpent.textContent = validators.formatINR(totals.totalSpent);
      els.kpiWeekReceived.textContent = validators.formatINR(totals.weeklyReceived);
      els.kpiWeekSpent.textContent = validators.formatINR(totals.weeklySpent);
      els.kpiWeekRange.textContent = totals.weekStartDate + ' to ' + totals.weekEndDate;
    }

    function renderSmartAlerts(alerts) {
      var fragment = document.createDocumentFragment();
      for (var i = 0; i < alerts.length; i += 1) {
        var alert = alerts[i];
        var item = createEl('div', 'alert-item');
        item.setAttribute('data-alert-id', alert.id);
        item.setAttribute('data-severity', alert.severity || 'info');

        var title = createEl('span', 'alert-title', alert.title);
        var msg = createEl('p', 'alert-message', alert.message);
        item.appendChild(title);
        item.appendChild(msg);
        fragment.appendChild(item);
      }
      els.smartAlerts.replaceChildren(fragment);
    }

    function renderBonusStrip(bonuses) {
      var streakDays = bonuses && Number.isFinite(bonuses.noSpendStreakDays) ? bonuses.noSpendStreakDays : 0;
      els.noSpendStreak.textContent = 'No-spend streak: ' + dayLabel(streakDays);

      var fragment = document.createDocumentFragment();
      var badges = (bonuses && Array.isArray(bonuses.badges)) ? bonuses.badges : [];
      for (var i = 0; i < badges.length; i += 1) {
        var badge = badges[i];
        var pill = createEl('div', 'badge-pill');
        pill.setAttribute('data-badge-id', badge.id);
        pill.setAttribute('data-unlocked', badge.unlocked ? 'true' : 'false');
        pill.title = badge.description || '';

        var label = createEl('span', 'badge-label', (badge.unlocked ? '✓ ' : '') + badge.label);
        var desc = createEl('span', 'badge-desc', badge.description);
        pill.appendChild(label);
        pill.appendChild(desc);
        fragment.appendChild(pill);
      }
      els.bonusStrip.replaceChildren(fragment);
    }

    function renderGoalProgress(goalProgress) {
      if (!goalProgress || !goalProgress.hasGoal) {
        els.goalActiveTitle.textContent = 'No goal set';
        els.goalProgressBar.setAttribute('aria-valuenow', '0');
        els.goalProgressFill.style.width = '0%';
        els.goalProgressText.textContent = '0%';
        els.goalRemainingText.textContent = 'Set a target amount and date to track your savings goal.';
        return;
      }

      var pct = Number.isFinite(goalProgress.progressPercent) ? goalProgress.progressPercent : 0;
      var clampedPct = Math.min(100, Math.max(0, pct));

      els.goalActiveTitle.textContent = goalProgress.title + ' (' + validators.formatINR(goalProgress.targetAmount) + ')';
      els.goalProgressBar.setAttribute('aria-valuenow', String(clampedPct));
      els.goalProgressFill.style.width = clampedPct + '%';
      els.goalProgressText.textContent = clampedPct + '%';

      if (goalProgress.isAchieved) {
        els.goalRemainingText.textContent =
          'Goal reached! Saved ' +
          validators.formatINR(goalProgress.savedAmount) +
          ' of ' +
          validators.formatINR(goalProgress.targetAmount) +
          ' (Target: ' +
          goalProgress.targetDate +
          ').';
      } else if (goalProgress.isOverdue) {
        els.goalRemainingText.textContent =
          validators.formatINR(goalProgress.remainingAmount) +
          ' remaining · Target date passed ' +
          dayLabel(goalProgress.daysRemaining) +
          ' ago (' +
          goalProgress.targetDate +
          ').';
      } else if (goalProgress.isTargetToday) {
        els.goalRemainingText.textContent =
          validators.formatINR(goalProgress.remainingAmount) +
          ' remaining · Target date is today (' +
          goalProgress.targetDate +
          ').';
      } else {
        els.goalRemainingText.textContent =
          validators.formatINR(goalProgress.remainingAmount) +
          ' remaining · ' +
          dayLabel(goalProgress.daysRemaining) +
          ' left (Target: ' +
          goalProgress.targetDate +
          ').';
      }
    }

    function renderCategoryChart(breakdown) {
      var totalSpent = breakdown && Number.isFinite(breakdown.totalSpent) ? breakdown.totalSpent : 0;
      var categories = (breakdown && Array.isArray(breakdown.categories)) ? breakdown.categories : [];

      var svg = createSvgEl('svg', {
        class: 'category-svg',
        viewBox: '0 0 240 240',
        width: '220',
        height: '220',
        role: 'img',
        'aria-label': 'Spending breakdown by category'
      });

      var radius = 78;
      var circumference = 2 * Math.PI * radius;

      var track = createSvgEl('circle', {
        cx: '120',
        cy: '120',
        r: String(radius),
        fill: 'none',
        stroke: '#e2e8f0',
        'stroke-width': '30'
      });
      svg.appendChild(track);

      if (totalSpent > 0 && categories.length > 0) {
        els.chartTotalLabel.textContent = 'Total: ' + validators.formatINR(totalSpent);
        var offset = 0;

        for (var i = 0; i < categories.length; i += 1) {
          var cat = categories[i];
          if (!Number.isFinite(cat.amount) || cat.amount <= 0) {
            continue;
          }
          var fraction = cat.amount / totalSpent;
          if (!Number.isFinite(fraction) || fraction <= 0) {
            continue;
          }
          var dashLen = fraction * circumference;
          if (!Number.isFinite(dashLen)) {
            continue;
          }

          var segment = createSvgEl('circle', {
            cx: '120',
            cy: '120',
            r: String(radius),
            fill: 'none',
            stroke: cat.color || '#0f766e',
            'stroke-width': '30',
            'stroke-dasharray': dashLen.toFixed(2) + ' ' + circumference.toFixed(2),
            'stroke-dashoffset': (-offset).toFixed(2),
            transform: 'rotate(-90 120 120)',
            'data-category': cat.category
          });
          var titleEl = createSvgEl('title');
          titleEl.textContent = cat.category + ': ' + validators.formatINR(cat.amount) + ' (' + cat.percent + '%)';
          segment.appendChild(titleEl);
          svg.appendChild(segment);

          offset += dashLen;
        }
      } else {
        els.chartTotalLabel.textContent = 'All saved expenses';
      }

      var centerLabel = createSvgEl('text', {
        x: '120',
        y: '112',
        'text-anchor': 'middle',
        class: 'chart-center-label'
      });
      centerLabel.textContent = totalSpent > 0 ? 'Total Spent' : 'No Spending';
      svg.appendChild(centerLabel);

      var centerValue = createSvgEl('text', {
        x: '120',
        y: '138',
        'text-anchor': 'middle',
        class: 'chart-center-value'
      });
      centerValue.textContent = validators.formatINR(totalSpent);
      svg.appendChild(centerValue);

      els.categoryChart.replaceChildren(svg);

      var legendFragment = document.createDocumentFragment();
      if (totalSpent <= 0 || categories.length === 0) {
        var emptyLegend = createEl('li', 'legend-empty', 'No expenses recorded yet.');
        legendFragment.appendChild(emptyLegend);
      } else {
        for (var j = 0; j < categories.length; j += 1) {
          var itemData = categories[j];
          var li = createEl('li', 'legend-item');
          li.setAttribute('data-category', itemData.category);

          var left = createEl('div', 'legend-left');
          var swatch = createEl('span', 'legend-swatch');
          swatch.style.backgroundColor = itemData.color || '#0f766e';
          var label = createEl('span', 'legend-label', itemData.category);
          left.appendChild(swatch);
          left.appendChild(label);

          var metrics = createEl('div', 'legend-metrics');
          var amt = createEl('span', 'legend-amount', validators.formatINR(itemData.amount));
          var pct = createEl('span', 'legend-percent', itemData.percent + '%');
          metrics.appendChild(amt);
          metrics.appendChild(pct);

          li.appendChild(left);
          li.appendChild(metrics);
          legendFragment.appendChild(li);
        }
      }
      els.categoryLegend.replaceChildren(legendFragment);
    }

    function getCurrentFilters() {
      var fromInvalid = Boolean(els.filterDateFrom.validity && els.filterDateFrom.validity.badInput);
      var toInvalid = Boolean(els.filterDateTo.validity && els.filterDateTo.validity.badInput);
      return {
        category: els.filterCategory.value || 'all',
        type: els.filterType.value || 'all',
        fromDate: fromInvalid ? '' : (els.filterDateFrom.value || ''),
        toDate: toInvalid ? '' : (els.filterDateTo.value || ''),
        search: els.filterSearch.value || ''
      };
    }

    function renderTransactionList() {
      var filters = getCurrentFilters();
      var result = analytics.filterTransactions(state.transactions, filters);
      var items = result.items || [];
      var totalCount = state.transactions.length;
      var shownCount = items.length;
      var editingId = els.txEditingId.value;

      els.filterCount.textContent =
        'Showing ' + shownCount + ' of ' + totalCount + ' ' + (totalCount === 1 ? 'transaction' : 'transactions');

      if (shownCount === 0) {
        if (result.dateRangeInverted) {
          els.transactionEmptyState.textContent =
            'Start date is after end date — adjust your date range or clear filters.';
        } else if (totalCount > 0) {
          els.transactionEmptyState.textContent = 'No transactions match your current filters.';
        } else {
          els.transactionEmptyState.textContent =
            'No transactions yet. Add your first pocket money or expense entry above!';
        }
        els.transactionEmptyState.hidden = false;
        els.transactionList.replaceChildren();
        return;
      }

      els.transactionEmptyState.hidden = true;
      els.transactionEmptyState.textContent = '';

      var fragment = document.createDocumentFragment();
      for (var i = 0; i < items.length; i += 1) {
        var tx = items[i];
        var isReceived = tx.type === 'received';
        var li = createEl('li', 'tx-item' + (editingId === tx.id ? ' is-editing' : ''));
        li.setAttribute('data-tx-id', tx.id);
        li.setAttribute('data-tx-type', tx.type);

        var main = createEl('div', 'tx-main');
        var meta = createEl('div', 'tx-meta');
        var badge = createEl(
          'span',
          'tx-type-badge ' + (isReceived ? 'is-received' : 'is-spent'),
          isReceived ? 'Received' : 'Spent'
        );
        var category = createEl('span', 'tx-category', tx.category);
        var date = createEl('span', 'tx-date', tx.date);
        meta.appendChild(badge);
        meta.appendChild(category);
        meta.appendChild(date);
        main.appendChild(meta);

        if (tx.note) {
          var note = createEl('p', 'tx-note', tx.note);
          main.appendChild(note);
        }

        var side = createEl('div', 'tx-side');
        var amountText = (isReceived ? '+' : '-') + validators.formatINR(tx.amount);
        var amount = createEl('span', 'tx-amount ' + (isReceived ? 'is-received' : 'is-spent'), amountText);

        var actions = createEl('div', 'tx-actions');
        var editBtn = createEl('button', 'tx-action-btn', 'Edit');
        editBtn.type = 'button';
        editBtn.setAttribute('data-action', 'edit');
        editBtn.setAttribute('aria-label', 'Edit transaction ' + tx.category + ' ' + tx.date);

        var deleteBtn = createEl('button', 'tx-action-btn', 'Delete');
        deleteBtn.type = 'button';
        deleteBtn.setAttribute('data-action', 'delete');
        deleteBtn.setAttribute('aria-label', 'Delete transaction ' + tx.category + ' ' + tx.date);

        actions.appendChild(editBtn);
        actions.appendChild(deleteBtn);

        side.appendChild(amount);
        side.appendChild(actions);

        li.appendChild(main);
        li.appendChild(side);
        fragment.appendChild(li);
      }

      els.transactionList.replaceChildren(fragment);
    }

    function renderAll() {
      var todayStr = getTodayStr();
      var totals = analytics.computeSummaryTotals(state.transactions, todayStr);
      var breakdown = analytics.computeCategoryBreakdown(state.transactions);
      var goalProgress = analytics.computeGoalProgress(totals.currentBalance, state.goal, todayStr);
      var alerts = analytics.computeSmartAlerts({
        totals: totals,
        categoryBreakdown: breakdown,
        goalProgress: goalProgress
      });
      var bonuses = analytics.computeStudentBonuses(state.transactions, goalProgress, todayStr);

      renderKPIs(totals);
      renderSmartAlerts(alerts);
      renderBonusStrip(bonuses);
      renderGoalProgress(goalProgress);
      renderCategoryChart(breakdown);
      populateFilterCategoryOptions();
      renderTransactionList();
    }

    function handleTxTypeChange() {
      var type = getSelectedTxType() || 'spent';
      var currentCategory = els.txCategory.value;
      var list = type === 'received' ? validators.RECEIVED_CATEGORIES : validators.SPENT_CATEGORIES;
      var inList = list.indexOf(currentCategory) !== -1;
      populateTxCategoryOptions(type);
      if (inList) {
        els.txCategory.value = currentCategory;
      }
    }

    els.txTypeSpent.addEventListener('change', handleTxTypeChange);
    els.txTypeReceived.addEventListener('change', handleTxTypeChange);

    els.txForm.addEventListener('submit', function (event) {
      event.preventDefault();

      var dateBadInput = Boolean(els.txDate.validity && els.txDate.validity.badInput);
      var amountBadInput = Boolean(els.txAmount.validity && els.txAmount.validity.badInput);
      var selectedType = getSelectedTxType();

      var validation = validators.validateTransactionInput({
        date: dateBadInput ? '2026-01-01' : els.txDate.value,
        type: selectedType,
        category: els.txCategory.value,
        amount: amountBadInput ? '1' : els.txAmount.value,
        note: els.txNote.value
      });

      var errors = Object.assign({}, validation.errors || {});
      if (dateBadInput) {
        errors.date = 'Invalid date. Please enter a valid calendar date (YYYY-MM-DD).';
      }
      if (amountBadInput) {
        errors.amount = 'Invalid amount. Please enter a valid positive number.';
      }

      if (dateBadInput || amountBadInput || !validation.valid || Object.keys(errors).length > 0) {
        showTxErrors(errors);
        return;
      }

      clearTxErrors();
      var editingId = els.txEditingId.value;
      var clean = validation.value;

      if (editingId) {
        var idx = -1;
        for (var i = 0; i < state.transactions.length; i += 1) {
          if (state.transactions[i].id === editingId) {
            idx = i;
            break;
          }
        }

        if (idx !== -1) {
          var existing = state.transactions[idx];
          var updatedTx = {
            id: existing.id,
            date: clean.date,
            type: clean.type,
            category: clean.category,
            amount: clean.amount,
            note: clean.note,
            createdAt: existing.createdAt,
            updatedAt: Date.now()
          };
          var nextList = state.transactions.slice();
          nextList[idx] = updatedTx;
          state.transactions = nextList;
          storage.saveTransactions(state.transactions);
          exitEditMode();
          renderAll();
          return;
        }
        exitEditMode();
      }

      var generated = generateTxId();
      var newTx = {
        id: generated.id,
        date: clean.date,
        type: clean.type,
        category: clean.category,
        amount: clean.amount,
        note: clean.note,
        createdAt: generated.timestamp,
        updatedAt: generated.timestamp
      };

      state.transactions = state.transactions.concat([newTx]);
      storage.saveTransactions(state.transactions);
      exitEditMode();
      renderAll();
    });

    els.txCancelEditBtn.addEventListener('click', function () {
      exitEditMode();
      renderTransactionList();
    });

    els.goalForm.addEventListener('submit', function (event) {
      event.preventDefault();

      var amountBadInput = Boolean(els.goalTargetAmount.validity && els.goalTargetAmount.validity.badInput);
      var dateBadInput = Boolean(els.goalTargetDate.validity && els.goalTargetDate.validity.badInput);

      var validation = validators.validateGoalInput({
        title: els.goalTitle.value,
        targetAmount: amountBadInput ? '1' : els.goalTargetAmount.value,
        targetDate: dateBadInput ? '2026-01-01' : els.goalTargetDate.value
      });

      var errors = Object.assign({}, validation.errors || {});
      if (amountBadInput) {
        errors.targetAmount = 'Invalid target amount. Please enter a valid positive number.';
      }
      if (dateBadInput) {
        errors.targetDate = 'Invalid target date. Please enter a valid calendar date (YYYY-MM-DD).';
      }

      if (amountBadInput || dateBadInput || !validation.valid || Object.keys(errors).length > 0) {
        showGoalErrors(errors);
        return;
      }

      clearGoalErrors();
      var cleanGoal = validation.value;
      state.goal = {
        title: cleanGoal.title,
        targetAmount: cleanGoal.targetAmount,
        targetDate: cleanGoal.targetDate,
        updatedAt: Date.now()
      };
      storage.saveGoal(state.goal);
      syncGoalInputsFromState();
      renderAll();
    });

    els.goalClearBtn.addEventListener('click', function () {
      state.goal = null;
      storage.saveGoal(null);
      clearGoalErrors();
      syncGoalInputsFromState();
      renderAll();
    });

    els.transactionList.addEventListener('click', function (event) {
      var target = event.target;
      if (!target || typeof target.closest !== 'function') {
        return;
      }
      var actionBtn = target.closest('[data-action]');
      if (!actionBtn) {
        return;
      }
      var row = actionBtn.closest('[data-tx-id]');
      if (!row) {
        return;
      }
      var txId = row.getAttribute('data-tx-id');
      var action = actionBtn.getAttribute('data-action');

      if (action === 'edit') {
        for (var i = 0; i < state.transactions.length; i += 1) {
          if (state.transactions[i].id === txId) {
            enterEditMode(state.transactions[i]);
            break;
          }
        }
      } else if (action === 'delete') {
        state.transactions = state.transactions.filter(function (tx) {
          return tx.id !== txId;
        });
        storage.saveTransactions(state.transactions);
        if (els.txEditingId.value === txId) {
          exitEditMode();
        }
        renderAll();
      }
    });

    function handleFilterChange() {
      renderTransactionList();
    }

    els.filterSearch.addEventListener('input', handleFilterChange);
    els.filterCategory.addEventListener('change', handleFilterChange);
    els.filterType.addEventListener('change', handleFilterChange);
    els.filterDateFrom.addEventListener('change', handleFilterChange);
    els.filterDateFrom.addEventListener('input', handleFilterChange);
    els.filterDateTo.addEventListener('change', handleFilterChange);
    els.filterDateTo.addEventListener('input', handleFilterChange);

    els.filterClearBtn.addEventListener('click', function () {
      els.filterSearch.value = '';
      els.filterCategory.value = 'all';
      els.filterType.value = 'all';
      els.filterDateFrom.value = '';
      els.filterDateTo.value = '';
      renderTransactionList();
    });

    els.btnLoadSample.addEventListener('click', function () {
      var loaded = storage.resetToSampleData(getTodayStr());
      state.transactions = loaded.transactions || [];
      state.goal = loaded.goal || null;
      clearGoalErrors();
      syncGoalInputsFromState();
      exitEditMode();
      renderAll();
    });

    els.btnClearAll.addEventListener('click', function () {
      var cleared = storage.clearAllData();
      state.transactions = cleared.transactions || [];
      state.goal = cleared.goal || null;
      clearGoalErrors();
      syncGoalInputsFromState();
      exitEditMode();
      renderAll();
    });

    // Initial boot
    var initial = storage.loadState(getTodayStr());
    state.transactions = Array.isArray(initial.transactions) ? initial.transactions : [];
    state.goal = initial.goal || null;

    for (var m = 0; m < state.transactions.length; m += 1) {
      if (typeof state.transactions[m].createdAt === 'number' && state.transactions[m].createdAt > lastCreatedAt) {
        lastCreatedAt = state.transactions[m].createdAt;
      }
    }

    exitEditMode();
    syncGoalInputsFromState();
    renderAll();
  });
})();
