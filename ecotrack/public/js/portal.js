/* Portal screens wired to the Laravel API (see /api routes). */
(function () {
  const dash = document.getElementById('dash'); if (!dash || !dash.dataset.view) return;
  const view = dash.dataset.view, $ = (s) => document.querySelector(s);
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const on = (sel) => { const e = $(sel); return e && !e.closest('[hidden]'); };
  const say = (t, ok = true) => { const m = $('#msg'); m.className = 'form-msg show ' + (ok ? 'ok' : 'error'); m.textContent = t; };
  const post = (p, body, done) => api(p, { method: 'POST', body: body || {} }).then((r) => { if (done) say(done(r)); return r; }).catch((e) => { say(e.message, false); throw e; });
  const row = (title, sub, btns) => `<div class="reward"><span><b>${title}</b><br><small>${sub}</small></span><span>${btns}</span></div>`;
  const btn = (a, id, t) => `<button class="btn btn-outline btn-sm" data-a="${a}" data-id="${id}">${t}</button> `;
  const pos = () => new Promise((ok) => navigator.geolocation ? navigator.geolocation.getCurrentPosition((p) => ok([p.coords.latitude, p.coords.longitude]), () => ok([-0.4833, 37.1275]), { timeout: 5000 }) : ok([-0.4833, 37.1275]));

  // Points
  const loadPoints = () => api('points').then((d) => {
    $('#pts').textContent = d.points;
    $('#rewards').innerHTML = Object.entries(d.rewards).map(([k, r]) => row(esc(r.label), r.points + ' pts', `<button class="btn btn-outline btn-sm" data-a="redeem" data-id="${k}" ${d.points < r.points ? 'disabled' : ''}>Redeem</button>`)).join('');
  }).catch((e) => say(e.message, false));
  if (on('#rewards')) loadPoints();

  // Wanted list + map
  let map;
  if (on('#wants')) pos().then(([lat, lng]) => api(`wants?lat=${lat}&lng=${lng}`).then((rows) => {
    $('#wants').innerHTML = rows.map((w) => `<div class="want"><span class="km">${w.km} km</span><b>${esc(w.material)}</b><small>${esc(w.recycler)} · wants ${w.kg} kg · KES ${w.price}/kg</small></div>`).join('') || '<p>No wanted items yet.</p>';
    map = L.map('wmap').setView([lat, lng], 11);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
    rows.forEach((w) => L.marker([w.lat, w.lng]).addTo(map).bindPopup(`<b>${esc(w.recycler)}</b><br>${esc(w.material)} · KES ${w.price}/kg`));
    L.circleMarker([lat, lng], { radius: 8, color: '#226b3d', fillOpacity: .9 }).addTo(map).bindPopup('You');
  }).catch((e) => say(e.message, false)));

  // Lots
  const lotBtns = (l) => {
    let h = l.recycler_id ? btn('contact', l.id, 'Contact') : '';
    if (view !== 'collector') { if (l.status === 'listed') h += btn('reserve', l.id, 'Reserve'); if (l.status === 'reserved') h += btn('deliver', l.id, 'Weigh & deliver'); if (l.status === 'delivered') h += btn('pay', l.id, 'Pay via M-Pesa'); }
    if (view !== 'recycler' && ['delivered', 'paid'].includes(l.status)) h += btn('dispute', l.id, 'Dispute');
    return h;
  };
  const loadLots = () => on('#lots') && api('lots').then((ls) => { $('#lots').innerHTML = ls.map((l) => row(esc(l.material) + ' · ' + l.est_kg + ' kg est.', esc(l.status) + (l.total ? ' · KES ' + l.total : ''), lotBtns(l))).join('') || '<p style="color:var(--ink-2)">No lots yet.</p>'; });
  loadLots();
  $('#lot-form').addEventListener('submit', (e) => { e.preventDefault(); const f = e.target; post('lots', { material: f.material.value, est_kg: +f.est_kg.value }, () => 'Lot listed. Matching recyclers were alerted.').then(() => { f.reset(); loadLots(); }).catch(() => {}); });
  $('#want-form').addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target, [lat, lng] = await pos(); post('wants', { material: f.material.value, kg: +f.kg.value, price: +f.price.value, lat, lng }, () => 'Posted. Collectors were alerted.').then(() => f.reset()).catch(() => {}); });

  // Admin overview: every user, pickup, lot and payment
  let OV = null, tab = 'users';
  const COLS = { users: [['name', 'Name'], ['role', 'Role'], ['email', 'Email'], ['phone', 'Phone'], ['status', 'Status']], bookings: [['date', 'Date'], ['slot', 'Slot'], ['household', 'Household'], ['collector', 'Collector'], ['estate', 'Location'], ['status', 'Status']], lots: [['id', '#'], ['material', 'Material'], ['est_kg', 'Est kg'], ['status', 'Status'], ['total', 'Total KES'], ['commission', 'Commission']], payments: [['lot_id', 'Lot'], ['amount', 'KES'], ['status', 'Status'], ['receipt', 'Receipt']] };
  const td = 'style="padding:8px;border-bottom:1px solid var(--line);text-align:left"';
  function drawOv() {
    if (!OV) return;
    $('#stats').innerHTML = Object.entries(OV.stats).map(([k, v]) => `<article class="card"><p class="tag">${esc(k.replace(/_/g, ' '))}</p><h3>${esc(v)}</h3></article>`).join('');
    document.querySelectorAll('#ov-tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.t === tab)));
    const cols = COLS[tab], act = (u) => u.role === 'admin' ? '' : btn('status:' + (u.status === 'suspended' ? 'active' : 'suspended'), u.id, u.status === 'suspended' ? 'Activate' : 'Suspend') + btn('pw', u.id, 'Reset password');
    $('#ov-table').innerHTML = '<table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr>' + cols.map((c) => `<th ${td}>${c[1]}</th>`).join('') + (tab === 'users' ? '<th></th>' : '') + '</tr></thead><tbody>' +
      OV[tab].map((r) => '<tr>' + cols.map((c) => `<td ${td}>${esc(r[c[0]])}</td>`).join('') + (tab === 'users' ? `<td ${td}>${act(r)}</td>` : '') + '</tr>').join('') + '</tbody></table>';
  }
  function loadOv() { if (on('#stats')) api('admin/overview').then((d) => { OV = d; drawOv(); }).catch((e) => say(e.message, false)); }
  const tabs = $('#ov-tabs'); if (tabs) tabs.addEventListener('click', (e) => { const b = e.target.closest('button[data-t]'); if (b) { tab = b.dataset.t; drawOv(); } });

  // Admin
  const loadAdmin = () => {
    if (!on('#pending')) return;
    loadOv();
    api('admin/pending').then((u) => { $('#pending').innerHTML = u.map((x) => row(esc(x.business || x.name), esc(x.role + ' · ' + x.email), btn('approve', x.id, 'Approve'))).join('') || '<p style="color:var(--ink-2)">Nothing waiting.</p>'; });
    api('admin/disputes').then((d) => { $('#disputes').innerHTML = d.map((x) => row('Lot #' + x.lot_id + ' · ' + esc(x.material), esc(x.reason), btn('resolve', x.id, 'Resolve'))).join('') || '<p style="color:var(--ink-2)">No open disputes.</p>'; });
    api('admin/payouts').then((p) => { $('#payouts').innerHTML = p.map((x) => row(esc(x.name) + ' · KES ' + x.amount, 'Lot #' + x.lot_id + ' · ' + esc(x.phone), btn('paid', x.id, 'Mark paid'))).join('') || '<p style="color:var(--ink-2)">No payouts waiting.</p>'; });
  };
  loadAdmin();

  document.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-a]'); if (!b) return; const id = b.dataset.id; let n;
    try {
      if (b.dataset.a.startsWith('status:')) { await post(`admin/users/${id}/status`, { status: b.dataset.a.split(':')[1] }, () => 'Account updated.'); loadOv(); return; }
      switch (b.dataset.a) {
        case 'redeem': await post('points/redeem', { reward: id }, (r) => 'Redeemed: ' + r.redeemed + '. ' + r.note); loadPoints(); break;
        case 'reserve': await post(`lots/${id}/reserve`, {}, (r) => 'Reserved. Collector will be told to call ' + r.recycler.phone); loadLots(); break;
        case 'contact': { const c = await api(`lots/${id}/contact`); say(`Collector: ${c.collector.name} ${c.collector.phone} · Recycler: ${c.recycler.business || c.recycler.name} ${c.recycler.phone}`); break; }
        case 'deliver': { const kg = prompt('Final weight in kg'); const price = kg && prompt('Price per kg (KES) after grading'); if (!price) break; await post(`lots/${id}/deliver`, { final_kg: +kg, price: +price }, (r) => 'Recorded. Commission KES ' + r.commission); loadLots(); break; }
        case 'pay': { const phone = prompt('M-Pesa number to pay from (07… or 2547…)'); if (!phone) break; await post(`lots/${id}/pay`, { phone }, (r) => r.message); break; }
        case 'dispute': { const reason = prompt('What is wrong? (min 10 characters)'); if (!reason) break; await post(`lots/${id}/dispute`, { reason }, () => 'Dispute sent to the administrator.'); break; }
        case 'pw': { const pw = prompt('New password (8+ characters, include a number)'); if (!pw) break; await post(`admin/users/${id}/password`, { password: pw }, () => 'Password reset.'); break; }
        case 'approve': await post(`admin/approve/${id}`, {}, () => 'Approved.'); loadAdmin(); break;
        case 'resolve': { const kg = prompt('Corrected final kg'); n = kg && prompt('Corrected price per kg'); if (!n) break; await post(`admin/disputes/${id}/resolve`, { final_kg: +kg, price: +n }, (r) => 'Resolved. New total KES ' + r.total + (r.note ? ' — ' + r.note : '')); loadAdmin(); break; }
        case 'paid': { const ref = prompt('M-Pesa reference of the payout you sent'); if (!ref) break; await post(`admin/payouts/${id}/paid`, { reference: ref }, () => 'Marked paid.'); loadAdmin(); break; }
      }
    } catch {}
  });
})();
