/* Nova Sub front end. One file, one small function per page (chosen by <body data-page="...">).
   Everything user-supplied is passed through esc() before it touches innerHTML. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const naira = (n) => '₦' + Number(n || 0).toLocaleString('en-NG');
const fmtDate = (s) => new Date(String(s).replace(' ', 'T') + 'Z').toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method, credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) { const e = new Error(data.error || 'Something went wrong. Please try again.'); e.status = res.status; e.fields = data.fields; throw e; }
  return data;
}

function toast(msg, type = 'success') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.append(box); }
  const t = document.createElement('div');
  t.className = 'toast ' + type; t.textContent = msg; box.append(t);
  setTimeout(() => t.remove(), 4500);
}

function setLoading(btn, on, label) {
  if (!btn) return;
  if (on) { btn.dataset.label = btn.textContent; btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>' + esc(label || 'Please wait'); }
  else { btn.disabled = false; btn.textContent = btn.dataset.label || btn.textContent; }
}

function clearErrors(form) { $$('.err', form).forEach((e) => (e.textContent = '')); $$('input.invalid', form).forEach((i) => i.classList.remove('invalid')); const fe = $('.form-error', form); if (fe) fe.classList.add('hidden'); }
function showErrors(form, err) {
  const f = err.fields || {};
  Object.keys(f).forEach((k) => {
    const out = form.querySelector(`.err[data-for="${CSS.escape(k)}"]`); const inp = form.elements[k];
    if (out) out.textContent = f[k]; if (inp) inp.classList.add('invalid');
  });
  const fe = $('.form-error', form);
  if (fe && !Object.keys(f).length) { fe.textContent = err.message; fe.classList.remove('hidden'); }
  else if (!Object.keys(f).length) toast(err.message, 'error');
}

// Wires a form: clears errors, shows a spinner, calls handler(data), shows errors on failure
function onSubmit(form, label, handler) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(form);
    const btn = $('button[type=submit]', form);
    setLoading(btn, true, label);
    try { await handler(Object.fromEntries(new FormData(form))); }
    catch (err) { if (err.status === 401 && !form.dataset.public) { location.href = '/login.html'; return; } showErrors(form, err); }
    finally { setLoading(btn, false); }
  });
}

const statusBadge = (s) => `<span class="badge ${esc(s)}">${esc(s)}</span>`;
const typeLabel = (t) => ({ funding: 'Wallet funding', adjustment: 'Admin deduction' }[t.type] || `${t.network} ${t.plan_label || ''}`);

function txRows(rows) {
  if (!rows.length) return '<tr><td colspan="6"><div class="empty">No transactions yet. Fund your wallet to get started.</div></td></tr>';
  return rows.map((t) => `<tr>
    <td>${esc(fmtDate(t.created_at))}</td><td>${esc(t.type === 'purchase' ? t.network : t.type === 'funding' ? 'Funding' : 'Adjustment')}</td>
    <td>${esc(t.type === 'purchase' ? t.plan_label : t.note || '')}</td><td>${esc(t.phone_number || '-')}</td>
    <td>${t.type === 'adjustment' ? '-' : ''}${naira(t.amount)}</td><td>${statusBadge(t.status)}</td></tr>`).join('');
}

async function requireUser({ admin = false } = {}) {
  let user;
  try { ({ user } = await api('/auth/me')); } catch { location.href = '/login.html'; return new Promise(() => {}); }
  if (admin && user.role !== 'admin') { location.href = '/dashboard.html'; return new Promise(() => {}); }
  renderNav(user);
  return user;
}

function renderNav(user) {
  const page = document.body.dataset.page;
  const links = [['dashboard', '/dashboard.html', 'Dashboard'], ['buy', '/buy-data.html', 'Buy data'], ['fund', '/fund.html', 'Fund wallet'], ['history', '/history.html', 'Transactions'], ['profile', '/profile.html', 'Profile']];
  if (user.role === 'admin') links.push(['admin', '/admin.html', 'Admin']);
  $('#topbar').innerHTML = `<div class="container"><a class="brand" href="/dashboard.html">Nova<b>Sub</b></a>
    <nav class="nav" aria-label="Main">${links.map(([k, h, l]) => `<a href="${h}" ${k === page ? 'class="active" aria-current="page"' : ''}>${l}</a>`).join('')}
    <button class="linklike" id="logout" type="button">Log out</button></nav></div>`;
  $('#logout').addEventListener('click', async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); location.href = '/'; });
}

async function redirectIfLoggedIn() { try { await api('/auth/me'); location.href = '/dashboard.html'; } catch { /* not logged in */ } }

const pages = {
  signup() {
    redirectIfLoggedIn();
    const form = $('#form'); form.dataset.public = '1';
    onSubmit(form, 'Creating account', async (d) => {
      if (d.password !== d.confirm_password) { const e = new Error('Passwords do not match'); e.fields = { confirm_password: 'Passwords do not match' }; throw e; }
      await api('/auth/signup', { method: 'POST', body: d });
      toast('Account created. Welcome to Nova Sub!'); setTimeout(() => (location.href = '/dashboard.html'), 600);
    });
  },

  login() {
    redirectIfLoggedIn();
    const form = $('#form'); form.dataset.public = '1';
    onSubmit(form, 'Logging in', async (d) => {
      const { user } = await api('/auth/login', { method: 'POST', body: d });
      location.href = user.role === 'admin' ? '/admin.html' : '/dashboard.html';
    });
  },

  forgot() {
    const token = new URLSearchParams(location.search).get('token');
    const req = $('#reqForm'), reset = $('#resetForm');
    req.dataset.public = reset.dataset.public = '1';
    if (token) { req.classList.add('hidden'); reset.classList.remove('hidden'); $('#title').textContent = 'Choose a new password'; }
    onSubmit(req, 'Sending', async (d) => { const r = await api('/auth/forgot', { method: 'POST', body: d }); toast(r.message, 'info'); req.reset(); });
    onSubmit(reset, 'Saving', async (d) => {
      const r = await api('/auth/reset', { method: 'POST', body: { token, password: d.password } });
      toast(r.message); setTimeout(() => (location.href = '/login.html'), 1200);
    });
  },

  async dashboard() {
    const user = await requireUser();
    $('#hello').textContent = 'Hi, ' + user.full_name.split(' ')[0];
    $('#balance').textContent = naira(user.wallet_balance);
    const { rows } = await api('/transactions?limit=5');
    $('#recent').innerHTML = txRows(rows);
  },

  async buy() {
    const user = await requireUser();
    let balance = user.wallet_balance, network = null, plan = null;
    const setBalance = (b) => { balance = b; $('#balance').textContent = naira(b); };
    setBalance(balance);
    const planBox = $('#plans'), form = $('#form'), dlg = $('#confirm');

    $$('.choice').forEach((b) => b.addEventListener('click', async () => {
      $$('.choice').forEach((x) => x.setAttribute('aria-pressed', x === b)); network = b.dataset.net; plan = null;
      planBox.innerHTML = '<p class="muted">Loading plans...</p>';
      try {
        const { plans } = await api('/data/plans?network=' + encodeURIComponent(network));
        planBox.innerHTML = plans.length ? plans.map((p) => `<button type="button" class="plan" data-id="${p.id}" aria-pressed="false">
          <span class="size">${esc(p.size)}</span><span class="price">${naira(p.price)}</span><span class="valid">${esc(p.validity)}</span></button>`).join('')
          : '<p class="muted">No plans available for this network right now.</p>';
        $$('.plan', planBox).forEach((el) => el.addEventListener('click', () => {
          $$('.plan', planBox).forEach((x) => x.setAttribute('aria-pressed', x === el));
          plan = plans.find((p) => p.id === Number(el.dataset.id)); $('#plan-err').textContent = '';
        }));
      } catch (e) { planBox.innerHTML = ''; toast(e.message, 'error'); }
    }));

    form.addEventListener('submit', (e) => {
      e.preventDefault(); clearErrors(form);
      const phone = form.elements.phone.value.replace(/[\s-]/g, '').replace(/^\+234/, '0');
      let bad = false;
      if (!network) { $('#net-err').textContent = 'Choose a network'; bad = true; }
      if (!/^0[789][01]\d{8}$/.test(phone)) { $('.err[data-for=phone]').textContent = 'Enter a valid Nigerian number, e.g. 08031234567'; form.elements.phone.classList.add('invalid'); bad = true; }
      if (!plan) { $('#plan-err').textContent = 'Choose a data plan'; bad = true; }
      if (bad) return;
      if (plan.price > balance) { toast('Your wallet balance is too low. Fund your wallet first.', 'error'); return; }
      $('#sum').innerHTML = `<dl><dt>Network</dt><dd>${esc(plan.network)}</dd><dt>Plan</dt><dd>${esc(plan.size)} / ${esc(plan.validity)}</dd><dt>Number</dt><dd>${esc(phone)}</dd><dt>Price</dt><dd>${naira(plan.price)}</dd></dl>`;
      dlg.dataset.phone = phone; dlg.showModal();
    });
    $('#cancel').addEventListener('click', () => dlg.close());
    $('#pay').addEventListener('click', async () => {
      const btn = $('#pay'); setLoading(btn, true, 'Processing');
      try {
        const r = await api('/data/purchase', { method: 'POST', body: { plan_id: plan.id, phone: dlg.dataset.phone } });
        setBalance(r.balance); dlg.close();
        toast(r.message, r.status === 'successful' ? 'success' : r.status === 'failed' ? 'error' : 'info');
        if (r.status !== 'failed') { form.reset(); plan = null; $$('.plan', planBox).forEach((x) => x.setAttribute('aria-pressed', 'false')); }
      } catch (e) { dlg.close(); if (e.status === 401) location.href = '/login.html'; else toast(e.message, 'error'); }
      finally { setLoading(btn, false); }
    });
  },

  async fund() {
    const user = await requireUser();
    $('#balance').textContent = naira(user.wallet_balance);
    const form = $('#form');
    $$('.quick button').forEach((b) => b.addEventListener('click', () => (form.elements.amount.value = b.dataset.amt)));
    onSubmit(form, 'Starting payment', async (d) => {
      const amount = Number(d.amount);
      if (!Number.isInteger(amount) || amount < 100) { const e = new Error('Minimum is ₦100'); e.fields = { amount: 'Enter a whole amount of at least ₦100' }; throw e; }
      const r = await api('/wallet/fund', { method: 'POST', body: { amount } });
      location.href = r.url; // Paystack checkout (or the dev test page)
    });
  },

  async callback() {
    await requireUser();
    const ref = new URLSearchParams(location.search).get('reference') || new URLSearchParams(location.search).get('trxref');
    const box = $('#result');
    const show = (icon, title, text) => (box.innerHTML = `<div class="icon">${icon}</div><h2>${esc(title)}</h2><p class="muted">${esc(text)}</p>`);
    if (!ref) return show('⚠️', 'Missing payment reference', 'Go to Transactions to see your payments.');
    for (let i = 0; i < 6; i++) {
      try {
        const r = await api('/wallet/verify?reference=' + encodeURIComponent(ref));
        if (r.status === 'successful') return show('✅', `${naira(r.amount)} added`, `Your new balance is ${naira(r.balance)}.`);
        if (r.status === 'failed') return show('❌', 'Payment not completed', 'No money was added. You can try again.');
      } catch (e) { return show('⚠️', 'Could not confirm payment', e.message); }
      await new Promise((r) => setTimeout(r, 3000));
    }
    show('⏳', 'Still confirming', 'Your payment is taking longer than usual. Check Transactions in a few minutes. If you were charged, it will be credited automatically.');
  },

  async history() {
    await requireUser();
    let page = 1; const tbody = $('#rows'), more = $('#more');
    async function load() {
      setLoading(more, true, 'Loading');
      try {
        const r = await api(`/transactions?page=${page}&limit=20`);
        if (r.rows.length || page === 1) tbody.insertAdjacentHTML('beforeend', txRows(r.rows));
        more.classList.toggle('hidden', page * r.limit >= r.total); page++;
      } finally { setLoading(more, false); }
    }
    more.addEventListener('click', load); load();
  },

  async profile() {
    const user = await requireUser();
    const f1 = $('#details'), f2 = $('#password');
    f1.elements.full_name.value = user.full_name; f1.elements.phone.value = user.phone; $('#email').textContent = user.email;
    onSubmit(f1, 'Saving', async (d) => { const r = await api('/profile', { method: 'PUT', body: d }); toast(r.message); });
    onSubmit(f2, 'Updating', async (d) => {
      if (d.new_password !== d.confirm_password) { const e = new Error('Passwords do not match'); e.fields = { confirm_password: 'Passwords do not match' }; throw e; }
      const r = await api('/profile/password', { method: 'PUT', body: { current_password: d.current_password, new_password: d.new_password } });
      toast(r.message); f2.reset();
    });
  },

  async admin() {
    await requireUser({ admin: true });
    const tabs = $$('.tabs button'), panes = $$('[data-pane]');
    const loaders = { overview: loadStats, users: loadUsers, tx: loadTx, plans: loadPlans };
    const show = (name) => { tabs.forEach((t) => t.setAttribute('aria-selected', t.dataset.tab === name)); panes.forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== name)); loaders[name](); };
    tabs.forEach((t) => t.addEventListener('click', () => show(t.dataset.tab)));
    const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, 'error'); } };

    async function loadStats() {
      const s = await api('/admin/stats');
      $('#stats').innerHTML = [['Revenue', naira(s.revenue)], ['Successful purchases', s.purchases], ['Users', s.users], ['Pending purchases', s.pending], ['Total in wallets', naira(s.wallets)]]
        .map(([l, v]) => `<div class="card stat"><div class="muted small">${l}</div><div class="n">${esc(v)}</div></div>`).join('');
    }
    let users = [];
    async function loadUsers() {
      users = (await api('/admin/users')).users;
      $('#users').innerHTML = users.map((u) => `<tr><td>${u.id}</td><td>${esc(u.full_name)}</td><td>${esc(u.email)}</td><td>${esc(u.phone)}</td><td>${naira(u.wallet_balance)}</td><td>${esc(u.role)}</td><td>${esc(fmtDate(u.created_at))}</td>
        <td><button class="btn secondary small" data-wallet="${u.id}">Adjust wallet</button></td></tr>`).join('');
    }
    async function loadTx() {
      const { rows } = await api('/admin/transactions');
      $('#tx').innerHTML = rows.map((t) => `<tr><td>${esc(fmtDate(t.created_at))}</td><td>${esc(t.user_email)}</td><td>${esc(t.type)}</td><td>${esc(t.network || '-')}</td><td>${esc(t.plan_label || t.note || '-')}</td><td>${esc(t.phone_number || '-')}</td>
        <td>${naira(t.amount)}</td><td>${statusBadge(t.status)}</td><td class="small">${esc(t.reference)}</td>
        <td>${t.type === 'purchase' && t.status === 'pending' ? `<button class="btn secondary small" data-res="success" data-id="${t.id}">Delivered</button> <button class="btn danger small" data-res="fail" data-id="${t.id}">Refund</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="10"><div class="empty">No transactions yet.</div></td></tr>';
    }
    let plans = [];
    async function loadPlans() {
      plans = (await api('/admin/plans')).plans;
      $('#plans').innerHTML = plans.map((p) => `<tr><td>${esc(p.network)}</td><td>${esc(p.plan_name)}</td><td>${esc(p.size)}</td><td>${naira(p.price)}</td><td>${esc(p.validity)}</td><td class="small">${esc(p.vendor_code || 'not set')}</td><td>${statusBadge(p.status)}</td>
        <td><button class="btn secondary small" data-edit="${p.id}">Edit</button> <button class="btn danger small" data-del="${p.id}">Delete</button></td></tr>`).join('');
    }

    // wallet dialog
    const wd = $('#walletDlg'), wf = $('#walletForm');
    document.addEventListener('click', guard(async (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.wallet) { const u = users.find((x) => x.id === Number(t.dataset.wallet)); wf.dataset.id = u.id; $('#walletWho').textContent = `${u.full_name} (${naira(u.wallet_balance)})`; wf.reset(); wd.showModal(); }
      if (t.dataset.res) { if (!confirm(t.dataset.res === 'success' ? 'Mark this purchase as delivered?' : 'Mark as failed and refund the user?')) return; const r = await api(`/admin/transactions/${t.dataset.id}/resolve`, { method: 'POST', body: { action: t.dataset.res } }); toast(r.message); loadTx(); }
      if (t.dataset.edit) openPlan(plans.find((p) => p.id === Number(t.dataset.edit)));
      if (t.dataset.del) { if (!confirm('Delete this plan? Past transactions keep their record.')) return; await api('/admin/plans/' + t.dataset.del, { method: 'DELETE' }); toast('Plan deleted'); loadPlans(); }
    }));
    $('#walletCancel').addEventListener('click', () => wd.close());
    wf.addEventListener('submit', guard(async (e) => {
      e.preventDefault(); const d = Object.fromEntries(new FormData(wf));
      const r = await api(`/admin/users/${wf.dataset.id}/wallet`, { method: 'POST', body: { action: d.action, amount: Number(d.amount), note: d.note } });
      toast(`${r.message}. New balance ${naira(r.balance)}`); wd.close(); loadUsers();
    }));

    // plan dialog
    const pd = $('#planDlg'), pf = $('#planForm');
    function openPlan(p) {
      pf.reset(); pf.dataset.id = p ? p.id : ''; $('#planTitle').textContent = p ? 'Edit plan' : 'Add plan';
      if (p) ['network', 'plan_name', 'size', 'price', 'validity', 'vendor_code', 'status'].forEach((k) => (pf.elements[k].value = p[k] ?? ''));
      pd.showModal();
    }
    $('#addPlan').addEventListener('click', () => openPlan(null));
    $('#planCancel').addEventListener('click', () => pd.close());
    pf.addEventListener('submit', guard(async (e) => {
      e.preventDefault(); const d = Object.fromEntries(new FormData(pf)); d.price = Number(d.price);
      await api(pf.dataset.id ? '/admin/plans/' + pf.dataset.id : '/admin/plans', { method: pf.dataset.id ? 'PUT' : 'POST', body: d });
      toast('Plan saved'); pd.close(); loadPlans();
    }));
    show('overview');
  },
};

document.addEventListener('DOMContentLoaded', () => { const fn = pages[document.body.dataset.page]; if (fn) fn(); });
