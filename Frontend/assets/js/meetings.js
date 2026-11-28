(async () => {
  const user = await Auth.requireRole('employee');
  if (!user) return;
  Auth.renderAppShell({ user, activeKey: 'meetings', pageTitle: 'Meeting Notes' });

  const todayStr = ETMS.getTodayDateString();
  document.getElementById('m-date').value = todayStr;

  let directory = [];

  async function loadDirectory() {
    try {
      const data = await ETMS.apiRequest('/employees/directory');
      directory = data.employees || [];
      const select = document.getElementById('m-participants');
      select.innerHTML = directory
        .map((e) => `<option value="${e._id}">${ETMS.escapeHtml(e.name)} (${ETMS.escapeHtml(e.employeeNumber)})</option>`)
        .join('');
    } catch {
      // ignore
    }
  }

  function addActionItemRow() {
    const container = document.getElementById('action-items-container');
    const row = document.createElement('div');
    row.className = 'flex gap-2 mb-2 action-row';
    row.innerHTML = `
      <input type="text" class="form-control action-task" placeholder="Action item task..." />
      <select class="form-control action-assignee" style="max-width:170px;">
        <option value="">Unassigned</option>
        ${directory.map((e) => `<option value="${e._id}">${ETMS.escapeHtml(e.name)}</option>`).join('')}
      </select>
      <button type="button" class="btn btn-outline btn-sm" onclick="this.parentElement.remove()">✕</button>
    `;
    container.appendChild(row);
  }

  document.getElementById('btn-add-action-item').addEventListener('click', addActionItemRow);

  document.getElementById('meeting-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const participants = Array.from(document.getElementById('m-participants').selectedOptions).map((o) => o.value);
    const actionItems = Array.from(document.querySelectorAll('.action-row'))
      .map((row) => ({
        task: row.querySelector('.action-task').value.trim(),
        assignedTo: row.querySelector('.action-assignee').value || null,
        status: 'pending',
      }))
      .filter((a) => a.task);

    try {
      await ETMS.apiRequest('/meetings', {
        method: 'POST',
        body: {
          title: document.getElementById('m-title').value.trim(),
          meetingDate: document.getElementById('m-date').value,
          meetingTime: document.getElementById('m-time').value,
          participants,
          participantText: document.getElementById('m-participant-text').value.trim(),
          discussionPoints: document.getElementById('m-discussion').value,
          decisions: document.getElementById('m-decisions').value,
          actionItems,
          additionalNotes: document.getElementById('m-notes').value.trim(),
        },
      });
      ETMS.showToast('Meeting note saved!', 'success');
      e.target.reset();
      document.getElementById('m-date').value = todayStr;
      document.getElementById('action-items-container').innerHTML = '';
      await loadMeetings();
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  });

  async function loadMeetings() {
    const dateVal = document.getElementById('filter-date').value;
    const qs = dateVal ? `?date=${encodeURIComponent(dateVal)}` : '';
    try {
      const data = await ETMS.apiRequest(`/meetings${qs}`);
      const list = data.meetings || [];
      const el = document.getElementById('meetings-list');
      if (list.length === 0) {
        el.innerHTML = `<div class="empty-state">No meeting notes found.</div>`;
        return;
      }
      el.innerHTML = list
        .map(
          (m) => `
        <div class="task-item-card">
          <div class="flex-between mb-2">
            <strong>${ETMS.escapeHtml(m.title)}</strong>
            <span class="badge badge-gold">${ETMS.formatDateReadable(m.meetingDate)}${m.meetingTime ? ` • ${ETMS.escapeHtml(m.meetingTime)}` : ''}</span>
          </div>
          ${m.participants?.length || m.participantText ? `<div class="text-sm text-muted mb-2"><strong>Participants:</strong> ${ETMS.escapeHtml([...(m.participants || []).map((p) => p.name), m.participantText].filter(Boolean).join(', '))}</div>` : ''}
          ${m.discussionPoints?.length ? `<div class="text-sm mb-2"><strong>Discussion:</strong><ul style="margin:4px 0 0 18px;padding:0;">${m.discussionPoints.map((d) => `<li>${ETMS.escapeHtml(d)}</li>`).join('')}</ul></div>` : ''}
          ${m.decisions?.length ? `<div class="text-sm mb-2"><strong>Decisions:</strong><ul style="margin:4px 0 0 18px;padding:0;">${m.decisions.map((d) => `<li>${ETMS.escapeHtml(d)}</li>`).join('')}</ul></div>` : ''}
          ${m.actionItems?.length ? `<div class="text-sm mb-2"><strong>Action Items:</strong><ul style="margin:4px 0 0 18px;padding:0;">${m.actionItems.map((a) => `<li>${ETMS.escapeHtml(a.task)} ${a.assignedToName ? `<em>(${ETMS.escapeHtml(a.assignedToName)})</em>` : ''} ${ETMS.statusBadge(a.status)}</li>`).join('')}</ul></div>` : ''}
          ${m.additionalNotes ? `<div class="text-sm text-muted"><strong>Notes:</strong> ${ETMS.escapeHtml(m.additionalNotes)}</div>` : ''}
        </div>`
        )
        .join('');
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  document.getElementById('filter-date').addEventListener('change', loadMeetings);
  document.getElementById('btn-clear-filter').addEventListener('click', () => {
    document.getElementById('filter-date').value = '';
    loadMeetings();
  });

  await loadDirectory();
  addActionItemRow();
  await loadMeetings();
})();
