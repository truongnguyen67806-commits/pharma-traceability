'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const state = { medicines: [], activeView: 'dashboard', activeOperation: 'register', loading: false };

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function pick(object, ...names) {
  if (!object || typeof object !== 'object') return undefined;
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(object, name) && object[name] !== undefined && object[name] !== null) {
      return object[name];
    }
  }
  const entries = Object.entries(object);
  for (const name of names) {
    const found = entries.find(([key]) => key.toLowerCase() === String(name).toLowerCase());
    if (found && found[1] !== undefined && found[1] !== null) return found[1];
  }
  return undefined;
}

function medicineList(data) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    for (const key of ['medicines', 'records', 'items', 'data']) {
      if (Array.isArray(data[key])) return data[key];
    }
  }
  return [];
}

async function api(url, options = {}) {
  const headers = { Accept: 'application/json', ...(options.headers || {}) };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, { ...options, headers });
  const raw = await response.text();
  let data = {};
  if (raw) {
    try { data = JSON.parse(raw); }
    catch { data = raw; }
  }
  if (!response.ok) {
    const message = data && typeof data === 'object'
      ? (data.error || data.message || data.details || `Yêu cầu thất bại (${response.status})`)
      : (data || `Yêu cầu thất bại (${response.status})`);
    throw new Error(String(message));
  }
  return data;
}

function toast(message, type = 'success') {
  const region = $('#toastRegion');
  if (!region) return;
  const item = document.createElement('div');
  item.className = `toast ${type === 'error' ? 'error' : ''}`;
  item.textContent = message;
  region.appendChild(item);
  window.setTimeout(() => item.remove(), 3800);
}

function showFeedback(selector, message, type = 'success', data = null) {
  const box = $(selector);
  if (!box) return;
  const icon = type === 'success' ? '✓' : (type === 'error' ? '!' : 'i');
  const details = data === null ? '' : `<details><summary>Xem phản hồi chi tiết</summary><pre>${escapeHtml(JSON.stringify(data, null, 2))}</pre></details>`;
  box.innerHTML = `<div class="feedback-card ${type}"><span class="feedback-icon">${icon}</span><div><strong>${escapeHtml(message)}</strong>${details}</div></div>`;
}

function clearFeedback(selector) {
  const box = $(selector);
  if (box) box.innerHTML = '';
}

function setConnection(connected, text) {
  const status = $('#status');
  const dot = $('#sidebarDot');
  if (status) {
    status.classList.toggle('disconnected', !connected);
    status.innerHTML = `<span class="connection-dot"></span><span>${escapeHtml(text || (connected ? 'Fabric: Đã kết nối' : 'Fabric: Mất kết nối'))}</span>`;
  }
  if (dot) dot.classList.toggle('connected', connected);
}

function getSerial(medicine) {
  return pick(medicine, 'SerialNumber', 'serialNumber', 'serial', 'id') ?? '—';
}
function getStatus(medicine) {
  return String(pick(medicine, 'Status', 'status', 'state') ?? 'UNKNOWN').toUpperCase();
}
function getName(medicine) {
  return pick(medicine, 'ProductName', 'productName', 'name') ?? 'Chưa có tên';
}
function getBatch(medicine) {
  return pick(medicine, 'BatchNumber', 'batchNumber', 'batch') ?? '—';
}
function getManufacturer(medicine) {
  return pick(medicine, 'Manufacturer', 'manufacturer') ?? '—';
}
function getExpiry(medicine) {
  return pick(medicine, 'ExpiryDate', 'expiryDate', 'expiry') ?? '—';
}
function getOwner(medicine) {
  return pick(medicine, 'CurrentOwner', 'currentOwner', 'owner') ?? '—';
}

function statusInfo(value) {
  const status = String(value || 'UNKNOWN').toUpperCase();
  const map = {
    VALID: ['Hợp lệ', 'status-valid'],
    RECALLED: ['Đã thu hồi', 'status-recalled'],
    EXPIRED: ['Đã hết hạn', 'status-expired'],
    INVALID: ['Không hợp lệ', 'status-invalid'],
    UNKNOWN: ['Chưa xác định', 'status-invalid']
  };
  return map[status] || [status, 'status-invalid'];
}

function statusBadge(value) {
  const [label, className] = statusInfo(value);
  return `<span class="status-badge ${className}">${escapeHtml(label)}</span>`;
}

function formatDate(value) {
  if (!value || value === '—') return '—';
  const text = String(value);
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? text : date.toLocaleDateString('vi-VN');
}

function renderStats() {
  const all = state.medicines;
  const counts = {
    total: all.length,
    valid: all.filter(item => getStatus(item) === 'VALID').length,
    recalled: all.filter(item => getStatus(item) === 'RECALLED').length,
    expired: all.filter(item => getStatus(item) === 'EXPIRED').length
  };
  $('#stats').innerHTML = `
    <article class="stat-card"><span class="stat-icon blue">▤</span><div class="stat-label">Tổng số thuốc</div><div class="stat-value">${counts.total}</div><div class="stat-note">Tổng hồ sơ đã ghi nhận</div></article>
    <article class="stat-card"><span class="stat-icon green">✓</span><div class="stat-label">Thuốc hợp lệ</div><div class="stat-value">${counts.valid}</div><div class="stat-note">Trạng thái VALID</div></article>
    <article class="stat-card"><span class="stat-icon orange">!</span><div class="stat-label">Đã thu hồi</div><div class="stat-value">${counts.recalled}</div><div class="stat-note">Trạng thái RECALLED</div></article>
    <article class="stat-card"><span class="stat-icon red">◷</span><div class="stat-label">Đã hết hạn</div><div class="stat-value">${counts.expired}</div><div class="stat-note">Trạng thái EXPIRED</div></article>`;

  const other = Math.max(0, counts.total - counts.valid - counts.recalled - counts.expired);
  const series = [
    ['Hợp lệ', counts.valid, 'valid'],
    ['Đã thu hồi', counts.recalled, 'recalled'],
    ['Đã hết hạn', counts.expired, 'expired'],
    ['Khác / chưa xác định', other, 'other']
  ];
  $('#distribution').innerHTML = series.map(([label, count, key]) => {
    const width = counts.total ? (count / counts.total) * 100 : 0;
    return `<div class="distribution-row"><div class="distribution-info"><span>${label}</span><strong>${count} <small>(${Math.round(width)}%)</small></strong></div><div class="bar-track"><div class="bar-fill ${key}" style="width:${width}%"></div></div></div>`;
  }).join('');
  $('#lastUpdated').textContent = `Cập nhật lúc ${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;
}

function renderRecent() {
  const list = [...state.medicines].slice(-6).reverse();
  const body = $('#recentBody');
  if (!list.length) {
    body.innerHTML = '<tr><td colspan="3" class="table-empty">Chưa có dữ liệu thuốc.</td></tr>';
    return;
  }
  body.innerHTML = list.map(item => `<tr>
    <td><strong>${escapeHtml(getSerial(item))}</strong></td>
    <td>${escapeHtml(getName(item))}</td>
    <td>${statusBadge(getStatus(item))}</td>
  </tr>`).join('');
}

function matchesFilter(item, query, selectedStatus) {
  if (selectedStatus !== 'ALL' && getStatus(item) !== selectedStatus) return false;
  if (!query) return true;
  const searchable = [getSerial(item), getName(item), getBatch(item), getManufacturer(item), getOwner(item)]
    .join(' ').toLocaleLowerCase('vi');
  return searchable.includes(query.toLocaleLowerCase('vi'));
}

function renderInventory() {
  const query = ($('#inventorySearch')?.value || '').trim();
  const selectedStatus = $('#statusFilter')?.value || 'ALL';
  const list = state.medicines.filter(item => matchesFilter(item, query, selectedStatus));
  $('#inventoryCount').textContent = `${list.length} / ${state.medicines.length} kết quả`;
  const body = $('#inventoryBody');
  if (!list.length) {
    body.innerHTML = '<tr><td colspan="7" class="table-empty">Không tìm thấy dược phẩm phù hợp.</td></tr>';
    return;
  }
  body.innerHTML = list.map(item => {
    const serial = String(getSerial(item));
    const encoded = escapeHtml(encodeURIComponent(serial));
    return `<tr>
      <td><strong>${escapeHtml(serial)}</strong></td>
      <td>${escapeHtml(getName(item))}</td>
      <td>${escapeHtml(getBatch(item))}</td>
      <td>${escapeHtml(getManufacturer(item))}</td>
      <td>${escapeHtml(formatDate(getExpiry(item)))}</td>
      <td>${statusBadge(getStatus(item))}</td>
      <td><div class="row-actions"><button class="row-action" type="button" data-action="trace" data-serial="${encoded}" title="Xem hồ sơ và lịch sử">Chi tiết</button><button class="row-action" type="button" data-action="transfer" data-serial="${encoded}" title="Chuyển giao thuốc">Giao</button><button class="row-action" type="button" data-action="recall" data-serial="${encoded}" title="Thu hồi thuốc">Thu hồi</button></div></td>
    </tr>`;
  }).join('');
}

async function refreshData(showMessage = false) {
  if (state.loading) return;
  state.loading = true;
  const refreshButton = $('#refreshButton');
  if (refreshButton) refreshButton.disabled = true;
  try {
    const [health, medicines] = await Promise.all([
      api('/api/health'),
      api('/api/medicines')
    ]);
    state.medicines = medicineList(medicines);
    const fabricReady = health?.ok !== false;
    setConnection(fabricReady, fabricReady ? 'Fabric: Đã kết nối' : 'Fabric: Chưa sẵn sàng');
    renderStats();
    renderRecent();
    renderInventory();
    if (showMessage) toast('Dữ liệu đã được làm mới.');
  } catch (error) {
    setConnection(false, 'Fabric: Mất kết nối');
    $('#distribution').innerHTML = `<div class="empty-state">Không tải được dữ liệu: ${escapeHtml(error.message)}</div>`;
    $('#recentBody').innerHTML = `<tr><td colspan="3" class="table-empty">${escapeHtml(error.message)}</td></tr>`;
    $('#inventoryBody').innerHTML = `<tr><td colspan="7" class="table-empty">${escapeHtml(error.message)}</td></tr>`;
    if (!state.medicines.length) {
      $('#stats').innerHTML = `<article class="stat-card"><div class="stat-label">Không tải được dữ liệu</div><div class="stat-note">${escapeHtml(error.message)}</div></article>`;
    }
    if (showMessage) toast(`Không thể làm mới: ${error.message}`, 'error');
  } finally {
    state.loading = false;
    if (refreshButton) refreshButton.disabled = false;
  }
}

const viewTitles = {
  dashboard: 'Tổng quan',
  inventory: 'Danh sách thuốc',
  operations: 'Nghiệp vụ thuốc',
  trace: 'Truy xuất & lịch sử'
};

function navigate(viewName) {
  if (!viewTitles[viewName]) return;
  state.activeView = viewName;
  $$('.view').forEach(view => {
    const active = view.id === `view-${viewName}`;
    view.classList.toggle('active', active);
    view.hidden = !active;
  });
  $$('.nav-link').forEach(button => button.classList.toggle('active', button.dataset.view === viewName));
  $('#pageTitle').textContent = viewTitles[viewName];
  if (viewName === 'inventory') renderInventory();
}

function openOperation(operation, serial = '') {
  const allowed = ['register', 'verify', 'transfer', 'recall'];
  const chosen = allowed.includes(operation) ? operation : 'register';
  navigate('operations');
  state.activeOperation = chosen;
  $$('.operation-tab').forEach(tab => {
    const active = tab.dataset.operationTab === chosen;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  $$('.operation-pane').forEach(pane => {
    const active = pane.id === `operation-${chosen}`;
    pane.classList.toggle('active', active);
    pane.hidden = !active;
  });
  const serialInput = $(`#${chosen}Form [name="serialNumber"]`);
  if (serialInput && serial) serialInput.value = serial;
  const form = $(`#${chosen}Form`);
  if (form) form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderMedicineDetail(medicine) {
  const fields = [
    ['Mã thuốc', getSerial(medicine)],
    ['Tên dược phẩm', getName(medicine)],
    ['Số lô', getBatch(medicine)],
    ['Nhà sản xuất', getManufacturer(medicine)],
    ['Hạn sử dụng', formatDate(getExpiry(medicine))],
    ['Chủ sở hữu hiện tại', getOwner(medicine)],
    ['Trạng thái', statusInfo(getStatus(medicine))[0]],
    ['Lý do thu hồi', pick(medicine, 'RecallReason', 'recallReason') ?? '—'],
    ['Mã giao dịch tạo', pick(medicine, 'CreatedAtTx', 'createdAtTx') ?? '—']
  ];
  $('#medicineDetail').innerHTML = fields.map(([label, value]) => `<div class="detail-item"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('');
  $('#traceStatus').innerHTML = statusBadge(getStatus(medicine));
}

function formatHistoryTimestamp(value) {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'object') {
    const seconds = value.seconds ?? value.Seconds ?? value.low;
    if (seconds !== undefined && Number.isFinite(Number(seconds))) {
      return new Date(Number(seconds) * 1000).toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh', hour12: false
      });
    }
    return '—';
  }
  const text = String(value);
  const vietnameseDate = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(.*))?$/);
  if (vietnameseDate) {
    const [, day, month, year, time = ''] = vietnameseDate;
    return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}${time ? ` ${time}` : ''}`;
  }
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? text : date.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh', hour12: false
  });
}

function renderHistory(history) {
  const container = $('#history');
  if (!Array.isArray(history) || history.length === 0) {
    container.innerHTML = '<div class="empty-state">Chưa có dữ liệu lịch sử cho mã thuốc này.</div>';
    return;
  }
  const rows = history.map((entry, index) => {
    const value = pick(entry, 'value', 'Value', 'record', 'Record') || entry;
    const txId = pick(entry, 'txId', 'TxID', 'transactionId', 'txID') || '—';
    const timestamp = formatHistoryTimestamp(pick(entry, 'timestamp', 'Timestamp', 'time', 'date'));
    const owner = pick(value, 'CurrentOwner', 'currentOwner', 'owner', 'Owner') || '—';
    const status = pick(value, 'Status', 'status', 'state') || '—';
    const serial = pick(value, 'SerialNumber', 'serialNumber') || '';
    const shortId = String(txId).length > 28 ? `${String(txId).slice(0, 12)}…${String(txId).slice(-8)}` : txId;
    return `<tr><td>${index + 1}</td><td><strong>${escapeHtml(shortId)}</strong></td><td>${escapeHtml(timestamp)}</td><td>${escapeHtml(owner)}</td><td>${status === '—' ? '—' : statusBadge(status)}</td></tr>`;
  }).join('');
  container.innerHTML = `<div class="table-wrap"><table class="data-table history-table"><thead><tr><th>#</th><th>Mã giao dịch</th><th>Thời gian</th><th>Chủ sở hữu</th><th>Trạng thái</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

async function lookupMedicine(serial) {
  const cleanSerial = String(serial || '').trim();
  if (!cleanSerial) {
    showFeedback('#lookupMsg', 'Vui lòng nhập mã thuốc cần tra cứu.', 'error');
    return;
  }
  const submitButton = $('#lookupForm button[type="submit"]');
  const oldText = submitButton?.innerHTML;
  if (submitButton) { submitButton.disabled = true; submitButton.textContent = 'Đang truy xuất...'; }
  clearFeedback('#lookupMsg');
  $('#traceResult').hidden = true;
  try {
    const medicine = await api(`/api/medicines/${encodeURIComponent(cleanSerial)}`);
    renderMedicineDetail(medicine);
    $('#traceResult').hidden = false;
    try {
      const history = await api(`/api/medicines/${encodeURIComponent(cleanSerial)}/history`);
      renderHistory(history);
    } catch (historyError) {
      $('#history').innerHTML = `<div class="empty-state">Đã tải hồ sơ thuốc nhưng chưa lấy được lịch sử: ${escapeHtml(historyError.message)}</div>`;
    }
    showFeedback('#lookupMsg', 'Đã tìm thấy hồ sơ thuốc trên hệ thống.', 'success');
  } catch (error) {
    showFeedback('#lookupMsg', `Không thể truy xuất: ${error.message}`, 'error');
    $('#traceResult').hidden = true;
  } finally {
    if (submitButton) { submitButton.disabled = false; submitButton.innerHTML = oldText || 'Truy xuất →'; }
  }
}

function bindForm(formId, endpoint, feedbackId, options = {}) {
  const form = $(`#${formId}`);
  if (!form) return;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const values = Object.fromEntries(new FormData(form).entries());
    if (options.confirm && !window.confirm(options.confirm)) return;
    const submitButton = form.querySelector('button[type="submit"]');
    const oldHtml = submitButton?.innerHTML;
    if (submitButton) { submitButton.disabled = true; submitButton.textContent = 'Đang xử lý...'; }
    clearFeedback(feedbackId);
    try {
      const result = await api(endpoint, { method: 'POST', body: JSON.stringify(values) });
      let type = 'success';
      let message = options.successMessage || 'Thao tác đã được gửi thành công.';
      if (options.isVerify) {
        const valid = result?.valid === true || result?.Valid === true;
        type = valid ? 'success' : 'info';
        message = valid ? 'Thuốc hợp lệ. Thông tin xác thực khớp với dữ liệu hệ thống.' : 'Kết quả xác thực: thuốc chưa được xác nhận hợp lệ.';
      }
      showFeedback(feedbackId, message, type, result);
      toast(type === 'info' ? 'Đã nhận kết quả xác thực.' : (options.toastMessage || 'Giao dịch đã được xử lý thành công.'), type === 'error' ? 'error' : 'success');
      if (!options.isVerify) {
        form.reset();
        await refreshData(false);
      }
    } catch (error) {
      showFeedback(feedbackId, `Không thể thực hiện thao tác: ${error.message}`, 'error');
      toast(`Thao tác thất bại: ${error.message}`, 'error');
    } finally {
      if (submitButton) { submitButton.disabled = false; submitButton.innerHTML = oldHtml || 'Xác nhận'; }
    }
  });
  form.addEventListener('reset', () => window.setTimeout(() => clearFeedback(feedbackId), 0));
}

function bindEvents() {
  document.addEventListener('click', event => {
    const viewTrigger = event.target.closest('[data-view], [data-go]');
    if (viewTrigger) {
      event.preventDefault();
      navigate(viewTrigger.dataset.view || viewTrigger.dataset.go);
      return;
    }
    const operationTrigger = event.target.closest('[data-operation]');
    if (operationTrigger) {
      openOperation(operationTrigger.dataset.operation);
      return;
    }
    const tab = event.target.closest('[data-operation-tab]');
    if (tab) {
      openOperation(tab.dataset.operationTab);
      return;
    }
    const rowAction = event.target.closest('[data-action]');
    if (rowAction) {
      const serial = decodeURIComponent(rowAction.dataset.serial || '');
      if (rowAction.dataset.action === 'trace') {
        navigate('trace');
        $('#lookupSerial').value = serial;
        lookupMedicine(serial);
      } else if (rowAction.dataset.action === 'transfer') {
        openOperation('transfer', serial);
      } else if (rowAction.dataset.action === 'recall') {
        openOperation('recall', serial);
      }
    }
  });

  $('#refreshButton').addEventListener('click', () => refreshData(true));
  $('#inventoryRefresh').addEventListener('click', () => refreshData(true));
  $('#inventorySearch').addEventListener('input', renderInventory);
  $('#statusFilter').addEventListener('change', renderInventory);
  $('#clearFilters').addEventListener('click', () => {
    $('#inventorySearch').value = '';
    $('#statusFilter').value = 'ALL';
    renderInventory();
  });
  $('#lookupForm').addEventListener('submit', event => {
    event.preventDefault();
    lookupMedicine(new FormData(event.currentTarget).get('serialNumber'));
  });
}

function init() {
  $('#year').textContent = new Date().getFullYear();
  bindEvents();
  bindForm('registerForm', '/api/medicines/register', '#registerMsg', {
    successMessage: 'Đăng ký thuốc thành công. Hồ sơ đã được ghi nhận trên Blockchain.',
    toastMessage: 'Đã đăng ký thuốc.'
  });
  bindForm('verifyForm', '/api/medicines/verify', '#verifyMsg', { isVerify: true });
  bindForm('transferForm', '/api/medicines/transfer', '#transferMsg', {
    successMessage: 'Chuyển giao quyền sở hữu thành công.', toastMessage: 'Đã chuyển giao thuốc.'
  });
  bindForm('recallForm', '/api/medicines/recall', '#recallMsg', {
    confirm: 'Bạn chắc chắn muốn thu hồi mã thuốc này? Thao tác sẽ được ghi nhận trên Blockchain.',
    successMessage: 'Thu hồi thuốc thành công. Trạng thái đã được cập nhật.', toastMessage: 'Đã thu hồi thuốc.'
  });
  refreshData(false);
}

document.addEventListener('DOMContentLoaded', init);
