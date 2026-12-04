/* University Attendance – Admin Dashboard (vanilla JS, zero-build) */
'use strict';

/* ───────────── Config ───────────── */
const API_BASE =
  window.API_BASE ||
  (location.protocol.startsWith('http') && !['localhost', '127.0.0.1'].includes(location.hostname)
    ? `http://${location.hostname}:3000`
    : 'http://localhost:3000');

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ───────────── Storage / Auth state ───────────── */
const Store = {
  get token() { return localStorage.getItem('att_token'); },
  get user() { try { return JSON.parse(localStorage.getItem('att_user')); } catch { return null; } },
  save(token, user) { localStorage.setItem('att_token', token); localStorage.setItem('att_user', JSON.stringify(user)); },
  clear() { localStorage.removeItem('att_token'); localStorage.removeItem('att_user'); },
};

/* ───────────── API client ───────────── */
const Api = {
  async request(method, path, body) {
    let res;
    try {
      res = await fetch(API_BASE + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(Store.token ? { Authorization: `Bearer ${Store.token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new Error(`Cannot reach server at ${API_BASE}. Is the backend running?`);
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && Store.token) {
      Auth.logout();
      throw new Error('Session expired. Please sign in again.');
    }
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  },
  login: (email, password) => Api.request('POST', '/api/auth/login', { email, password }),
  users: () => Api.request('GET', '/api/admin/users'),
  createUser: (u) => Api.request('POST', '/api/admin/users', u),
  resetDevice: (id) => Api.request('PUT', `/api/admin/users/${id}/reset-device`),
  sessions: () => Api.request('GET', '/api/sessions'),
  createSession: (course_name) => Api.request('POST', '/api/sessions', { course_name }),
  endSession: (id) => Api.request('POST', `/api/sessions/${id}/end`),
  attendance: (id) => Api.request('GET', `/api/attendance/session/${id}`),
  manual: (p) => Api.request('POST', '/api/attendance/manual', p),
};

/* ───────────── UI helpers ───────────── */
const UI = {
  toastTimer: null,
  toast(msg, isError = false) {
    const t = $('toast');
    t.textContent = msg;
    t.className = `fixed bottom-6 right-6 z-50 max-w-sm rounded-xl px-4 py-3 text-sm font-semibold shadow-lg text-white ${isError ? 'bg-bad' : 'bg-ink'}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.add('hidden'), 3500);
  },
  icons() { if (window.lucide) lucide.createIcons(); },
  pill(kind, text) { return `<span class="pill pill-${kind}">${esc(text)}</span>`; },
  // SQLite CURRENT_TIMESTAMP is UTC without a zone marker
  fmtDate(s) {
    if (!s) return '–';
    const d = new Date(String(s).replace(' ', 'T') + 'Z');
    return isNaN(d) ? s : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  },
  async busy(btn, fn) {
    btn.disabled = true;
    try { return await fn(); } finally { btn.disabled = false; }
  },
};

/* ───────────── Auth ───────────── */
const Auth = {
  init() {
    $('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('login-error');
      err.classList.add('hidden');
      await UI.busy($('login-btn'), async () => {
        try {
          const { token, user } = await Api.login($('login-email').value.trim(), $('login-password').value);
          if (user.role !== 'admin') throw new Error('Access denied: this dashboard is for admins only.');
          Store.save(token, user);
          App.showDashboard();
        } catch (ex) {
          err.textContent = ex.message;
          err.classList.remove('hidden');
        }
      });
    });
    $('logout-btn').addEventListener('click', () => Auth.logout());
  },
  logout() {
    Store.clear();
    App.showLogin();
  },
};

/* ───────────── Users tab ───────────── */
const Users = {
  all: [],
  init() {
    $('user-search').addEventListener('input', () => this.render());
    $('user-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await UI.busy($('u-submit'), async () => {
        try {
          await Api.createUser({
            name: $('u-name').value.trim(),
            email: $('u-email').value.trim(),
            password: $('u-password').value,
            role: $('u-role').value,
          });
          $('user-form').reset();
          UI.toast('Account created');
          await this.load();
        } catch (ex) { UI.toast(ex.message, true); }
      });
    });
    $('users-body').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-reset]');
      if (!btn) return;
      if (!confirm('Reset this student\'s bound device? They will be able to bind a new phone on next login.')) return;
      await UI.busy(btn, async () => {
        try { await Api.resetDevice(btn.dataset.reset); UI.toast('Device reset'); await this.load(); }
        catch (ex) { UI.toast(ex.message, true); }
      });
    });
  },
  async load() {
    try { this.all = await Api.users(); } catch (ex) { UI.toast(ex.message, true); return; }
    const students = this.all.filter((u) => u.role === 'student');
    $('kpi-students').textContent = students.length;
    $('kpi-bound').textContent = students.filter((u) => u.device_id).length;
    $('student-emails').innerHTML = students.map((u) => `<option value="${esc(u.email)}">${esc(u.name)}</option>`).join('');
    this.render();
  },
  render() {
    const q = $('user-search').value.trim().toLowerCase();
    const rows = this.all.filter((u) => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
    $('users-body').innerHTML = rows.length
      ? rows.map((u) => `
        <tr>
          <td class="font-semibold">${esc(u.name)}</td>
          <td class="text-slate2">${esc(u.email)}</td>
          <td>${UI.pill(u.role === 'admin' ? 'amber' : 'gray', u.role)}</td>
          <td>${u.role === 'student' ? (u.device_id ? UI.pill('ok', 'Bound') : UI.pill('gray', 'Unbound')) : '<span class="text-slate2">–</span>'}</td>
          <td class="text-right">${u.role === 'student' && u.device_id
            ? `<button class="btn-ghost" data-reset="${u.id}"><i data-lucide="rotate-ccw" class="w-4 h-4"></i>Reset Device</button>` : ''}</td>
        </tr>`).join('')
      : '<tr><td colspan="5" class="text-center text-slate2 py-10">No accounts found</td></tr>';
    UI.icons();
  },
};

/* ───────────── Sessions tab ───────────── */
const Sessions = {
  all: [],
  selected: null,
  records: [],
  init() {
    $('session-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = e.submitter || e.target.querySelector('button');
      await UI.busy(btn, async () => {
        try {
          const s = await Api.createSession($('s-course').value.trim());
          $('s-course').value = '';
          UI.toast('Session started');
          await this.load();
          this.select(s.id);
        } catch (ex) { UI.toast(ex.message, true); }
      });
    });
    $('sessions-list').addEventListener('click', (e) => {
      const row = e.target.closest('[data-session]');
      if (row) this.select(Number(row.dataset.session));
    });
    $('end-session-btn').addEventListener('click', async (e) => {
      if (!this.selected || !confirm('End this session? Students will no longer be able to scan.')) return;
      await UI.busy(e.currentTarget, async () => {
        try { await Api.endSession(this.selected); UI.toast('Session ended'); await this.load(); this.renderHeader(); }
        catch (ex) { UI.toast(ex.message, true); }
      });
    });
    $('manual-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!this.selected) return;
      await UI.busy($('m-submit'), async () => {
        try {
          await Api.manual({ session_id: this.selected, student_email: $('m-email').value.trim(), status: $('m-status').value });
          UI.toast('Attendance saved');
          $('m-email').value = '';
          await this.loadAttendance();
        } catch (ex) { UI.toast(ex.message, true); }
      });
    });
    $('export-btn').addEventListener('click', () => this.exportCsv());
  },
  async load() {
    try { this.all = await Api.sessions(); } catch (ex) { UI.toast(ex.message, true); return; }
    $('kpi-sessions').textContent = this.all.length;
    this.renderList();
  },
  renderList() {
    $('sessions-list').innerHTML = this.all.length
      ? this.all.map((s) => `
        <div data-session="${s.id}" class="session-row ${s.id === this.selected ? 'selected' : ''} cursor-pointer px-6 py-4 border-t border-slate-100 hover:bg-slate-50 flex items-center justify-between gap-3">
          <div class="min-w-0">
            <p class="font-semibold truncate">${esc(s.course_name)}</p>
            <p class="text-xs text-slate2">#${s.id} · ${esc(UI.fmtDate(s.created_at))}</p>
          </div>
          ${s.is_active ? UI.pill('ok', 'Active') : UI.pill('bad', 'Ended')}
        </div>`).join('')
      : '<p class="text-center text-slate2 py-10 border-t border-slate-100">No sessions yet</p>';
  },
  current() { return this.all.find((s) => s.id === this.selected); },
  renderHeader() {
    const s = this.current();
    $('att-title').textContent = s ? `${s.course_name} – Attendance` : 'Attendance';
    $('att-sub').textContent = s ? `Session #${s.id} · ${UI.fmtDate(s.created_at)}` : 'No session selected';
    $('manual-hint').textContent = s ? `Adding to session #${s.id} (${s.course_name}).` : "Select a session to add or override a student's status.";
    $('m-submit').disabled = !s;
    $('end-session-btn').classList.toggle('hidden', !(s && s.is_active));
    $('export-btn').disabled = !this.records.length;
    this.renderList();
  },
  async select(id) {
    this.selected = id;
    await this.loadAttendance();
  },
  async loadAttendance() {
    try { this.records = await Api.attendance(this.selected); }
    catch (ex) { UI.toast(ex.message, true); this.records = []; }
    this.renderHeader();
    $('att-body').innerHTML = this.records.length
      ? this.records.map((r) => `
        <tr>
          <td class="font-semibold">${esc(r.name)}</td>
          <td class="text-slate2">${esc(r.email)}</td>
          <td>${esc(this.methodLabel(r.method))}</td>
          <td>${r.status === 'present' ? UI.pill('ok', 'Present') : UI.pill('bad', 'Absent')}</td>
          <td class="text-slate2">${esc(UI.fmtDate(r.timestamp))}</td>
        </tr>`).join('')
      : '<tr><td colspan="5" class="text-center text-slate2 py-10">No attendance records yet</td></tr>';
  },
  methodLabel: (m) => (m === 'qr_biometric' ? 'QR + Biometric' : 'Manual'),
  exportCsv() {
    if (!this.records.length) return;
    const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Student Name', 'Email', 'Method', 'Status', 'Timestamp'];
    const lines = this.records.map((r) =>
      [r.name, r.email, this.methodLabel(r.method), r.status, r.timestamp].map(cell).join(','));
    const csv = '\uFEFF' + [header.map(cell).join(','), ...lines].join('\r\n');
    const s = this.current();
    const slug = (s?.course_name || 'session').replace(/[^\w-]+/g, '_');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `attendance_${slug}_session${this.selected}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
};

/* ───────────── App shell ───────────── */
const App = {
  titles: { users: 'Overview & Users', sessions: 'Sessions & Reports' },
  init() {
    Auth.init();
    Users.init();
    Sessions.init();
    document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => this.tab(b.dataset.tab)));
    Store.token && Store.user?.role === 'admin' ? this.showDashboard() : this.showLogin();
  },
  showLogin() {
    $('dashboard-view').classList.add('hidden');
    $('login-view').classList.remove('hidden');
    UI.icons();
  },
  async showDashboard() {
    $('login-view').classList.add('hidden');
    $('dashboard-view').classList.remove('hidden');
    const u = Store.user;
    $('admin-name').textContent = u.name;
    $('admin-avatar').textContent = (u.name || 'A')[0].toUpperCase();
    this.tab('users');
    UI.icons();
    await Promise.all([Users.load(), Sessions.load()]);
  },
  tab(name) {
    ['users', 'sessions'].forEach((t) => $(`tab-${t}`).classList.toggle('hidden', t !== name));
    document.querySelectorAll('[data-tab]').forEach((b) => {
      const on = b.dataset.tab === name;
      b.classList.toggle('active', on);
      b.classList.toggle('text-slate2', !on);
    });
    $('page-title').textContent = this.titles[name];
  },
};

document.addEventListener('DOMContentLoaded', () => App.init());
