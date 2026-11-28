(async () => {
  const user = await Auth.requireRole('employee');
  if (!user) return;
  Auth.renderAppShell({ user, activeKey: 'work', pageTitle: 'Daily Work Report' });

  const todayStr = ETMS.getTodayDateString();
  document.getElementById('report-date-label').textContent = ETMS.formatDateReadable(todayStr);

  let tasks = [];

  function renderTasks() {
    document.getElementById('task-count').textContent = tasks.length;
    const listEl = document.getElementById('tasks-list');
    if (tasks.length === 0) {
      listEl.innerHTML = `<div class="empty-state" style="padding:18px;">No work entries added yet. Use the form above to add tasks.</div>`;
      return;
    }
    listEl.innerHTML = tasks
      .map(
        (t, idx) => `
      <div class="task-item-card">
        <div class="flex-between">
          <strong>${ETMS.escapeHtml(t.title)}</strong>
          <div class="flex gap-2" style="align-items:center;">
            ${ETMS.statusBadge(t.status)}
            <button type="button" class="btn btn-outline btn-sm" onclick="removeTask(${idx})">✕</button>
          </div>
        </div>
        <p class="text-sm mt-2" style="margin-bottom:4px;">${ETMS.escapeHtml(t.description)}</p>
        <div class="text-muted text-sm">
          ${t.timeSpentMinutes ? `Time spent: ${ETMS.formatDuration(t.timeSpentMinutes)}` : ''}
          ${t.remarks ? ` • Remarks: ${ETMS.escapeHtml(t.remarks)}` : ''}
        </div>
      </div>`
      )
      .join('');
  }

  window.removeTask = (idx) => {
    tasks.splice(idx, 1);
    renderTasks();
  };

  document.getElementById('add-task-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = document.getElementById('task-title').value.trim();
    const description = document.getElementById('task-desc').value.trim();
    const status = document.getElementById('task-status').value;
    const timeSpentMinutes = Number(document.getElementById('task-time').value) || 0;
    const remarks = document.getElementById('task-remarks').value.trim();

    if (!title || !description) return;
    tasks.push({ title, description, status, timeSpentMinutes, remarks });
    renderTasks();
    e.target.reset();
  });

  async function saveReport(submissionStatus) {
    if (tasks.length === 0) {
      ETMS.showToast('Please add at least one work entry first.', 'warning');
      return;
    }
    try {
      const res = await ETMS.apiRequest('/reports', {
        method: 'POST',
        body: { workDate: todayStr, tasks, submissionStatus },
      });
      ETMS.showToast(res.message, 'success');
      document.getElementById('report-status-pill').innerHTML = ETMS.statusBadge(res.report.submissionStatus);
      await loadPastReports();
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  document.getElementById('btn-save-draft').addEventListener('click', () => saveReport('draft'));
  document.getElementById('btn-submit-report').addEventListener('click', () => saveReport('submitted'));

  async function loadTodayReport() {
    try {
      const data = await ETMS.apiRequest(`/reports/my/${todayStr}`);
      if (data.report) {
        tasks = (data.report.tasks || []).map((t) => ({
          title: t.title,
          description: t.description,
          status: t.status,
          timeSpentMinutes: t.timeSpentMinutes || 0,
          remarks: t.remarks || '',
        }));
        document.getElementById('report-status-pill').innerHTML = ETMS.statusBadge(data.report.submissionStatus);
      } else {
        document.getElementById('report-status-pill').innerHTML = ETMS.statusBadge('pending');
      }
      renderTasks();
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  async function loadPastReports() {
    try {
      const data = await ETMS.apiRequest('/reports/my');
      const pastEl = document.getElementById('past-reports-list');
      const reports = data.reports || [];
      if (reports.length === 0) {
        pastEl.innerHTML = `<div class="empty-state">No reports submitted yet.</div>`;
        return;
      }
      pastEl.innerHTML = reports
        .map(
          (rep) => `
        <div class="task-item-card">
          <div class="flex-between mb-2">
            <strong>${ETMS.formatDateReadable(rep.workDate)}</strong>
            ${ETMS.statusBadge(rep.submissionStatus)}
          </div>
          ${(rep.tasks || [])
            .map(
              (t) => `
            <div class="text-sm mb-2" style="padding-left:10px;border-left:3px solid var(--primary-border);">
              <div class="font-semibold">${ETMS.escapeHtml(t.title)} ${ETMS.statusBadge(t.status)}</div>
              <div class="text-muted">${ETMS.escapeHtml(t.description)}</div>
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

  await Promise.all([loadTodayReport(), loadPastReports()]);
})();
