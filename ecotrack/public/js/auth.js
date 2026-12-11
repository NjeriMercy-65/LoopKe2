/*
 * Front-end demo auth (localStorage). Replace the "store" calls with
 * fetch() requests to your Laravel API (e.g. POST /api/login, /api/register).
 */
(function () {
  const ROLES = {
    household: { label: 'Household', portal: 'Household portal' },
    collector: { label: 'Collector', portal: 'Collector portal' },
    recycler:  { label: 'Recycler',  portal: 'Recycler portal' },
    admin:     { label: 'Administrator', portal: 'Admin portal' },
  };
  const NEEDS_REVIEW = ['collector', 'recycler'];

  // ---- storage helpers ----
  const store = {
    users() { try { return JSON.parse(localStorage.getItem('ecotrack_users')) || []; } catch { return []; } },
    saveUsers(u) { try { localStorage.setItem('ecotrack_users', JSON.stringify(u)); } catch {} },
    session() { try { return JSON.parse(sessionStorage.getItem('ecotrack_session') || localStorage.getItem('ecotrack_session')); } catch { return null; } },
    setSession(s, remember) {
      try {
        sessionStorage.removeItem('ecotrack_session'); localStorage.removeItem('ecotrack_session');
        (remember ? localStorage : sessionStorage).setItem('ecotrack_session', JSON.stringify(s));
      } catch {}
    },
    clear() { try { sessionStorage.removeItem('ecotrack_session'); localStorage.removeItem('ecotrack_session'); } catch {} },
  };

  // ---- utils ----
  const $ = (s, r = document) => r.querySelector(s);
  const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  const param = (k) => new URLSearchParams(location.search).get(k);
  const roleFromUrl = () => (ROLES[param('role')] ? param('role') : 'household');

  function setError(input, msg) {
    const f = input.closest('.field'); if (!f) return;
    f.classList.toggle('invalid', !!msg);
    const e = $('.err', f); if (e) e.textContent = msg || '';
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }
  function message(form, type, text) {
    const m = $('.form-msg', form);
    m.className = 'form-msg show ' + type; m.textContent = text;
    m.setAttribute('role', 'alert');
  }
  function hideMessage(form) { $('.form-msg', form).className = 'form-msg'; }

  // password show / hide
  document.querySelectorAll('.pw button').forEach((b) => {
    b.addEventListener('click', () => {
      const i = b.parentElement.querySelector('input');
      const show = i.type === 'password';
      i.type = show ? 'text' : 'password';
      b.textContent = show ? 'Hide' : 'Show';
      b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });

  // role switcher (login page)
  let role = roleFromUrl();
  const roleBtns = document.querySelectorAll('.roles button');
  function applyRole(r) {
    role = r;
    roleBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.role === r)));
    const reg = $('#register-link');
    if (reg) { reg.hidden = r === 'admin'; reg.parentElement.hidden = r === 'admin'; reg.href = 'register.html?role=' + r; }
  }
  roleBtns.forEach((b) => b.addEventListener('click', () => applyRole(b.dataset.role)));
  if (roleBtns.length) applyRole(role);

  // ---- LOGIN ----
  const loginForm = $('#login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', (e) => {
      e.preventDefault(); hideMessage(loginForm);
      const email = loginForm.email, pw = loginForm.password;
      let ok = true;
      if (!emailOk(email.value.trim())) { setError(email, 'Enter a valid email address.'); ok = false; } else setError(email);
      if (pw.value.length < 8) { setError(pw, 'Password must be at least 8 characters.'); ok = false; } else setError(pw);
      if (!ok) return;

      api('login', { body: { email: email.value.trim(), password: pw.value } }).then((res) => {
        if (res.user.role !== role && res.user.role !== 'admin') throw new Error('This is not a ' + ROLES[role].label.toLowerCase() + ' account.');
        const remember = loginForm.remember.checked;
        store.setSession(res.user, remember);
        (remember ? localStorage : sessionStorage).setItem('ecotrack_token', res.token);
        message(loginForm, 'ok', 'Welcome back, ' + res.user.name + '. Opening your portal…');
        setTimeout(() => (location.href = 'dashboard.html'), 600);
      }).catch((err) => message(loginForm, 'error', err.message));
    });
  }

  // ---- REGISTER ----
  const regForm = $('#register-form');
  if (regForm) {
    const roleSel = regForm.role;
    roleSel.value = ['household', 'collector', 'recycler'].includes(param('role')) ? param('role') : 'household';
    const toggleExtra = () => {
      const r = roleSel.value;
      document.querySelectorAll('[data-for]').forEach((el) => {
        const on = el.dataset.for.split(' ').includes(r);
        el.hidden = !on;
        el.querySelectorAll('input,select').forEach((i) => (i.disabled = !on));
      });
      const review = $('#review-note'); if (review) review.hidden = !NEEDS_REVIEW.includes(r);
      const title = $('#reg-title'); if (title) title.textContent = { household: 'Register your household', collector: 'Apply as a collector', recycler: 'Register your business' }[r];
      $('#submit-btn').textContent = { household: 'Create household account', collector: 'Submit application', recycler: 'Register business' }[r];
    };
    roleSel.addEventListener('change', toggleExtra); toggleExtra();

    regForm.addEventListener('submit', (e) => {
      e.preventDefault(); hideMessage(regForm);
      const f = regForm, r = roleSel.value; let ok = true;
      const need = (input, cond, msg) => { if (!cond) { setError(input, msg); ok = false; } else setError(input); };

      const nameEl = f.elements['name'];
      if (r !== 'recycler') need(nameEl, nameEl.value.trim().length >= 2, 'Enter your full name.');
      need(f.email, emailOk(f.email.value.trim()), 'Enter a valid email address.');
      need(f.phone, /^\+?[0-9\s-]{9,15}$/.test(f.phone.value.trim()), 'Enter a valid phone number.');
      need(f.password, f.password.value.length >= 8 && /\d/.test(f.password.value), 'Use 8+ characters including a number.');
      need(f.confirm, f.confirm.value === f.password.value, 'Passwords do not match.');
      if (r === 'household') need(f.address, f.address.value.trim().length >= 4, 'Enter your pickup address.');
      if (r === 'collector') need(f.idnumber, f.idnumber.value.trim().length >= 5, 'Enter your ID number.');
      if (r === 'recycler') need(f.business, f.business.value.trim().length >= 2, 'Enter your business name.');
      need(f.terms, f.terms.checked, 'You need to accept the terms.');
      if (!ok) return;

      const v = (i) => (i ? i.value.trim() : '');
      api('register', { body: { role: r, name: v(nameEl), business: v(f.business), email: v(f.email), phone: v(f.phone), password: f.password.value,
        password_confirmation: f.confirm.value, address: v(f.address), id_number: v(f.idnumber), terms: true } }).then((res) => {
        if (res.status === 'pending') { message(regForm, 'ok', 'Application received. An administrator will review it before you can log in.'); f.reset(); roleSel.value = r; toggleExtra(); }
        else { message(regForm, 'ok', 'Account created. Redirecting to log in…'); setTimeout(() => (location.href = 'login.html?role=' + r), 900); }
      }).catch((err) => message(regForm, 'error', err.message));
    });
  }

  // ---- DASHBOARD (guard + logout + admin "view as") ----
  const dash = $('#dash');
  if (dash) {
    const s = store.session();
    if (!s) { location.replace('login.html'); return; }
    const isAdmin = s.role === 'admin';
    const view = isAdmin ? (ROLES[sessionStorage.getItem('ecotrack_view')] ? sessionStorage.getItem('ecotrack_view') : 'admin') : s.role;
    dash.dataset.view = view;
    $('#dash-name').textContent = s.name;
    $('#dash-role').textContent = ROLES[view].portal + (isAdmin && view !== 'admin' ? ' (admin view)' : '');
    document.querySelectorAll('[data-role-panel]').forEach((p) => (p.hidden = !p.dataset.rolePanel.split(' ').includes(view)));
    const sw = $('#view-switch');
    if (sw) {
      sw.hidden = !isAdmin;
      sw.querySelectorAll('button').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.view === view));
        b.addEventListener('click', () => { sessionStorage.setItem('ecotrack_view', b.dataset.view); location.reload(); });
      });
    }
    $('#logout').addEventListener('click', () => { api('logout', { method: 'POST' }).catch(() => {}); try { localStorage.removeItem('ecotrack_token'); sessionStorage.removeItem('ecotrack_token'); } catch {} store.clear(); sessionStorage.removeItem('ecotrack_view'); location.href = 'index.html'; });
  }
})();
