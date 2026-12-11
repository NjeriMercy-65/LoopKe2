/* API helper. Real mode calls /api/*. Preview mode (js/config.js) answers from sample data so every page can be explored without a server. */
(function () {
  const real = async function (path, opts = {}) {
    const token = sessionStorage.getItem('ecotrack_token') || localStorage.getItem('ecotrack_token');
    let res;
    try { res = await fetch((window.ECO_API || '/api/') + path, {
      method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    }); } catch { throw new Error('Cannot reach the server. Start the Laravel backend (php artisan serve), or set ECO_PREVIEW = true in js/config.js to browse with sample data.'); }
    const data = res.status === 204 ? null : await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.message || Object.values(data?.errors || {})[0]?.[0] || (res.status === 404 ? 'API not found (404). Is this site being served by the Laravel backend?' : 'Server error ' + res.status));
    return data;
  };
  if (!window.ECO_PREVIEW) { window.api = real; return; }

  const KEY = 'ecotrack_preview';
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return iso(d); };
  const tok = () => Array.from({ length: 32 }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 32)]).join('');
  const bag = (category, status = 'booked') => ({ category, status, qr_url: location.origin + '/b/' + tok() });
  const REWARDS = { airtime50: { label: 'KES 50 airtime', points: 500 }, data1gb: { label: '1 GB data bundle', points: 900 }, mpesa100: { label: 'KES 100 M-Pesa', points: 1000 }, stickers5: { label: '5 free bag stickers', points: 300 }, trees3: { label: 'Plant 3 seedlings', points: 400 } };
  const seed = () => ({
    seq: 100, points: 1200,
    users: [
      { id: 1, name: 'Administrator', email: 'admin@preview.test', phone: '+254700000001', role: 'admin', status: 'active' },
      { id: 2, name: 'Wanjiru Kamau', email: 'wanjiru@example.com', phone: '+254711000002', role: 'household', status: 'active' },
      { id: 3, name: 'Peter Mwangi', email: 'peter@example.com', phone: '+254722000003', role: 'household', status: 'active' },
      { id: 4, name: 'John Kariuki', email: 'john@example.com', phone: '+254733000004', role: 'collector', status: 'active' },
      { id: 5, name: 'Mary Wambui', email: 'mary@example.com', phone: '+254744000005', role: 'collector', status: 'pending' },
      { id: 6, name: 'Mt Kenya Plastics', business: 'Mt Kenya Plastics', email: 'info@mkplastics.example', phone: '+254755000006', role: 'recycler', status: 'active' },
      { id: 7, name: 'Nyeri Metals', business: 'Nyeri Metals', email: 'hello@nyerimetals.example', phone: '+254766000007', role: 'recycler', status: 'pending' },
    ],
    bookings: [
      { id: 1, date: iso(), slot: '08:00-10:00', estate: 'Karatina Town', status: 'booked', household: 'Wanjiru Kamau', collector: 'John Kariuki', collector_id: 4, bags: [bag('organic'), bag('recyclable')] },
      { id: 2, date: tomorrow(), slot: '14:00-16:00', estate: 'Nyeri Ruringu', status: 'booked', household: 'Peter Mwangi', collector: 'John Kariuki', collector_id: 4, bags: [bag('hazardous'), bag('residual')] },
    ],
    wants: [
      { id: 1, recycler: 'Mt Kenya Plastics', material: 'PET bottles', kg: 200, price: 30, lat: -0.4201, lng: 36.9476 },
      { id: 2, recycler: 'Karatina Paper Mill', material: 'Cardboard & paper', kg: 500, price: 12, lat: -0.4833, lng: 37.1275 },
      { id: 3, recycler: 'Nyeri Metals', material: 'Aluminium cans', kg: 50, price: 110, lat: -0.4167, lng: 36.9511 },
      { id: 4, recycler: 'Green Glass Co.', material: 'Glass bottles', kg: 300, price: 6, lat: -0.4514, lng: 37.0102 },
    ],
    lots: [
      { id: 1, collector_id: 4, recycler_id: null, material: 'PET bottles', est_kg: 80, status: 'listed', total: null, commission: 0 },
      { id: 2, collector_id: 4, recycler_id: 6, material: 'Cardboard', est_kg: 120, status: 'reserved', total: null, commission: 0 },
      { id: 3, collector_id: 4, recycler_id: 6, material: 'Aluminium cans', est_kg: 20, status: 'delivered', final_kg: 18.5, price: 105, total: 1942.5, commission: 155.4 },
      { id: 4, collector_id: 4, recycler_id: 6, material: 'PET bottles', est_kg: 60, status: 'paid', final_kg: 58, price: 30, total: 1740, commission: 139.2 },
    ],
    payments: [{ lot_id: 4, amount: 1740, status: 'paid', receipt: 'PREVIEW4X7K2' }],
    disputes: [{ id: 1, lot_id: 3, material: 'Aluminium cans', reason: 'Weighed 18.5 kg but I delivered about 20 kg.', status: 'open' }],
    payouts: [{ id: 1, lot_id: 4, amount: 1600.8, name: 'John Kariuki', phone: '+254733000004', status: 'pending' }],
  });
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { return seed(); } };
  const save = (S) => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  const fail = (m) => { throw new Error(m); };

  window.api = async function (path, opts = {}) {
    const S = load(), b = opts.body || {}, method = opts.method || (opts.body ? 'POST' : 'GET');
    const [p, qs] = path.split('?'), q = new URLSearchParams(qs || ''); let m;
    const ok = (x) => { save(S); return x; };
    const lot = (id) => S.lots.find((l) => l.id === +id) || fail('Lot not found.');
    await new Promise((r) => setTimeout(r, 120));

    if (p === 'login') { const e = String(b.email || '').toLowerCase(), role = ['admin', 'collector', 'recycler'].find((x) => e.startsWith(x)) || 'household'; const u = S.users.find((x) => x.role === role && x.status === 'active'); return { token: 'preview', user: { id: u.id, name: u.name, email: b.email, role } }; }
    if (p === 'register') return { status: b.role === 'household' ? 'active' : 'pending' };
    if (p === 'logout') return null;
    if (p === 'bookings' && method === 'GET') return S.bookings;
    if (p === 'bookings') {
      if (!b.categories?.length) fail('Choose at least one bag.');
      const bk = { id: ++S.seq, date: b.date, slot: b.slot, estate: b.estate || '', status: 'booked', household: 'You (preview)', collector: 'John Kariuki', collector_id: 4, bags: b.categories.map((c) => bag(c)) };
      S.bookings.unshift(bk); return ok({ booking_id: bk.id, bags: bk.bags });
    }
    if (p === 'points') return { points: S.points, rewards: REWARDS };
    if (p === 'points/redeem') { const r = REWARDS[b.reward] || fail('Unknown reward.'); if (S.points < r.points) fail('Not enough points.'); S.points -= r.points; return ok({ redeemed: r.label, note: 'Preview: nothing was paid out.' }); }
    if (/^scan\//.test(p)) return { category: 'recyclable', household: 'Wanjiru', flagged: !!b.contaminated };
    if (p === 'location') return null;
    if (/^collectors\/\d+\/location$/.test(p)) return { lat: -0.4833 + Math.random() * 0.004, lng: 37.1275 + Math.random() * 0.004, at: new Date().toISOString() };
    if (p === 'wants' && method === 'GET') {
      const lat = +q.get('lat') || -0.4833, lng = +q.get('lng') || 37.1275, r = Math.PI / 180;
      return S.wants.map((w) => { const a = Math.sin((w.lat - lat) * r / 2) ** 2 + Math.cos(lat * r) * Math.cos(w.lat * r) * Math.sin((w.lng - lng) * r / 2) ** 2; return { ...w, km: +(12742 * Math.asin(Math.sqrt(a))).toFixed(1) }; }).sort((x, y) => x.km - y.km);
    }
    if (p === 'wants') { S.wants.push({ id: ++S.seq, recycler: 'You (preview)', material: b.material, kg: b.kg, price: b.price, lat: b.lat, lng: b.lng }); return ok({ id: S.seq }); }
    if (p === 'lots' && method === 'GET') return S.lots;
    if (p === 'lots') { S.lots.unshift({ id: ++S.seq, collector_id: 4, recycler_id: null, material: b.material, est_kg: b.est_kg, status: 'listed', total: null, commission: 0 }); return ok({ id: S.seq }); }
    if ((m = p.match(/^lots\/(\d+)\/(\w+)$/))) {
      const l = lot(m[1]);
      if (m[2] === 'reserve') { l.status = 'reserved'; l.recycler_id = 6; return ok({ status: 'reserved', recycler: { name: 'Mt Kenya Plastics', phone: '+254755000006' } }); }
      if (m[2] === 'deliver') { l.final_kg = b.final_kg; l.price = b.price; l.total = +(b.final_kg * b.price).toFixed(2); l.commission = +(l.total * 0.08).toFixed(2); l.status = 'delivered'; return ok({ commission: l.commission }); }
      if (m[2] === 'pay') { l.status = 'paid'; S.payments.unshift({ lot_id: l.id, amount: l.total, status: 'paid', receipt: 'PREVIEW' + tok().slice(0, 6).toUpperCase() }); S.payouts.push({ id: ++S.seq, lot_id: l.id, amount: +(l.total - l.commission).toFixed(2), name: 'John Kariuki', phone: '+254733000004', status: 'pending' }); return ok({ message: 'Preview: payment simulated, no PIN prompt.' }); }
      if (m[2] === 'dispute') { S.disputes.push({ id: ++S.seq, lot_id: l.id, material: l.material, reason: b.reason, status: 'open' }); return ok({ status: 'open' }); }
      if (m[2] === 'contact') return { collector: { name: 'John Kariuki', phone: '+254733000004' }, recycler: { business: 'Mt Kenya Plastics', name: 'Mt Kenya Plastics', phone: '+254755000006' } };
    }
    if ((m = p.match(/^lots\/(\d+)\/contact$/))) return { collector: { name: 'John Kariuki', phone: '+254733000004' }, recycler: { business: 'Mt Kenya Plastics', name: 'Mt Kenya Plastics', phone: '+254755000006' } };
    if (/^admin\/users\/\d+\/password$/.test(p)) return ok({ status: 'password reset' });
    if (p === 'admin/pending') return S.users.filter((u) => u.status === 'pending');
    if ((m = p.match(/^admin\/approve\/(\d+)$/))) { S.users.find((u) => u.id === +m[1]).status = 'active'; return ok({ status: 'active' }); }
    if ((m = p.match(/^admin\/users\/(\d+)\/status$/))) { S.users.find((u) => u.id === +m[1]).status = b.status; return ok({ status: b.status }); }
    if (p === 'admin/disputes') return S.disputes.filter((d) => d.status === 'open').map((d) => ({ id: d.id, lot_id: d.lot_id, material: d.material, reason: d.reason }));
    if ((m = p.match(/^admin\/disputes\/(\d+)\/resolve$/))) { const d = S.disputes.find((x) => x.id === +m[1]), l = lot(d.lot_id); d.status = 'resolved'; l.final_kg = b.final_kg; l.price = b.price; l.total = +(b.final_kg * b.price).toFixed(2); l.commission = +(l.total * 0.08).toFixed(2); return ok({ total: l.total, note: null }); }
    if (p === 'admin/payouts') return S.payouts.filter((x) => x.status === 'pending');
    if ((m = p.match(/^admin\/payouts\/(\d+)\/paid$/))) { S.payouts.find((x) => x.id === +m[1]).status = 'paid'; return ok({ status: 'paid' }); }
    if (p === 'admin/overview') {
      const n = (r) => S.users.filter((u) => u.role === r).length, td = iso();
      return {
        stats: { households: n('household'), collectors: n('collector'), recyclers: n('recycler'), awaiting_approval: S.users.filter((u) => u.status === 'pending').length, pickups_today: S.bookings.filter((x) => x.date === td).length,
          bags_collected: 14, bags_flagged: 1, open_lots: S.lots.filter((l) => ['listed', 'reserved'].includes(l.status)).length, open_disputes: S.disputes.filter((d) => d.status === 'open').length,
          received_kes: S.payments.reduce((a, x) => a + +x.amount, 0), your_commission_kes: +S.lots.filter((l) => ['delivered', 'paid'].includes(l.status)).reduce((a, l) => a + +l.commission, 0).toFixed(2) },
        users: S.users, bookings: S.bookings, lots: S.lots, payments: S.payments,
      };
    }
    fail('Preview: this action is not simulated (' + p + ').');
  };

  document.addEventListener('DOMContentLoaded', () => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:9999;background:#1d3827;color:#fff;padding:9px 14px;font:600 13px Nunito,system-ui,sans-serif;text-align:center';
    d.innerHTML = 'Preview mode: sample data, nothing is sent to a server. Log in as <b>admin@preview.test</b>, <b>collector@…</b>, <b>recycler@…</b> or any other email (household), with any 8+ character password. <a href="#" id="eco-reset" style="color:#c5ef52">Reset sample data</a>';
    document.body.appendChild(d);
    d.querySelector('#eco-reset').addEventListener('click', (e) => { e.preventDefault(); localStorage.removeItem(KEY); location.reload(); });
  });
})();
