(async () => {
  const user = await Auth.requireRole('super_admin');
  if (!user) return;
  Auth.renderAppShell({ user, activeKey: 'settings', pageTitle: 'Office Settings' });

  let detectedIp = '';

  async function loadSettings() {
    try {
      const data = await ETMS.apiRequest('/admin/settings/office');
      const s = data.settings;
      detectedIp = data.detectedClientIp || '';

      document.getElementById('s-office-name').value = s.officeName || 'Main Office';
      document.getElementById('s-ip-enabled').checked = Boolean(s.ipVerificationEnabled);
      document.getElementById('s-gps-enabled').checked = Boolean(s.gpsVerificationEnabled);
      document.getElementById('s-ips').value = (s.allowedPublicIPs || []).join('\n');
      document.getElementById('detected-ip-label').textContent = detectedIp
        ? `Your current detected IP: ${detectedIp}`
        : '';
      document.getElementById('s-lat').value = s.location?.latitude ?? '';
      document.getElementById('s-lng').value = s.location?.longitude ?? '';
      document.getElementById('s-radius').value = s.location?.allowedRadiusMeters ?? 100;
      document.getElementById('s-start').value = s.officeStartTime || '10:00';
      document.getElementById('s-close').value = s.officeCloseTime || '18:00';
      document.getElementById('s-late').value = s.lateThresholdTime || '10:15';
      document.getElementById('s-deadline').value = s.dailyReportDeadline || 'end_of_day';
      document.getElementById('s-tg-enabled').checked = Boolean(s.telegramNotifications?.enabled);
      document.getElementById('s-tg-token').value = s.telegramNotifications?.botToken || '';
      document.getElementById('s-tg-chat').value = s.telegramNotifications?.chatId || '';
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  async function loadAuditLogs() {
    const el = document.getElementById('audit-logs-list');
    try {
      const data = await ETMS.apiRequest('/admin/audit-logs');
      const logs = data.logs || [];
      if (logs.length === 0) {
        el.innerHTML = `<div class="empty-state">No audit logs yet.</div>`;
        return;
      }
      el.innerHTML = logs
        .map(
          (log) => `
        <div class="task-item-card">
          <div class="flex-between">
            <strong class="text-sm">${ETMS.escapeHtml(log.action)}</strong>
            <span class="text-muted text-sm">${ETMS.formatDateReadable(log.createdAt)} ${ETMS.formatTime(log.createdAt)}</span>
          </div>
          <div class="text-sm text-muted mt-2">
            Actor: ${ETMS.escapeHtml(log.actorName || log.actorRole)} • IP: ${ETMS.escapeHtml(log.ipAddress || '—')}
            ${log.reason ? `<br>Reason: ${ETMS.escapeHtml(log.reason)}` : ''}
          </div>
        </div>`
        )
        .join('');
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  document.getElementById('btn-add-my-ip').addEventListener('click', () => {
    if (!detectedIp) return;
    const area = document.getElementById('s-ips');
    const lines = area.value
      .split(/[\n,]+/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.includes(detectedIp)) {
      lines.push(detectedIp);
      area.value = lines.join('\n');
      ETMS.showToast(`Added ${detectedIp} to list. Click Save to apply.`, 'info');
    }
  });

  document.getElementById('btn-use-gps').addEventListener('click', () => {
    if (!navigator.geolocation) {
      ETMS.showToast('Geolocation is not supported by this browser.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        document.getElementById('s-lat').value = pos.coords.latitude.toFixed(6);
        document.getElementById('s-lng').value = pos.coords.longitude.toFixed(6);
        const acc = Math.round(pos.coords.accuracy || 0);
        if (acc > 100) {
          ETMS.showToast(`Filled (±${acc}m accuracy – low). Use a mobile phone or Google Maps for exact office coordinates!`, 'warning');
        } else {
          ETMS.showToast(`Coordinates filled (±${acc}m accuracy)! Click Save to apply.`, 'success');
        }
      },
      () => ETMS.showToast('Unable to access GPS location.', 'error'),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  });

  document.getElementById('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      officeName: document.getElementById('s-office-name').value.trim(),
      ipVerificationEnabled: document.getElementById('s-ip-enabled').checked,
      gpsVerificationEnabled: document.getElementById('s-gps-enabled').checked,
      allowedPublicIPs: document.getElementById('s-ips').value,
      location: {
        latitude: Number(document.getElementById('s-lat').value),
        longitude: Number(document.getElementById('s-lng').value),
        allowedRadiusMeters: Number(document.getElementById('s-radius').value) || 100,
      },
      officeStartTime: document.getElementById('s-start').value,
      officeCloseTime: document.getElementById('s-close').value,
      lateThresholdTime: document.getElementById('s-late').value,
      dailyReportDeadline: document.getElementById('s-deadline').value,
      telegramNotifications: {
        enabled: document.getElementById('s-tg-enabled').checked,
        botToken: document.getElementById('s-tg-token').value.trim(),
        chatId: document.getElementById('s-tg-chat').value.trim(),
      },
    };

    try {
      const res = await ETMS.apiRequest('/admin/settings/office', {
        method: 'PATCH',
        body: payload,
      });
      ETMS.showToast(res.message, 'success');
      await loadAuditLogs();
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  });

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
  }

  document.getElementById('btn-enable-push').addEventListener('click', async () => {
    const btn = document.getElementById('btn-enable-push');
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      ETMS.showToast('Push notifications require Chrome/Edge/Android or iOS 16.4+ installed PWA.', 'warning');
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Enabling...';
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        throw new Error('Notification permission was denied. Please allow notifications in browser settings.');
      }
      const reg = await navigator.serviceWorker.ready;
      const keyData = await ETMS.apiRequest('/admin/push/vapid-public-key');
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });
      const res = await ETMS.apiRequest('/admin/push/subscribe', {
        method: 'POST',
        body: { subscription: sub.toJSON() },
      });
      ETMS.showToast(res.message, 'success');
      document.getElementById('push-status-text').textContent = `Active on ${res.deviceCount} admin device(s).`;
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Enable Notifications on This Device';
    }
  });

  document.getElementById('btn-test-push').addEventListener('click', async () => {
    const btn = document.getElementById('btn-test-push');
    btn.disabled = true;
    try {
      const res = await ETMS.apiRequest('/admin/push/test', { method: 'POST' });
      ETMS.showToast(res.message, 'success');
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('btn-test-tg').addEventListener('click', async () => {
    const btn = document.getElementById('btn-test-tg');
    const botToken = document.getElementById('s-tg-token').value.trim();
    const chatId = document.getElementById('s-tg-chat').value.trim();
    if (!botToken || !chatId) {
      ETMS.showToast('Please enter both Bot Token and Chat ID first.', 'warning');
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Sending...';
    try {
      const res = await ETMS.apiRequest('/admin/settings/telegram-test', {
        method: 'POST',
        body: { botToken, chatId },
      });
      ETMS.showToast(res.message, 'success');
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Send Test Telegram Alert';
    }
  });

  document.getElementById('btn-refresh-audit').addEventListener('click', loadAuditLogs);

  await Promise.all([loadSettings(), loadAuditLogs()]);
})();
