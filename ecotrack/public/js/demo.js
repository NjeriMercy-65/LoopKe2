/*
 * EcoTrack live demo — booking calendar, collector routing map, QR verification.
 * All data lives in localStorage so the demo runs with no backend.
 * In production: swap `save()` / `S.bookings` for calls to your Laravel API and
 * move `sign()` to the server (HMAC with a secret key).
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- config
  const CATS = {
    organic:    { label: 'Organic',    bag: 'Green',  code: 'GRN', color: '#2f9e4f', points: 5 },
    recyclable: { label: 'Recyclable', bag: 'Yellow', code: 'YEL', color: '#f2c230', points: 10, light: true },
    hazardous:  { label: 'Hazardous',  bag: 'Red',    code: 'RED', color: '#d9452f', points: 8 },
    residual:   { label: 'Residual',   bag: 'Black',  code: 'BLK', color: '#1f1f1f', points: 2 },
  };
  const CODE_TO_CAT = Object.fromEntries(Object.entries(CATS).map(([k, v]) => [v.code, k]));
  const SLOTS = [
    { label: '08:00 – 10:00', start: 8 },
    { label: '10:00 – 12:00', start: 10 },
    { label: '14:00 – 16:00', start: 14 },
    { label: '16:00 – 18:00', start: 16 },
  ];
  const SLOT_CAP = 6;          // bookings per slot across the city
  const PER_COLLECTOR = 2;     // bookings per collector per slot
  const BOOK_AHEAD_DAYS = 60;
  const SPEED_KMH = 35;        // average speed on Nyeri County roads, for ETAs
  const ROAD_FACTOR = 1.3;     // straight-line → road distance estimate
  const STOP_MIN = 6;          // minutes spent at each pickup

  // Nyeri County service area: Nyeri town ↔ Karatina (~20 km apart along the Nyeri–Karatina road).
  // Area points are approximate centroids (GeoNames / public gazetteers) — good for a demo, not for navigation.
  const AREAS = {
    nyeri:    { label: 'Nyeri',    center: [-0.4201, 36.9476] },
    karatina: { label: 'Karatina', center: [-0.4817, 37.1251] },
  };
  const COLLECTORS = [
    { id: 'C1', name: 'Wanjiru Kamau',  zone: 'Nyeri Town depot', area: 'nyeri',    lat: -0.4225, lng: 36.9515, color: '#226b3d' },
    { id: 'C2', name: 'Gichuki Mwangi', zone: 'Kiganjo depot',    area: 'nyeri',    lat: -0.3975, lng: 37.0020, color: '#2b6cb0' },
    { id: 'C3', name: 'Muthoni Waweru', zone: 'Karatina depot',   area: 'karatina', lat: -0.4835, lng: 37.1275, color: '#b7791f' },
    { id: 'C4', name: 'Karanja Ndegwa', zone: 'Kibirigwi depot',  area: 'karatina', lat: -0.5270, lng: 37.1760, color: '#805ad5' },
  ];
  const ESTATES = [
    { code: 'NYC', name: 'Nyeri Town (CBD)', area: 'nyeri',    lat: -0.4201, lng: 36.9476 },
    { code: 'RRG', name: "Ruring'u",         area: 'nyeri',    lat: -0.4300, lng: 36.9800 },
    { code: 'KHY', name: 'Kihuyo',           area: 'nyeri',    lat: -0.3850, lng: 36.9136 },
    { code: 'ITH', name: 'Ithenguri',        area: 'nyeri',    lat: -0.4700, lng: 36.9700 },
    { code: 'KGJ', name: 'Kiganjo',          area: 'nyeri',    lat: -0.3963, lng: 37.0001 },
    { code: 'RGU', name: 'Ruguru',           area: 'nyeri',    lat: -0.4167, lng: 37.0500 },
    { code: 'KRT', name: 'Karatina Town',    area: 'karatina', lat: -0.4817, lng: 37.1251 },
    { code: 'KHR', name: 'Kahuroine',        area: 'karatina', lat: -0.4667, lng: 37.0500 },
    { code: 'GTG', name: 'Gatiguru',         area: 'karatina', lat: -0.4167, lng: 37.1000 },
    { code: 'GTJ', name: 'Gathanji',         area: 'karatina', lat: -0.4833, lng: 37.1667 },
    { code: 'KBR', name: 'Kibirigwi',        area: 'karatina', lat: -0.5286, lng: 37.1783 },
  ];
  const SECRET = 'ecotrack-hackathon-demo';
  const KEY = 'ecotrack_demo_nyeri_v1';

  // ---------------------------------------------------------------- helpers
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const today = () => ymd(new Date());
  const fmtDate = (s, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => parseYmd(s).toLocaleDateString('en-GB', opts);
  const fmtMin = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(Math.round(m % 60))}`;
  const fmtTime = (ts) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const collector = (id) => COLLECTORS.find((c) => c.id === id);
  const estate = (code) => ESTATES.find((e) => e.code === code);
  const initials = (n) => n.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  const bagSvg = '<svg viewBox="0 0 60 70" aria-hidden="true"><path d="M18 8l12 8 12-8-2 12H20z" fill="currentColor" opacity=".7"/><rect x="6" y="18" width="48" height="48" rx="14" fill="currentColor"/><path d="M16 30v22" stroke="#fff" stroke-opacity=".35" stroke-width="2.5" stroke-linecap="round"/></svg>';

  function km(a, b) {
    const R = 6371, toR = Math.PI / 180;
    const dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  let toastT;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600);
  }

  // ---------------------------------------------------------------- QR signing
  // Demo-only signature (FNV-1a). A real deployment signs on the server with HMAC.
  function sign(body) {
    let h = 0x811c9dc5;
    const s = body + '|' + SECRET;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, '0').slice(0, 6);
  }
  // ET1 | bag id | category | yyyymmdd | slot | collector | estate | signature
  function payload(b) {
    const body = ['ET1', b.id, CATS[b.cat].code, b.date.replace(/-/g, ''), b.slot, b.collector, b.estate].join('|');
    return body + '|' + sign(body);
  }
  function parsePayload(text) {
    const p = text.trim().split('|');
    if (p.length !== 8 || p[0] !== 'ET1') return { ok: false, reason: 'format' };
    if (sign(p.slice(0, 7).join('|')) !== p[7]) return { ok: false, reason: 'signature', id: p[1] };
    const [, id, code, d, slot, col, est] = p;
    if (!CODE_TO_CAT[code] || !collector(col) || !estate(est) || !/^\d{8}$/.test(d)) return { ok: false, reason: 'format' };
    return { ok: true, data: { id, cat: CODE_TO_CAT[code], date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`, slot: Number(slot), collector: col, estate: est } };
  }
  function qrSvg(text) {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    return { svg: q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }), url: q.createDataURL(8, 4) };
  }

  // ---------------------------------------------------------------- state
  let S = null;
  S = load();
  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.bookings) && s.bookings.every((b) => estate(b.estate) && collector(b.collector))) return s; } catch {}
    return seed();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }

  function slotLoad(date, slot, colId) {
    return S.bookings.filter((b) => b.date === date && b.slot === slot && (!colId || b.collector === colId)).length;
  }
  function assignCollector(date, slot, pt) {
    const ranked = COLLECTORS.map((c) => ({ c, d: km(c, pt) })).sort((a, b) => a.d - b.d);
    const free = ranked.find((r) => slotLoad(date, slot, r.c.id) < PER_COLLECTOR);
    return (free || ranked[0]).c;
  }
  function jitter(e, seedStr) {
    // stable small offset so bookings in one estate don't stack on the map
    let h = 0; for (const ch of seedStr) h = (h * 31 + ch.charCodeAt(0)) | 0;
    const a = ((h & 0xffff) / 0xffff - 0.5) * 0.012, b = (((h >>> 16) & 0xffff) / 0xffff - 0.5) * 0.012;
    return { lat: e.lat + a, lng: e.lng + b };
  }
  function createBooking({ cat, date, slot, estateCode, household }) {
    S.seq += 1;
    const id = `ET-${CATS[cat].code}-${String(S.seq).padStart(4, '0')}`;
    const pt = jitter(estate(estateCode), id);
    const col = assignCollector(date, slot, pt);
    const b = { id, cat, date, slot, estate: estateCode, household, lat: pt.lat, lng: pt.lng, collector: col.id, status: 'assigned', createdAt: Date.now() };
    S.bookings.push(b);
    return b;
  }

  function seed() {
    S = { seq: 40, bookings: [], points: {}, log: [] };
    const t = today(), tm = addDays(t, 1);
    const people = ['Wanjiku Maina', 'Peter Gachanja', 'Njeri Wairimu', 'John Kariuki', 'Nyokabi Mugo', 'Samuel Ndirangu', 'Mary Wambui', 'Joseph Kinyua', 'Grace Wangari', 'David Githinji', 'Esther Muthoni', 'Paul Macharia'];
    const plan = [
      [t, 0, 'NYC', 'recyclable'], [t, 0, 'KRT', 'organic'], [t, 0, 'RRG', 'hazardous'], [t, 0, 'GTJ', 'recyclable'],
      [t, 1, 'KGJ', 'recyclable'], [t, 1, 'KHY', 'residual'], [t, 1, 'KBR', 'organic'], [t, 2, 'ITH', 'recyclable'],
      [t, 2, 'KHR', 'organic'], [t, 2, 'GTG', 'hazardous'], [t, 3, 'RGU', 'recyclable'], [t, 3, 'KRT', 'residual'],
      [tm, 0, 'NYC', 'organic'], [tm, 1, 'KRT', 'recyclable'], [tm, 1, 'RRG', 'residual'], [tm, 2, 'KGJ', 'recyclable'], [tm, 3, 'KBR', 'hazardous'],
    ];
    plan.forEach(([date, slot, est, cat], i) => createBooking({ cat, date, slot, estateCode: est, household: people[i % people.length] }));
    // a couple already collected so the map shows progress
    S.bookings.slice(0, 2).forEach((b) => {
      b.status = 'completed'; b.verifiedAt = Date.now() - 3600e3; b.verifiedBy = b.collector;
      S.points[b.household] = (S.points[b.household] || 0) + CATS[b.cat].points;
    });
    save();
    return S;
  }

  function householdName() {
    try {
      const s = JSON.parse(sessionStorage.getItem('ecotrack_session') || localStorage.getItem('ecotrack_session'));
      if (s && s.role === 'household') return s.name;
    } catch {}
    return 'Demo household';
  }

  // ---------------------------------------------------------------- tabs
  const TABS = ['book', 'route', 'scan'];
  let current = null;
  function showTab(name) {
    if (!TABS.includes(name)) name = 'book';
    if (current === 'scan' && name !== 'scan') stopCamera();
    current = name;
    $$('[data-tab]').forEach((b) => { const on = b.dataset.tab === name; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    $$('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== name));
    if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
    if (name === 'book') renderBooking();
    if (name === 'route') { initMap(); renderRoutes(); }
    if (name === 'scan') renderScan();
  }
  $$('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  $('.tabs').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const i = TABS.indexOf(current) + (e.key === 'ArrowRight' ? 1 : -1);
    showTab(TABS[(i + TABS.length) % TABS.length]); $(`[data-tab="${current}"]`).focus();
  });
  window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));

  $('#reset-demo').addEventListener('click', () => {
    if (!confirm('Reset all demo bookings, scans and points?')) return;
    localStorage.removeItem(KEY); S = seed(); routeCache.clear();
    labelBooking = null; $('#label-panel').hidden = true;
    mapDate = today(); focusId = null; selDate = today(); selSlot = null;
    showTab(current); toast('Demo data reset');
  });

  // ================================================================ 1. BOOKING
  let calMonth = (() => { const d = new Date(); d.setDate(1); return d; })();
  let selDate = today(), selSlot = null, selCat = 'recyclable', labelBooking = null;

  // static parts
  $('#cats').innerHTML = Object.entries(CATS).map(([k, c]) =>
    `<button type="button" data-cat="${k}" style="--c:${c.color}" aria-pressed="false">${bagSvg}<strong>${c.label}</strong><small>${c.bag} bag · ${c.points} pts</small></button>`).join('');
  $('#estate').innerHTML = Object.entries(AREAS).map(([k, a]) => `<optgroup label="${a.label}">` +
    ESTATES.filter((e) => e.area === k).map((e) => `<option value="${e.code}">${esc(e.name)}</option>`).join('') + '</optgroup>').join('');
  $('#household').value = householdName();
  $$('#cats button').forEach((b) => b.addEventListener('click', () => { selCat = b.dataset.cat; renderCats(); }));
  $('#cal-prev').addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth() - 1); renderCalendar(); });
  $('#cal-next').addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth() + 1); renderCalendar(); });

  function renderBooking() { renderCalendar(); renderSlots(); renderCats(); renderBookings(); }

  function renderCalendar() {
    const t = today(), last = addDays(t, BOOK_AHEAD_DAYS);
    const y = calMonth.getFullYear(), m = calMonth.getMonth();
    $('#cal-title').textContent = calMonth.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    const thisMonth = new Date(); thisMonth.setDate(1);
    $('#cal-prev').disabled = y < thisMonth.getFullYear() || (y === thisMonth.getFullYear() && m <= thisMonth.getMonth());
    $('#cal-next').disabled = ymd(new Date(y, m + 1, 1)) > last;
    const lead = (new Date(y, m, 1).getDay() + 6) % 7; // Monday first
    const days = new Date(y, m + 1, 0).getDate();
    let html = '<span></span>'.repeat(lead);
    for (let d = 1; d <= days; d++) {
      const key = ymd(new Date(y, m, d));
      const n = S.bookings.filter((b) => b.date === key).length;
      const off = key < t || key > last;
      const dots = n ? `<span class="dots">${'<i></i>'.repeat(Math.min(n, 4))}</span>` : '';
      html += `<button type="button" data-date="${key}" ${off ? 'disabled' : ''} class="${key === t ? 'today' : ''}" aria-pressed="${key === selDate}" aria-label="${fmtDate(key, { weekday: 'long', day: 'numeric', month: 'long' })}${n ? `, ${n} booked` : ''}">${d}${dots}</button>`;
    }
    $('#cal').innerHTML = html;
    $$('#cal button').forEach((b) => b.addEventListener('click', () => { selDate = b.dataset.date; selSlot = null; renderCalendar(); renderSlots(); }));
  }

  function renderSlots() {
    $('#sel-date-label').textContent = fmtDate(selDate, { weekday: 'long', day: 'numeric', month: 'long' });
    const now = new Date(), isToday = selDate === today();
    $('#slots').innerHTML = SLOTS.map((s, i) => {
      const left = SLOT_CAP - slotLoad(selDate, i);
      const passed = isToday && now.getHours() >= s.start;
      const note = passed ? 'Slot has passed' : left <= 0 ? 'Fully booked' : `${left} of ${SLOT_CAP} left`;
      return `<button type="button" data-slot="${i}" class="${left > 0 && left <= 2 ? 'low' : ''}" ${passed || left <= 0 ? 'disabled' : ''} aria-pressed="${selSlot === i}"><strong>${s.label}</strong><small>${note}</small></button>`;
    }).join('');
    $$('#slots button').forEach((b) => b.addEventListener('click', () => { selSlot = Number(b.dataset.slot); renderSlots(); }));
    const btn = $('#book-btn');
    btn.disabled = selSlot === null;
    btn.textContent = selSlot === null ? 'Choose a time slot' : `Book ${SLOTS[selSlot].label} pickup`;
  }

  function renderCats() { $$('#cats button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === selCat))); }

  $('#book-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const msg = $('#book-msg'); msg.className = 'form-msg';
    const household = $('#household').value.trim();
    if (household.length < 2) { msg.className = 'form-msg show error'; msg.textContent = 'Enter the household name.'; return; }
    if (selSlot === null) return;
    if (slotLoad(selDate, selSlot) >= SLOT_CAP) { msg.className = 'form-msg show error'; msg.textContent = 'That slot just filled up. Pick another.'; renderSlots(); return; }
    const b = createBooking({ cat: selCat, date: selDate, slot: selSlot, estateCode: $('#estate').value, household });
    save(); routeCache.clear();
    selSlot = null; renderBooking(); showLabel(b);
    toast(`${b.id} booked · assigned to ${collector(b.collector).name}`);
  });

  function showLabel(b) {
    labelBooking = b;
    const c = CATS[b.cat], col = collector(b.collector), e = estate(b.estate);
    const { svg, url } = qrSvg(payload(b));
    const dist = km(col, b) * ROAD_FACTOR;
    const p = $('#label-panel');
    p.style.setProperty('--c', c.color);
    p.innerHTML = `
      <div class="bag-label" style="--c:${c.color}">
        <div class="band ${c.light ? 'dark-text' : ''}"><span>${c.bag} bag</span><span>${c.label}</span></div>
        <div class="qr">${svg}</div>
        <div class="lid">${esc(b.id)}</div>
      </div>
      <div class="label-info">
        <span class="chip ${b.status}">${statusText(b.status)}</span>
        <h2 style="margin-top:10px">${esc(b.id)} · ${c.label}</h2>
        <p class="muted">Stick this label on the ${c.bag.toLowerCase()} bag. The collector scans it at the door.</p>
        <dl class="kv">
          <dt>Pickup</dt><dd>${fmtDate(b.date)} · ${SLOTS[b.slot].label}</dd>
          <dt>Location</dt><dd>${esc(e.name)}</dd>
          <dt>Household</dt><dd>${esc(b.household)}</dd>
          <dt>Collector</dt><dd>${esc(col.name)} <span class="muted">(${dist.toFixed(1)} km from ${esc(col.zone)})</span></dd>
          <dt>Reward</dt><dd>${c.points} points once verified</dd>
        </dl>
        <div class="btn-row">
          <a class="btn btn-primary btn-sm" href="${url}" download="${esc(b.id)}.gif">Download QR</a>
          <button type="button" class="btn btn-outline btn-sm" data-act="print">Print label</button>
          <button type="button" class="btn btn-outline btn-sm" data-act="map">See on route map</button>
          <button type="button" class="btn btn-outline btn-sm" data-act="scan">Verify this bag</button>
        </div>
      </div>`;
    p.hidden = false;
    $('[data-act="print"]', p).addEventListener('click', () => {
      document.body.classList.add('print-label'); window.print();
      setTimeout(() => document.body.classList.remove('print-label'), 500);
    });
    $('[data-act="map"]', p).addEventListener('click', () => { mapDate = b.date; focusId = b.collector; showTab('route'); });
    $('[data-act="scan"]', p).addEventListener('click', () => { showTab('scan'); $('#scanner-as').value = b.collector; handleScan(payload(b), 'label'); });
    p.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function statusText(s) { return { assigned: 'Assigned', completed: 'Collected', flagged: 'Flagged' }[s] || s; }

  function renderBookings() {
    const t = today();
    const list = S.bookings.filter((b) => b.date >= t).sort((a, b) => a.date.localeCompare(b.date) || a.slot - b.slot || a.id.localeCompare(b.id));
    $('#bookings').innerHTML = list.length ? list.map((b) => `
      <button type="button" class="trow" data-id="${esc(b.id)}" style="--c:${CATS[b.cat].color}">
        <span class="sw"></span>
        <span class="id">${esc(b.id)}</span>
        <span>${esc(b.household)}<br><span class="sm">${esc(estate(b.estate).name)}</span></span>
        <span class="hide-sm">${fmtDate(b.date)}<br><span class="sm">${SLOTS[b.slot].label}</span></span>
        <span class="hide-md sm">${esc(collector(b.collector).name)}</span>
        <span class="chip ${b.status}">${statusText(b.status)}</span>
      </button>`).join('') : '<p class="muted">No upcoming pickups yet.</p>';
    $$('#bookings .trow').forEach((r) => r.addEventListener('click', () => showLabel(S.bookings.find((b) => b.id === r.dataset.id))));
  }

  // ================================================================ 2. ROUTES
  let map = null, layer = null, mapDate = today(), focusId = null, driveRaf = null;
  const routeCache = new Map();

  $('#map-prev').addEventListener('click', () => { mapDate = addDays(mapDate, -1); renderRoutes(); });
  $('#map-next').addEventListener('click', () => { mapDate = addDays(mapDate, 1); renderRoutes(); });

  function initMap() {
    if (map) { setTimeout(() => map.invalidateSize(), 0); return; }
    if (!window.L) { $('#map').innerHTML = '<p class="map-fallback">The map library did not load. Check that js/vendor/leaflet.js is next to this page.</p>'; return; }
    map = L.map('map', { scrollWheelZoom: true }).setView([-0.455, 37.05], 11);
    // quick zoom: Nyeri / Karatina / both
    const Zoom = L.Control.extend({
      options: { position: 'topright' },
      onAdd() {
        const d = L.DomUtil.create('div', 'area-zoom');
        d.innerHTML = Object.entries(AREAS).map(([k, a]) => `<button type="button" data-area="${k}">${a.label}</button>`).join('') + '<button type="button" data-area="all">Both</button>';
        L.DomEvent.disableClickPropagation(d);
        d.addEventListener('click', (e) => {
          const b = e.target.closest('[data-area]'); if (!b) return;
          zoomArea(b.dataset.area);
        });
        return d;
      },
    });
    new Zoom().addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
    layer = L.layerGroup().addTo(map);
    // Leaflet stops clicks inside popups from bubbling, so wire the button when a popup opens
    map.on('popupopen', (e) => {
      const btn = e.popup.getElement().querySelector('[data-scan-id]'); if (!btn) return;
      btn.addEventListener('click', () => {
        const b = S.bookings.find((x) => x.id === btn.dataset.scanId); if (!b) return;
        map.closePopup(); showTab('scan'); $('#scanner-as').value = b.collector; handleScan(payload(b), 'map');
      });
    });
  }

  // Order a collector's stops: slot by slot, nearest-neighbour within each slot.
  function planRoute(colId, date) {
    const c = collector(colId);
    const stops = S.bookings.filter((b) => b.collector === colId && b.date === date);
    const ordered = []; let pos = c;
    SLOTS.forEach((_, s) => {
      const rest = stops.filter((b) => b.slot === s);
      while (rest.length) { rest.sort((a, b) => km(pos, a) - km(pos, b)); pos = rest.shift(); ordered.push(pos); }
    });
    const road = routeCache.get(routeKey(c, ordered));
    let prev = c, depart = -Infinity, total = 0;
    const plan = ordered.map((b, i) => {
      const d = road && road.legs ? road.legs[i] : km(prev, b) * ROAD_FACTOR;
      total += d;
      const arrive = Math.max(depart + (d / SPEED_KMH) * 60, SLOTS[b.slot].start * 60);
      depart = arrive + STOP_MIN; prev = b;
      return { b, eta: arrive, legKm: d };
    });
    return { c, plan, km: total, road };
  }
  const routeKey = (c, stops) => [c, ...stops].map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');

  // Real road geometry from the public OSRM demo server (needs internet; falls back to straight lines).
  async function fetchRoad(r) {
    if (!r.plan.length) return;
    const key = routeKey(r.c, r.plan.map((p) => p.b));
    if (routeCache.has(key)) return;
    routeCache.set(key, null); // in flight
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 7000);
    try {
      const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${key}?overview=full&geometries=geojson`, { signal: ctrl.signal });
      const j = await res.json();
      if (j.code !== 'Ok') throw new Error(j.code);
      const rt = j.routes[0];
      routeCache.set(key, { line: rt.geometry.coordinates.map(([lng, lat]) => [lat, lng]), legs: rt.legs.map((l) => l.distance / 1000), km: rt.distance / 1000 });
    } catch { routeCache.set(key, { failed: true }); }
    finally { clearTimeout(to); }
    if (current === 'route' && focusId === r.c.id) renderRoutes(false);
  }

  function renderRoutes(fit = true) {
    cancelDrive();
    const t = today();
    $('#map-date').textContent = mapDate === t ? `Today · ${fmtDate(mapDate)}` : mapDate === addDays(t, 1) ? `Tomorrow · ${fmtDate(mapDate)}` : fmtDate(mapDate);
    const routes = COLLECTORS.map((c) => planRoute(c.id, mapDate));
    const day = S.bookings.filter((b) => b.date === mapDate);
    const totalKm = routes.reduce((s, r) => s + r.km, 0);
    $('#map-stats').innerHTML = [
      [day.length, 'Pickups'], [day.filter((b) => b.status === 'completed').length, 'Collected'],
      [day.filter((b) => b.status === 'flagged').length, 'Flagged'], [totalKm.toFixed(0), 'Est. km'],
    ].map(([n, l]) => `<div><strong>${n}</strong><span>${l}</span></div>`).join('');

    $('#collectors').innerHTML = `<p class="label">Collectors <span class="muted" style="font-weight:600">· tap to see a route</span></p>` + routes.map((r) => `
      <button type="button" class="collector" data-col="${r.c.id}" style="--c:${r.c.color}" aria-pressed="${focusId === r.c.id}">
        <span class="avatar">${initials(r.c.name)}</span>
        <span class="who"><strong>${esc(r.c.name)}</strong><small>${esc(r.c.zone)}</small></span>
        <span class="n">${r.plan.length} stops<br><small>${r.km.toFixed(1)} km</small></span>
      </button>`).join('');
    $$('#collectors .collector').forEach((b) => b.addEventListener('click', () => { focusId = focusId === b.dataset.col ? null : b.dataset.col; renderRoutes(); }));

    const focus = focusId && routes.find((r) => r.c.id === focusId);
    if (focus) {
      const src = focus.road && focus.road.line ? 'Road route via OpenStreetMap routing' : focus.road && focus.road.failed ? 'Road routing unavailable offline — straight-line estimate' : focus.plan.length ? 'Loading road route…' : '';
      $('#stops').innerHTML = `
        <div class="stops-head"><h3>${esc(focus.c.name.split(' ')[0])}'s route</h3>
          ${focus.plan.length ? '<button type="button" class="btn btn-lime btn-sm" id="drive">▶ Simulate drive</button>' : ''}</div>
        <p class="route-src">${src}</p>
        ${focus.plan.length ? focus.plan.map((p, i) => `
          <div class="stop ${p.b.status === 'completed' ? 'is-completed' : ''}" style="--c:${CATS[p.b.cat].color}">
            <span class="num ${CATS[p.b.cat].light ? 'light' : ''}">${i + 1}</span>
            <span><strong>${esc(p.b.household)} · ${esc(estate(p.b.estate).name)}</strong><small>${esc(p.b.id)} · ${CATS[p.b.cat].bag} · ${statusText(p.b.status)}</small></span>
            <span class="eta">${fmtMin(p.eta)}<br><small>${p.legKm.toFixed(1)} km</small></span>
          </div>`).join('') : '<p class="muted">No pickups on this day.</p>'}`;
      const d = $('#drive'); if (d) d.addEventListener('click', () => simulateDrive(focus));
      if (!focus.road) fetchRoad(focus);
    } else {
      $('#stops').innerHTML = '';
    }
    drawMap(routes, focus, fit);
  }

  function drawMap(routes, focus, fit) {
    if (!map) return;
    layer.clearLayers();
    const bounds = [];
    routes.forEach((r) => {
      const dim = focus && focus.c.id !== r.c.id;
      const depot = L.marker([r.c.lat, r.c.lng], {
        icon: L.divIcon({ className: '', html: `<div class="depot" style="--c:${r.c.color}">${initials(r.c.name)}</div>`, iconSize: [38, 38], iconAnchor: [19, 19] }),
        opacity: dim ? 0.35 : 1, zIndexOffset: 500,
      }).bindPopup(`<strong>${esc(r.c.name)}</strong><br>${esc(r.c.zone)}<br>${r.plan.length} pickups · ${r.km.toFixed(1)} km`).addTo(layer);
      depot.on('click', () => { focusId = r.c.id; renderRoutes(); });
      if (!dim) bounds.push([r.c.lat, r.c.lng]);
      if (!r.plan.length) return;

      const line = r.road && r.road.line ? r.road.line : [[r.c.lat, r.c.lng], ...r.plan.map((p) => [p.b.lat, p.b.lng])];
      r.drawn = line;
      L.polyline(line, { color: r.c.color, weight: focus && !dim ? 5 : 3, opacity: dim ? 0.15 : 0.85, dashArray: r.road && r.road.line ? null : '6 8' }).addTo(layer);

      r.plan.forEach((p, i) => {
        const c = CATS[p.b.cat];
        L.marker([p.b.lat, p.b.lng], {
          icon: L.divIcon({ className: '', html: `<div class="pin ${p.b.status} ${c.light ? 'light' : ''}" style="--c:${c.color}">${i + 1}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }),
          opacity: dim ? 0.3 : 1,
        }).bindPopup(`<strong>${esc(p.b.id)}</strong> · ${c.label} (${c.bag})<br>${esc(p.b.household)}, ${esc(estate(p.b.estate).name)}<br>
          ${SLOTS[p.b.slot].label} · ETA ${fmtMin(p.eta)}<br>Collector: ${esc(r.c.name)}<br>Status: <b>${statusText(p.b.status)}</b>${p.b.flagReason ? `<br><span style="color:#b8321f">${esc(p.b.flagReason)}</span>` : ''}
          ${p.b.status === 'assigned' ? `<br><button type="button" class="btn btn-primary btn-sm" data-scan-id="${esc(p.b.id)}">Scan this bag</button>` : ''}`).addTo(layer);
        if (!dim) bounds.push([p.b.lat, p.b.lng]);
      });
    });
    if (fit && bounds.length) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
    $$('.area-zoom button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  }

  function zoomArea(area) {
    if (!map) return;
    const pts = [...ESTATES, ...COLLECTORS].filter((p) => area === 'all' || p.area === area).map((p) => [p.lat, p.lng]);
    map.flyToBounds(pts, { padding: [50, 50], maxZoom: 14, duration: 0.8 });
    $$('.area-zoom button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.area === area)));
  }

  function cancelDrive() { if (driveRaf) cancelAnimationFrame(driveRaf); driveRaf = null; }
  function simulateDrive(r) {
    if (!map || !r.drawn) return;
    cancelDrive();
    const pts = r.drawn.map((p) => L.latLng(p));
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i - 1].distanceTo(pts[i]));
    const total = cum[cum.length - 1] || 1, dur = 9000;
    const truck = L.marker(pts[0], { icon: L.divIcon({ className: '', html: '<div class="truck">🚚</div>', iconSize: [30, 30], iconAnchor: [15, 15] }), zIndexOffset: 1000 }).addTo(layer);
    map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 14 });
    let t0 = null;
    const step = (ts) => {
      if (t0 === null) t0 = ts;
      const d = Math.min((ts - t0) / dur, 1) * total;
      let i = cum.findIndex((c) => c >= d); if (i <= 0) i = 1;
      const seg = cum[i] - cum[i - 1] || 1, f = (d - cum[i - 1]) / seg;
      truck.setLatLng([pts[i - 1].lat + (pts[i].lat - pts[i - 1].lat) * f, pts[i - 1].lng + (pts[i].lng - pts[i - 1].lng) * f]);
      if (d < total) driveRaf = requestAnimationFrame(step); else { driveRaf = null; toast(`${r.c.name.split(' ')[0]} finished the route · ${r.km.toFixed(1)} km`); }
    };
    driveRaf = requestAnimationFrame(step);
  }

  // ================================================================ 3. SCAN
  let cam = null, camOn = false;
  $('#scanner-as').innerHTML = COLLECTORS.map((c) => `<option value="${c.id}">${esc(c.name)} · ${esc(c.zone)}</option>`).join('');
  $('#scanner-as').addEventListener('change', renderShortcuts);

  function renderScan() { renderShortcuts(); renderLog(); }

  function renderShortcuts() {
    const me = $('#scanner-as').value, t = today();
    let list = S.bookings.filter((b) => b.date === t && b.status === 'assigned' && b.collector === me);
    if (!list.length) list = S.bookings.filter((b) => b.date >= t && b.status === 'assigned').slice(0, 4);
    const done = S.bookings.find((b) => b.status === 'completed');
    $('#shortcuts').innerHTML =
      list.slice(0, 5).map((b) => `<button type="button" data-id="${esc(b.id)}" style="--c:${CATS[b.cat].color}"><i></i>${esc(b.id)}</button>`).join('') +
      (done ? `<button type="button" data-id="${esc(done.id)}" style="--c:${CATS[done.cat].color}" title="Scan a bag that was already collected"><i></i>Re-scan ${esc(done.id)}</button>` : '') +
      '<button type="button" class="bad" data-fake="1">Tampered QR</button>';
    $$('#shortcuts button').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.fake) {
        // a real code with its category edited — the signature no longer matches
        const src = S.bookings[0]; const parts = payload(src).split('|');
        parts[2] = parts[2] === 'YEL' ? 'GRN' : 'YEL';
        return handleScan(parts.join('|'), 'demo');
      }
      handleScan(payload(S.bookings.find((x) => x.id === b.dataset.id)), 'demo');
    }));
  }

  // camera
  $('#cam-btn').addEventListener('click', () => (camOn ? stopCamera() : startCamera()));
  async function startCamera() {
    if (!window.Html5Qrcode) return toast('Scanner library did not load.');
    if (!window.isSecureContext) return verdictOnly('warn', 'Camera needs a secure page', 'Open the demo over https:// or http://localhost. On a plain http:// address the browser blocks the camera. You can still use "Scan from photo" or type the bag ID.');
    try {
      cam = cam || new Html5Qrcode('reader', { verbose: false });
      $('#reader-idle').hidden = true;
      await cam.start({ facingMode: 'environment' }, { fps: 10, qrbox: (w, h) => { const s = Math.floor(Math.min(w, h) * 0.7); return { width: s, height: s }; } }, onDecoded, () => {});
      camOn = true; $('#cam-btn').textContent = 'Stop camera';
    } catch (err) {
      $('#reader-idle').hidden = false;
      verdictOnly('bad', 'Could not open the camera', String(err && err.message || err).slice(0, 160) + '. Allow camera access, or use "Scan from photo".');
    }
  }
  async function stopCamera() {
    if (cam && camOn) { try { await cam.stop(); cam.clear(); } catch {} }
    camOn = false; $('#cam-btn').textContent = 'Start camera'; $('#reader-idle').hidden = false;
  }
  let lastText = '', lastAt = 0;
  function onDecoded(text) {
    if (text === lastText && Date.now() - lastAt < 4000) return; // ignore repeats while the code stays in view
    lastText = text; lastAt = Date.now();
    stopCamera();
    if (navigator.vibrate) navigator.vibrate(80);
    handleScan(text, 'camera');
  }

  // photo
  $('#scan-file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f || !window.Html5Qrcode) return;
    await stopCamera();
    try { const text = await new Html5Qrcode('reader-file', { verbose: false }).scanFile(f, false); handleScan(text, 'photo'); }
    catch { verdictOnly('bad', 'No QR code found', 'Try a sharper, closer photo of the label.'); }
  });

  // manual
  $('#manual-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#manual').value.trim(); if (!v) return;
    if (v.startsWith('ET1|')) return handleScan(v, 'manual');
    const b = S.bookings.find((x) => x.id.toUpperCase() === v.toUpperCase());
    if (!b) { addLog(v.toUpperCase(), 'bad', 'Unknown bag ID'); return verdictOnly('bad', 'Bag not found', `No bag with ID ${esc(v.toUpperCase())} is registered.`); }
    handleScan(payload(b), 'manual');
    $('#manual').value = '';
  });

  function verdictHtml(kind, title, text) {
    const icon = { ok: '✓', warn: '!', bad: '✕', info: 'i' }[kind];
    return `<div class="verdict ${kind}"><span class="vi">${icon}</span><div><h2>${title}</h2><p>${text}</p></div></div>`;
  }
  function verdictOnly(kind, title, text) { $('#result').innerHTML = verdictHtml(kind, title, text); }

  function handleScan(text, source) {
    const r = parsePayload(text);
    if (!r.ok) {
      if (r.reason === 'signature') {
        addLog(r.id || '—', 'bad', 'Signature mismatch');
        return verdictOnly('bad', 'Tampered or forged code', `The QR's details don't match its signature${r.id ? ` (claims to be ${esc(r.id)})` : ''}. Don't collect this bag — report it.`);
      }
      addLog('—', 'bad', 'Not an EcoTrack code');
      return verdictOnly('bad', 'Not an EcoTrack code', 'This QR code was not issued by EcoTrack.');
    }
    const d = r.data;
    let b = S.bookings.find((x) => x.id === d.id), rebuilt = false;
    if (!b) {
      // scanned on a different device: the signed QR carries enough to rebuild the record
      const pt = jitter(estate(d.estate), d.id);
      b = { ...d, household: 'Household (from QR)', lat: pt.lat, lng: pt.lng, status: 'assigned', createdAt: Date.now() };
      S.bookings.push(b); save(); rebuilt = true;
    }
    const c = CATS[b.cat], me = $('#scanner-as').value, col = collector(b.collector), t = today();

    const bag = `<div class="bagcard" style="--c:${c.color}">${bagSvg}<div><strong>${esc(b.id)} · ${c.label}</strong>
      <small>${esc(b.household)} · ${esc(estate(b.estate).name)} · ${fmtDate(b.date)}, ${SLOTS[b.slot].label}</small></div></div>`;

    if (b.status === 'completed') {
      addLog(b.id, 'warn', 'Duplicate scan');
      return ($('#result').innerHTML = verdictHtml('warn', 'Already collected', `Verified at ${fmtTime(b.verifiedAt)} by ${esc(collector(b.verifiedBy || b.collector).name)}. Duplicate scans earn no extra points.`) + bag);
    }
    if (b.status === 'flagged') {
      addLog(b.id, 'warn', 'Already flagged');
      return ($('#result').innerHTML = verdictHtml('warn', 'Flagged for review', esc(b.flagReason || 'This bag was flagged earlier.')) + bag);
    }

    const checks = [
      ['ok', 'QR signature is valid'],
      rebuilt ? ['warn', 'Record rebuilt from the signed QR (created on another device)'] : ['ok', 'Bag found in the registry'],
      b.collector === me ? ['ok', 'Assigned to you'] : ['warn', `Assigned to ${esc(col.name)} — it will be reassigned to you`],
      b.date === t ? ['ok', `Scheduled for today, ${SLOTS[b.slot].label}`] : ['warn', `Scheduled for ${fmtDate(b.date)}, not today`],
    ];
    $('#result').innerHTML = verdictHtml('info', 'Code read — confirm the bag', `Read from ${source === 'camera' ? 'the camera' : source === 'photo' ? 'a photo' : source === 'manual' ? 'the typed ID' : 'a demo shortcut'}.`) + bag +
      `<ul class="checklist">${checks.map(([k, txt]) => `<li class="${k}"><b>${k === 'ok' ? '✓' : '!'}</b>${txt}</li>`).join('')}</ul>
      <div class="colour-q"><p>What colour is the bag in front of you?</p>
        <div class="swatches">${Object.entries(CATS).map(([k, x]) => `<button type="button" data-cat="${k}" style="--c:${x.color}"><i></i>${x.bag}</button>`).join('')}</div>
      </div>`;
    $$('#result .swatches button').forEach((btn) => btn.addEventListener('click', () => confirmColour(b, btn.dataset.cat, me)));
  }

  function confirmColour(b, seen, me) {
    const c = CATS[b.cat];
    b.verifiedAt = Date.now(); b.verifiedBy = me;
    if (b.collector !== me) b.collector = me;
    const bag = `<div class="bagcard" style="--c:${c.color}">${bagSvg}<div><strong>${esc(b.id)} · ${c.label}</strong><small>${esc(b.household)} · ${esc(estate(b.estate).name)}</small></div></div>`;
    if (seen === b.cat) {
      b.status = 'completed';
      S.points[b.household] = (S.points[b.household] || 0) + c.points;
      save(); routeCache.clear(); addLog(b.id, 'ok', `Verified · +${c.points} pts`);
      if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
      $('#result').innerHTML = verdictHtml('ok', 'Pickup verified', `+${c.points} points credited to ${esc(b.household)} (total ${S.points[b.household]}). Status is now <b>Collected</b>.`) + bag +
        '<button type="button" class="btn btn-primary btn-block" id="next-scan">Scan next bag</button>';
    } else {
      b.status = 'flagged';
      b.flagReason = `Registered as ${c.label} (${c.bag.toLowerCase()} bag) but a ${CATS[seen].bag.toLowerCase()} bag was found.`;
      save(); routeCache.clear(); addLog(b.id, 'bad', 'Colour mismatch');
      $('#result').innerHTML = verdictHtml('bad', 'Colour mismatch — flagged', `${esc(b.flagReason)} No points awarded. An administrator will review it.`) + bag +
        '<button type="button" class="btn btn-primary btn-block" id="next-scan">Scan next bag</button>';
    }
    renderShortcuts();
    $('#next-scan').addEventListener('click', () => { verdictOnly('info', 'Ready', 'Scan the next bag.'); startCamera(); });
  }

  function addLog(id, kind, text) {
    S.log.unshift({ at: Date.now(), id, kind, text }); S.log = S.log.slice(0, 12); save(); renderLog();
  }
  function renderLog() {
    $('#log').innerHTML = S.log.length ? S.log.map((l) => `<li><time>${fmtTime(l.at)}</time><b>${esc(l.id)}</b><span class="r-${l.kind}">${esc(l.text)}</span></li>`).join('')
      : '<li><span class="none">No scans yet.</span></li>';
  }

  // ---------------------------------------------------------------- go
  showTab(location.hash.slice(1) || 'book');
})();
