/* University Attendance – Admin Dashboard (vanilla JS, zero-build) */
'use strict';

/* ───────────── Config ───────────── */
const API_BASE = window.API_BASE || 'https://svnu-qr-production.up.railway.app';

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
    QrCard.stop();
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

/* ───────────── Courses (localStorage + courses found in sessions) ───────────── */
const Courses = {
  KEY: 'att_courses',
  norm: (n) => String(n ?? '').trim().replace(/\s+/g, ' '),
  key(n) { return this.norm(n).toLowerCase(); },
  get saved() {
    try {
      const a = JSON.parse(localStorage.getItem(this.KEY));
      return Array.isArray(a) ? a.map((x) => this.norm(x)).filter(Boolean) : [];
    } catch { return []; }
  },
  persist(list) { localStorage.setItem(this.KEY, JSON.stringify(list)); },
  // saved courses + course names used by existing sessions, de-duplicated (case-insensitive)
  all() {
    const seen = new Map();
    [...this.saved, ...Sessions.all.map((s) => s.course_name)].forEach((n) => {
      const t = this.norm(n);
      if (t && !seen.has(this.key(t))) seen.set(this.key(t), t);
    });
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  },
  isSaved(n) { return this.saved.some((c) => this.key(c) === this.key(n)); },
  isUsed(n) { return Sessions.all.some((s) => this.key(s.course_name) === this.key(n)); },
  add(name) {
    const t = this.norm(name);
    if (!t) return null;
    if (!this.isSaved(t)) this.persist([...this.saved, t]);
    return t;
  },
  remove(name) { this.persist(this.saved.filter((c) => this.key(c) !== this.key(name))); },
};

/* ───────────── Sessions tab ───────────── */
const Sessions = {
  all: [],
  selected: null,
  records: [],
  filter: '__all__',
  init() {
    $('s-course-select').addEventListener('change', () => this.syncNewCourseInput(true));
    $('session-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const sel = $('s-course-select').value;
      const courseName = Courses.norm(sel === '__new__' ? $('s-course-new').value : sel);
      if (!courseName) {
        UI.toast('Please enter a course name', true);
        $('s-course-new').focus();
        return;
      }
      const btn = e.submitter || e.target.querySelector('button[type="submit"]');
      await UI.busy(btn, async () => {
        try {
          const s = await Api.createSession(courseName);
          Courses.add(courseName);
          $('s-course-new').value = '';
          if (this.filter !== '__all__' && Courses.key(this.filter) !== Courses.key(courseName)) {
            this.filter = '__all__';
          }
          UI.toast('Session started');
          await this.load(courseName);
          await this.select(s.id);
        } catch (ex) { UI.toast(ex.message, true); }
      });
    });
    $('course-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const added = Courses.add($('c-name').value);
      if (!added) return;
      $('c-name').value = '';
      this.renderCourses(added);
      UI.toast(`Course "${added}" added`);
    });
    $('course-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove-course]');
      if (!btn) return;
      const name = btn.dataset.removeCourse;
      Courses.remove(name);
      if (this.filter !== '__all__' && Courses.key(this.filter) === Courses.key(name) && !Courses.isUsed(name)) {
        this.filter = '__all__';
      }
      this.renderCourses();
      this.renderList();
      UI.toast(`Course "${name}" removed`);
    });
    $('f-course').addEventListener('change', () => {
      this.filter = $('f-course').value;
      this.renderList();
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
    $('att-body').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-toggle-email]');
      if (!btn || !this.selected) return;
      const email = btn.dataset.toggleEmail;
      const status = btn.dataset.toggleStatus;
      await UI.busy(btn, async () => {
        try {
          await Api.manual({ session_id: this.selected, student_email: email, status });
          UI.toast(`Marked ${status === 'present' ? 'Present' : 'Absent'}`);
          await this.loadAttendance();
        } catch (ex) { UI.toast(ex.message, true); }
      });
    });
    $('export-btn').addEventListener('click', () => this.exportCsv());
    this.renderCourses();
  },
  syncNewCourseInput(focus = false) {
    const isNew = $('s-course-select').value === '__new__';
    const inp = $('s-course-new');
    inp.classList.toggle('hidden', !isNew);
    inp.required = isNew;
    if (isNew && focus) inp.focus();
  },
  renderCourses(preferSelect = null) {
    const list = Courses.all();
    const sel = $('s-course-select');
    const prevSel = preferSelect ?? sel.value;

    sel.innerHTML = [
      ...list.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`),
      '<option value="__new__">+ New course…</option>',
    ].join('');

    if (prevSel && list.some((c) => Courses.key(c) === Courses.key(prevSel))) {
      sel.value = list.find((c) => Courses.key(c) === Courses.key(prevSel));
    } else if (prevSel === '__new__' || !list.length) {
      sel.value = '__new__';
    } else {
      sel.value = list[0];
    }
    this.syncNewCourseInput(false);

    // Filter dropdown
    const filterEl = $('f-course');
    const countFor = (c) => this.all.filter((s) => Courses.key(s.course_name) === Courses.key(c)).length;
    filterEl.innerHTML = [
      `<option value="__all__">All Courses (${this.all.length})</option>`,
      ...list.map((c) => `<option value="${esc(c)}">${esc(c)} (${countFor(c)})</option>`),
    ].join('');
    if (this.filter !== '__all__' && list.some((c) => Courses.key(c) === Courses.key(this.filter))) {
      this.filter = list.find((c) => Courses.key(c) === Courses.key(this.filter));
    } else {
      this.filter = '__all__';
    }
    filterEl.value = this.filter;

    // Manage courses chips
    $('course-chips').innerHTML = list.length
      ? list.map((c) => (Courses.isSaved(c)
        ? `<span class="chip">${esc(c)}<button type="button" data-remove-course="${esc(c)}" title="Remove course" aria-label="Remove ${esc(c)}">&times;</button></span>`
        : `<span class="chip derived" title="From existing sessions">${esc(c)}</span>`)).join('')
      : '<span class="text-xs text-slate2">No courses yet.</span>';
  },
  async load(preferCourse = null) {
    try { this.all = await Api.sessions(); } catch (ex) { UI.toast(ex.message, true); return; }
    $('kpi-sessions').textContent = this.all.length;
    this.renderCourses(preferCourse);
    this.renderList();
  },
  renderList() {
    const filtered = this.filter === '__all__'
      ? this.all
      : this.all.filter((s) => Courses.key(s.course_name) === Courses.key(this.filter));
    $('sessions-list').innerHTML = filtered.length
      ? filtered.map((s) => `
        <div data-session="${s.id}" class="session-row ${s.id === this.selected ? 'selected' : ''} cursor-pointer px-6 py-4 border-t border-slate-100 hover:bg-slate-50 flex items-center justify-between gap-3">
          <div class="min-w-0">
            <p class="font-semibold truncate">${esc(s.course_name)}</p>
            <p class="text-xs text-slate2">#${s.id} · ${esc(UI.fmtDate(s.created_at))}</p>
          </div>
          ${s.is_active ? UI.pill('ok', 'Active') : UI.pill('bad', 'Ended')}
        </div>`).join('')
      : `<p class="text-center text-slate2 py-10 border-t border-slate-100">${this.all.length ? 'No sessions for this course' : 'No sessions yet'}</p>`;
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
    QrCard.sync();
  },
  async select(id) {
    this.selected = id;
    await this.loadAttendance();
  },
  // Quietly re-check session states (e.g. a session ended from the mobile app).
  async refreshStatus() {
    try { this.all = await Api.sessions(); } catch { return; }
    $('kpi-sessions').textContent = this.all.length;
    this.renderCourses();
    this.renderHeader();
  },
  async loadAttendance(silent = false) {
    if (!this.selected) return;
    try { this.records = await Api.attendance(this.selected); }
    catch (ex) {
      if (silent) return; // keep showing the last known rows
      UI.toast(ex.message, true);
      this.records = [];
    }
    this.renderHeader();
    $('att-body').innerHTML = this.records.length
      ? this.records.map((r) => {
        const isPresent = r.status === 'present';
        const nextStatus = isPresent ? 'absent' : 'present';
        const btnClass = isPresent ? 'btn-ghost btn-danger-ghost' : 'btn-ghost btn-ok-ghost';
        const btnLabel = isPresent ? 'Mark Absent' : 'Mark Present';
        const btnIcon = isPresent ? 'user-x' : 'user-check';
        return `
        <tr>
          <td class="font-semibold">${esc(r.name)}</td>
          <td class="text-slate2">${esc(r.email)}</td>
          <td>${esc(this.methodLabel(r.method))}</td>
          <td>${isPresent ? UI.pill('ok', 'Present') : UI.pill('bad', 'Absent')}</td>
          <td class="text-slate2">${esc(UI.fmtDate(r.timestamp))}</td>
          <td class="text-right">
            <button type="button" class="${btnClass} !py-1.5 !px-3 !text-xs" data-toggle-email="${esc(r.email)}" data-toggle-status="${nextStatus}">
              <i data-lucide="${btnIcon}" class="w-3.5 h-3.5"></i>${btnLabel}
            </button>
          </td>
        </tr>`;
      }).join('')
      : '<tr><td colspan="6" class="text-center text-slate2 py-10">No attendance records yet</td></tr>';
    UI.icons();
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

/* ───────────── Live QR card + Fullscreen modal ─────────────
 * The backend has no QR endpoint: the QR payload is built client-side as
 *   "<sessionId>|<Date.now() in ms>"
 * and POST /api/attendance/scan accepts it only if the timestamp is within
 * 5 s of the server clock. The mobile app splits the scanned text on '|'.
 * So we regenerate the code every second while an active session is selected.
 */
const QrCard = {
  timer: null,
  sessionId: null,
  ticks: 0,
  polling: false,
  modalOpen: false,
  init() {
    document.addEventListener('visibilitychange', () => this.sync());
    $('qr-enlarge-btn').addEventListener('click', () => this.openModal());
    $('qr-modal-close').addEventListener('click', () => this.closeModal());
    $('qr-modal').addEventListener('click', (e) => {
      if (e.target === $('qr-modal')) this.closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.modalOpen) this.closeModal();
    });
  },
  visible() { return !document.hidden && App.currentTab === 'sessions' && !!Store.token; },
  openModal() {
    const s = Sessions.current();
    if (!s || !s.is_active) return;
    $('qr-modal-course').textContent = s.course_name;
    $('qr-modal-session').textContent = `Session #${s.id}`;
    this.modalOpen = true;
    $('qr-modal').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    this.render();
    UI.icons();
  },
  closeModal() {
    if (!this.modalOpen) return;
    this.modalOpen = false;
    $('qr-modal').classList.add('hidden');
    document.body.style.overflow = '';
  },
  sync() {
    const s = Sessions.current();
    const active = !!(s && s.is_active) && this.visible();
    this.show(s, active);
    if (!active) { this.stopTimer(); return; }
    if (this.timer && this.sessionId === s.id) return; // already running for this session
    this.stopTimer();
    this.sessionId = s.id;
    this.ticks = 0;
    this.render();
    this.timer = setInterval(() => this.tick(), 1000);
  },
  stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.sessionId = null;
  },
  stop() {
    this.closeModal();
    this.stopTimer();
    $('qr-frame').classList.add('hidden');
  },
  payload() { return `${this.sessionId}|${Date.now()}`; },
  render() {
    if (typeof qrcode === 'undefined') {
      $('qr-message').textContent = 'QR library failed to load (check your internet connection).';
      $('qr-placeholder').classList.remove('hidden');
      $('qr-frame').classList.add('hidden');
      $('qr-enlarge-btn').classList.add('hidden');
      this.closeModal();
      return;
    }
    const text = this.payload();
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const dataUrl = qr.createDataURL(10, 4);
    $('qr-img').src = dataUrl;
    if (this.modalOpen) $('qr-modal-img').src = dataUrl;
    $('qr-payload').textContent = text;
  },
  async tick() {
    this.ticks += 1;
    this.render();
    if (this.polling) return;
    this.polling = true;
    try {
      if (this.ticks % 3 === 0) await Sessions.loadAttendance(true); // live attendance list
      if (this.ticks % 5 === 0) await Sessions.refreshStatus();       // detect ended sessions
    } finally { this.polling = false; }
  },
  show(s, active) {
    const ok = active && typeof qrcode !== 'undefined';
    $('qr-frame').classList.toggle('hidden', !ok);
    $('qr-placeholder').classList.toggle('hidden', ok);
    $('qr-badge').classList.toggle('hidden', !active);
    $('qr-enlarge-btn').classList.toggle('hidden', !ok);
    $('qr-hint').classList.toggle('hidden', !active);
    $('qr-payload').classList.toggle('hidden', !active);
    if (active) {
      $('qr-badge').className = 'pill pill-ok';
      UI.icons();
      return;
    }
    this.closeModal();
    $('qr-message').textContent = !s
      ? 'Select an active session to show its QR code.'
      : (!s.is_active ? 'This session has ended. QR scanning is closed.' : 'QR code paused while this tab is hidden.');
  },
};

/* ───────────── App shell ───────────── */
const App = {
  currentTab: 'users',
  titles: { users: 'Overview & Users', sessions: 'Sessions & Reports' },
  init() {
    Auth.init();
    Users.init();
    Sessions.init();
    QrCard.init();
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
    this.currentTab = name;
    QrCard.sync();
  },
};

document.addEventListener('DOMContentLoaded', () => App.init());
