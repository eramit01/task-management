const API_BASE = '/api/v1';

async function apiRequest(endpoint, options = {}) {
  const { method = 'GET', body, headers = {}, retries = method === 'GET' ? 2 : 0 } = options;
  const config = {
    method,
    credentials: 'include',
    headers: { ...headers },
  };

  if (body !== undefined) {
    config.headers['Content-Type'] = 'application/json';
    config.body = JSON.stringify(body);
  }

  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${API_BASE}${endpoint}`, config);
      let data = null;
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        data = await res.json();
      } else {
        data = await res.text();
      }

      if (!res.ok) {
        // Retry transient proxy/cold-start errors (502/503/504)
        if ([502, 503, 504].includes(res.status) && attempt < retries) {
          await new Promise((r) => setTimeout(r, 2500));
          continue;
        }
        const err = new Error(data?.message || `Request failed (${res.status})`);
        err.status = res.status;
        err.data = data;
        throw err;
      }

      return data;
    } catch (err) {
      lastError = err;
      if (!err.status && attempt < retries) {
        await new Promise((r) => setTimeout(r, 2500));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function showToast(message, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    document.body.appendChild(container);
  }
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3800);
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTime(isoString) {
  if (!isoString) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(isoString));
}

function formatDateReadable(dateStr) {
  if (!dateStr) return '—';
  const dt = dateStr.length === 10 ? new Date(`${dateStr}T00:00:00`) : new Date(dateStr);
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

function formatDuration(minutes) {
  if (!minutes || minutes <= 0) return '—';
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

function getTodayDateString() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  const d = parts.find((p) => p.type === 'day').value;
  return `${y}-${m}-${d}`;
}

function statusBadge(status) {
  const s = String(status || 'pending').toLowerCase();
  const label = s.replace(/_/g, ' ');
  let cls = 'badge-gray';
  if (['completed', 'present', 'submitted', 'active', 'verified'].includes(s)) cls = 'badge-green';
  else if (['working', 'in_progress', 'draft', 'corrected'].includes(s)) cls = 'badge-gold';
  else if (['absent', 'incomplete', 'inactive', 'failed'].includes(s)) cls = 'badge-red';
  else if (['pending'].includes(s)) cls = 'badge-blue';
  return `<span class="badge ${cls}">${escapeHtml(label)}</span>`;
}

window.ETMS = {
  API_BASE,
  apiRequest,
  showToast,
  escapeHtml,
  formatTime,
  formatDateReadable,
  formatDuration,
  getTodayDateString,
  statusBadge,
};
