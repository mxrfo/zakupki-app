// js/ui/modals/upload.js — Модалка загрузки входящего счёта

function openUploadModal(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  const stage = spStages[item.stageId];
  const stName = stage ? stage.name.toLowerCase().replace(/ё/g, 'е') : '';
  if (!stName.includes('загрузка')) {
    showToast('Счёт уже передан экономисту — загрузка/замена недоступна', 'info');
    return;
  }
  document.getElementById('form-upload').reset();
  document.getElementById('upload-id').value = id;
  const nameDisplay = document.getElementById('file-name-display');
  const fileInput = document.getElementById('upload-file');
  const fileInfo = getFileInfo(item, actualFields.fileInvoice);
  if (fileInfo && fileInfo.url) {
    nameDisplay.innerText = 'Уже загружен: ' + fileInfo.name + ' (можно заменить)';
    nameDisplay.style.color = '#10b981';
  } else {
    nameDisplay.innerText = 'Нажмите, чтобы выбрать файл';
    nameDisplay.style.color = '#0f172a';
  }

  const modal = document.querySelector('#modal-upload .modal');
  if (modal) modal.style.borderTop = `6px solid ${stage ? stage.color : '#64748b'}`;
  const uploadDeadline = document.getElementById('upload-deadline');
  if (uploadDeadline) {
    if (typeof window.attachDatePicker === 'function') window.attachDatePicker(uploadDeadline);
    uploadDeadline.classList.remove('field-error');
    if (item[actualFields.deadlinePay]) {
      uploadDeadline.value = String(item[actualFields.deadlinePay]).split('T')[0];
    }
  }
  document.getElementById('modal-upload').style.display = 'flex';
}

function submitUpload(e) {
  e.preventDefault();
  const id = document.getElementById('upload-id').value;
  const fileInput = document.getElementById('upload-file');
  const deadlineEl = document.getElementById('upload-deadline');
  const deadline = deadlineEl ? deadlineEl.value : '';
  const item = items.find((i) => i.id == id);
  const existingFile = item ? getFileInfo(item, actualFields.fileInvoice) : null;
  const hasNewFile = fileInput.files.length > 0;

  if (!hasNewFile && !existingFile) return showToast('Выберите файл счёта', 'error');
  if (!deadline) {
    if (deadlineEl) {
      deadlineEl.classList.add('field-error');
      deadlineEl.focus();
    }
    return showToast('Укажите крайний срок оплаты', 'error');
  }
  if (typeof window.isPastDateISO === 'function' && window.isPastDateISO(deadline)) {
    if (deadlineEl) {
      deadlineEl.classList.add('field-error');
      deadlineEl.focus();
    }
    return showToast('Нельзя указать дату в прошлом', 'error');
  }

  const doUpdate = (filePayload) => {
    const targetStageId = getStageIdByName('обработка');
    const fields = { [actualFields.deadlinePay]: deadline };
    if (filePayload) fields[actualFields.fileInvoice] = filePayload;
    if (targetStageId) fields.stageId = targetStageId;

    logAction('Сохранение счёта...', 'info');
    BX24.callMethod(
      'crm.item.update',
      { entityTypeId: ENTITY_TYPE_ID, id: id, fields: fields },
      (res) => {
        if (res.error()) {
          logAction('Ошибка загрузки счёта: ' + getApiErrorMessage(res), 'error');
          showToast('Ошибка: ' + getApiErrorMessage(res), 'error');
          return;
        }
        logAction('Счёт загружен', 'success');
        if (item) {
          if (filePayload) item[actualFields.fileInvoice] = filePayload;
          item[actualFields.deadlinePay] = deadline;
          if (targetStageId) item.stageId = targetStageId;
        }
        // ✅ FIX: Убран лишний crm.item.get — используем локальный item
        try {
          // ✅ FIX: Уведомление уходит экономисту (руководителю econ-отдела), а не просто руководителю отдела закупки
          const deptVal = item[actualFields.dept];
          const deptId = String(Array.isArray(deptVal) ? deptVal[0] : deptVal || '');
          let econId = null;
          if (settings.econDepts && settings.econDepts.includes(deptId)) {
            econId = settings.deptHeads[deptId] ? parseInt(settings.deptHeads[deptId], 10) : null;
            if (!econId) {
              const d = departments.find((x) => String(x.ID) === deptId);
              if (d && d.UF_HEAD) econId = parseInt(d.UF_HEAD, 10);
            }
          }
          if (!econId) econId = resolveDeptHeadId(item, true); // fallback

          if (econId) notifyInvoiceUploaded(econId, item);
        } catch (e) {
          logAction('Ошибка уведомления по счёту: ' + e.message, 'error');
        }
        try {
          groupStatusNotify(item, 'invoice_received');
        } catch (e) {
          logAction('Ошибка группового статуса по счёту: ' + e.message, 'error');
        }
        closeModal('modal-upload');
        invalidateSuggestions();
        loadAllData();
      },
    );
  };

  const ALLOWED_INVOICE_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg', '.webp'];
  function hasAllowedInvoiceSignature(bytes) {
    if (!bytes || bytes.length < 4) return false;
    // PDF: %PDF-
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      return true;
    }
    // PNG: 89 50 4E 47
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return true;
    }
    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return true;
    }
    // WebP: RIFF....WEBP
    if (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return true;
    }
    return false;
  }

  if (hasNewFile) {
    const file = fileInput.files[0];
    const lowerName = String(file.name || '').toLowerCase();
    const hasAllowedExt = ALLOWED_INVOICE_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!hasAllowedExt) {
      return showToast('Допустимы только файлы PDF, PNG, JPG или WebP', 'error');
    }
    // ✅ FIX: Лимит размера файла (10 МБ)
    if (file.size > 10 * 1024 * 1024) {
      return showToast('Файл слишком большой (макс. 10 МБ)', 'error');
    }
    logAction('Чтение файла...', 'info');
    const reader = new FileReader();
    // ✅ FIX: Обработка ошибки чтения файла
    reader.onerror = function () {
      showToast('Ошибка чтения файла', 'error');
      logAction('FileReader error', 'error');
    };
    reader.onload = function (evt) {
      const dataUrl = String((evt.target && evt.target.result) || '');
      const base64 = dataUrl.split(',')[1] || '';
      try {
        const bin = atob(base64.slice(0, 32));
        const headBytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) headBytes[i] = bin.charCodeAt(i);
        if (!hasAllowedInvoiceSignature(headBytes)) {
          showToast('Содержимое файла не похоже на PDF или изображение', 'error');
          return;
        }
      } catch (sigErr) {
        showToast('Не удалось проверить формат файла', 'error');
        return;
      }
      doUpdate([[file.name, base64]]);
    };
    reader.readAsDataURL(file);
  } else {
    doUpdate(null);
  }
}

window.openUploadModal = openUploadModal;
window.submitUpload = submitUpload;
