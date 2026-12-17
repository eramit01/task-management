(async () => {
  const user = await Auth.requireRole('super_admin');
  if (!user) return;
  Auth.renderAppShell({ user, activeKey: 'attendance', pageTitle: 'Attendance Management' });

  const dateInput = document.getElementById('att-date');
  dateInput.value = ETMS.getTodayDateString();

  async function populateEmployees() {
    const data = await ETMS.apiRequest('/admin/employees');
    const sel = document.getElementById('att-emp');
    (data.employees || []).forEach((e) => {
      const opt = document.createElement('option');
      opt.value = e._id;
      opt.textContent = `${e.employeeNumber} – ${e.name}`;
      sel.appendChild(opt);
    });
  }

  function isoToHHMM(iso) {
    if (!iso) return '';
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date(iso));
    return `${parts.find((p) => p.type === 'hour').value}:${parts.find((p) => p.type === 'minute').value}`;
  }

  let currentRows = [];

  async function loadAttendance() {
    const params = new URLSearchParams();
    if (dateInput.value) params.set('date', dateInput.value);
    const empId = document.getElementById('att-emp').value;
    if (empId) params.set('employeeId', empId);
    const status = document.getElementById('att-status').value;
    if (status && status !== 'all') params.set('status', status);

    try {
      const data = await ETMS.apiRequest(`/admin/attendance?${params.toString()}`);
      currentRows = data.records || [];
      const tbody = document.getElementById('admin-att-tbody');
      const cardsEl = document.getElementById('admin-att-cards');
      if (currentRows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="empty-state">No attendance records found.</td></tr>`;
        cardsEl.innerHTML = `<div class="empty-state">No attendance records found.</div>`;
        return;
      }

      tbody.innerHTML = currentRows
        .map(
          (r, idx) => `
        <tr>
          <td><strong>${ETMS.escapeHtml(r.employee?.name || r.employeeNumber)}</strong><div class="text-muted text-sm">${ETMS.escapeHtml(r.employeeNumber)}</div></td>
          <td>${ETMS.formatDateReadable(r.date)}</td>
          <td>${ETMS.formatTime(r.punchIn?.timestamp)} ${r.isLate ? '<span class="badge badge-gold">Late</span>' : ''}</td>
          <td>${ETMS.formatTime(r.punchOut?.timestamp)} ${r.earlyPunchOut?.isEarly ? `<span class="badge badge-gold">Early Out</span><div class="text-muted text-sm mt-2">${ETMS.escapeHtml(r.earlyPunchOut.reason)}</div>` : ''}</td>
          <td>${ETMS.formatDuration(r.totalWorkingMinutes)}</td>
          <td class="text-sm">${r.punchIn?.verification ? ETMS.statusBadge(r.punchIn.verification.status) : '—'}</td>
          <td>${ETMS.statusBadge(r.status)}</td>
          <td>
            <button type="button" class="btn btn-outline btn-sm" onclick="openCorrection(${idx})">Correct</button>
          </td>
        </tr>`
        )
        .join('');

      cardsEl.innerHTML = currentRows
        .map(
          (r, idx) => `
        <div class="admin-mobile-card">
          <div class="admin-card-top">
            <div>
              <div class="admin-card-name">${ETMS.escapeHtml(r.employee?.name || r.employeeNumber)}</div>
              <div class="admin-card-sub">${ETMS.escapeHtml(r.employeeNumber)} • ${ETMS.formatDateReadable(r.date)}</div>
            </div>
            <div>${ETMS.statusBadge(r.status)}</div>
          </div>
          <div class="admin-card-metrics">
            <div>
              <div class="metric-cell-label">Punch In</div>
              <div class="metric-cell-val">${ETMS.formatTime(r.punchIn?.timestamp)}</div>
            </div>
            <div>
              <div class="metric-cell-label">Punch Out</div>
              <div class="metric-cell-val">${ETMS.formatTime(r.punchOut?.timestamp)}</div>
            </div>
            <div>
              <div class="metric-cell-label">Hours</div>
              <div class="metric-cell-val">${ETMS.formatDuration(r.totalWorkingMinutes)}</div>
            </div>
          </div>
          ${r.earlyPunchOut?.isEarly ? `<div class="text-sm mb-2" style="color:var(--secondary);background:var(--secondary-bg);padding:8px 10px;border-radius:8px;border:1px solid var(--secondary-border);"><strong>Early Out:</strong> ${ETMS.escapeHtml(r.earlyPunchOut.reason)}</div>` : ''}
          <div class="admin-card-actions">
            <button type="button" class="btn btn-outline btn-sm" onclick="openCorrection(${idx})">Correct Attendance</button>
          </div>
        </div>`
        )
        .join('');
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  window.openCorrection = (idx) => {
    const r = currentRows[idx];
    if (!r) return;
    document.getElementById('c-record-id').value = r._id || 'new';
    document.getElementById('c-employee-id').value = r.employeeId;
    document.getElementById('c-date').value = r.date;
    document.getElementById('correct-title').textContent = `Correct Attendance: ${r.employeeNumber} (${r.date})`;
    document.getElementById('c-in').value = isoToHHMM(r.punchIn?.timestamp);
    document.getElementById('c-out').value = isoToHHMM(r.punchOut?.timestamp);
    document.getElementById('c-status').value = r.status === 'absent' ? 'corrected' : r.status;
    document.getElementById('c-reason').value = '';
    document.getElementById('correct-modal').classList.add('open');
  };

  document.getElementById('correct-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const recordId = document.getElementById('c-record-id').value;
    const employeeId = document.getElementById('c-employee-id').value;
    const date = document.getElementById('c-date').value;
    const inHHMM = document.getElementById('c-in').value;
    const outHHMM = document.getElementById('c-out').value;

    const payload = {
      employeeId,
      date,
      punchInTime: inHHMM ? `${date}T${inHHMM}:00+05:30` : null,
      punchOutTime: outHHMM ? `${date}T${outHHMM}:00+05:30` : null,
      status: document.getElementById('c-status').value,
      reason: document.getElementById('c-reason').value.trim(),
    };

    try {
      const res = await ETMS.apiRequest(`/admin/attendance/${recordId}/correct`, {
        method: 'PATCH',
        body: payload,
      });
      ETMS.showToast(res.message, 'success');
      document.getElementById('correct-modal').classList.remove('open');
      await loadAttendance();
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-filter-att').addEventListener('click', loadAttendance);
  dateInput.addEventListener('change', loadAttendance);

  await populateEmployees();
  await loadAttendance();
})();
