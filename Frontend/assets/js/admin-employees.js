(async () => {
  const user = await Auth.requireRole('super_admin');
  if (!user) return;
  Auth.renderAppShell({ user, activeKey: 'employees', pageTitle: 'Employees' });

  let employeesCache = [];
  const modal = document.getElementById('emp-modal');
  const form = document.getElementById('emp-form');

  async function loadEmployees() {
    const search = document.getElementById('emp-search').value.trim();
    const status = document.getElementById('emp-status-filter').value;
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (status && status !== 'all') params.set('status', status);

    try {
      const data = await ETMS.apiRequest(`/admin/employees?${params.toString()}`);
      employeesCache = data.employees || [];
      const tbody = document.getElementById('employees-tbody');
      const cardsEl = document.getElementById('employees-cards');
      if (employeesCache.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="empty-state">No employees match your filter.</td></tr>`;
        cardsEl.innerHTML = `<div class="empty-state">No employees match your filter.</div>`;
        return;
      }
      tbody.innerHTML = employeesCache
        .map(
          (emp) => `
        <tr>
          <td class="font-semibold">${ETMS.escapeHtml(emp.employeeNumber)}</td>
          <td>${ETMS.escapeHtml(emp.name)}</td>
          <td>${ETMS.escapeHtml(emp.department || '—')}</td>
          <td>${ETMS.escapeHtml(emp.designation || '—')}</td>
          <td><span class="badge badge-blue">${emp.requiredWorkingHours ?? 8}h / day</span></td>
          <td>${ETMS.escapeHtml(emp.contactNumber || '—')}</td>
          <td>${ETMS.statusBadge(emp.status)}</td>
          <td>
            <div class="flex gap-2">
              <button type="button" class="btn btn-outline btn-sm" onclick="editEmployee('${emp._id}')">Edit</button>
              <button type="button" class="btn ${emp.status === 'active' ? 'btn-danger' : 'btn-primary'} btn-sm" onclick="toggleEmployeeStatus('${emp._id}', '${emp.status === 'active' ? 'inactive' : 'active'}')">
                ${emp.status === 'active' ? 'Deactivate' : 'Reactivate'}
              </button>
            </div>
          </td>
        </tr>`
        )
        .join('');

      cardsEl.innerHTML = employeesCache
        .map(
          (emp) => `
        <div class="admin-mobile-card">
          <div class="admin-card-top">
            <div>
              <div class="admin-card-name">${ETMS.escapeHtml(emp.name)}</div>
              <div class="admin-card-sub">${ETMS.escapeHtml(emp.employeeNumber)}${emp.designation ? ` • ${ETMS.escapeHtml(emp.designation)}` : ''}</div>
            </div>
            <div>${ETMS.statusBadge(emp.status)}</div>
          </div>
          <div class="admin-card-metrics">
            <div>
              <div class="metric-cell-label">Department</div>
              <div class="metric-cell-val">${ETMS.escapeHtml(emp.department || '—')}</div>
            </div>
            <div>
              <div class="metric-cell-label">Shift</div>
              <div class="metric-cell-val">${emp.requiredWorkingHours ?? 8}h / day</div>
            </div>
            <div>
              <div class="metric-cell-label">Contact</div>
              <div class="metric-cell-val">${ETMS.escapeHtml(emp.contactNumber || '—')}</div>
            </div>
          </div>
          <div class="admin-card-actions">
            <button type="button" class="btn btn-outline btn-sm" onclick="editEmployee('${emp._id}')">Edit</button>
            <button type="button" class="btn ${emp.status === 'active' ? 'btn-danger' : 'btn-primary'} btn-sm" onclick="toggleEmployeeStatus('${emp._id}', '${emp.status === 'active' ? 'inactive' : 'active'}')">
              ${emp.status === 'active' ? 'Deactivate' : 'Reactivate'}
            </button>
          </div>
        </div>`
        )
        .join('');
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  }

  document.getElementById('btn-open-add').addEventListener('click', () => {
    form.reset();
    document.getElementById('emp-id').value = '';
    document.getElementById('emp-modal-title').textContent = 'Add New Employee';
    document.getElementById('f-emp-joining').value = ETMS.getTodayDateString();
    document.getElementById('f-emp-hours').value = 8;
    modal.classList.add('open');
  });

  window.editEmployee = (id) => {
    const emp = employeesCache.find((e) => e._id === id);
    if (!emp) return;
    document.getElementById('emp-id').value = emp._id;
    document.getElementById('emp-modal-title').textContent = `Edit ${emp.employeeNumber}`;
    document.getElementById('f-emp-number').value = emp.employeeNumber;
    document.getElementById('f-emp-name').value = emp.name;
    document.getElementById('f-emp-dept').value = emp.department || '';
    document.getElementById('f-emp-desig').value = emp.designation || '';
    document.getElementById('f-emp-joining').value = emp.joiningDate ? emp.joiningDate.slice(0, 10) : '';
    document.getElementById('f-emp-hours').value = emp.requiredWorkingHours ?? 8;
    document.getElementById('f-emp-contact').value = emp.contactNumber || '';
    modal.classList.add('open');
  };

  window.toggleEmployeeStatus = async (id, nextStatus) => {
    try {
      const res = await ETMS.apiRequest(`/admin/employees/${id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      ETMS.showToast(res.message, 'success');
      await loadEmployees();
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('emp-id').value;
    const payload = {
      employeeNumber: document.getElementById('f-emp-number').value.trim().toUpperCase(),
      name: document.getElementById('f-emp-name').value.trim(),
      department: document.getElementById('f-emp-dept').value.trim(),
      designation: document.getElementById('f-emp-desig').value.trim(),
      joiningDate: document.getElementById('f-emp-joining').value || undefined,
      requiredWorkingHours: Number(document.getElementById('f-emp-hours').value) || 8,
      contactNumber: document.getElementById('f-emp-contact').value.trim(),
    };

    try {
      const res = id
        ? await ETMS.apiRequest(`/admin/employees/${id}`, { method: 'PATCH', body: payload })
        : await ETMS.apiRequest('/admin/employees', { method: 'POST', body: payload });
      ETMS.showToast(res.message, 'success');
      modal.classList.remove('open');
      await loadEmployees();
    } catch (err) {
      ETMS.showToast(err.message, 'error');
    }
  });

  document.getElementById('emp-search').addEventListener('input', loadEmployees);
  document.getElementById('emp-status-filter').addEventListener('change', loadEmployees);

  await loadEmployees();
})();
