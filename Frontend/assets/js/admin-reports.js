(async () => {
  const user = await Auth.requireRole('super_admin');
  if (!user) return;
  Auth.renderAppShell({ user, activeKey: 'reports', pageTitle: 'Reports & Exports' });

  const todayStr = ETMS.getTodayDateString();
  document.getElementById('exp-date').value = todayStr;
  document.getElementById('exp-month').value = todayStr.slice(0, 7);
  document.getElementById('wr-date').value = todayStr;

  async function populateEmployees() {
    const data = await ETMS.apiRequest('/admin/employees');
    const sel = document.getElementById('wr-emp');
    (data.employees || []).forEach((e) => {
      const opt = document.createElement('option');
      opt.value = e._id;
      opt.textContent = `${e.employeeNumber} – ${e.name}`;
      sel.appendChild(opt);
    });
  }

  window.downloadExport = (type) => {
    const date = document.getElementById('exp-date').value;
    const month = document.getElementById('exp-month').value;
    const format = document.getElementById('exp-format').value;
    const empId = document.getElementById('wr-emp').value;

    const params = new URLSearchParams({ type, format });
    if (date) params.set('date', date);
    if (month) params.set('month', month);
    if (empId) params.set('employeeId', empId);

    window.location.href = `${ETMS.API_BASE}/admin/reports/export?${params.toString()}`;
  };

  async function loadMonthlySummary() {
    const month = document.getElementById('exp-month').value || todayStr.slice(0, 7);
    const tbody = document.getElementById('monthly-tbody');
    try {
      const data = await ETMS.apiRequest(`/admin/reports/attendance?month=${encodeURIComponent(month)}`);
      const rows = data.summary || [];
      if (rows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-state">No employee data for this month.</td></tr>`;
        return;
      }
      tbody.innerHTML = rows
        .map(
          (r) => `
        <tr>
          <td><strong>${ETMS.escapeHtml(r.name)}</strong><div class="text-muted text-sm">${ETMS.escapeHtml(r.employeeNumber)}</div></td>
          <td>${ETMS.escapeHtml(r.department || '—')}</td>
          <td><span class="badge badge-green">${r.presentDays}</span></td>
          <td>${r.incompleteDays > 0 ? `<span class="badge badge-red">${r.incompleteDays}</span>` : '0'}</td>
          <td>${r.lateDays > 0 ? `<span class="badge badge-gold">${r.lateDays}</span>` : '0'}</td>
          <td>${r.reportsSubmitted}</td>
          <td class="font-semibold">${ETMS.escapeHtml(r.totalWorkingFormatted)}</td>
        </tr>`
        )
        .join('');
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  async function loadWorkReports() {
    const date = document.getElementById('wr-date').value;
    const empId = document.getElementById('wr-emp').value;
    const params = new URLSearchParams();
    if (date) params.set('date', date);
    if (empId) params.set('employeeId', empId);

    const container = document.getElementById('work-reports-container');
    try {
      const data = await ETMS.apiRequest(`/admin/reports?${params.toString()}`);
      const reports = data.reports || [];
      if (reports.length === 0) {
        container.innerHTML = `<div class="empty-state">No daily work reports found for the selected filters.</div>`;
        return;
      }
      container.innerHTML = reports
        .map(
          (rep) => `
        <div class="task-item-card">
          <div class="flex-between mb-2">
            <div>
              <strong>${ETMS.escapeHtml(rep.employeeId?.name || rep.employeeNumber)}</strong>
              <span class="text-muted text-sm">(${ETMS.escapeHtml(rep.employeeNumber)}) • ${ETMS.formatDateReadable(rep.workDate)}</span>
            </div>
            ${ETMS.statusBadge(rep.submissionStatus)}
          </div>
          ${(rep.tasks || [])
            .map(
              (t) => `
            <div class="text-sm mb-2" style="padding-left:10px;border-left:3px solid var(--primary-border);">
              <div class="font-semibold">${ETMS.escapeHtml(t.title)} ${ETMS.statusBadge(t.status)} ${t.timeSpentMinutes ? `<span class="text-muted">(${ETMS.formatDuration(t.timeSpentMinutes)})</span>` : ''}</div>
              <div class="text-muted">${ETMS.escapeHtml(t.description)}</div>
              ${t.remarks ? `<div class="text-muted"><em>Remarks: ${ETMS.escapeHtml(t.remarks)}</em></div>` : ''}
            </div>`
            )
            .join('')}
        </div>`
        )
        .join('');
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  document.getElementById('btn-refresh-monthly').addEventListener('click', loadMonthlySummary);
  document.getElementById('exp-month').addEventListener('change', loadMonthlySummary);
  document.getElementById('btn-filter-wr').addEventListener('click', loadWorkReports);
  document.getElementById('btn-clear-wr').addEventListener('click', () => {
    document.getElementById('wr-date').value = '';
    document.getElementById('wr-emp').value = '';
    loadWorkReports();
  });

  await populateEmployees();
  await Promise.all([loadMonthlySummary(), loadWorkReports()]);
})();
