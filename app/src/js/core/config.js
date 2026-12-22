// js/core/config.js — Константы, ID сущностей, маппинги полей

let APP_BUILD_ID = 'AUTO';

let ENTITY_TYPE_ID = 1072;
let currentCategoryId = 65;
let systemUserId = 175;

let appBaseUrl = window.location.href.split('?')[0];

const DEFAULT_MAPPING = {
  amountProduct: 'ufCrm17_1793003295949',
  amountDelivery: 'ufCrm17_1794583137',
  section: 'ufCrm17_1793345894',
  direction: 'ufCrm17_1793345945',
  combinedDir: 'ufCrm17_1793365487',
  deadlineZakup: 'ufCrm17_1794310032566',
  paymentDate: '',
  deliveryDate: '',
  deliveryPlace: '',
  deadlinePay: 'ufCrm17_1793018096910',
  fileInvoice: 'ufCrm17_1793018051305',
  creator: 'ufCrm17_1793859756',
  comment: 'ufCrm17_COMM',
  shortDesc: 'ufCrm17_1793017330493',
  detailName: 'ufCrm17_1792761243',
  detailPurpose: 'ufCrm17_1792761268',
  detailPrice: 'UF_CRM_17_PRICE_ED',
  detailQty: 'ufCrm17_1792998488',
  detailLink: 'ufCrm17_1792761300',
  detailSupplier: 'UF_CRM_17_POSTAVSHIK',
  postponeDate: 'ufCrm17_1794583117',
  manager: 'ufCrm17_OTDEL_ISPOL_SOTR',
  deptHead: 'ufCrm17_OTDEL_ISPOL_RUK',
  approver: 'ufCrm17_1793003413',
  taskVyborSotr: 'ufCrm17_TECH_ZAD_VYBSOTR',
  taskSbor: 'ufCrm17_TECH_ZAD_SBOR',
  taskZagruz: 'ufCrm17_TECH_ZAD_ZAGRUZ',
  delegateHistory: 'ufCrm17_TECH_DELEG',
  commentHistory: '',
  approvedAmount: '',
  approvedInvoice: '',
  needOtherSuppliers: '',
  supplierComparison: '',
  contractConcluded: '',
};

const CACHE_KEY = 'purchase_app_meta_cache_1088';

let settings = {
  categoryId: 65,
  entityTypeId: 1072,
  systemUserId: 175,
  clientId: '',
  chatId: '',
  botId: '',
  botHandler: '',
  backupAutoEnabled: false,
  backupRecipientUserId: '',
  absenceField: '',
  absenceValues: 'отпуск,больничный,командировка',
  deptHeads: {},
  deptManagers: {},
  deptShortNames: {},
  visibleDepts: [],
  econDepts: [],
  listDependencies: {},
  allowManagersCatalogCreate: false,
  catalogUpdatedAt: 0,
  mapping: { ...DEFAULT_MAPPING },
  deadlineRedDays: 3,
  deadlineYellowDays: 7,
  // Внешний вид бейджа срока (админка → Пороги подсветки дедлайнов)
  deadlineWarningColor: '#ff6d00',
  deadlineCriticalColor: '#d62828',
  deadlineBadgeShowIcon: true,
  deadlineBadgeShowDate: true,
  deadlineBadgeTintDate: false,
  deadlineBadgeStyle: 'outline',
  deadlineBadgeHideWarning: false,
  deadlineTagToday: 'Сегодня',
  deadlineTagTomorrow: 'Завтра',
  deadlineTagDays: '{n} дн.',
  deadlineTagOverdue: 'Просрочено',
  unavailableUsers: [],
  // Правила процесса (Workflow)
  allowSelfClaim: true,
  selfClaimCloseHeadTask: true,
  selfClaimCreateSborTask: false,
  selfClaimNotifyGroup: false,
  // Комментарии
  commentCollapseChars: 140,
  commentCollapseLines: 2,
  allowAdminEditComments: false,
  // Интерфейс по умолчанию
  defaultView: 'table',
  tablePageSize: 10,
  hideClosedByDefault: true,
  // Уведомления (управление без правки кода)
  notificationsSilentMode: false,
  personalNotificationsEnabled: true,
  groupNotificationsEnabled: true,
  groupStatusEnabledKinds: {
    assigned: true,
    sent_to_approval: true,
    approved: true,
    rejected: true,
    rework: true,
    invoice_received: true,
    invoice_paid: true,
    delivery_scheduled: true,
    delivery_updated: true,
    delivery_delayed: true,
    delivery_cancelled: true,
    delivery_arrived: true,
    completed: true,
  },
  // Worker / Интеграции
  workerUrl: '',
  lastBuildId: '',
  lastHandlerUrl: '',
};
