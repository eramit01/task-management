(async () => {
  const user = await Auth.requireRole('employee');
  if (!user) return;
  Auth.renderAppShell({ user, activeKey: 'attendance', pageTitle: 'Attendance' });

  const clockEl = document.getElementById('live-clock');
  const dateEl = document.getElementById('att-date-str');
  const badgeEl = document.getElementById('att-status-badge');
  const btnIn = document.getElementById('btn-punch-in');
  const btnOut = document.getElementById('btn-punch-out');
  const feedbackEl = document.getElementById('punch-feedback');
  const detailsBox = document.getElementById('today-details-box');
  const verifyInfo = document.getElementById('verification-info');

  let currentConfig = null;

  function updateClock() {
    const now = new Date();
    clockEl.textContent = new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(now);
    dateEl.textContent = new Intl.DateTimeFormat('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(now);
  }
  updateClock();
  setInterval(updateClock, 1000);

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
        (err) => {
          if (required) {
            return reject(new Error('GPS permission denied or location unavailable. Please enable location access to punch in/out.'));
          }
          resolve({});
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    });
  }

  async function loadToday() {
    try {
      const data = await ETMS.apiRequest('/attendance/today');
      const att = data.attendance;
      currentConfig = data.verificationConfig;

      if (!att || !att.punchIn?.timestamp) {
        badgeEl.innerHTML = ETMS.statusBadge('Not Punched In');
        btnIn.disabled = false;
        btnOut.disabled = true;
      } else if (att.status === 'working') {
        badgeEl.innerHTML = ETMS.statusBadge('working');
        btnIn.disabled = true;
        btnOut.disabled = false;
      } else {
        badgeEl.innerHTML = ETMS.statusBadge(att.status);
        btnIn.disabled = true;
        btnOut.disabled = true;
      }

      detailsBox.innerHTML = `
        <div class="grid grid-2">
          <div>
            <div class="text-muted text-sm">Punch In Time</div>
            <div class="font-semibold">${ETMS.formatTime(att?.punchIn?.timestamp)}</div>
          </div>
          <div>
            <div class="text-muted text-sm">Punch Out Time</div>
            <div class="font-semibold">${ETMS.formatTime(att?.punchOut?.timestamp)}</div>
          </div>
          <div>
            <div class="text-muted text-sm">Total Working Hours</div>
            <div class="font-semibold">${ETMS.formatDuration(att?.totalWorkingMinutes)}</div>
          </div>
          <div>
            <div class="text-muted text-sm">Daily Report</div>
            <div>${ETMS.statusBadge(data.dailyReportStatus)}</div>
          </div>
        </div>
      `;

      verifyInfo.innerHTML = `
        <div class="info-list">
          <div class="info-row">
            <span>Office IP Check</span>
            <strong>${currentConfig.ipVerificationEnabled ? 'Enabled' : 'Open (Dev Mode)'}</strong>
          </div>
          <div class="info-row">
            <span>Detected IP</span>
            <code>${ETMS.escapeHtml(currentConfig.clientIp || 'unknown')}</code>
          </div>
          <div class="info-row">
            <span>GPS Geofence</span>
            <strong>${currentConfig.gpsVerificationEnabled ? `Enabled (${currentConfig.allowedRadiusMeters}m)` : 'Open (Dev Mode)'}</strong>
          </div>
          <div class="info-row">
            <span>Required Working Hours</span>
            <strong>${data.requiredWorkingHours ?? 8}h / day</strong>
          </div>
          <div class="info-row">
            <span>Daily Report Rule</span>
            <strong>${currentConfig.dailyReportDeadline === 'before_punch_out' ? 'Required before Punch Out' : 'Submit by end of day'}</strong>
          </div>
        </div>
      `;
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  async function performPunch(type, earlyOutReason = '') {
    const isIn = type === 'in';
    const btn = isIn ? btnIn : btnOut;
    const origText = isIn ? 'Punch In' : 'Punch Out';
    btn.disabled = true;
    btn.textContent = 'Verifying location...';
    feedbackEl.innerHTML = '';

    try {
      const gpsRequired = Boolean(currentConfig?.gpsVerificationEnabled);
      const coords = await getBrowserPosition(gpsRequired);

      const endpoint = isIn ? '/attendance/punch-in' : '/attendance/punch-out';
      const body = earlyOutReason ? { ...coords, earlyOutReason } : coords;
      const res = await ETMS.apiRequest(endpoint, {
        method: 'POST',
        body,
      });

      document.getElementById('early-out-modal').classList.remove('open');
      ETMS.showToast(res.message, 'success');
      feedbackEl.innerHTML = `<span style="color:var(--primary);font-weight:600;">✓ ${ETMS.escapeHtml(res.message)}</span>`;
      await loadToday();
    } catch (err) {
      if (err.data?.code === 'EARLY_PUNCH_OUT_REASON_REQUIRED') {
        document.getElementById('early-out-message').textContent = err.message;
        document.getElementById('early-out-reason').value = '';
        document.getElementById('early-out-modal').classList.add('open');
      } else {
        ETMS.showToast(err.message, 'error');
        feedbackEl.innerHTML = `<span style="color:var(--danger);font-weight:600;">✕ ${ETMS.escapeHtml(err.message)}</span>`;
      }
      btn.disabled = false;
    } finally {
      btn.textContent = origText;
    }
  }

  btnIn.addEventListener('click', () => performPunch('in'));
  btnOut.addEventListener('click', () => performPunch('out'));

  document.getElementById('early-out-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const reason = document.getElementById('early-out-reason').value.trim();
    if (!reason) return;
    const submitBtn = document.getElementById('early-out-submit-btn');
    submitBtn.disabled = true;
    await performPunch('out', reason);
    submitBtn.disabled = false;
  });

  await loadToday();
})();
