(function (global) {
  'use strict';

  const SC_VERSION = 1;
  const OFFER_FIELDS = ['name', 'purpose', 'price', 'qty', 'link', 'supplier', 'contractConcluded'];

  function parseComparisonAmount(value) {
    if (value === undefined || value === null || value === '') return null;
    if (Array.isArray(value)) value = value[0];
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    let text = String(value).trim().replace(/\s/g, '');
    if (!text) return null;
    text = text.replace(/RUB|₽/gi, '');
    if (/[a-zA-ZА-Яа-яЁё]/.test(text)) return null;
    const comma = text.lastIndexOf(',');
    const dot = text.lastIndexOf('.');
    if (comma !== -1 && dot !== -1) {
      text = comma > dot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
    } else if (comma !== -1) {
      text = text.replace(',', '.');
    }
    if (!/^-?\d+(?:\.\d+)?$/.test(text)) return null;
    const amount = Number(text);
    return Number.isFinite(amount) ? amount : null;
  }

  function formatCrmPrice(value) {
    const amount = parseComparisonAmount(value);
    if (amount === null || !Number.isFinite(amount)) return '';
    return `${amount}|RUB`;
  }

  function parseCrmPrice(value) {
    if (value === undefined || value === null || value === '') return null;
    if (Array.isArray(value)) value = value[0];
    const raw = String(value).split('|')[0].trim();
    return parseComparisonAmount(raw);
  }

  function offerTotal(offer) {
    if (!offer || typeof offer !== 'object') return null;
    const price = parseComparisonAmount(offer.price);
    const qty = parseComparisonAmount(offer.qty);
    if (price === null || qty === null || price < 0 || qty <= 0) return null;
    const total = price * qty;
    return Number.isFinite(total) ? total : null;
  }

  function isSupplierComparisonRequested(value) {
    if (value === true || value === 1) return true;
    if (value === false || value === 0 || value === null || value === undefined || value === '') {
      return false;
    }
    if (Array.isArray(value)) return value.some(isSupplierComparisonRequested);
    const normalized = String(value).trim().toLowerCase();
    return normalized === 'y' || normalized === '1' || normalized === 'true';
  }

  function toCrmBoolean(value) {
    return value ? 'Y' : 'N';
  }

  function fieldCode(actualFields, key) {
    return (actualFields && actualFields[key]) || key;
  }

  function readField(item, actualFields, key) {
    if (!item) return '';
    const value = item[fieldCode(actualFields, key)];
    return value === undefined || value === null ? '' : value;
  }

  function readStringArray(item, actualFields, key) {
    const value = readField(item, actualFields, key);
    if (Array.isArray(value)) return value.map((entry) => (entry == null ? '' : String(entry)));
    if (value == null || value === '') return [];
    return [String(value)];
  }

  function createOffer(partial, id) {
    const data = partial || {};
    return {
      id: String(id || data.id || 'offer-1'),
      name: typeof data.name === 'string' ? data.name : '',
      purpose: typeof data.purpose === 'string' ? data.purpose : '',
      price: data.price === undefined || data.price === null ? '' : data.price,
      qty: data.qty === undefined || data.qty === null ? '' : data.qty,
      link: typeof data.link === 'string' ? data.link : '',
      supplier: typeof data.supplier === 'string' ? data.supplier : '',
      contractConcluded: data.contractConcluded === true,
    };
  }

  function createSupplierComparisonTemplate(item, actualFields, purchaseId) {
    const source = item || {};
    const mapping = actualFields || {};
    const names = readStringArray(source, mapping, 'detailName');
    const purposes = readStringArray(source, mapping, 'detailPurpose');
    const prices = readStringArray(source, mapping, 'detailPrice');
    const qtys = readStringArray(source, mapping, 'detailQty');
    const links = readStringArray(source, mapping, 'detailLink');
    const suppliers = readStringArray(source, mapping, 'detailSupplier');
    const sourceCount = Math.max(
      names.length,
      purposes.length,
      prices.length,
      qtys.length,
      links.length,
      suppliers.length,
    );
    const items = [];
    for (let sourceIndex = 0; sourceIndex < sourceCount; sourceIndex++) {
      const name = names[sourceIndex] || '';
      const purpose = purposes[sourceIndex] || '';
      const priceRaw = prices[sourceIndex] || '';
      const qtyRaw = qtys[sourceIndex] || '';
      const link = links[sourceIndex] || '';
      const supplier = suppliers[sourceIndex] || '';
      if (!name && !purpose && !priceRaw && !qtyRaw && !link && !supplier) continue;
      const sourceName = name || `Позиция ${sourceIndex + 1}`;
      const price = parseCrmPrice(priceRaw);
      const qty = parseComparisonAmount(qtyRaw);
      items.push({
        sourceIndex,
        sourceName,
        offers: [
          createOffer(
            {
              name: name || sourceName,
              purpose,
              price: price === null ? '' : price,
              qty: qty === null ? '' : qty,
              link,
              supplier,
              contractConcluded: false,
            },
            `offer-${sourceIndex}-1`,
          ),
        ],
      });
    }
    return {
      version: SC_VERSION,
      purchaseId: purchaseId == null ? null : purchaseId,
      status: 'requested',
      requestedBy: null,
      requestedAt: null,
      economistComment: null,
      updatedAt: new Date().toISOString(),
      sentAt: null,
      selectedAt: null,
      selectedBy: null,
      selectedOffers: [],
      items,
    };
  }

  function copySourceArray(item, actualFields, key, sourceCount) {
    const value = readField(item, actualFields, key);
    const entries = Array.isArray(value)
      ? value.slice(0, sourceCount)
      : value === ''
        ? []
        : [value];
    const output = Array.from({ length: sourceCount }, (_, index) => entries[index]);
    for (let i = 0; i < output.length; i++) if (output[i] == null) output[i] = '';
    return output;
  }

  function requireChosenString(value, sourceIndex, field) {
    if (typeof value !== 'string') {
      throw new Error(`Позиция ${sourceIndex + 1}: поле ${field} должно быть строкой`);
    }
    return value;
  }

  function isSafeHttpLink(value) {
    if (!value.trim()) return true;
    try {
      const parsed = new URL(value.trim());
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch (error) {
      return false;
    }
  }

  function applySupplierComparisonSelection(item, comparison, selectedOffers, actualFields) {
    const source = item || {};
    const mapping = actualFields || {};
    const validation = readSupplierComparison(comparison);
    if (!validation.ok) throw new Error(validation.error);
    if (!Array.isArray(selectedOffers)) throw new Error('selectedOffers должен быть массивом');

    const sourceCount = Math.max(
      readStringArray(source, mapping, 'detailName').length,
      readStringArray(source, mapping, 'detailPurpose').length,
      readStringArray(source, mapping, 'detailPrice').length,
      readStringArray(source, mapping, 'detailQty').length,
      readStringArray(source, mapping, 'detailLink').length,
      readStringArray(source, mapping, 'detailSupplier').length,
    );
    const currentName = copySourceArray(source, mapping, 'detailName', sourceCount);
    const currentPurpose = copySourceArray(source, mapping, 'detailPurpose', sourceCount);
    const currentPrice = copySourceArray(source, mapping, 'detailPrice', sourceCount);
    const currentQty = copySourceArray(source, mapping, 'detailQty', sourceCount);
    const currentLink = copySourceArray(source, mapping, 'detailLink', sourceCount);
    const currentSupplier = copySourceArray(source, mapping, 'detailSupplier', sourceCount);

    const outputName = currentName.slice();
    const outputPurpose = currentPurpose.slice();
    const outputPrice = currentPrice.slice();
    const outputQty = currentQty.slice();
    const outputLink = currentLink.slice();
    const outputSupplier = currentSupplier.slice();
    const chosenBySource = new Map();
    const comparisonItems = (comparison && comparison.items) || [];

    for (const selection of selectedOffers) {
      if (!selection || typeof selection !== 'object')
        throw new Error('Некорректный выбор варианта');
      const sourceIndex = selection.sourceIndex;
      const offerId = selection.offerId;
      if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex >= sourceCount) {
        throw new Error(`Некорректный sourceIndex: ${String(sourceIndex)}`);
      }
      if (chosenBySource.has(sourceIndex)) {
        throw new Error(`Позиция ${sourceIndex + 1}: уже выбран вариант`);
      }
      if (typeof offerId !== 'string' || !offerId) {
        throw new Error(`Позиция ${sourceIndex + 1}: не указан offerId`);
      }
      const group = comparisonItems.find((entry) => entry.sourceIndex === sourceIndex);
      if (!group) throw new Error(`Позиция ${sourceIndex + 1}: нет вариантов для выбора`);
      const offer = group.offers.find((entry) => entry.id === offerId);
      if (!offer) throw new Error(`Позиция ${sourceIndex + 1}: вариант ${offerId} не найден`);

      const name = requireChosenString(offer.name, sourceIndex, 'name');
      const purpose = requireChosenString(offer.purpose, sourceIndex, 'purpose');
      const supplier = requireChosenString(offer.supplier, sourceIndex, 'supplier');
      const link = requireChosenString(offer.link, sourceIndex, 'link');
      if (!supplier.trim() && String(currentSupplier[sourceIndex] || '').trim()) {
        throw new Error(`Позиция ${sourceIndex + 1}: поставщик не может быть пустым`);
      }
      const price = parseComparisonAmount(offer.price);
      if (price === null || !Number.isFinite(price)) {
        throw new Error(`Позиция ${sourceIndex + 1}: цена не является числом`);
      }
      if (price < 0)
        throw new Error(`Позиция ${sourceIndex + 1}: цена не может быть отрицательной`);
      const qty = parseComparisonAmount(offer.qty);
      if (qty === null || !Number.isFinite(qty)) {
        throw new Error(`Позиция ${sourceIndex + 1}: количество не является числом`);
      }
      if (qty <= 0) throw new Error(`Позиция ${sourceIndex + 1}: количество должно быть больше 0`);
      if (!isSafeHttpLink(link)) {
        throw new Error(`Позиция ${sourceIndex + 1}: ссылка должна быть корректным http(s) URL`);
      }
      if (typeof offer.contractConcluded !== 'boolean') {
        throw new Error(`Позиция ${sourceIndex + 1}: некорректный флаг договора`);
      }

      outputName[sourceIndex] = name;
      outputPurpose[sourceIndex] = purpose;
      outputPrice[sourceIndex] = formatCrmPrice(price);
      outputQty[sourceIndex] = String(qty);
      outputLink[sourceIndex] = link.trim();
      outputSupplier[sourceIndex] = supplier.trim();
      chosenBySource.set(sourceIndex, offer);
    }

    let amountProduct = 0;
    for (let sourceIndex = 0; sourceIndex < sourceCount; sourceIndex++) {
      const chosen = chosenBySource.get(sourceIndex);
      if (chosen) {
        const chosenPrice = parseComparisonAmount(chosen.price);
        const chosenQty = parseComparisonAmount(chosen.qty);
        if (chosenPrice !== null && chosenQty !== null) amountProduct += chosenPrice * chosenQty;
        continue;
      }
      const preservedPrice = parseCrmPrice(currentPrice[sourceIndex]);
      const preservedQty = parseComparisonAmount(currentQty[sourceIndex]);
      if (
        preservedPrice !== null &&
        preservedQty !== null &&
        Number.isFinite(preservedPrice) &&
        Number.isFinite(preservedQty) &&
        preservedPrice >= 0 &&
        preservedQty > 0 &&
        Number.isFinite(preservedPrice * preservedQty)
      ) {
        amountProduct += preservedPrice * preservedQty;
      }
    }
    if (!Number.isFinite(amountProduct)) throw new Error('Не удалось пересчитать amountProduct');
    amountProduct = Number(amountProduct.toFixed(12));
    const chosenList = Array.from(chosenBySource.values());
    const normalizedSelectedOffers = Array.from(chosenBySource.entries()).map(
      ([sourceIndex, offer]) => ({
        sourceIndex,
        offerId: offer.id,
      }),
    );

    return {
      fields: {
        detailName: outputName,
        detailPurpose: outputPurpose,
        detailPrice: outputPrice,
        detailQty: outputQty,
        detailLink: outputLink,
        detailSupplier: outputSupplier,
        amountProduct,
        contractConcluded: toCrmBoolean(
          chosenList.length > 0 && chosenList.every((offer) => offer.contractConcluded === true),
        ),
      },
      selectedOffers: normalizedSelectedOffers,
    };
  }

  function chartRowsForItem(item, selectedOfferId) {
    const offers = item && Array.isArray(item.offers) ? item.offers : [];
    const rows = offers.map((offer) => {
      const total = offerTotal(offer);
      return {
        offerId: String(offer.id || ''),
        label: String(offer.supplier || offer.name || 'Вариант'),
        total,
        valid: total !== null && Number.isFinite(total),
        minimum: false,
        selected: selectedOfferId != null && String(offer.id) === String(selectedOfferId),
        contractConcluded: offer.contractConcluded === true,
      };
    });
    const validTotals = rows.filter((row) => row.valid).map((row) => row.total);
    if (validTotals.length) {
      const minimum = Math.min(...validTotals);
      rows.forEach((row) => {
        if (row.valid && row.total === minimum) row.minimum = true;
      });
    }
    return rows;
  }

  function normalizeCrmValue(value) {
    // crm.item.* возвращает UF-поля массивами даже для одиночных полей:
    // ["текст"] вместо "текст". Разворачиваем до первого непустого значения.
    if (Array.isArray(value)) {
      for (const entry of value) {
        const normalized = normalizeCrmValue(entry);
        if (normalized !== '' && normalized !== null && normalized !== undefined) return normalized;
      }
      return '';
    }
    return value === undefined || value === null ? '' : value;
  }

  function readSupplierComparison(raw) {
    raw = normalizeCrmValue(raw);
    if (raw === undefined || raw === null || raw === '') return { ok: true, value: null };
    let value = raw;
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) return { ok: true, value: null };
      try {
        value = JSON.parse(trimmed);
      } catch (error) {
        return { ok: false, error: 'Некорректный JSON сравнения поставщиков' };
      }
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { ok: false, error: 'Сравнение поставщиков должно быть объектом' };
    }
    if (value.version !== SC_VERSION) {
      return { ok: false, error: `Неподдерживаемая версия сравнения: ${String(value.version)}` };
    }
    const allowedStatuses = ['requested', 'saved', 'sent', 'selected'];
    if (typeof value.status !== 'string' || !allowedStatuses.includes(value.status)) {
      return { ok: false, error: `Некорректный status сравнения: ${String(value.status)}` };
    }
    if (
      value.purchaseId !== undefined &&
      value.purchaseId !== null &&
      !['number', 'string'].includes(typeof value.purchaseId)
    ) {
      return { ok: false, error: 'Некорректный purchaseId сравнения' };
    }
    for (const key of ['requestedBy', 'selectedBy']) {
      if (value[key] !== undefined && value[key] !== null && typeof value[key] !== 'string') {
        return { ok: false, error: `Некорректное поле ${key}` };
      }
    }
    for (const key of [
      'requestedAt',
      'updatedAt',
      'sentAt',
      'selectedAt',
      'economistComment',
      'sentContentFingerprint',
    ]) {
      if (value[key] !== undefined && value[key] !== null && typeof value[key] !== 'string') {
        return { ok: false, error: `Некорректное поле ${key}` };
      }
    }
    if (typeof value.updatedAt !== 'string' || !value.updatedAt) {
      return { ok: false, error: 'Некорректное поле updatedAt' };
    }
    if (!Array.isArray(value.items))
      return { ok: false, error: 'В сравнении отсутствует массив items' };

    const sourceIndexes = new Set();
    const groupsBySource = new Map();
    for (let i = 0; i < value.items.length; i++) {
      const item = value.items[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return { ok: false, error: `Некорректная позиция ${i}` };
      }
      if (!Number.isInteger(item.sourceIndex) || item.sourceIndex < 0) {
        return { ok: false, error: `Некорректный sourceIndex позиции ${i}` };
      }
      if (sourceIndexes.has(item.sourceIndex)) {
        return { ok: false, error: `Повторный sourceIndex ${item.sourceIndex}` };
      }
      sourceIndexes.add(item.sourceIndex);
      groupsBySource.set(item.sourceIndex, item);
      if (typeof item.sourceName !== 'string') {
        return { ok: false, error: `Некорректный sourceName позиции ${i}` };
      }
      if (!Array.isArray(item.offers))
        return { ok: false, error: `В позиции ${i} отсутствует массив offers` };
      const offerIds = new Set();
      for (let j = 0; j < item.offers.length; j++) {
        const offer = item.offers[j];
        if (!offer || typeof offer !== 'object' || Array.isArray(offer)) {
          return { ok: false, error: `Некорректный вариант ${j} позиции ${i}` };
        }
        if (typeof offer.id !== 'string' || !offer.id) {
          return { ok: false, error: `Некорректный id варианта ${j} позиции ${i}` };
        }
        if (offerIds.has(offer.id))
          return { ok: false, error: `Повторный id варианта ${offer.id}` };
        offerIds.add(offer.id);
        for (const key of ['name', 'purpose', 'link', 'supplier']) {
          if (typeof offer[key] !== 'string') {
            return { ok: false, error: `Некорректное поле ${key} варианта ${j} позиции ${i}` };
          }
        }
        if (
          offer.price !== '' &&
          typeof offer.price !== 'number' &&
          typeof offer.price !== 'string'
        ) {
          return { ok: false, error: `Некорректная цена варианта ${j} позиции ${i}` };
        }
        if (typeof offer.price === 'number' && !Number.isFinite(offer.price)) {
          return { ok: false, error: `Недопустимое число price варианта ${j} позиции ${i}` };
        }
        if (offer.qty !== '' && typeof offer.qty !== 'number' && typeof offer.qty !== 'string') {
          return { ok: false, error: `Некорректное количество варианта ${j} позиции ${i}` };
        }
        if (typeof offer.qty === 'number' && !Number.isFinite(offer.qty)) {
          return { ok: false, error: `Недопустимое число qty варианта ${j} позиции ${i}` };
        }
        if (typeof offer.contractConcluded !== 'boolean') {
          return { ok: false, error: `Некорректный флаг договора варианта ${j} позиции ${i}` };
        }
      }
    }

    const selectedOffers = value.selectedOffers === undefined ? [] : value.selectedOffers;
    if (!Array.isArray(selectedOffers)) return { ok: false, error: 'Некорректный selectedOffers' };
    const selectedSources = new Set();
    for (let i = 0; i < selectedOffers.length; i++) {
      const selection = selectedOffers[i];
      if (!selection || typeof selection !== 'object' || Array.isArray(selection)) {
        return { ok: false, error: `Некорректный selectedOffers[${i}]` };
      }
      if (!Number.isInteger(selection.sourceIndex) || selection.sourceIndex < 0) {
        return { ok: false, error: `Некорректный sourceIndex selectedOffers[${i}]` };
      }
      if (typeof selection.offerId !== 'string' || !selection.offerId) {
        return { ok: false, error: `Некорректный offerId selectedOffers[${i}]` };
      }
      if (selectedSources.has(selection.sourceIndex))
        return { ok: false, error: 'Повторный sourceIndex в selectedOffers' };
      selectedSources.add(selection.sourceIndex);
      const group = groupsBySource.get(selection.sourceIndex);
      if (!group || !group.offers.some((offer) => offer.id === selection.offerId)) {
        return { ok: false, error: `selectedOffers[${i}] ссылается на отсутствующий вариант` };
      }
    }
    return { ok: true, value };
  }

  function parseSupplierComparison(raw) {
    const result = readSupplierComparison(raw);
    return result.ok ? result.value : null;
  }

  function serializeSupplierComparison(comparison) {
    const source = comparison || {};
    const items = Array.isArray(source.items) ? source.items : [];
    items.forEach((item, sourceIndex) => {
      const offers = item && Array.isArray(item.offers) ? item.offers : [];
      offers.forEach((offer, offerIndex) => {
        if (!offer || typeof offer !== 'object') return;
        ['price', 'qty'].forEach((field) => {
          const value = offer[field];
          if (value === undefined || (typeof value === 'number' && !Number.isFinite(value))) {
            throw new Error(
              `Позиция ${sourceIndex + 1}, вариант ${offerIndex + 1}: ${field} нельзя сериализовать как недопустимое число`,
            );
          }
        });
      });
    });
    return JSON.stringify(comparison);
  }

  function deepEqual(a, b) {
    return JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
  }

  function mergeSupplierComparison(baselineRaw, latestRaw, proposed, ownedKeys) {
    const keys = Array.isArray(ownedKeys) ? ownedKeys : [];
    const baselineResult = readSupplierComparison(baselineRaw || '');
    if (!baselineResult.ok)
      return {
        ok: false,
        error: `Конфликт: исходное сравнение повреждено: ${baselineResult.error}`,
      };
    const latestResult = readSupplierComparison(latestRaw || '');
    if (!latestResult.ok)
      return {
        ok: false,
        error: `Конфликт: актуальное сравнение повреждено: ${latestResult.error}`,
      };
    const baseline = baselineResult.value || {};
    const latest = latestResult.value || {};
    for (const key of keys) {
      if (!deepEqual(baseline[key], latest[key])) {
        return { ok: false, error: `Конфликт: поле ${key} изменено другим пользователем` };
      }
    }
    const output = Object.assign({}, baseline, latest);
    keys.forEach((key) => {
      output[key] = proposed ? proposed[key] : output[key];
    });
    return { ok: true, value: output };
  }

  function requireCrmField(actualFields, fieldDefs, key) {
    const code = actualFields && actualFields[key];
    if (!code || !(fieldDefs || {})[code]) {
      throw new Error(`Не настроено CRM-поле ${key}`);
    }
    return code;
  }

  function buildSupplierComparisonCrmUpdate(
    item,
    comparison,
    selectedOffers,
    actualFields,
    fieldDefs,
    stageId,
    selectedBy,
  ) {
    if (!stageId) throw new Error('Не найдена стадия «Согласование условий»');
    const mapping = actualFields || {};
    const defs = fieldDefs || {};
    const applied = applySupplierComparisonSelection(item, comparison, selectedOffers, mapping);
    const outputToCrm = {
      detailName: applied.fields.detailName,
      detailPurpose: applied.fields.detailPurpose,
      detailPrice: applied.fields.detailPrice,
      detailQty: applied.fields.detailQty,
      detailLink: applied.fields.detailLink,
      detailSupplier: applied.fields.detailSupplier,
      amountProduct: applied.fields.amountProduct,
    };
    const fields = { stageId };
    Object.keys(outputToCrm).forEach((key) => {
      fields[requireCrmField(mapping, defs, key)] = outputToCrm[key];
    });
    const comparisonField = requireCrmField(mapping, defs, 'supplierComparison');
    const selectedAt = new Date().toISOString();
    const selectedComparison = Object.assign({}, comparison, {
      status: 'selected',
      selectedAt,
      selectedBy: selectedBy == null ? null : String(selectedBy),
      selectedOffers: applied.selectedOffers,
      updatedAt: selectedAt,
    });
    const serializedComparison = serializeSupplierComparison(selectedComparison);
    fields[comparisonField] = serializedComparison;
    if (mapping.contractConcluded && defs[mapping.contractConcluded]) {
      fields[mapping.contractConcluded] = applied.fields.contractConcluded;
    }
    return {
      fields,
      comparison: selectedComparison,
      serializedComparison,
      selectedOffers: applied.selectedOffers,
    };
  }

  function buildReworkRequestComparison(existingRaw, metadata) {
    const info = metadata || {};
    const existingResult = readSupplierComparison(existingRaw || '');
    if (!existingResult.ok) throw new Error(existingResult.error);
    const requestedAt = info.requestedAt || new Date().toISOString();
    const base = existingResult.value || createSupplierComparisonTemplate({}, {}, info.purchaseId);
    return Object.assign({}, base, {
      version: SC_VERSION,
      purchaseId: info.purchaseId == null ? base.purchaseId : info.purchaseId,
      status: 'requested',
      requestedBy: info.requestedBy == null ? null : String(info.requestedBy),
      requestedAt,
      economistComment: info.economistComment == null ? '' : String(info.economistComment),
      updatedAt: requestedAt,
      items: base.items || [],
      sentAt: base.sentAt || null,
      selectedAt: base.selectedAt || null,
      selectedBy: base.selectedBy || null,
      selectedOffers: base.selectedOffers || [],
    });
  }

  function buildReworkCrmFields(fields, options) {
    const output = Object.assign({}, fields || {});
    const opts = options || {};
    const checked = opts.checked === true;
    const actualFields = opts.actualFields || {};
    const fieldDefs = opts.fieldDefs || {};
    const needField = actualFields.needOtherSuppliers;
    if (checked && !(needField && fieldDefs[needField])) {
      throw new Error(
        'Не настроено CRM-поле needOtherSuppliers для флага «Нужно рассмотреть других поставщиков»',
      );
    }
    if (needField && fieldDefs[needField]) output[needField] = toCrmBoolean(checked);

    if (checked) {
      const comparisonField = actualFields.supplierComparison;
      if (comparisonField && fieldDefs[comparisonField]) {
        output[comparisonField] = serializeSupplierComparison(
          buildReworkRequestComparison(opts.currentRaw || '', {
            purchaseId: opts.purchaseId,
            requestedBy: opts.requestedBy,
            requestedAt: opts.requestedAt,
            economistComment: opts.economistComment,
          }),
        );
      }
    }
    return output;
  }

  const api = {
    SC_VERSION,
    OFFER_FIELDS,
    isSupplierComparisonRequested,
    toCrmBoolean,
    parseComparisonAmount,
    parseCrmPrice,
    formatCrmPrice,
    offerTotal,
    createOffer,
    createSupplierComparisonTemplate,
    applySupplierComparisonSelection,
    chartRowsForItem,
    readSupplierComparison,
    normalizeCrmValue,
    parseSupplierComparison,
    serializeSupplierComparison,
    mergeSupplierComparison,
    buildSupplierComparisonCrmUpdate,
    buildReworkRequestComparison,
    buildReworkCrmFields,
  };

  global.SupplierComparison = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
