(async () => {
  const user = await Auth.requireRole('employee');
  if (!user) return;
  Auth.renderAppShell({ user, activeKey: 'work', pageTitle: "Today's Work Report" });

  const todayStr = ETMS.getTodayDateString();
  document.getElementById('report-date-label').textContent = ETMS.formatDateReadable(todayStr);

  const container = document.getElementById('bullet-rows-container');
  const countLabel = document.getElementById('task-count-label');

  function updateCount() {
    const filled = getEntriesFromUI().length;
    countLabel.textContent = `${filled} ${filled === 1 ? 'point' : 'points'}`;
  }

  function createBulletRow(text = '', status = 'completed', autoFocus = false) {
    const row = document.createElement('div');
    row.className = 'bullet-row';
    row.innerHTML = `
      <span class="bullet-dot" aria-hidden="true"></span>
      <input
        type="text"
        class="form-control bullet-input"
        placeholder="Write work done..."
        value="${ETMS.escapeHtml(text)}"
      />
      <select class="form-control bullet-status" aria-label="Work status">
        <option value="completed" ${status === 'completed' ? 'selected' : ''}>Completed</option>
        <option value="in_progress" ${status === 'in_progress' ? 'selected' : ''}>In Progress</option>
        <option value="pending" ${status === 'pending' ? 'selected' : ''}>Pending</option>
      </select>
      <button type="button" class="bullet-remove-btn" aria-label="Remove point" title="Remove">×</button>
    `;

    const input = row.querySelector('.bullet-input');
    input.addEventListener('input', updateCount);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        createBulletRow('', 'completed', true);
      }
    });

    row.querySelector('.bullet-remove-btn').addEventListener('click', () => {
      if (container.children.length > 1) {
        row.remove();
      } else {
        input.value = '';
      }
      updateCount();
    });

    container.appendChild(row);
    updateCount();
    if (autoFocus) {
      row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      input.focus();
    }
  }

  function getEntriesFromUI() {
    return Array.from(container.querySelectorAll('.bullet-row'))
      .map((row) => ({
        title: row.querySelector('.bullet-input').value.trim(),
        description: '',
        status: row.querySelector('.bullet-status').value,
      }))
      .filter((item) => item.title.length > 0);
  }

  document.getElementById('btn-add-bullet').addEventListener('click', () => {
    createBulletRow('', 'completed', true);
  });

  async function saveReport(submissionStatus) {
    const tasks = getEntriesFromUI();
    if (tasks.length === 0) {
      ETMS.showToast('Please enter at least one work point first.', 'warning');
      return;
    }

    const btn = document.getElementById(submissionStatus === 'submitted' ? 'btn-submit-report' : 'btn-save-draft');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Saving...';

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
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }

  document.getElementById('btn-save-draft').addEventListener('click', () => saveReport('draft'));
  document.getElementById('btn-submit-report').addEventListener('click', () => saveReport('submitted'));

  async function loadTodayReport() {
    try {
      const data = await ETMS.apiRequest(`/reports/my/${todayStr}`);
      container.innerHTML = '';
      if (data.report && data.report.tasks?.length) {
        data.report.tasks.forEach((t) => createBulletRow(t.title, t.status || 'completed', false));
        document.getElementById('report-status-pill').innerHTML = ETMS.statusBadge(data.report.submissionStatus);
      } else {
        document.getElementById('report-status-pill').innerHTML = ETMS.statusBadge('pending');
        createBulletRow('', 'completed', false);
        createBulletRow('', 'in_progress', false);
      }
      updateCount();
    } catch (err) {
      ETMS.showToast(err.message, 'error');
      if (container.children.length === 0) createBulletRow('', 'completed', false);
    }
  }

  async function loadPastReports() {
    try {
      const data = await ETMS.apiRequest('/reports/my');
      const pastEl = document.getElementById('past-reports-list');
      const reports = data.reports || [];
      if (reports.length === 0) {
        pastEl.innerHTML = `<div class="empty-state">No work reports submitted yet.</div>`;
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
          <ul class="report-bullets">
            ${(rep.tasks || [])
              .map(
                (t) => `
              <li>
                <span>${ETMS.escapeHtml(t.title)}</span>
                ${ETMS.statusBadge(t.status)}
              </li>`
              )
              .join('')}
          </ul>
        </div>`
        )
        .join('');
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  await Promise.all([loadTodayReport(), loadPastReports()]);
})();
