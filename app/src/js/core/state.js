// js/core/state.js — Глобальное состояние приложения

// Данные из CRM
let actualFields = {};
let fieldDefs = {};
let items = [];
let spStages = {};
let spStagesSorted = [];
let departments = [];
let allUsers = [];
let currentUser = null;

// UI-состояние
let activeTab = 'my_requests';
let searchQuery = '';
let currentView = 'table';
const VALID_SORT_KEYS = new Set([
  'default',
  'urgent',
  'deadline_asc',
  'deadline_desc',
  'stage_asc',
  'stage_desc',
  'date_desc',
  'date_asc',
  'amount_desc',
  'amount_asc',
]);
let currentSort = 'default';
try {
  const savedSort = localStorage.getItem('purchase_sort_1088');
  if (savedSort && VALID_SORT_KEYS.has(savedSort)) currentSort = savedSort;
} catch (error) {}
let hideClosedPurchases = true;
try {
  hideClosedPurchases = localStorage.getItem('purchase_show_closed_1088') !== '1';
} catch (error) {}
let activePurchaseId = null;

// Текущий сценарий тестирования
let currentScenario = 'none';
try {
  currentScenario = localStorage.getItem('purchase_scenario') || 'none';
} catch (error) {}

// Роли и пользователи
let actualRoles = { isAdmin: false, isEcon: false, isManager: false };
let currentRole = 'employee';
let userNames = {};
let userDepts = {};

// Режимы и локальные данные
let isTestMode = false;
let customOrder =
  typeof ZakupkiPureUtils !== 'undefined'
    ? ZakupkiPureUtils.readJsonStorage(
        localStorage,
        'purchase_custom_order_1088',
        [],
        Array.isArray,
      )
    : [];
let approvedAmounts =
  typeof ZakupkiPureUtils !== 'undefined'
    ? ZakupkiPureUtils.readJsonStorage(
        localStorage,
        'approved_amounts_1088',
        {},
        (value) => value && typeof value === 'object' && !Array.isArray(value),
      )
    : {};
let approvedInvoices =
  typeof ZakupkiPureUtils !== 'undefined'
    ? ZakupkiPureUtils.readJsonStorage(
        localStorage,
        'approved_invoices_1088',
        {},
        (value) => value && typeof value === 'object' && !Array.isArray(value),
      )
    : {};

// 🆕 История делегирований (быстрый доступ для UI; источник истины — поле delegateHistory в CRM)
let delegateHistory =
  typeof ZakupkiPureUtils !== 'undefined'
    ? ZakupkiPureUtils.readJsonStorage(
        localStorage,
        'purchase_delegate_history_1088',
        {},
        (value) => value && typeof value === 'object' && !Array.isArray(value),
      )
    : {};

// Флаг, что сценарий уже запущен для этой закупки (чтобы не дублировать)
let scenarioRunning = {};

// Защита от дублирования задач "В работу"
let sendToWorkInProgress = {};

// Защита от параллельной синхронизации менеджеров
let syncManagersInProgress = {};

// Защита от параллельного loadAllData
let loadAllDataInProgress = false;
const PURCHASE_LOAD_LIMIT = 500;
let purchaseLoadLimit = PURCHASE_LOAD_LIMIT;
let purchaseListNext = 0;
let purchaseListHasMore = false;
