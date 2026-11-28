(async () => {
  const user = await Auth.requireRole('super_admin');
  if (!user) return;
  Auth.renderAppShell({ user, activeKey: 'meetings', pageTitle: 'Meeting Notes' });

  const modal = document.getElementById('am-modal');

  async function loadEmployees() {
    const data = await ETMS.apiRequest('/admin/employees?status=active');
    const sel = document.getElementById('am-f-participants');
    sel.innerHTML = (data.employees || [])
      .map((e) => `<option value="${e._id}">${ETMS.escapeHtml(e.name)} (${ETMS.escapeHtml(e.employeeNumber)})</option>`)
      .join('');
  }

  async function loadMeetings() {
    const search = document.getElementById('am-search').value.trim();
    const date = document.getElementById('am-date').value;
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (date) params.set('date', date);

    const listEl = document.getElementById('admin-meetings-list');
    try {
      const data = await ETMS.apiRequest(`/meetings?${params.toString()}`);
      const list = data.meetings || [];
      if (list.length === 0) {
        listEl.innerHTML = `<div class="empty-state">No meeting notes found.</div>`;
        return;
      }
      listEl.innerHTML = list
        .map(
          (m) => `
        <div class="task-item-card">
          <div class="flex-between mb-2">
            <div>
              <strong>${ETMS.escapeHtml(m.title)}</strong>
              <span class="badge badge-gold" style="margin-left:8px;">${ETMS.formatDateReadable(m.meetingDate)}${m.meetingTime ? ` • ${ETMS.escapeHtml(m.meetingTime)}` : ''}</span>
            </div>
            <button type="button" class="btn btn-danger btn-sm" onclick="deleteMeeting('${m._id}')">Delete</button>
          </div>
          <div class="text-sm text-muted mb-2">
            Recorded by: <strong>${ETMS.escapeHtml(m.createdByName || 'Unknown')}</strong>
            ${m.participants?.length ? ` • Participants: ${ETMS.escapeHtml(m.participants.map((p) => p.name).join(', '))}` : ''}
            ${m.participantText ? ` (${ETMS.escapeHtml(m.participantText)})` : ''}
          </div>
          ${m.discussionPoints?.length ? `<div class="text-sm mb-2"><strong>Discussion:</strong> ${ETMS.escapeHtml(m.discussionPoints.join(' • '))}</div>` : ''}
          ${m.decisions?.length ? `<div class="text-sm mb-2"><strong>Decisions:</strong> ${ETMS.escapeHtml(m.decisions.join(' • '))}</div>` : ''}
          ${m.actionItems?.length ? `<div class="text-sm mb-2"><strong>Action Items:</strong> ${m.actionItems.map((a) => `${ETMS.escapeHtml(a.task)} [${ETMS.escapeHtml(a.status)}]`).join(' • ')}</div>` : ''}
          ${m.additionalNotes ? `<div class="text-sm text-muted"><strong>Notes:</strong> ${ETMS.escapeHtml(m.additionalNotes)}</div>` : ''}
        </div>`
        )
        .join('');
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  window.deleteMeeting = async (id) => {
    if (!confirm('Delete this meeting note? This action is logged in the audit trail.')) return;
    try {
      await ETMS.apiRequest(`/meetings/${id}`, { method: 'DELETE' });
      ETMS.showToast('Meeting note deleted.', 'success');
      await loadMeetings();
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  };

  document.getElementById('btn-open-meeting').addEventListener('click', () => {
    document.getElementById('am-form').reset();
    document.getElementById('am-f-date').value = ETMS.getTodayDateString();
    modal.classList.add('open');
  });

  document.getElementById('am-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const participants = Array.from(document.getElementById('am-f-participants').selectedOptions).map((o) => o.value);
    try {
      await ETMS.apiRequest('/meetings', {
        method: 'POST',
        body: {
          title: document.getElementById('am-title').value.trim(),
          meetingDate: document.getElementById('am-f-date').value,
          meetingTime: document.getElementById('am-f-time').value,
          participants,
          discussionPoints: document.getElementById('am-f-discussion').value,
          decisions: document.getElementById('am-f-decisions').value,
          additionalNotes: document.getElementById('am-f-notes').value.trim(),
        },
      });
      ETMS.showToast('Meeting note created.', 'success');
      modal.classList.remove('open');
      await loadMeetings();
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  });

  document.getElementById('am-search').addEventListener('input', loadMeetings);
  document.getElementById('am-date').addEventListener('change', loadMeetings);
  document.getElementById('am-clear').addEventListener('click', () => {
    document.getElementById('am-search').value = '';
    document.getElementById('am-date').value = '';
    loadMeetings();
  });

  await loadEmployees();
  await loadMeetings();
})();
