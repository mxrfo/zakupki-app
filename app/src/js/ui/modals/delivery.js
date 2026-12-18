// js/ui/modals/delivery.js — модалка назначения доставки (срок + место + карта OSM)

const DELIVERY_MAP_TILE_SIZE = 256;
const DELIVERY_MAP_MIN_ZOOM = 3;
const DELIVERY_MAP_MAX_ZOOM = 18;
const DELIVERY_MAP_DEFAULT = { lat: 55.7558, lon: 37.6173, zoom: 11 };
const DELIVERY_ARRIVED_TAG = '[Доставлено]';
const DELIVERY_DELAY_SHIFT_DAYS = 2;
const deliveryAutoDelayProcessed = new Set();

const deliveryMapState = {
  lat: DELIVERY_MAP_DEFAULT.lat,
  lon: DELIVERY_MAP_DEFAULT.lon,
  zoom: DELIVERY_MAP_DEFAULT.zoom,
  pinLat: null,
  pinLon: null,
  bound: false,
  dragging: false,
  dragMoved: false,
  dragStartX: 0,
  dragStartY: 0,
  dragOriginWorldX: 0,
  dragOriginWorldY: 0,
  reverseSeq: 0,
  searchSeq: 0,
};

function deliveryDateToInput(value) {
  const rawValue = Array.isArray(value) ? value[0] : value;
  if (rawValue === undefined || rawValue === null) return '';
  const raw = String(rawValue).trim();
  if (!raw) return '';
  const datePart = raw.split('T')[0].split(' ')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return datePart;
  const stamp = /^\d+$/.test(raw) ? Number(raw) : raw;
  const parsed = new Date(stamp);
  if (isNaN(parsed.getTime())) return '';
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${parsed.getFullYear()}-${month}-${day}`;
}

function deliveryValueToText(value) {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) {
    return value
      .map((entry) => deliveryValueToText(entry))
      .filter((entry) => entry)
      .join(', ');
  }
  return String(value);
}

function stripDeliveryMarkers(value) {
  return deliveryValueToText(value)
    .replace(/\s*\[Доставлено\]\s*/gi, ' ')
    .trim();
}

function isDeliveryArrivedItem(item, fieldsMap) {
  const fields = fieldsMap || (typeof actualFields !== 'undefined' ? actualFields : {});
  if (!item || !fields) return false;
  const dateRaw = fields.deliveryDate ? deliveryDateToInput(item[fields.deliveryDate]) : '';
  const placeRaw = fields.deliveryPlace ? deliveryValueToText(item[fields.deliveryPlace]) : '';
  const cleanPlace = stripDeliveryMarkers(placeRaw);
  if (!dateRaw || !cleanPlace) return false;
  const arrivedRaw = fields.deliveryArrived ? item[fields.deliveryArrived] : null;
  return (
    arrivedRaw === true ||
    arrivedRaw === 'Y' ||
    arrivedRaw === '1' ||
    arrivedRaw === 1 ||
    /\[Доставлено\]/i.test(placeRaw)
  );
}

function addDaysISO(isoDate, days) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim());
  if (!match) return '';
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(dt.getTime())) return '';
  dt.setDate(dt.getDate() + Number(days || 0));
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildDeliveryArrivedUpdate(item, ctx) {
  const actual = (ctx && ctx.actualFields) || {};
  const fields = {};
  if (actual.deliveryArrived) fields[actual.deliveryArrived] = 'Y';
  if (actual.deliveryPlace) {
    const cleanPlace = stripDeliveryMarkers(item && item[actual.deliveryPlace]);
    if (cleanPlace) fields[actual.deliveryPlace] = `${cleanPlace} ${DELIVERY_ARRIVED_TAG}`;
  }
  return fields;
}

function buildDeliveryCancelUpdate(item, ctx) {
  const actual = (ctx && ctx.actualFields) || {};
  const fields = {};
  if (actual.deliveryDate) fields[actual.deliveryDate] = '';
  if (actual.deliveryPlace) fields[actual.deliveryPlace] = '';
  if (actual.deliveryArrived) fields[actual.deliveryArrived] = 'N';
  return fields;
}

function computeDelayedDeliveryUpdate(item, todayISO, fieldsMap, stageName) {
  const fields = fieldsMap || {};
  const today = String(todayISO || '').trim();
  if (!item || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  if (!fields.deliveryDate || !fields.deliveryPlace) return null;

  const st = String(stageName || '')
    .toLowerCase()
    .replace(/ё/g, 'е');
  const isDeliveryStage =
    st.includes('доставк') ||
    (st.includes('ожидани') && st.includes('получ')) ||
    (st.includes('получени') && st.includes('заказ'));
  if (!isDeliveryStage) return null;

  const prevTerm = deliveryDateToInput(item[fields.deliveryDate]);
  const cleanPlace = stripDeliveryMarkers(item[fields.deliveryPlace]);
  if (!prevTerm || !cleanPlace) return null;
  if (isDeliveryArrivedItem(item, fields)) return null;
  if (prevTerm >= today) return null;

  const newTerm = addDaysISO(today, DELIVERY_DELAY_SHIFT_DAYS);
  if (!newTerm) return null;
  return {
    itemId: item.id,
    prevTerm,
    newTerm,
    place: cleanPlace,
    fields: { [fields.deliveryDate]: newTerm },
  };
}

function deliveryLatLonToWorld(lat, lon, zoom) {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, Number(lat) || 0));
  const sin = Math.sin((clampedLat * Math.PI) / 180);
  const scale = DELIVERY_MAP_TILE_SIZE * Math.pow(2, zoom);
  const x = ((Number(lon) + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function deliveryWorldToLatLon(x, y, zoom) {
  const scale = DELIVERY_MAP_TILE_SIZE * Math.pow(2, zoom);
  const lon = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return {
    lat: Math.max(-85.05112878, Math.min(85.05112878, lat)),
    lon: ((((lon + 180) % 360) + 360) % 360) - 180,
  };
}

function parseCoordsFromPlaceText(text) {
  const m = String(text || '').match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/);
  if (!m) return null;
  const lat = parseFloat(m[1]);
  const lon = parseFloat(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 85 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

function formatNominatimAddress(data) {
  if (!data) return '';
  const addr = data.address || {};
  const city = addr.city || addr.town || addr.village || addr.municipality || addr.state || '';
  const road = addr.road || addr.pedestrian || addr.footway || addr.neighbourhood || '';
  const house = addr.house_number ? `д. ${addr.house_number}` : '';
  const placeName = addr.shop || addr.office || addr.amenity || addr.building || '';
  const parts = [];
  if (city) parts.push(city);
  if (road) parts.push(road);
  if (house) parts.push(house);
  if (placeName && !parts.includes(placeName)) parts.push(placeName);
  if (parts.length >= 2) return parts.join(', ');
  return String(data.display_name || '').trim();
}

function setDeliveryMapStatus(text, lat, lon) {
  const statusEl = document.getElementById('delivery-map-status');
  if (statusEl) statusEl.textContent = text;
  const extEl = document.getElementById('delivery-map-ext');
  if (!extEl) return;
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    extEl.href = `https://yandex.ru/maps/?pt=${encodeURIComponent(`${lon.toFixed(6)},${lat.toFixed(6)}`)}&z=16&l=map`;
    extEl.hidden = false;
  } else {
    extEl.hidden = true;
  }
}

function renderDeliveryMap() {
  const viewport = document.getElementById('delivery-map-viewport');
  const tilesLayer = document.getElementById('delivery-map-tiles');
  const pinEl = document.getElementById('delivery-map-pin');
  if (!viewport || !tilesLayer) return;

  const width = viewport.clientWidth || 520;
  const height = viewport.clientHeight || 240;
  const zoom = deliveryMapState.zoom;
  const centerWorld = deliveryLatLonToWorld(deliveryMapState.lat, deliveryMapState.lon, zoom);
  const topLeftX = centerWorld.x - width / 2;
  const topLeftY = centerWorld.y - height / 2;

  const minTileX = Math.floor(topLeftX / DELIVERY_MAP_TILE_SIZE);
  const maxTileX = Math.floor((topLeftX + width) / DELIVERY_MAP_TILE_SIZE);
  const minTileY = Math.floor(topLeftY / DELIVERY_MAP_TILE_SIZE);
  const maxTileY = Math.floor((topLeftY + height) / DELIVERY_MAP_TILE_SIZE);
  const maxIdx = Math.pow(2, zoom);

  const frag = document.createDocumentFragment();
  for (let tx = minTileX; tx <= maxTileX; tx += 1) {
    for (let ty = minTileY; ty <= maxTileY; ty += 1) {
      if (ty < 0 || ty >= maxIdx) continue;
      const wrappedX = ((tx % maxIdx) + maxIdx) % maxIdx;
      const img = document.createElement('img');
      img.className = 'delivery-map-tile';
      img.alt = '';
      img.draggable = false;
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.src = `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`;
      img.style.left = `${Math.round(tx * DELIVERY_MAP_TILE_SIZE - topLeftX)}px`;
      img.style.top = `${Math.round(ty * DELIVERY_MAP_TILE_SIZE - topLeftY)}px`;
      frag.appendChild(img);
    }
  }
  tilesLayer.replaceChildren(frag);

  if (pinEl) {
    if (Number.isFinite(deliveryMapState.pinLat) && Number.isFinite(deliveryMapState.pinLon)) {
      const pinWorld = deliveryLatLonToWorld(
        deliveryMapState.pinLat,
        deliveryMapState.pinLon,
        zoom,
      );
      const px = pinWorld.x - topLeftX;
      const py = pinWorld.y - topLeftY;
      pinEl.style.left = `${Math.round(px)}px`;
      pinEl.style.top = `${Math.round(py)}px`;
      pinEl.hidden = px < -24 || px > width + 24 || py < -36 || py > height + 24;
    } else {
      pinEl.hidden = true;
    }
  }
}

function selectDeliveryMapPoint(lat, lon, explicitLabel) {
  deliveryMapState.pinLat = lat;
  deliveryMapState.pinLon = lon;
  renderDeliveryMap();

  const coordsLabel = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  const placeInput = document.getElementById('delivery-place');
  if (explicitLabel) {
    if (placeInput) {
      placeInput.value = explicitLabel;
      placeInput.classList.remove('field-error');
    }
    setDeliveryMapStatus(`Выбрано: ${coordsLabel}`, lat, lon);
    return;
  }

  const seq = ++deliveryMapState.reverseSeq;
  setDeliveryMapStatus(`Определяю адрес (${coordsLabel})…`, lat, lon);

  const url = `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&accept-language=ru&lat=${encodeURIComponent(lat.toFixed(6))}&lon=${encodeURIComponent(lon.toFixed(6))}`;
  fetch(url, { headers: { Accept: 'application/json' } })
    .then((resp) => (resp.ok ? resp.json() : null))
    .then((data) => {
      if (seq !== deliveryMapState.reverseSeq) return;
      const formatted = formatNominatimAddress(data);
      const finalText = formatted || coordsLabel;
      if (placeInput) {
        placeInput.value = finalText;
        placeInput.classList.remove('field-error');
      }
      setDeliveryMapStatus(`Точка: ${coordsLabel}`, lat, lon);
    })
    .catch(() => {
      if (seq !== deliveryMapState.reverseSeq) return;
      if (placeInput) {
        placeInput.value = coordsLabel;
        placeInput.classList.remove('field-error');
      }
      setDeliveryMapStatus(`Координаты: ${coordsLabel} (адрес можно уточнить вручную)`, lat, lon);
    });
}

function bindDeliveryMapEvents() {
  if (deliveryMapState.bound) return;
  const viewport = document.getElementById('delivery-map-viewport');
  const searchInput = document.getElementById('delivery-map-search-input');
  if (!viewport) return;
  deliveryMapState.bound = true;

  viewport.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('.delivery-map-controls')) return;
    deliveryMapState.dragging = true;
    deliveryMapState.dragMoved = false;
    deliveryMapState.dragStartX = e.clientX;
    deliveryMapState.dragStartY = e.clientY;
    const origin = deliveryLatLonToWorld(
      deliveryMapState.lat,
      deliveryMapState.lon,
      deliveryMapState.zoom,
    );
    deliveryMapState.dragOriginWorldX = origin.x;
    deliveryMapState.dragOriginWorldY = origin.y;
    viewport.classList.add('is-dragging');
    if (typeof viewport.setPointerCapture === 'function') {
      try {
        viewport.setPointerCapture(e.pointerId);
      } catch (err) {}
    }
  });

  viewport.addEventListener('pointermove', (e) => {
    if (!deliveryMapState.dragging) return;
    const dx = e.clientX - deliveryMapState.dragStartX;
    const dy = e.clientY - deliveryMapState.dragStartY;
    if (Math.hypot(dx, dy) > 5) deliveryMapState.dragMoved = true;
    const next = deliveryWorldToLatLon(
      deliveryMapState.dragOriginWorldX - dx,
      deliveryMapState.dragOriginWorldY - dy,
      deliveryMapState.zoom,
    );
    deliveryMapState.lat = next.lat;
    deliveryMapState.lon = next.lon;
    renderDeliveryMap();
  });

  const finishDrag = (e) => {
    if (!deliveryMapState.dragging) return;
    const moved = deliveryMapState.dragMoved;
    deliveryMapState.dragging = false;
    viewport.classList.remove('is-dragging');
    if (!moved && e && typeof viewport.getBoundingClientRect === 'function') {
      const rect = viewport.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;
      const center = deliveryLatLonToWorld(
        deliveryMapState.lat,
        deliveryMapState.lon,
        deliveryMapState.zoom,
      );
      const worldX = center.x - rect.width / 2 + clickX;
      const worldY = center.y - rect.height / 2 + clickY;
      const coords = deliveryWorldToLatLon(worldX, worldY, deliveryMapState.zoom);
      selectDeliveryMapPoint(coords.lat, coords.lon);
    }
  };

  viewport.addEventListener('pointerup', finishDrag);
  viewport.addEventListener('pointercancel', () => {
    deliveryMapState.dragging = false;
    viewport.classList.remove('is-dragging');
  });

  viewport.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaY) < 1) return;
      e.preventDefault();
      zoomDeliveryMap(e.deltaY < 0 ? 1 : -1);
    },
    { passive: false },
  );

  if (searchInput) {
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        searchDeliveryMapAddress();
      }
    });
  }
}

function zoomDeliveryMap(delta) {
  const next = Math.max(
    DELIVERY_MAP_MIN_ZOOM,
    Math.min(DELIVERY_MAP_MAX_ZOOM, deliveryMapState.zoom + Number(delta || 0)),
  );
  if (next === deliveryMapState.zoom) return;
  deliveryMapState.zoom = next;
  renderDeliveryMap();
}

function searchDeliveryMapAddress() {
  const input = document.getElementById('delivery-map-search-input');
  const resultsEl = document.getElementById('delivery-map-results');
  const query = input ? String(input.value || '').trim() : '';
  if (!query) return;

  const parsedCoords = parseCoordsFromPlaceText(query);
  if (parsedCoords) {
    deliveryMapState.lat = parsedCoords.lat;
    deliveryMapState.lon = parsedCoords.lon;
    deliveryMapState.zoom = Math.max(deliveryMapState.zoom, 15);
    if (resultsEl) {
      resultsEl.replaceChildren();
      resultsEl.hidden = true;
    }
    selectDeliveryMapPoint(parsedCoords.lat, parsedCoords.lon);
    return;
  }

  const seq = ++deliveryMapState.searchSeq;
  setDeliveryMapStatus('Ищу адрес…');
  const nominatimUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&accept-language=ru&q=${encodeURIComponent(query)}`;
  const photonUrl = `https://photon.komoot.io/api/?limit=5&q=${encodeURIComponent(query)}`;

  const renderResults = (itemsList) => {
    if (seq !== deliveryMapState.searchSeq || !resultsEl) return;
    resultsEl.replaceChildren();
    if (!itemsList.length) {
      resultsEl.hidden = true;
      setDeliveryMapStatus('Ничего не найдено — уточните запрос или нажмите на карту');
      return;
    }
    itemsList.forEach((entry) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'delivery-map-result';
      btn.textContent = entry.label;
      btn.addEventListener('click', () => {
        deliveryMapState.lat = entry.lat;
        deliveryMapState.lon = entry.lon;
        deliveryMapState.zoom = 16;
        resultsEl.hidden = true;
        selectDeliveryMapPoint(entry.lat, entry.lon, entry.label);
      });
      resultsEl.appendChild(btn);
    });
    resultsEl.hidden = false;
    setDeliveryMapStatus(`Найдено вариантов: ${itemsList.length}`);
  };

  fetch(nominatimUrl, { headers: { Accept: 'application/json' } })
    .then((resp) => (resp.ok ? resp.json() : Promise.reject(new Error('nominatim'))))
    .then((rows) => {
      const mapped = (Array.isArray(rows) ? rows : [])
        .map((r) => ({
          lat: parseFloat(r.lat),
          lon: parseFloat(r.lon),
          label: formatNominatimAddress(r) || String(r.display_name || ''),
        }))
        .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon) && r.label);
      renderResults(mapped);
    })
    .catch(() =>
      fetch(photonUrl, { headers: { Accept: 'application/json' } })
        .then((resp) => (resp.ok ? resp.json() : null))
        .then((data) => {
          const features = (data && Array.isArray(data.features) ? data.features : []).map((f) => {
            const c = (f.geometry && f.geometry.coordinates) || [];
            const p = f.properties || {};
            const label = [p.city || p.state, p.street, p.housenumber, p.name]
              .filter(Boolean)
              .join(', ');
            return { lat: Number(c[1]), lon: Number(c[0]), label };
          });
          renderResults(
            features.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon) && r.label),
          );
        })
        .catch(() => {
          if (seq !== deliveryMapState.searchSeq) return;
          setDeliveryMapStatus(
            'Поиск адресов недоступен — укажите точку на карте или введите адрес',
          );
        }),
    );
}

function locateDeliveryMap() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    showToast('Геолокация недоступна в этом браузере', 'info');
    return;
  }
  setDeliveryMapStatus('Определяю местоположение…');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      deliveryMapState.lat = lat;
      deliveryMapState.lon = lon;
      deliveryMapState.zoom = 15;
      selectDeliveryMapPoint(lat, lon);
    },
    () => {
      setDeliveryMapStatus('Не удалось получить геолокацию — выберите точку на карте вручную');
    },
    { enableHighAccuracy: true, timeout: 8000 },
  );
}

function setDeliveryMapOpen(open) {
  const panel = document.getElementById('delivery-map-panel');
  const toggle = document.getElementById('delivery-map-toggle');
  const toggleLabel = document.getElementById('delivery-map-toggle-label');
  const modalBox = document.querySelector('#modal-delivery .delivery-modal');
  const resultsEl = document.getElementById('delivery-map-results');
  if (!panel) return;

  panel.hidden = !open;
  if (toggle) toggle.setAttribute('aria-expanded', String(open));
  if (toggleLabel) toggleLabel.textContent = open ? 'Скрыть карту' : 'Указать на карте';
  if (modalBox) modalBox.classList.toggle('is-map-open', open);
  if (!open && resultsEl) resultsEl.hidden = true;

  if (open) {
    bindDeliveryMapEvents();
    const placeInput = document.getElementById('delivery-place');
    const searchInput = document.getElementById('delivery-map-search-input');
    const placeText = placeInput ? String(placeInput.value || '').trim() : '';
    const coords = parseCoordsFromPlaceText(placeText);
    if (coords) {
      deliveryMapState.lat = coords.lat;
      deliveryMapState.lon = coords.lon;
      deliveryMapState.pinLat = coords.lat;
      deliveryMapState.pinLon = coords.lon;
      deliveryMapState.zoom = 15;
      setDeliveryMapStatus(
        `Точка: ${coords.lat.toFixed(6)}, ${coords.lon.toFixed(6)}`,
        coords.lat,
        coords.lon,
      );
    } else if (searchInput && placeText && !searchInput.value) {
      searchInput.value = placeText;
    }
    requestAnimationFrame(renderDeliveryMap);
  }
}

function toggleDeliveryMap() {
  const panel = document.getElementById('delivery-map-panel');
  if (!panel) return;
  setDeliveryMapOpen(panel.hidden);
}

function openDeliveryModal(id) {
  const item = items.find((entry) => String(entry.id) === String(id));
  if (!item) {
    showToast('Закупка не найдена', 'error');
    return;
  }

  if (isDeliveryArrivedItem(item, actualFields)) {
    showToast('Доставка уже прибыла — изменение недоступно', 'info');
    return;
  }

  const dateKey = actualFields.deliveryDate;
  const placeKey = actualFields.deliveryPlace;
  if (!dateKey && !placeKey) {
    showToast('Не настроены поля CRM «Дата доставки» и «Место доставки»', 'error');
    return;
  }

  const form = document.getElementById('form-delivery');
  if (form) form.reset();

  const idInput = document.getElementById('delivery-id');
  if (idInput) idInput.value = String(id);

  const termInput = document.getElementById('delivery-term');
  if (termInput) {
    termInput.classList.remove('field-error');
    if (typeof window.attachDatePicker === 'function') window.attachDatePicker(termInput);
    termInput.value = dateKey ? deliveryDateToInput(item[dateKey]) : '';
  }

  const placeInput = document.getElementById('delivery-place');
  const rawPlace = placeKey ? deliveryValueToText(item[placeKey]) : '';
  const cleanPlace = stripDeliveryMarkers(rawPlace);
  const currentTerm = dateKey ? deliveryDateToInput(item[dateKey]) : '';
  const isAssigned = Boolean(currentTerm) && Boolean(cleanPlace);
  const isArrived = isDeliveryArrivedItem(item, actualFields);

  if (placeInput) {
    placeInput.classList.remove('field-error');
    placeInput.value = cleanPlace;
  }

  const statusBanner = document.getElementById('delivery-status-banner');
  const statusText = document.getElementById('delivery-status-text');
  const arrivedBtn = document.getElementById('delivery-arrived-btn');
  if (statusBanner) {
    statusBanner.hidden = !isAssigned;
    statusBanner.classList.toggle('is-arrived', isArrived);
  }
  if (statusText) {
    statusText.textContent = isArrived
      ? 'Доставка прибыла · ожидает подтверждения получения заказчиком'
      : 'Доставка назначена · отслеживается в пути';
  }
  if (arrivedBtn) {
    arrivedBtn.hidden = !isAssigned || isArrived;
  }

  const cancelBtn = document.getElementById('delivery-cancel-btn');
  if (cancelBtn) cancelBtn.hidden = !isAssigned;
  const cancelReason = document.getElementById('delivery-cancel-reason');
  if (cancelReason) cancelReason.value = '';
  toggleDeliveryCancelBox(false);

  deliveryMapState.pinLat = null;
  deliveryMapState.pinLon = null;
  const searchInput = document.getElementById('delivery-map-search-input');
  if (searchInput) searchInput.value = '';
  setDeliveryMapStatus('Нажмите на карту, чтобы выбрать точку доставки');
  setDeliveryMapOpen(false);

  const summary = document.getElementById('delivery-modal-summary');
  if (summary) summary.textContent = `Закупка №${id}`;

  const desc = document.getElementById('delivery-modal-desc');
  if (desc) {
    desc.textContent =
      (typeof getShortDesc === 'function' && getShortDesc(item)) || 'Срок и место доставки';
  }

  openModal('modal-delivery');
}

function toggleDeliveryCancelBox(open) {
  const box = document.getElementById('delivery-cancel-box');
  const trigger = document.getElementById('delivery-cancel-btn');
  if (!box) return;
  box.hidden = !open;
  if (trigger) {
    const idInput = document.getElementById('delivery-id');
    const id = idInput ? idInput.value : '';
    const item = items.find((entry) => String(entry.id) === String(id));
    const dateKey = actualFields.deliveryDate;
    const placeKey = actualFields.deliveryPlace;
    const assigned =
      item &&
      Boolean(dateKey && deliveryDateToInput(item[dateKey])) &&
      Boolean(placeKey && stripDeliveryMarkers(item[placeKey]));
    trigger.hidden = open || !assigned;
  }
  if (open) {
    const reasonEl = document.getElementById('delivery-cancel-reason');
    if (reasonEl) reasonEl.focus();
  }
}

function syncViewsAfterDeliveryChange(id) {
  render();
  if (currentView === 'grid' && window.NovaScene3D) {
    if (typeof window.NovaScene3D.sync === 'function') window.NovaScene3D.sync();
  }
  const viewModal = document.getElementById('modal-view');
  if (
    viewModal &&
    viewModal.style.display === 'flex' &&
    typeof openViewModal === 'function' &&
    String(typeof activePurchaseId !== 'undefined' ? activePurchaseId : '') === String(id)
  ) {
    openViewModal(id);
  }
}

function submitDelivery(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();

  const idInput = document.getElementById('delivery-id');
  const termInput = document.getElementById('delivery-term');
  const placeInput = document.getElementById('delivery-place');
  const id = idInput ? idInput.value : '';
  const term = termInput ? termInput.value : '';
  const place = stripDeliveryMarkers(placeInput ? placeInput.value : '');

  if (!term) {
    showToast('Укажите срок доставки', 'error');
    if (termInput) {
      termInput.classList.add('field-error');
      termInput.focus();
    }
    return;
  }
  if (typeof window.isPastDateISO === 'function' && window.isPastDateISO(term)) {
    showToast('Нельзя указать дату в прошлом', 'error');
    if (termInput) {
      termInput.classList.add('field-error');
      termInput.focus();
    }
    return;
  }
  if (!place) {
    showToast('Укажите место доставки', 'error');
    if (placeInput) {
      placeInput.classList.add('field-error');
      placeInput.focus();
    }
    return;
  }

  const item = items.find((entry) => String(entry.id) === String(id));
  if (!item) {
    showToast('Закупка не найдена', 'error');
    return;
  }

  if (isDeliveryArrivedItem(item, actualFields)) {
    showToast('Доставка уже прибыла — изменение недоступно', 'info');
    closeModal('modal-delivery');
    return;
  }

  const prevTerm = actualFields.deliveryDate
    ? deliveryDateToInput(item[actualFields.deliveryDate])
    : '';
  const prevPlace = actualFields.deliveryPlace
    ? stripDeliveryMarkers(item[actualFields.deliveryPlace])
    : '';
  const wasAssigned = Boolean(prevTerm && prevPlace);

  // Только поля доставки: stageId сюда не попадает (см. buildDeliveryUpdate).
  const fields = buildDeliveryUpdate(item, { term, place }, { actualFields });
  if (actualFields.deliveryArrived) {
    fields[actualFields.deliveryArrived] = 'N';
  }
  if (!Object.keys(fields).length) {
    showToast('Поля доставки не настроены в CRM', 'error');
    return;
  }

  logAction('Сохранение доставки...', 'info');
  BX24.callMethod('crm.item.update', { entityTypeId: ENTITY_TYPE_ID, id: id, fields }, (res) => {
    if (res.error()) {
      logAction('Ошибка сохранения доставки: ' + getApiErrorMessage(res), 'error');
      showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
      return;
    }

    Object.keys(fields).forEach((key) => {
      item[key] = fields[key];
    });
    closeModal('modal-delivery');
    logAction(wasAssigned ? 'Параметры доставки обновлены' : 'Доставка назначена', 'success');
    showToast(wasAssigned ? 'Параметры доставки обновлены' : 'Доставка назначена', 'success');
    if (typeof window.notifyDeliveryScheduled === 'function') {
      try {
        window.notifyDeliveryScheduled(item, { term, place, isUpdate: wasAssigned });
      } catch (err) {}
    }
    if (typeof window.groupStatusNotify === 'function') {
      try {
        window.groupStatusNotify(
          item,
          wasAssigned ? 'delivery_updated' : 'delivery_scheduled',
          'group_delivery_sched_' + item.id + '_' + term,
          null,
          { term, place },
        );
      } catch (err) {}
    }
    syncViewsAfterDeliveryChange(id);
  });
}

function markDeliveryArrived(id) {
  const item = items.find((entry) => String(entry.id) === String(id));
  if (!item) {
    showToast('Закупка не найдена', 'error');
    return;
  }
  const term = actualFields.deliveryDate
    ? deliveryDateToInput(item[actualFields.deliveryDate])
    : '';
  const place = actualFields.deliveryPlace
    ? stripDeliveryMarkers(item[actualFields.deliveryPlace])
    : '';
  if (!term || !place) {
    showToast('Сначала укажите срок и место доставки', 'error');
    openDeliveryModal(id);
    return;
  }
  if (isDeliveryArrivedItem(item, actualFields)) {
    showToast('Прибытие доставки уже отмечено', 'info');
    return;
  }

  if (typeof openActionModal === 'function') {
    openActionModal(item.id, 'mark_delivery_arrived');
    return;
  }
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    if (!window.confirm(`Подтвердить, что доставка по закупке №${item.id} пришла?`)) return;
  }
  executeMarkDeliveryArrived(item.id, '');
}

async function executeMarkDeliveryArrived(id, comment) {
  const item = items.find((entry) => String(entry.id) === String(id));
  if (!item) {
    showToast('Закупка не найдена', 'error');
    return;
  }
  const term = actualFields.deliveryDate
    ? deliveryDateToInput(item[actualFields.deliveryDate])
    : '';
  const place = actualFields.deliveryPlace
    ? stripDeliveryMarkers(item[actualFields.deliveryPlace])
    : '';
  if (!term || !place) {
    showToast('Сначала укажите срок и место доставки', 'error');
    openDeliveryModal(id);
    return;
  }
  if (isDeliveryArrivedItem(item, actualFields)) {
    showToast('Прибытие доставки уже отмечено', 'info');
    return;
  }

  const fields = buildDeliveryArrivedUpdate(item, { actualFields });
  const cleanComment = String(comment || '').trim();
  if (cleanComment) {
    if (
      typeof window !== 'undefined' &&
      window.PurchaseCommentsUI &&
      typeof window.PurchaseCommentsUI.buildActionCommentFields === 'function'
    ) {
      const commentFields = await window.PurchaseCommentsUI.buildActionCommentFields(
        item,
        cleanComment,
        { targetStageId: item.stageId, action: 'mark_delivery_arrived' },
      );
      Object.assign(fields, commentFields);
    } else if (actualFields.comment && fieldDefs[actualFields.comment]) {
      fields[actualFields.comment] = cleanComment;
    }
  }
  if (!Object.keys(fields).length) {
    showToast('Поля доставки не настроены в CRM', 'error');
    return;
  }

  logAction('Отметка прибытия доставки...', 'info');
  BX24.callMethod(
    'crm.item.update',
    { entityTypeId: ENTITY_TYPE_ID, id: item.id, fields },
    (res) => {
      if (res.error()) {
        logAction('Ошибка отметки прибытия доставки: ' + getApiErrorMessage(res), 'error');
        showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
        return;
      }

      Object.keys(fields).forEach((key) => {
        item[key] = fields[key];
      });
      closeModal('modal-delivery');
      logAction('Доставка отмечена как прибывшая', 'success');
      showToast('Доставка пришла — заказчик может подтвердить получение', 'success');
      if (typeof window.notifyDeliveryArrived === 'function') {
        try {
          window.notifyDeliveryArrived(item, { term, place });
        } catch (err) {}
      }
      if (typeof window.groupStatusNotify === 'function') {
        try {
          window.groupStatusNotify(
            item,
            'delivery_arrived',
            'group_delivery_arrived_' + item.id + '_' + term,
            null,
            { term, place },
          );
        } catch (err) {}
      }
      syncViewsAfterDeliveryChange(item.id);
    },
  );
}

function markDeliveryArrivedFromModal() {
  const idInput = document.getElementById('delivery-id');
  const id = idInput ? idInput.value : '';
  if (!id) return;
  markDeliveryArrived(id);
}

function cancelDelivery(id, reason) {
  const item = items.find((entry) => String(entry.id) === String(id));
  if (!item) {
    showToast('Закупка не найдена', 'error');
    return;
  }
  if (isDeliveryArrivedItem(item, actualFields)) {
    showToast('Доставка уже прибыла — отмена недоступна', 'info');
    closeModal('modal-delivery');
    return;
  }
  const fields = buildDeliveryCancelUpdate(item, { actualFields });
  if (!Object.keys(fields).length) {
    showToast('Поля доставки не настроены в CRM', 'error');
    return;
  }
  const cleanReason = String(reason || '').trim();
  logAction('Отмена доставки...', 'info');
  BX24.callMethod(
    'crm.item.update',
    { entityTypeId: ENTITY_TYPE_ID, id: item.id, fields },
    (res) => {
      if (res.error()) {
        logAction('Ошибка отмены доставки: ' + getApiErrorMessage(res), 'error');
        showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
        return;
      }

      Object.keys(fields).forEach((key) => {
        item[key] = fields[key];
      });
      closeModal('modal-delivery');
      logAction('Доставка отменена', 'success');
      showToast('Доставка отменена', 'success');
      if (typeof window.notifyDeliveryCancelled === 'function') {
        try {
          window.notifyDeliveryCancelled(item, { reason: cleanReason });
        } catch (err) {}
      }
      if (typeof window.groupStatusNotify === 'function') {
        try {
          window.groupStatusNotify(
            item,
            'delivery_cancelled',
            'group_delivery_cancel_' + item.id + '_' + Math.floor(Date.now() / 60000),
            null,
            { reason: cleanReason },
          );
        } catch (err) {}
      }
      syncViewsAfterDeliveryChange(item.id);
    },
  );
}

function confirmCancelDelivery() {
  const idInput = document.getElementById('delivery-id');
  const reasonInput = document.getElementById('delivery-cancel-reason');
  const id = idInput ? idInput.value : '';
  if (!id) return;
  cancelDelivery(id, reasonInput ? reasonInput.value : '');
}

function autoPostponeDelayedDeliveries(itemsList) {
  if (typeof BX24 === 'undefined' || !b24Ready || !Array.isArray(itemsList) || !itemsList.length) {
    return;
  }
  const todayISO =
    typeof window.getTodayISO === 'function'
      ? window.getTodayISO()
      : deliveryDateToInput(new Date());
  if (!todayISO) return;

  const updates = [];
  itemsList.forEach((item) => {
    if (!item || !item.id) return;
    const st = typeof spStages !== 'undefined' && spStages ? spStages[item.stageId] : null;
    const stageName = (st && st.name) || '';
    const upd = computeDelayedDeliveryUpdate(item, todayISO, actualFields, stageName);
    if (!upd) return;
    const guardKey = `${item.id}:${upd.prevTerm}`;
    if (deliveryAutoDelayProcessed.has(guardKey)) return;
    deliveryAutoDelayProcessed.add(guardKey);
    updates.push({ item, upd, guardKey });
  });

  if (!updates.length) return;

  let pending = updates.length;
  let updatedCount = 0;

  updates.forEach(({ item, upd, guardKey }) => {
    BX24.callMethod(
      'crm.item.update',
      { entityTypeId: ENTITY_TYPE_ID, id: item.id, fields: upd.fields },
      (res) => {
        pending -= 1;
        if (res && !res.error()) {
          Object.keys(upd.fields).forEach((key) => {
            item[key] = upd.fields[key];
          });
          updatedCount += 1;
          logAction(
            `Задержка доставки по закупке №${item.id}: срок перенесён на ${upd.newTerm} (+${DELIVERY_DELAY_SHIFT_DAYS} дн.)`,
            'info',
          );
          if (typeof window.notifyDeliveryDelayed === 'function') {
            try {
              window.notifyDeliveryDelayed(item, {
                prevTerm: upd.prevTerm,
                newTerm: upd.newTerm,
                place: upd.place,
              });
            } catch (err) {}
          }
          if (typeof window.groupStatusNotify === 'function') {
            try {
              window.groupStatusNotify(
                item,
                'delivery_delayed',
                'group_delivery_delay_' + item.id + '_' + upd.newTerm,
                null,
                { prevTerm: upd.prevTerm, term: upd.newTerm, place: upd.place },
              );
            } catch (err) {}
          }
        } else {
          deliveryAutoDelayProcessed.delete(guardKey);
        }
        if (pending === 0 && updatedCount > 0) {
          render();
          if (currentView === 'grid' && window.NovaScene3D) {
            if (typeof window.NovaScene3D.sync === 'function') window.NovaScene3D.sync();
          }
        }
      },
    );
  });
}

window.openDeliveryModal = openDeliveryModal;
window.submitDelivery = submitDelivery;
window.toggleDeliveryMap = toggleDeliveryMap;
window.zoomDeliveryMap = zoomDeliveryMap;
window.searchDeliveryMapAddress = searchDeliveryMapAddress;
window.locateDeliveryMap = locateDeliveryMap;
window.toggleDeliveryCancelBox = toggleDeliveryCancelBox;
window.markDeliveryArrived = markDeliveryArrived;
window.executeMarkDeliveryArrived = executeMarkDeliveryArrived;
window.markDeliveryArrivedFromModal = markDeliveryArrivedFromModal;
window.cancelDelivery = cancelDelivery;
window.confirmCancelDelivery = confirmCancelDelivery;
window.autoPostponeDelayedDeliveries = autoPostponeDelayedDeliveries;
window.stripDeliveryMarkers = stripDeliveryMarkers;
window.isDeliveryArrivedItem = isDeliveryArrivedItem;
window.buildDeliveryArrivedUpdate = buildDeliveryArrivedUpdate;
window.buildDeliveryCancelUpdate = buildDeliveryCancelUpdate;
window.computeDelayedDeliveryUpdate = computeDelayedDeliveryUpdate;
