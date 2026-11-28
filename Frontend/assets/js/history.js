(async () => {
  const user = await Auth.requireRole('employee');
  if (!user) return;
  Auth.renderAppShell({ user, activeKey: 'history', pageTitle: 'My History' });

  async function loadHistory(query = '?filter=month') {
    const tbody = document.getElementById('history-tbody');
    tbody.innerHTML = `<tr><td colspan="6" class="text-muted">Loading...</td></tr>`;
    try {
      const data = await ETMS.apiRequest(`/attendance/my${query}`);
      const records = data.records || [];
      if (records.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="empty-state">No attendance records found for this period.</td></tr>`;
        return;
      }
      tbody.innerHTML = records
        .map(
          (r) => `
        <tr>
          <td class="font-semibold">${ETMS.formatDateReadable(r.date)}</td>
          <td>${ETMS.formatTime(r.punchIn?.timestamp)} ${r.isLate ? '<span class="badge badge-gold">Late</span>' : ''}</td>
          <td>${ETMS.formatTime(r.punchOut?.timestamp)}</td>
          <td>${ETMS.formatDuration(r.totalWorkingMinutes)}</td>
          <td>${ETMS.statusBadge(r.status)}</td>
          <td>${ETMS.statusBadge(r.dailyReportStatus)} (${r.dailyReportTaskCount || 0} tasks)</td>
        </tr>`
        )
        .join('');
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  document.querySelectorAll('.filter-preset').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-preset').forEach((b) => {
        b.classList.remove('btn-primary');
        b.classList.add('btn-outline');
      });
      btn.classList.remove('btn-outline');
      btn.classList.add('btn-primary');
      loadHistory(`?filter=${btn.dataset.filter}`);
    });
  });

  document.getElementById('btn-apply-range').addEventListener('click', () => {
    const start = document.getElementById('hist-start').value;
    const end = document.getElementById('hist-end').value;
    const params = new URLSearchParams();
    if (start) params.set('startDate', start);
    if (end) params.set('endDate', end);
    loadHistory(params.toString() ? `?${params.toString()}` : '');
  });

  await loadHistory('?filter=month');
})();
