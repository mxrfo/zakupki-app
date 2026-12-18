import js from '@eslint/js';
import globals from 'globals';
import { defineConfig } from 'eslint/config';

// Глобалы проекта (vanilla JS, всё в window)
const projectGlobals = {
  // config.js (writable — init.js перезаписывает при старте)
  ENTITY_TYPE_ID: 'writable',
  currentCategoryId: 'writable',
  systemUserId: 'writable',
  APP_BUILD_ID: 'readonly',
  DEFAULT_MAPPING: 'writable',
  CACHE_KEY: 'readonly',
  BOT_NAME: 'readonly',
  GROUP_CHAT_TITLE: 'readonly',
  ZakupkiPureUtils: 'readonly',
  CommentHistory: 'readonly',
  PurchaseCommentsUI: 'readonly',
  AdminSettingsAdvanced: 'readonly',
  applyRuntimeSettings: 'readonly',
  filterLogPanel: 'readonly',
  copyLogsToClipboard: 'readonly',
  exportSettingsJson: 'readonly',
  importSettingsJson: 'readonly',
  checkWorkerHealth: 'readonly',
  resetAppMetadataCache: 'readonly',
  syncSelfClaimSubChecks: 'readonly',
  filterMappingSettings: 'readonly',
  resetStageColors: 'readonly',
  renderStageColorEditor: 'readonly',
  module: 'readonly',
  bx24CallWithTimeout: 'readonly',
  bx24BatchWithTimeout: 'readonly',
  BX24_REQUEST_TIMEOUT_MS: 'readonly',

  // state.js
  items: 'writable',
  currentUser: 'writable',
  currentRole: 'writable',
  settings: 'writable',
  departments: 'writable',
  allUsers: 'writable',
  userNames: 'writable',
  userDepts: 'writable',
  spStages: 'writable',
  spStagesSorted: 'writable',
  actualFields: 'writable',
  fieldDefs: 'writable',
  activeTab: 'writable',
  currentSort: 'writable',
  hideClosedPurchases: 'writable',
  currentView: 'writable',
  activePurchaseId: 'writable',
  searchQuery: 'writable',
  customOrder: 'writable',
  isTestMode: 'writable',
  currentScenario: 'writable',
  simulatedHeadDeptId: 'writable',
  adminActiveTab: 'writable',
  approvedAmounts: 'writable',
  approvedInvoices: 'writable',
  lastBotStatus: 'writable',
  _topPurposes: 'writable',
  _topSuppliers: 'writable',
  actualRoles: 'writable',

  // utils.js
  parseAmount: 'readonly',
  formatMoney: 'readonly',
  cleanText: 'readonly',
  getShortDesc: 'readonly',
  getDeptShort: 'readonly',
  getDisplayValue: 'readonly',
  getDeadlineDisplay: 'readonly',
  getDeadlineDaysLeft: 'readonly',
  getDeadlineTone: 'readonly',
  getDeadlineThresholds: 'readonly',
  getDeadlineToneColor: 'readonly',
  getDeadlineIconSvg: 'readonly',
  deadlineTagText: 'readonly',
  getFileInfo: 'readonly',
  resolveCombinedDir: 'readonly',
  calculateTotalAmount: 'readonly',
  calculateRowTotal: 'readonly',
  escapeHtml: 'readonly',
  sanitizeErrorText: 'readonly',
  isDraftPurchase: 'readonly',
  syncCreateSaveButton: 'readonly',
  getApiErrorMessage: 'readonly',
  getStageIdByName: 'readonly',
  getCreatorInfo: 'readonly',
  isUserUnavailable: 'readonly',
  resolveDeptHeadId: 'readonly',
  updateHeaderSum: 'readonly',
  buildItemSuggestions: 'readonly',
  renderEmptyState: 'readonly',
  calculateAllTotals: 'readonly',
  maybeAutoFillShortDesc: 'readonly',
  updateFilledState: 'readonly',
  isSafeHttpUrl: 'readonly',
  syncModalLock: 'readonly',
  createStep: 'readonly',
  renderCreateSummary: 'readonly',
  addDetailRow: 'readonly',
  onDetNameInput: 'readonly',
  _batchPaste: 'writable',

  // api/bot.js + notifications
  notifyUserViaBot: 'readonly',
  notifyGroupStatus: 'readonly',
  notifySelectExecutor: 'readonly',
  notifyReworkNeeded: 'readonly',
  notifyAfterDecision: 'readonly',
  notifyInvoiceEvent: 'readonly',
  notifyInvoiceUploaded: 'readonly',
  notifyDataChangedOnApproval: 'readonly',
  notifyApprovalNeeded: 'readonly',
  notifyCollectData: 'readonly',
  groupStatusNotify: 'readonly',
  buildAppLink: 'readonly',
  getBotHandlerUrl: 'readonly',
  resetAutoChat: 'readonly',
  sendBotNotification: 'readonly',
  buildTitle: 'readonly',
  greetUser: 'readonly',
  buildBody: 'readonly',
  getPortalDomain: 'readonly',
  normalizeBitrixPortalOrigin: 'readonly',
  clearBotCache: 'readonly',

  // api/core.js
  BX24: 'readonly',
  getWorkerAuthHeaders: 'readonly',

  // api/cache.js
  invalidateSuggestions: 'readonly',

  // api/catalog.js
  toUpperFieldName: 'readonly',
  extractCrmEntityId: 'readonly',
  buildCatalogEnumPayload: 'readonly',
  buildFilteredCatalogEnumPayload: 'readonly',
  canCreateCatalogEntry: 'readonly',
  addCatalogEntry: 'readonly',
  deleteCatalogEntry: 'readonly',
  syncCatalogFromCrm: 'readonly',
  pushCatalogSharedSettingsToWorker: 'readonly',
  getLastWorkerCatalogStatus: 'readonly',

  // api/sync.js
  b24Ready: 'writable',
  reconcileStageCachesWithItems: 'readonly',
  loadAllDataInProgress: 'writable',
  PURCHASE_LOAD_LIMIT: 'readonly',
  purchaseLoadLimit: 'writable',
  purchaseListNext: 'writable',
  purchaseListHasMore: 'writable',
  syncManagersInProgress: 'writable',
  deleteInProgress: 'writable',

  // api/scenarios.js
  scenarioRunning: 'writable',
  runScenarioAfterCreate: 'readonly',

  // api/url-handler.js
  handleUrlParams: 'readonly',
  lastHandledItemId: 'writable',
  urlParamsProcessed: 'writable',

  // api/delegate.js
  delegateHistory: 'writable',

  // api/group-status.js
  formatDeadline: 'readonly',
  getMgrInfo: 'readonly',

  // api/absence.js + bot.js
  saveSettingsToBoth: 'readonly',

  // logic/roles.js
  toggleTestMode: 'readonly',
  simulateRole: 'readonly',
  isManagerRole: 'readonly',
  render: 'readonly',
  checkUserRoles: 'readonly',
  refreshUnavailableUsers: 'readonly',

  // logic/actions.js
  sendToWorkInProgress: 'readonly',
  rollbackItem: 'readonly',
  rollbackSendToWork: 'readonly',
  openStageModal: 'readonly',
  closeStageModal: 'readonly',
  submitStageChange: 'readonly',
  changePurchaseStageSilent: 'readonly',

  // logic/settings/*
  saveSettings: 'readonly',
  switchAdminTab: 'readonly',
  renderSettingsTable: 'readonly',
  renderListDependencies: 'readonly',
  syncCreateCatalogButtons: 'readonly',
  renderMappingSettings: 'readonly',
  renderFieldsStatus: 'readonly',
  renderUnavailableUsers: 'readonly',
  renderBotStatus: 'readonly',
  refreshUnavailableUsersForce: 'readonly',
  autoMapFields: 'readonly',
  runManualAbsenceCheck: 'readonly',
  forceCreateBot: 'readonly',
  testBotSend: 'readonly',
  resetBotChat: 'readonly',

  // ui/dragdrop.js
  handleDragStart: 'readonly',
  handleDragOver: 'readonly',
  handleDrop: 'readonly',
  handleDragEnd: 'readonly',

  // ui/render.js
  loadMorePurchases: 'readonly',
  isClosedPurchase: 'readonly',
  syncHideClosedControl: 'readonly',
  toggleHideClosed: 'readonly',
  syncSortControl: 'readonly',
  sortPurchasesList: 'readonly',
  getAdaptiveTablePageSize: 'readonly',
  renderGrid: 'readonly',
  renderTable: 'readonly',
  hasBeenSentToWork: 'readonly',
  getPurchaseCardStatus: 'readonly',
  isTerminalStage: 'readonly',
  switchTab: 'readonly',
  onSearchChange: 'readonly',
  changeSort: 'readonly',
  switchView: 'readonly',
  buildDeliveryUpdate: 'readonly',

  // ui/modals/*
  closeModal: 'readonly',
  openModal: 'readonly',
  deleteItem: 'readonly',
  deletePurchaseWithCleanup: 'readonly',
  openViewModal: 'readonly',
  novaStageFilter: 'writable',
  getNovaStageCode: 'readonly',
  getNovaStageMeta: 'readonly',
  openActionModal: 'readonly',
  openDelegateModal: 'readonly',
  openExecutorModal: 'readonly',
  takePurchaseInWork: 'readonly',
  openDataModal: 'readonly',
  openUploadModal: 'readonly',
  openEditAmountModal: 'readonly',
  openPastItemsModal: 'readonly',
  addSelectedPastItems: 'readonly',
  renderPastItems: 'readonly',
  delegatePurchase: 'readonly',
  initResizableTable: 'readonly',

  // ui/forms/*
  submitCreateRequest: 'readonly',
  validateCreateStep: 'readonly',
  goCreateStep: 'readonly',
  nextCreateStep: 'readonly',
  prevCreateStep: 'readonly',
  tryGoCreateStep: 'readonly',

  // core/init.js
  loadAllData: 'readonly',
  startDemoMode: 'readonly',
  applyActualFieldsFromMapping: 'readonly',
  showToast: 'readonly',
  logAction: 'readonly',
  toggleTheme: 'readonly',
};

export default defineConfig([
  // Глобальные игнорируемые пути: сборка dist, вендор, зависимости
  {
    ignores: ['dist/**', 'src/vendor/**', 'vendor/**', 'node_modules/**'],
  },
  // Основное приложение — браузерная среда
  {
    files: ['**/*.{js,mjs,cjs}'],
    ignores: ['scripts/**', 'src/vendor/**'],
    plugins: { js },
    extends: ['js/recommended'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...projectGlobals,
      },
    },
    rules: {
      'no-unused-vars': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },

  // Тесты — Node.js (CommonJS: require, __dirname, module и т.п.)
  {
    files: ['tests/**/*.{js,mjs,cjs}'],
    plugins: { js },
    extends: ['js/recommended'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'no-unused-vars': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },

  // Служебные скрипты — Node.js
  {
    files: ['scripts/**/*.{js,mjs,cjs}'],
    plugins: { js },
    extends: ['js/recommended'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'no-unused-vars': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },

  // extract-classes.js содержит устаревшую экранировку внутри регулярного
  // выражения; правим правило в конфиге, а не сам скрипт
  {
    files: ['scripts/extract-classes.js'],
    rules: {
      'no-useless-escape': 'off',
    },
  },
]);
