(async () => {
  const user = await Auth.requireRole('super_admin');
  if (!user) return;
  Auth.renderAppShell({ user, activeKey: 'dashboard', pageTitle: 'Admin Dashboard' });

  const dateInput = document.getElementById('dash-date');
  dateInput.value = ETMS.getTodayDateString();

  window.openEmployeeActivity = async (employeeId, date) => {
    const modal = document.getElementById('activity-modal');
    const titleEl = document.getElementById('activity-modal-title');
    const bodyEl = document.getElementById('activity-modal-body');
    modal.classList.add('open');
    bodyEl.innerHTML = '<p class="text-muted">Loading chronological activity...</p>';

    try {
      const data = await ETMS.apiRequest(`/admin/dashboard/employee-activity?employeeId=${employeeId}&date=${date}`);
      titleEl.textContent = `${data.employee.name} (${data.employee.employeeNumber}) – ${ETMS.formatDateReadable(data.date)}`;

      const att = data.attendance;
      const rep = data.report;
      const meetings = data.meetings || [];

      bodyEl.innerHTML = `
        <div class="task-item-card">
          <div class="flex-between mb-2">
            <strong>1. Attendance</strong>
            ${ETMS.statusBadge(att ? att.status : 'absent')}
          </div>
          <div class="grid grid-3 text-sm">
            <div><span class="text-muted">Arrival:</span> <strong>${ETMS.formatTime(att?.punchIn?.timestamp)}</strong></div>
            <div><span class="text-muted">Departure:</span> <strong>${ETMS.formatTime(att?.punchOut?.timestamp)}</strong></div>
            <div><span class="text-muted">Total Hours:</span> <strong>${ETMS.formatDuration(att?.totalWorkingMinutes)}</strong></div>
          </div>
          ${att?.punchIn?.verification ? `<div class="text-sm text-muted mt-2">Verification: ${ETMS.escapeHtml(att.punchIn.verification.status)} • IP: ${ETMS.escapeHtml(att.punchIn.ipAddress || '—')}</div>` : ''}
          ${att?.earlyPunchOut?.isEarly ? `<div class="text-sm mt-2" style="color:var(--secondary);background:var(--secondary-bg);padding:8px 10px;border-radius:8px;border:1px solid var(--secondary-border);"><strong>Early Punch Out Reason:</strong> ${ETMS.escapeHtml(att.earlyPunchOut.reason)}</div>` : ''}
        </div>

        <div class="task-item-card">
          <div class="flex-between mb-2">
            <strong>2. Daily Work Report</strong>
            ${ETMS.statusBadge(rep ? rep.submissionStatus : 'pending')}
          </div>
          ${
            rep && rep.tasks?.length
              ? `<ul class="report-bullets">${rep.tasks
                  .map(
                    (t) => `
                  <li>
                    <span>${ETMS.escapeHtml(t.title)}${t.description && t.description !== t.title ? ` — <span class="text-muted">${ETMS.escapeHtml(t.description)}</span>` : ''}</span>
                    ${ETMS.statusBadge(t.status)}
                  </li>`
                  )
                  .join('')}</ul>`
              : '<p class="text-muted text-sm" style="margin-bottom:0;">No work entries submitted for this date.</p>'
          }
        </div>

        <div class="task-item-card">
          <div class="flex-between mb-2">
            <strong>3. Meeting Records (${meetings.length})</strong>
          </div>
          ${
            meetings.length
              ? meetings
                  .map(
                    (m) => `
                  <div class="mb-2 text-sm" style="padding-left:10px;border-left:3px solid var(--secondary-border);">
                    <div class="font-semibold">${ETMS.escapeHtml(m.title)} <span class="text-muted">${ETMS.escapeHtml(m.meetingTime || '')}</span></div>
                    ${m.discussionPoints?.length ? `<div><strong>Discussion:</strong> ${ETMS.escapeHtml(m.discussionPoints.join('; '))}</div>` : ''}
                    ${m.decisions?.length ? `<div><strong>Decisions:</strong> ${ETMS.escapeHtml(m.decisions.join('; '))}</div>` : ''}
                    ${m.actionItems?.length ? `<div><strong>Actions:</strong> ${ETMS.escapeHtml(m.actionItems.map((a) => a.task).join('; '))}</div>` : ''}
                  </div>`
                  )
                  .join('')
              : '<p class="text-muted text-sm" style="margin-bottom:0;">No meetings recorded for this date.</p>'
          }
        </div>
      `;
    } catch (err) {
      bodyEl.innerHTML = `<p style="color:var(--danger);">${ETMS.escapeHtml(err.message)}</p>`;
    }
  };

  let allAttendanceRows = [];
  let activeChipFilter = 'all';

  function shiftDate(days) {
    const cur = dateInput.value || ETMS.getTodayDateString();
    const [y, m, d] = cur.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    dateInput.value = dt.toISOString().slice(0, 10);
    loadDashboard();
  }

  document.getElementById('btn-prev-day').addEventListener('click', () => shiftDate(-1));
  document.getElementById('btn-next-day').addEventListener('click', () => shiftDate(1));
  document.getElementById('btn-today-day').addEventListener('click', () => {
    dateInput.value = ETMS.getTodayDateString();
    loadDashboard();
  });

  document.querySelectorAll('#dash-status-chips .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#dash-status-chips .chip-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeChipFilter = btn.dataset.filter;
      renderAttendanceSnapshot(dateInput.value || ETMS.getTodayDateString());
    });
  });

  function renderAttendanceSnapshot(selectedDate) {
    let rows = allAttendanceRows;
    if (activeChipFilter === 'present') {
      rows = rows.filter((r) => r.status !== 'absent');
    } else if (activeChipFilter === 'working') {
      rows = rows.filter((r) => r.status === 'working');
    } else if (activeChipFilter === 'absent') {
      rows = rows.filter((r) => r.status === 'absent');
    }

    const tbody = document.getElementById('dash-attendance-body');
    const cardsEl = document.getElementById('dash-attendance-cards');

    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="empty-state">No employees match this filter.</td></tr>`;
      cardsEl.innerHTML = `<div class="empty-state">No employees match this filter.</div>`;
      return;
    }

    tbody.innerHTML = rows
      .map(
        (r) => `
      <tr>
        <td><strong>${ETMS.escapeHtml(r.employee?.name || r.employeeNumber)}</strong><div class="text-muted text-sm">${ETMS.escapeHtml(r.employeeNumber)}</div></td>
        <td>${ETMS.escapeHtml(r.employee?.department || '—')}</td>
        <td>${ETMS.formatTime(r.punchIn?.timestamp)} ${r.isLate ? '<span class="badge badge-gold">Late</span>' : ''}</td>
        <td>${ETMS.formatTime(r.punchOut?.timestamp)}</td>
        <td>${ETMS.formatDuration(r.totalWorkingMinutes)}</td>
        <td>${ETMS.statusBadge(r.status)}</td>
        <td>${ETMS.statusBadge(r.dailyReportStatus)}</td>
        <td><button type="button" class="btn btn-outline btn-sm" onclick="openEmployeeActivity('${r.employeeId}', '${selectedDate}')">View Day</button></td>
      </tr>`
      )
      .join('');

    cardsEl.innerHTML = rows
      .map(
        (r) => `
      <div class="admin-mobile-card">
        <div class="admin-card-top">
          <div>
            <div class="admin-card-name">${ETMS.escapeHtml(r.employee?.name || r.employeeNumber)}</div>
            <div class="admin-card-sub">${ETMS.escapeHtml(r.employeeNumber)}${r.employee?.department ? ` • ${ETMS.escapeHtml(r.employee.department)}` : ''}</div>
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
        <div class="flex-between">
          <div class="text-sm text-muted">Report: ${ETMS.statusBadge(r.dailyReportStatus)}</div>
          <button type="button" class="btn btn-primary btn-sm" onclick="openEmployeeActivity('${r.employeeId}', '${selectedDate}')">View Day</button>
        </div>
      </div>`
      )
      .join('');
  }

  function renderBundle(data, selectedDate) {
    const k = data.kpis;
    document.getElementById('kpi-total').textContent = k.totalEmployees;
    document.getElementById('kpi-present').textContent = k.presentToday;
    document.getElementById('kpi-absent').textContent = k.absentToday;
    document.getElementById('kpi-working').textContent = k.currentlyWorking;
    document.getElementById('kpi-incomplete').textContent = k.incompleteAttendance;
    document.getElementById('kpi-pending-rep').textContent = k.pendingDailyReports;

    allAttendanceRows = data.records || [];
    renderAttendanceSnapshot(selectedDate);

    const repEl = document.getElementById('dash-latest-reports');
    const reps = data.latestReports || [];
    if (reps.length === 0) {
      repEl.innerHTML = `<div class="empty-state">No work reports submitted on ${ETMS.formatDateReadable(selectedDate)}.</div>`;
    } else {
      repEl.innerHTML = reps
        .map(
          (rep) => `
        <div class="task-item-card">
          <div class="flex-between mb-2">
            <strong>${ETMS.escapeHtml(rep.employeeId?.name || rep.employeeNumber)} (${ETMS.escapeHtml(rep.employeeNumber)})</strong>
            ${ETMS.statusBadge(rep.submissionStatus)}
          </div>
          <div class="text-sm text-muted">
            ${(rep.tasks || []).map((t) => `• ${ETMS.escapeHtml(t.title)} (${ETMS.escapeHtml(t.status.replace('_', ' '))})`).join('<br>')}
          </div>
        </div>`
        )
        .join('');
    }

    const meetEl = document.getElementById('dash-latest-meetings');
    const meets = data.latestMeetings || [];
    if (meets.length === 0) {
      meetEl.innerHTML = `<div class="empty-state">No meeting notes recorded yet.</div>`;
    } else {
      meetEl.innerHTML = meets
        .map(
          (m) => `
        <div class="task-item-card">
          <div class="flex-between">
            <strong>${ETMS.escapeHtml(m.title)}</strong>
            <span class="badge badge-gold">${ETMS.formatDateReadable(m.meetingDate)}</span>
          </div>
          <div class="text-sm text-muted mt-2">Recorded by ${ETMS.escapeHtml(m.createdByName || 'Team')}${m.decisions?.length ? ` • Decision: ${ETMS.escapeHtml(m.decisions[0])}` : ''}</div>
        </div>`
        )
        .join('');
    }
  }

  async function loadDashboard() {
    const selectedDate = dateInput.value || ETMS.getTodayDateString();
    const cacheKey = `admin_dash_${selectedDate}`;
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) renderBundle(JSON.parse(cached), selectedDate);
    } catch {
      // ignore
    }

    try {
      // Single bundled API call instead of 3 separate round-trips
      const data = await ETMS.apiRequest(`/admin/dashboard/bundle?date=${selectedDate}`);
      renderBundle(data, selectedDate);
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify(data));
      } catch {
        // ignore
      }
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  dateInput.addEventListener('change', loadDashboard);
  await loadDashboard();
})();
