(async () => {
  const user = await Auth.requireRole('employee');
  if (!user) return;
  Auth.renderAppShell({ user, activeKey: 'dashboard', pageTitle: 'Dashboard' });

  const todayStr = ETMS.getTodayDateString();
  let currentTodayData = null;
  const RING_CIRCUMFERENCE = 2 * Math.PI * 48; // 301.59

  function updateRing(minutesWorked, requiredHours = 8) {
    const targetMinutes = Math.max(1, requiredHours * 60);
    const pct = Math.min(100, Math.max(0, (minutesWorked / targetMinutes) * 100));
    const circle = document.getElementById('ring-progress-circle');
    const text = document.getElementById('ring-percent-text');
    if (circle) {
      circle.style.strokeDashoffset = (RING_CIRCUMFERENCE * (1 - pct / 100)).toFixed(2);
    }
    if (text) {
      text.textContent = `${pct.toFixed(2)}%`;
    }
  }

  function getBrowserPosition(required) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        if (required) return reject(new Error('Geolocation is not supported by your browser.'));
        return resolve({});
      }
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          }),
        () => {
          if (required) {
            return reject(new Error('GPS permission denied. Please enable location access.'));
          }
          resolve({});
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    });
  }

  function renderDashboardData(data) {
    currentTodayData = data;
    const att = data.attendance;

    const statusPill = document.getElementById('top-status-pill');
    const punchBtn = document.getElementById('top-punch-btn');
    const punchLabel = document.getElementById('top-punch-label');

    const metaIn = document.getElementById('meta-punch-in');
    const metaOut = document.getElementById('meta-punch-out');
    const metaHours = document.getElementById('meta-hours');
    const metaTarget = document.getElementById('meta-target');
    const metaReport = document.getElementById('meta-report');
    const reqHours = data.requiredWorkingHours ?? 8;
    if (metaTarget) metaTarget.textContent = `${reqHours}h`;

    if (!att || !att.punchIn?.timestamp) {
      statusPill.className = 'status-pill-bar';
      statusPill.textContent = `Not punched in yet • ${ETMS.formatDateReadable(todayStr)}`;
      punchBtn.disabled = false;
      punchBtn.className = 'punch-action-btn punch-btn-primary';
      punchBtn.dataset.action = 'in';
      punchLabel.textContent = 'Punch In';

      metaIn.textContent = '—';
      metaOut.textContent = '—';
      metaHours.textContent = '—';
      updateRing(0, reqHours);
    } else if (att.status === 'working') {
      const minsSoFar = Math.max(0, Math.round((Date.now() - new Date(att.punchIn.timestamp).getTime()) / 60000));
      statusPill.className = 'status-pill-bar status-working';
      statusPill.textContent = `Punched in at ${ETMS.formatTime(att.punchIn.timestamp)}, ${ETMS.formatDateReadable(todayStr)} • Working`;
      punchBtn.disabled = false;
      punchBtn.className = 'punch-action-btn punch-btn-out';
      punchBtn.dataset.action = 'out';
      punchLabel.textContent = 'Punch Out';

      metaIn.textContent = ETMS.formatTime(att.punchIn.timestamp);
      metaOut.textContent = '—';
      metaHours.textContent = ETMS.formatDuration(minsSoFar);
      updateRing(minsSoFar, reqHours);
    } else {
      statusPill.className = 'status-pill-bar status-done';
      statusPill.textContent = `Already punched out at ${ETMS.formatTime(att.punchOut?.timestamp)}, ${ETMS.formatDateReadable(todayStr)}`;
      punchBtn.disabled = true;
      punchBtn.className = 'punch-action-btn punch-btn-muted';
      punchBtn.dataset.action = 'done';
      punchLabel.textContent = 'Shift Completed';

      metaIn.textContent = ETMS.formatTime(att.punchIn.timestamp);
      metaOut.textContent = ETMS.formatTime(att.punchOut?.timestamp);
      metaHours.textContent = ETMS.formatDuration(att.totalWorkingMinutes);
      updateRing(att.totalWorkingMinutes || 0, reqHours);
    }

    const reportStatus = data.dailyReportStatus || 'pending';
    const capStatus = reportStatus.charAt(0).toUpperCase() + reportStatus.slice(1);
    metaReport.textContent = capStatus;

    const workTileSub = document.getElementById('tile-work-sub');
    if (workTileSub) {
      workTileSub.textContent = `${capStatus} • ${data.dailyReportTaskCount} ${data.dailyReportTaskCount === 1 ? 'task' : 'tasks'}`;
    }

    const meetingsEl = document.getElementById('today-meetings-list');
    const meetings = data.todayMeetings || [];
    const meetTileSub = document.getElementById('tile-meetings-sub');
    if (meetTileSub) {
      meetTileSub.textContent = `${meetings.length} ${meetings.length === 1 ? 'note' : 'notes'} today`;
    }

    if (meetings.length === 0) {
      meetingsEl.innerHTML = `<div class="empty-state">No meeting notes recorded for today.</div>`;
    } else {
      meetingsEl.innerHTML = meetings
        .map(
          (m) => `
        <div class="task-item-card">
          <div class="flex-between">
            <strong>${ETMS.escapeHtml(m.title)}</strong>
            <span class="badge badge-gray">${ETMS.escapeHtml(m.meetingTime || 'Today')}</span>
          </div>
          ${m.decisions?.length ? `<p class="text-sm text-muted mt-2" style="margin-bottom:0;"><strong>Decisions:</strong> ${ETMS.escapeHtml(m.decisions.join('; '))}</p>` : ''}
        </div>`
        )
        .join('');
    }

    const tbody = document.getElementById('recent-history-body');
    const records = data.recentRecords || [];
    if (records.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="empty-state">No attendance records yet.</td></tr>`;
    } else {
      tbody.innerHTML = records
        .map(
          (r) => `
        <tr>
          <td>${ETMS.formatDateReadable(r.date)}</td>
          <td>${ETMS.formatTime(r.punchIn?.timestamp)}</td>
          <td>${ETMS.formatTime(r.punchOut?.timestamp)}</td>
          <td>${ETMS.formatDuration(r.totalWorkingMinutes)}</td>
          <td>${ETMS.statusBadge(r.status)}</td>
        </tr>`
        )
        .join('');
    }
  }

  async function loadDashboard() {
    // Instant paint from session cache if available
    const cacheKey = `emp_dash_${user.id}_${todayStr}`;
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) renderDashboardData(JSON.parse(cached));
    } catch {
      // ignore
    }

    try {
      // Single bundled API call instead of 3 separate round-trips
      const data = await ETMS.apiRequest('/attendance/dashboard-bundle');
      renderDashboardData(data);
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify(data));
      } catch {
        // ignore
      }
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  async function executePunch(action, earlyOutReason = '') {
    const btn = document.getElementById('top-punch-btn');
    const labelEl = document.getElementById('top-punch-label');
    const prevLabel = action === 'in' ? 'Punch In' : 'Punch Out';
    btn.disabled = true;
    labelEl.textContent = 'Verifying...';

    try {
      const gpsRequired = Boolean(currentTodayData?.verificationConfig?.gpsVerificationEnabled);
      const coords = await getBrowserPosition(gpsRequired);
      const endpoint = action === 'in' ? '/attendance/punch-in' : '/attendance/punch-out';
      const body = earlyOutReason ? { ...coords, earlyOutReason } : coords;
      const res = await ETMS.apiRequest(endpoint, { method: 'POST', body });
      ETMS.showToast(res.message, 'success');
      document.getElementById('early-out-modal').classList.remove('open');
      await loadDashboard();
    } catch (err) {
      if (err.data?.code === 'EARLY_PUNCH_OUT_REASON_REQUIRED') {
        document.getElementById('early-out-message').textContent = err.message;
        document.getElementById('early-out-reason').value = '';
        document.getElementById('early-out-modal').classList.add('open');
      } else {
        ETMS.showToast(err.message, 'error');
      }
      btn.disabled = false;
      labelEl.textContent = prevLabel;
    }
  }

  document.getElementById('top-punch-btn').addEventListener('click', () => {
    const action = document.getElementById('top-punch-btn').dataset.action;
    if (action === 'in' || action === 'out') {
      executePunch(action);
    }
  });

  document.getElementById('early-out-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const reason = document.getElementById('early-out-reason').value.trim();
    if (!reason) return;
    const submitBtn = document.getElementById('early-out-submit-btn');
    submitBtn.disabled = true;
    await executePunch('out', reason);
    submitBtn.disabled = false;
  });

  document.getElementById('top-refresh-btn').addEventListener('click', async () => {
    await loadDashboard();
    ETMS.showToast('Attendance status refreshed', 'info');
  });

  await loadDashboard();
})();
