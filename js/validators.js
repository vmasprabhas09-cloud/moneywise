(function (root, factory) {
  if (typeof module === 'object' && module !== null && typeof module.exports === 'object') {
    module.exports = factory();
  } else {
    root.MoneyWise = root.MoneyWise || {};
    root.MoneyWise.validators = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var RECEIVED_CATEGORIES = Object.freeze([
    'Pocket Money',
    'Gift / Cashback',
    'Allowance / Chores',
    'Other Income'
  ]);

  var SPENT_CATEGORIES = Object.freeze([
    'Food & Snacks',
    'Travel',
    'Books & Stationery',
    'Entertainment',
    'Shopping',
    'Other Expense'
  ]);

  var ALL_CATEGORIES = Object.freeze(
    RECEIVED_CATEGORIES.concat(SPENT_CATEGORIES)
  );

  var MAX_CATEGORY_LENGTH = 50;
  var MAX_NOTE_LENGTH = 120;
  var MAX_GOAL_TITLE_LENGTH = 60;

  var LOCAL_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
  var POSITIVE_NUMBER_REGEX = /^[+-]?(\d+(\.\d+)?|\.\d+)$/;

  function pad2(n) {
    return n < 10 ? '0' + String(n) : String(n);
  }

  function formatLocalDate(date) {
    var d = date === undefined ? new Date() : date;
    if (!(d instanceof Date) || Number.isNaN(d.getTime())) {
      throw new TypeError('Invalid Date passed to formatLocalDate');
    }
    var year = String(d.getFullYear()).padStart(4, '0');
    var month = pad2(d.getMonth() + 1);
    var day = pad2(d.getDate());
    return year + '-' + month + '-' + day;
  }

  function parseLocalDate(dateStr) {
    if (typeof dateStr !== 'string' || !LOCAL_DATE_REGEX.test(dateStr)) {
      return null;
    }
    var parts = dateStr.split('-');
    var year = Number(parts[0]);
    var month = Number(parts[1]);
    var day = Number(parts[2]);

    if (
      year < 1900 ||
      year > 2100 ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31
    ) {
      return null;
    }

    var d = new Date(year, month - 1, day);
    if (
      d.getFullYear() !== year ||
      d.getMonth() !== month - 1 ||
      d.getDate() !== day
    ) {
      return null;
    }

    return { year: year, month: month, day: day, date: d };
  }

  function isValidLocalDate(dateStr) {
    return parseLocalDate(dateStr) !== null;
  }

  function addDaysLocal(dateStr, deltaDays) {
    var parsed = parseLocalDate(dateStr);
    if (!parsed) {
      throw new Error('Invalid local date: ' + String(dateStr));
    }
    if (typeof deltaDays !== 'number' || !Number.isInteger(deltaDays)) {
      throw new TypeError('deltaDays must be an integer');
    }
    var d = new Date(parsed.year, parsed.month - 1, parsed.day + deltaDays);
    return formatLocalDate(d);
  }

  function diffDaysLocal(fromDateStr, toDateStr) {
    var fromParsed = parseLocalDate(fromDateStr);
    var toParsed = parseLocalDate(toDateStr);
    if (!fromParsed || !toParsed) {
      throw new Error('Invalid local date passed to diffDaysLocal');
    }
    var utcFrom = Date.UTC(fromParsed.year, fromParsed.month - 1, fromParsed.day);
    var utcTo = Date.UTC(toParsed.year, toParsed.month - 1, toParsed.day);
    return Math.round((utcTo - utcFrom) / 86400000);
  }

  function roundCurrency(value) {
    var num = Number(value);
    if (!Number.isFinite(num)) {
      return NaN;
    }
    var sign = num < 0 ? -1 : 1;
    var rounded = sign * (Math.round((Math.abs(num) + Number.EPSILON) * 100) / 100);
    return rounded === 0 ? 0 : rounded;
  }

  function formatINR(amount) {
    var num = roundCurrency(amount);
    if (!Number.isFinite(num)) {
      return '₹0';
    }
    var isNegative = num < 0;
    var abs = Math.abs(num);
    var isWhole = Math.round(abs * 100) % 100 === 0;
    var formattedAbs = new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: isWhole ? 0 : 2,
      maximumFractionDigits: isWhole ? 0 : 2
    }).format(abs);
    return (isNegative ? '-₹' : '₹') + formattedAbs;
  }

  function parsePositiveAmount(raw) {
    if (raw === null || raw === undefined || typeof raw === 'boolean') {
      return { valid: false, error: 'Amount is required.' };
    }

    var num;
    if (typeof raw === 'string') {
      var trimmed = raw.trim();
      if (trimmed === '') {
        return { valid: false, error: 'Amount is required.' };
      }
      if (!POSITIVE_NUMBER_REGEX.test(trimmed)) {
        return { valid: false, error: 'Please enter a valid positive number.' };
      }
      num = Number(trimmed);
    } else if (typeof raw === 'number') {
      num = raw;
    } else {
      return { valid: false, error: 'Please enter a valid positive number.' };
    }

    if (!Number.isFinite(num)) {
      return { valid: false, error: 'Please enter a valid positive number.' };
    }
    if (num <= 0) {
      return { valid: false, error: 'Amount must be greater than ₹0.' };
    }

    var rounded = roundCurrency(num);
    if (!Number.isFinite(rounded) || rounded <= 0) {
      return { valid: false, error: 'Amount must be at least ₹0.01.' };
    }

    return { valid: true, value: rounded };
  }

  function validateTransactionInput(input) {
    var data = input && typeof input === 'object' ? input : {};
    var errors = {};

    var rawDate = typeof data.date === 'string' ? data.date.trim() : '';
    if (
      data.date === undefined ||
      data.date === null ||
      (typeof data.date === 'string' && rawDate === '')
    ) {
      errors.date = 'Date is required.';
    } else if (!parseLocalDate(rawDate)) {
      errors.date = 'Please enter a valid calendar date (YYYY-MM-DD).';
    }

    var rawType = typeof data.type === 'string' ? data.type.trim() : '';
    if (!rawType) {
      errors.type = 'Transaction type is required.';
    } else if (rawType !== 'received' && rawType !== 'spent') {
      errors.type = 'Transaction type must be "received" or "spent".';
    }

    var rawCategory = typeof data.category === 'string' ? data.category.trim() : '';
    if (!rawCategory) {
      errors.category = 'Category is required.';
    } else if (rawCategory.length > MAX_CATEGORY_LENGTH) {
      errors.category = 'Category must be ' + MAX_CATEGORY_LENGTH + ' characters or fewer.';
    }

    var amountResult = parsePositiveAmount(data.amount);
    if (!amountResult.valid) {
      errors.amount = amountResult.error;
    }

    var note = '';
    if (data.note !== undefined && data.note !== null) {
      if (typeof data.note === 'object') {
        errors.note = 'Note must be plain text.';
      } else {
        note = String(data.note).trim();
        if (note.length > MAX_NOTE_LENGTH) {
          errors.note = 'Note must be ' + MAX_NOTE_LENGTH + ' characters or fewer.';
        }
      }
    }

    if (Object.keys(errors).length > 0) {
      return { valid: false, errors: errors };
    }

    return {
      valid: true,
      errors: {},
      value: {
        date: rawDate,
        type: rawType,
        category: rawCategory,
        amount: amountResult.value,
        note: note
      }
    };
  }

  function validateGoalInput(input) {
    var data = input && typeof input === 'object' ? input : {};
    var errors = {};

    var title = 'Savings Goal';
    if (data.title !== undefined && data.title !== null) {
      if (typeof data.title === 'object') {
        errors.title = 'Goal title must be plain text.';
      } else {
        var trimmedTitle = String(data.title).trim();
        if (trimmedTitle.length > MAX_GOAL_TITLE_LENGTH) {
          errors.title =
            'Goal title must be ' + MAX_GOAL_TITLE_LENGTH + ' characters or fewer.';
        } else {
          title = trimmedTitle === '' ? 'Savings Goal' : trimmedTitle;
        }
      }
    }

    var amountResult = parsePositiveAmount(data.targetAmount);
    if (!amountResult.valid) {
      errors.targetAmount = amountResult.error;
    }

    var rawDate = typeof data.targetDate === 'string' ? data.targetDate.trim() : '';
    if (
      data.targetDate === undefined ||
      data.targetDate === null ||
      (typeof data.targetDate === 'string' && rawDate === '')
    ) {
      errors.targetDate = 'Target date is required.';
    } else if (!parseLocalDate(rawDate)) {
      errors.targetDate = 'Please enter a valid target calendar date (YYYY-MM-DD).';
    }

    if (Object.keys(errors).length > 0) {
      return { valid: false, errors: errors };
    }

    return {
      valid: true,
      errors: {},
      value: {
        title: title,
        targetAmount: amountResult.value,
        targetDate: rawDate
      }
    };
  }

  return {
    RECEIVED_CATEGORIES: RECEIVED_CATEGORIES,
    SPENT_CATEGORIES: SPENT_CATEGORIES,
    ALL_CATEGORIES: ALL_CATEGORIES,
    MAX_CATEGORY_LENGTH: MAX_CATEGORY_LENGTH,
    MAX_NOTE_LENGTH: MAX_NOTE_LENGTH,
    MAX_GOAL_TITLE_LENGTH: MAX_GOAL_TITLE_LENGTH,
    formatLocalDate: formatLocalDate,
    parseLocalDate: parseLocalDate,
    isValidLocalDate: isValidLocalDate,
    addDaysLocal: addDaysLocal,
    diffDaysLocal: diffDaysLocal,
    roundCurrency: roundCurrency,
    formatINR: formatINR,
    parsePositiveAmount: parsePositiveAmount,
    validateTransactionInput: validateTransactionInput,
    validateGoalInput: validateGoalInput
  };
});
