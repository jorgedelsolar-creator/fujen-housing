/* Fu Jen Housing – single page app (vanilla JS + Supabase) */
(() => {
'use strict';

const SUPABASE_URL = 'https://eazawlinnlftbfriaqhr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_2YeulXQ2du6Z5Ri-qGHxuQ_oOh9GRCD'; // publishable key (safe for the browser, protected by RLS)
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

const CAMPUS = { lat: 25.0359, lng: 121.4320, name: 'Fu Jen Catholic University' };
const DEMO_PASS = 'FuJen2026!';
const DEMO = [
  { role: 'student', email: 'student@fujenhousing.demo', name: 'Ana García', desc: 'Student · search, save, request viewings', ico: '🎓' },
  { role: 'landlord', email: 'landlord@fujenhousing.demo', name: 'Lin Mei-Hua', desc: 'Landlord · publish listings, answer requests', ico: '🏠' },
  { role: 'admin', email: 'admin@fujenhousing.demo', name: 'Housing Office Admin', desc: 'Administrator · back office for Xinzhuang & Taishan', ico: '🛡️' },
];
const ADMINS = ['admin', 'super_admin'];
const ROLE_NAMES = { visitor: 'Visitor', student: 'Student', landlord: 'Landlord', applicant: 'Admin applicant', admin: 'Administrator', super_admin: 'Super Admin' };
const TYPES = { room: 'Private room', shared: 'Shared flat', studio: 'Studio', apartment: 'Apartment' };
const AMENITIES = ['Wi-Fi','Air conditioning','Washing machine','Private bathroom','Kitchenette','Full kitchen','Shared kitchen','Elevator','Balcony','Desk','Fridge','Security system','Scooter parking','Rooftop','Laundry room','Gym','Cleaning service','Bedding included'];
const DISTRICTS = ['Xinzhuang','Taishan','Sanchong','Banqiao','Wugu','Luzhou','Shulin'];
const VSTATUS = { pending: 'warn', accepted: 'ok', declined: 'bad', cancelled: 'gray', completed: 'info' };
const LSTATUS = { pending: 'warn', approved: 'ok', rejected: 'bad', archived: 'gray' };

const S = { session: null, profile: null, favs: new Set(), notifs: [], maps: [] };

/* ---------- EN / 中文 interface ----------
   UI text is translated from the dictionary in assets/i18n.js; listing content comes from the
   synchronized database columns title/title_zh and description/description_zh (edited in the same form). */
let LANG = localStorage.getItem('fjh_lang') === 'zh' ? 'zh' : 'en';
document.documentElement.lang = LANG === 'zh' ? 'zh-Hant' : 'en';
function trText(t) {
  const k = t.trim().replace(/\s+/g, ' '); if (!k || !/[A-Za-z]/.test(k)) return null;
  const Z = window.FJH_ZH || { dict: {}, rx: [] };
  let v = Z.dict[k];
  if (v == null) for (const [re, f] of Z.rx) if (re.test(k)) { v = k.replace(re, f); break; }
  if (v == null) return null;
  const lead = t.match(/^\s*/)[0], trail = t.match(/\s*$/)[0];
  return lead + v + trail;
}
function i18n(root) {
  if (LANG !== 'zh' || !root) return;
  if (root.nodeType === 3) { const v = trText(root.nodeValue); if (v != null) root.nodeValue = v; return; }
  if (root.nodeType !== 1 || root.closest('[data-noi18n],script,style,code,textarea')) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement?.closest('[data-noi18n],script,style,code,textarea') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const nodes = []; let n; while ((n = w.nextNode())) nodes.push(n);
  nodes.forEach(x => { const v = trText(x.nodeValue); if (v != null && v !== x.nodeValue) x.nodeValue = v; });
  [root, ...root.querySelectorAll('[placeholder],[aria-label],[title]')].forEach(el => ['placeholder', 'aria-label', 'title'].forEach(a => { const v = el.getAttribute(a); const t = v && trText(v); if (t) el.setAttribute(a, t); }));
}
new MutationObserver(ms => { if (LANG === 'zh') ms.forEach(m => m.addedNodes.forEach(i18n)); }).observe(document.body, { childList: true, subtree: true });
function setLang(l) { localStorage.setItem('fjh_lang', l); location.reload(); }
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app');

/* ---------- helpers ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ntd = n => 'NT$ ' + Number(n || 0).toLocaleString('en-US');
const walk = m => Math.max(1, Math.round(m / 80));
const dist = m => m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
const fmtDate = d => d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const fmtDT = d => d ? new Date(d).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const ago = d => { const s = (Date.now() - new Date(d)) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; return Math.floor(s / 86400) + ' d ago'; };
const initials = n => (n || '?').split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase();
const role = () => S.profile?.role || 'visitor';
const isRole = (...r) => r.includes(role());
const isStaff = () => isRole(...ADMINS);
const isSuper = () => isRole('super_admin');
const roleName = r => ROLE_NAMES[r] || r;
const chip = (txt, cls = '') => `<span class="chip ${cls}">${esc(txt)}</span>`;
const statusChip = (st, map) => `<span class="chip pill-status ${map[st] || ''}">${esc(st)}</span>`;
const photo = (l, i = 0) => l.photos && l.photos[i] ? `<img src="${esc(l.photos[i])}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'noimg',textContent:'🏠'}))">` : '<div class="noimg">🏠</div>';
const lt = (l, k) => (LANG === 'zh' && l[k + '_zh']) || l[k];
const gmaps = l => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(l.lat && l.lng ? `${l.lat},${l.lng}` : `${l.address}, ${l.district}, New Taipei City, Taiwan`);
const haversine = (a, b, c, d) => { const R = 6371000, r = x => x * Math.PI / 180; const dl = r(c - a), dn = r(d - b); const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(dn / 2) ** 2; return Math.round(2 * R * Math.asin(Math.sqrt(h))); };
const localDT = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

function toast(msg, kind = '') { const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg; $('#toasts').append(t); setTimeout(() => t.remove(), 4200); }
function errMsg(e) { const m = e?.message || String(e); if (/row-level security|permission denied/i.test(m)) return 'You do not have permission to do that.'; return m.replace(/^.*?ERROR:\s*/, ''); }

/* ================= EXTERNAL APIs ================= */
/* Both are keyless and called from the browser with the same fetch() pipeline:
   send request -> check response.ok -> parse JSON -> render -> catch errors (finally: leave the loading state).
   Each call has a timeout, a visible loading state, an error state with Retry, and a cache + refresh strategy. */
async function fetchJSON(url, opts = {}, ms = 12000) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });                 // 1-2. send request, receive response
    if (!r.ok) throw new Error(r.status === 429 ? 'too many requests, try again in a minute' : 'HTTP ' + r.status); // 3. check response.ok
    return await r.json();                                                        // 4. parse JSON
  } catch (e) { throw e.name === 'AbortError' ? new Error('the request timed out') : (/Failed to fetch|NetworkError|Load failed/i.test(e.message) ? new Error('no connection to the service') : e); }
  finally { clearTimeout(timer); }
}
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };
const hm = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/* ---------- API 1: live exchange rates (Frankfurter) ----------
   Value: international students budget in their home currency, so every NT$ rent also shows "≈ USD 450".
   Request:  GET https://api.frankfurter.dev/v2/rates?base=TWD&quotes=USD,EUR,...
   Response: [{ date: "YYYY-MM-DD", base: "TWD", quote: "USD", rate: 0.0312 }, ...]
   Refresh:  reference rates are published once or a few times a day, so they are cached in localStorage
             for 60 minutes and re-fetched automatically after that; "Refresh" forces a new request. */
const FX_URL = 'https://api.frankfurter.dev/v2/rates', FX_MS = 3600e3, FX_STALE_DAYS = 4;
const FX_Q = ['USD', 'EUR', 'GBP', 'JPY', 'KRW', 'CNY', 'HKD', 'SGD', 'MYR', 'THB', 'VND', 'IDR', 'PHP', 'INR', 'AUD', 'CAD', 'MXN', 'BRL', 'CHF'];
const FX = { cur: '', rates: null, dates: {}, at: 0, state: 'idle', err: '' };
(() => { FX.cur = localStorage.getItem('fjh_cur') || ''; const c = lsGet('fjh_fx'); if (c?.rates && c.at) Object.assign(FX, { rates: c.rates, dates: c.dates || {}, at: c.at, state: 'ok' }); })();
function fxFmt(n, cur) { try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, currencyDisplay: 'code', maximumFractionDigits: n >= 100 ? 0 : 2 }).format(n); } catch { return cur + ' ' + n.toFixed(2); } }
const fxText = ntdAmount => { const r = FX.cur && FX.rates?.[FX.cur]; return r ? '≈ ' + fxFmt(Number(ntdAmount) * r, FX.cur) : ''; };
const fxSpan = ntdAmount => `<span class="fx" data-ntd="${Number(ntdAmount) || 0}">${esc(fxText(ntdAmount))}</span>`;
async function loadFx(force = false) {
  if (FX.state === 'loading' || !FX.cur) return;
  if (!force && FX.rates && Date.now() - FX.at < FX_MS) return;
  FX.state = 'loading'; paintFx();
  try {
    const j = await fetchJSON(`${FX_URL}?base=TWD&quotes=${FX_Q.join(',')}`, {}, 10000);
    if (!Array.isArray(j)) throw new Error('unexpected response format');
    const rates = {}, dates = {};
    j.forEach(x => { if (x?.base === 'TWD' && typeof x.quote === 'string' && Number(x.rate) > 0) { rates[x.quote] = Number(x.rate); dates[x.quote] = x.date; } });
    if (!Object.keys(rates).length) throw new Error('no rates in the response');
    Object.assign(FX, { rates, dates, at: Date.now(), state: 'ok', err: '' });
    lsSet('fjh_fx', { rates, dates, at: FX.at });
  } catch (e) { FX.state = 'error'; FX.err = e.message || String(e); }               // 6. catch errors
  finally { paintFx(); }                                                             // 5. render (always leaves the loading state)
}
function fxStatus() {
  if (!FX.cur) return '<span class="muted">Rents are in NT$ (New Taiwan dollars). Pick your currency to see a live estimate.</span>';
  if (FX.state === 'loading' && !FX.rates) return '<span class="fxload"><span class="spin xs"></span> Fetching live exchange rates…</span>';
  if (FX.state === 'error' && !FX.rates) return `<span class="fxerr">⚠ Exchange rates are unavailable right now (${esc(FX.err)}). Rents are shown in NT$ only.</span> <button type="button" class="btn ghost sm" data-fxretry>Retry</button>`;
  const r = FX.rates?.[FX.cur]; if (!r) return `<span class="fxerr">No rate available for ${esc(FX.cur)}.</span>`;
  const d = FX.dates[FX.cur], age = d ? Math.floor((Date.now() - new Date(d + 'T00:00:00Z')) / 864e5) : null;
  const stale = (age != null && age > FX_STALE_DAYS) || Date.now() - FX.at > 2 * FX_MS;
  return `<span><b>NT$ 10,000 ≈ ${esc(fxFmt(10000 * r, FX.cur))}</b> · rate of ${esc(fmtDate(d))} · fetched ${hm(FX.at)}, auto-updates every 60 min</span>
    ${FX.state === 'loading' ? '<span class="fxload"><span class="spin xs"></span> Updating…</span>' : `<button type="button" class="btn ghost sm" data-fxretry>↻ Refresh</button>`}
    ${FX.state === 'error' ? `<span class="fxerr">⚠ Could not update (${esc(FX.err)}); showing the last rates.</span>` : ''}
    ${stale ? '<span class="fxerr">⚠ These rates may be out of date.</span>' : ''}`;
}
const fxBar = () => `<div class="fxbar" role="status" aria-live="polite"><label class="fxpick">💱 <select class="fxsel" aria-label="Show rents also in"><option value="">NT$ only</option>${FX_Q.map(c => `<option value="${c}" ${FX.cur === c ? 'selected' : ''}>Also show ${c}</option>`).join('')}</select></label><span class="fxstat">${fxStatus()}</span><span class="tiny muted fxsrc">Live rates: Frankfurter API · estimate only, rent is paid in NT$</span></div>`;
function paintFx() {
  $$('[data-ntd]').forEach(s => { s.textContent = fxText(s.dataset.ntd); });
  $$('.fxstat').forEach(s => { s.innerHTML = fxStatus(); });
  $$('.fxsel').forEach(s => { s.value = FX.cur; });
}
document.addEventListener('change', e => { if (!e.target.matches('.fxsel')) return; FX.cur = e.target.value; localStorage.setItem('fjh_cur', FX.cur); paintFx(); loadFx(); });
document.addEventListener('click', e => { if (e.target.closest('[data-fxretry]')) { e.stopPropagation(); loadFx(true); } }, true);
setInterval(() => loadFx(), 5 * 60e3); // checks every 5 min; only fetches when the cached rates are older than 60 min

/* ---------- API 2: what's nearby (OpenStreetMap via the Overpass API) ----------
   Value: students who don't know Xinzhuang see the MRT, bus stops, convenience stores, supermarkets,
          food and clinics around each home, with the walking time to the nearest one.
   Request:  POST https://overpass-api.de/api/interpreter  (body: data=<Overpass QL query around the listing's lat/lng>)
   Response: { elements: [{ type, id, lat, lon | center, tags: { name, shop, amenity, ... } }, ...] }
   Refresh:  shops and stations change slowly, so results are cached per listing for 24 hours;
             "Refresh" forces a new request.
   Resilience: public Overpass servers are often busy. The request is "hedged": the main server starts
             first and each mirror joins a few seconds later; the first valid answer wins and the rest are
             cancelled. If every server fails, a dated snapshot (assets/nearby-snapshot.json, built with
             scripts/build-nearby-snapshot.js) is shown and clearly labelled, with a Retry button. */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const NEAR_HEDGE = 4000, NEAR_TIMEOUT = 40000;
const NEAR_TTL = 24 * 3600e3;
const NEAR_CATS = [
  { k: 'mrt', icon: '🚇', label: 'MRT / train station', r: 1500, q: 'nwr(around:R,P)[railway=station];', t: x => x.railway === 'station' },
  { k: 'bus', icon: '🚌', label: 'Bus stops', r: 400, q: 'node(around:R,P)[highway=bus_stop];', t: x => x.highway === 'bus_stop' },
  { k: 'conv', icon: '🏪', label: 'Convenience stores', r: 500, q: 'nwr(around:R,P)[shop=convenience];', t: x => x.shop === 'convenience' },
  { k: 'super', icon: '🛒', label: 'Supermarkets', r: 1000, q: 'nwr(around:R,P)[shop=supermarket];', t: x => x.shop === 'supermarket' },
  { k: 'food', icon: '🍜', label: 'Restaurants & cafés', r: 500, q: 'nwr(around:R,P)[amenity~"^(restaurant|fast_food|cafe)$"];', t: x => /^(restaurant|fast_food|cafe)$/.test(x.amenity || '') },
  { k: 'health', icon: '🏥', label: 'Clinics & pharmacies', r: 1000, q: 'nwr(around:R,P)[amenity~"^(hospital|clinic|doctors|pharmacy)$"];', t: x => /^(hospital|clinic|doctors|pharmacy)$/.test(x.amenity || '') },
  { k: 'laundry', icon: '🧺', label: 'Laundromats', r: 800, q: 'nwr(around:R,P)[shop~"^(laundry|dry_cleaning)$"];', t: x => /^(laundry|dry_cleaning)$/.test(x.shop || '') }
];
function nearbyQuery(lat, lng) {
  const P = `${(+lat).toFixed(6)},${(+lng).toFixed(6)}`;
  return `[out:json][timeout:25];(${NEAR_CATS.map(c => c.q.replace('R', c.r).replace('P', P)).join('')});out center tags;`;
}
function summarizeNearby(elements, lat, lng) {
  const out = {};
  NEAR_CATS.forEach(c => out[c.k] = { n: 0, near: null });
  elements.forEach(el => {
    const tg = el.tags || {}, la = el.lat ?? el.center?.lat, lo = el.lon ?? el.center?.lon;
    if (la == null || lo == null) return;
    const d = haversine(+lat, +lng, la, lo);
    NEAR_CATS.forEach(c => {
      if (!c.t(tg) || d > c.r) return;
      const o = out[c.k]; o.n++;
      if (!o.near || d < o.near.d) o.near = { d, name: tg['name:en'] || tg.name || tg.brand || '', zh: tg['name:en'] && tg.name !== tg['name:en'] ? tg.name : '', lat: la, lng: lo };
    });
  });
  return out;
}
async function overpassAsk(url, q, ctl) {
  const timer = setTimeout(() => ctl.abort(), NEAR_TIMEOUT);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: ctl.signal });
    if (!r.ok) throw new Error(r.status === 429 ? 'too many requests' : 'HTTP ' + r.status);
    const txt = await r.text();
    let j; try { j = JSON.parse(txt); } catch { throw new Error('server busy'); } // Overpass reports its own errors as an XML/HTML page
    if (!Array.isArray(j?.elements)) throw new Error('unexpected response format');
    if (j.remark && /error|timed out/i.test(j.remark)) throw new Error('server busy');
    return j.elements;
  } catch (e) { throw e.name === 'AbortError' ? new Error('the request timed out') : (/Failed to fetch|NetworkError|Load failed/i.test(e.message) ? new Error('no connection to the service') : e); }
  finally { clearTimeout(timer); }
}
async function fetchNearby(lat, lng) {
  const q = nearbyQuery(lat, lng), ctls = OVERPASS.map(() => new AbortController()), waits = [];
  try {
    const elements = await Promise.any(OVERPASS.map((url, i) => new Promise((res, rej) => {
      const go = () => overpassAsk(url, q, ctls[i]).then(res, rej);
      i ? waits.push(setTimeout(go, i * NEAR_HEDGE)) : go();
    })));
    return summarizeNearby(elements, lat, lng);
  } catch (e) {
    throw e instanceof AggregateError ? (e.errors.find(x => x.message !== 'the request timed out') || e.errors[0]) : e;
  } finally { waits.forEach(clearTimeout); ctls.forEach(c => c.abort()); }
}
let NEAR_SNAP;
async function nearbySnapshot(l) {
  NEAR_SNAP = NEAR_SNAP || fetch('assets/nearby-snapshot.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
  const snap = await NEAR_SNAP, e = snap?.listings?.[l.id];
  if (!e || Math.abs(e.lat - l.lat) > 1e-4 || Math.abs(e.lng - l.lng) > 1e-4) return null; // the home moved since the snapshot
  return { data: summarizeNearby(e.elements, l.lat, l.lng), at: Date.parse(snap.generated_at) };
}
function nearbyHTML(st) {
  const head = `<div class="row between"><h3 style="margin:0">What's nearby</h3>${st.state === 'ok' ? '<button type="button" class="btn ghost sm" data-nearref>↻ Refresh</button>' : ''}</div>`;
  if (st.state === 'loading') return head + `<div class="neargrid">${NEAR_CATS.map(c => `<div class="near sk"><span class="ic">${c.icon}</span><div><b>${c.label}</b><small>Loading…</small></div></div>`).join('')}</div><p class="small muted fxload"><span class="spin xs"></span> Asking OpenStreetMap what is around this home…</p>`;
  if (st.state === 'error') return head + `<div class="note bad" style="margin-top:10px">⚠ Nearby places are unavailable right now (${esc(st.err)}). The rest of the listing works normally. <button type="button" class="btn ghost sm" data-nearref>Retry</button></div>`;
  const d = st.data;
  return head + (st.snap ? `<div class="note warn" style="margin:10px 0">⚠ The live map service is busy (${esc(st.err)}), so this is a saved snapshot from ${esc(new Date(st.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))}. <button type="button" class="btn ghost sm" data-nearref>Retry live</button></div>` : '') + `<div class="neargrid">${NEAR_CATS.map(c => { const o = d[c.k]; return `<div class="near ${o.n ? '' : 'none'}"><span class="ic">${c.icon}</span><div><b>${c.label}${o.n ? ` <span class="nn">${o.n}</span>` : ''}</b><small>${o.near ? `Nearest${o.near.name ? ': ' + esc(o.near.name) : ''} · ${dist(o.near.d)} (${walk(o.near.d)} min walk)` : `None found within ${dist(c.r)}`}</small></div></div>`; }).join('')}</div>
    <p class="tiny muted" style="margin:10px 0 0">Source: © OpenStreetMap contributors, via the Overpass API · straight-line distance · ${st.snap ? 'snapshot' : 'updated ' + ago(st.at) + ', refreshed every 24 h'}. Community data may be incomplete.</p>`;
}
async function mountNearby(el, l, map, force = false) {
  if (!el) return;
  if (!l.lat || !l.lng) { el.innerHTML = '<h3>What\'s nearby</h3><p class="muted small">The landlord has not set the map location yet.</p>'; return; }
  const key = `fjh_near_${l.id}_${(+l.lat).toFixed(5)}_${(+l.lng).toFixed(5)}`;
  const cached = lsGet(key);
  const draw = st => { if (!el.isConnected) return; el.innerHTML = nearbyHTML(st); $$('[data-nearref]', el).forEach(b => b.onclick = () => mountNearby(el, l, map, true)); if (st.state === 'ok') pinNearby(map, st.data); };
  if (!force && cached && Date.now() - cached.at < NEAR_TTL) return draw({ state: 'ok', data: cached.data, at: cached.at });
  draw({ state: 'loading' });
  try { const data = await fetchNearby(l.lat, l.lng); lsSet(key, { data, at: Date.now() }); draw({ state: 'ok', data, at: Date.now() }); }
  catch (e) {
    const err = e.message || String(e), snap = await nearbySnapshot(l);
    draw(snap ? { state: 'ok', snap: true, err, ...snap } : { state: 'error', err });
  }
}
function pinNearby(map, d) {
  if (!map || !window.L) return;
  (map._nearLayer || (map._nearLayer = L.layerGroup().addTo(map))).clearLayers();
  NEAR_CATS.forEach(c => { const o = d[c.k]?.near; if (o) L.marker([o.lat, o.lng], { icon: L.divIcon({ className: '', html: `<div class="nearpin" title="${esc(c.label)}">${c.icon}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }) }).bindPopup(`<b>${esc(o.name || c.label)}</b>${o.zh ? '<br>' + esc(o.zh) : ''}<br>${c.icon} ${esc(c.label)} · ${dist(o.d)}`).addTo(map._nearLayer); });
}

function modal(html, onMount) {
  const d = $('#dlg'); d.className = ''; d.innerHTML = html; d.showModal();
  $$('[data-close]', d).forEach(b => b.onclick = () => d.close());
  onMount && onMount(d); return d;
}
function confirmBox(title, text, okLabel = 'Confirm', danger = false, withInput = null) {
  return new Promise(res => {
    const d = modal(`<div class="dh"><h3>${esc(title)}</h3></div><div class="db"><p class="muted">${esc(text)}</p>${withInput ? `<label>${esc(withInput.label)}</label><textarea id="cbIn" placeholder="${esc(withInput.ph || '')}">${esc(withInput.value || '')}</textarea>` : ''}</div>
      <div class="df"><button class="btn ghost" data-close>Cancel</button><button class="btn ${danger ? 'danger' : ''}" id="cbOk">${esc(okLabel)}</button></div>`);
    let done = false;
    $('#cbOk', d).onclick = () => { done = true; const v = withInput ? $('#cbIn', d).value.trim() : true; d.close(); res(v); };
    d.addEventListener('close', () => { if (!done) res(null); }, { once: true });
  });
}

/* ---------- auth / profile ---------- */
async function loadProfile() {
  const { data: { session } } = await sb.auth.getSession();
  S.session = session;
  if (!session) { S.profile = null; S.favs = new Set(); return; }
  const { data } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
  S.profile = data;
  if (data && !data.is_active) { await sb.auth.signOut(); S.profile = null; S.session = null; toast('This account has been suspended by the housing office.', 'bad'); return; }
  if (data?.role === 'student') { const { data: f } = await sb.from('favorites').select('listing_id'); S.favs = new Set((f || []).map(x => x.listing_id)); }
}
async function signOut() { await sb.auth.signOut(); S.session = null; S.profile = null; S.favs = new Set(); S.notifs = []; renderChrome(); location.hash = '#/'; toast('Signed out'); }

/* ---------- chrome (nav, header) ---------- */
function renderChrome() {
  const r = role(), h = location.hash || '#/';
  const links = [['#/', 'Home'], ['#/search', 'Find a home']];
  if (r === 'student') links.push(['#/student/requests', 'My viewings'], ['#/student/saved', 'Saved']);
  if (r === 'landlord') links.push(['#/landlord', 'Landlord dashboard']);
  if (ADMINS.includes(r)) links.push(['#/admin', 'Back office']);
  links.push(['#/about', 'How it works']);
  $('#nav').innerHTML = links.map(([href, t]) => `<a href="${href}" class="${(href === '#/' ? h === '#/' || h === '' : h.startsWith(href)) ? 'on' : ''}">${t}</a>`).join('');
  const unread = S.notifs.filter(n => !n.is_read).length;
  const langBtn = `<button class="btn ghost sm langbtn" id="langBtn" data-noi18n title="${LANG === 'zh' ? 'Switch to English' : '切換到中文'}">${LANG === 'zh' ? 'EN' : '中文'}</button>`;
  $('#hdrRight').innerHTML = langBtn + (S.profile ? `
    <div class="bell" style="position:relative"><button class="btn ghost icon" id="bellBtn" aria-label="Notifications">🔔</button>${unread ? `<span class="dot">${unread}</span>` : ''}<div class="dropdown" id="bellDd" hidden></div></div>
    <div class="usermenu" style="position:relative"><button class="btn ghost" id="userBtn" style="padding:5px 12px 5px 5px"><span class="avatar sm">${esc(initials(S.profile.full_name))}</span><span style="text-align:left;line-height:1.15"><span style="display:block;font-size:13px">${esc(S.profile.full_name.split(' ')[0])}</span><span class="tiny muted">${esc(roleName(r))}</span></span></button>
      <div class="dropdown" id="userDd" hidden>
        <div class="hd" style="display:block"><div>${esc(S.profile.full_name)}</div><div class="tiny muted">${esc(S.profile.email)}</div></div>
        ${r === 'student' ? '<a href="#/student/requests">My viewing requests</a><a href="#/student/saved">Saved homes</a>' : ''}
        ${r === 'landlord' ? '<a href="#/landlord">Dashboard</a><a href="#/landlord/new">+ New listing</a>' : ''}
        ${ADMINS.includes(r) ? '<a href="#/admin">Back office</a>' : ''}${r === 'applicant' ? '<a href="#/account">My application</a>' : ''}
        <a href="#/account">My profile</a><button id="outBtn">Sign out</button>
      </div></div>`
    : `<a class="btn ghost" href="#/login">Log in</a><a class="btn" href="#/register">Sign up</a>`);
  $('#langBtn').onclick = e => { e.stopPropagation(); setLang(LANG === 'zh' ? 'en' : 'zh'); };
  if (S.profile) {
    $('#outBtn').onclick = signOut;
    $('#userBtn').onclick = e => { e.stopPropagation(); $('#bellDd').hidden = true; $('#userDd').hidden = !$('#userDd').hidden; };
    $('#bellBtn').onclick = e => { e.stopPropagation(); $('#userDd').hidden = true; const d = $('#bellDd'); d.hidden = !d.hidden; if (!d.hidden) renderBell(); };
  }
}
function renderBell() {
  const d = $('#bellDd'); if (!d) return;
  d.innerHTML = `<div class="hd">Notifications <button class="btn ghost sm" id="readAll">Mark all read</button></div><div class="list">${S.notifs.length ? S.notifs.map(n => `<a class="it ${n.is_read ? '' : 'unread'}" href="${esc(n.link || '#/')}" data-n="${n.id}"><b>${esc(n.title)}</b><small>${esc(n.body)}</small><small>${ago(n.created_at)}</small></a>`).join('') : '<div class="empty small">No notifications yet</div>'}</div>`;
  d.onclick = e => e.stopPropagation();
  $('#readAll').onclick = async () => { await sb.from('notifications').update({ is_read: true }).eq('user_id', S.profile.id).eq('is_read', false); await loadNotifs(); renderChrome(); };
  $$('.it', d).forEach(a => a.addEventListener('click', async () => { d.hidden = true; await sb.from('notifications').update({ is_read: true }).eq('id', a.dataset.n); loadNotifs().then(renderChrome); }));
}
async function loadNotifs() {
  if (!S.profile) { S.notifs = []; return; }
  const { data } = await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(20);
  const prevUnread = new Set(S.notifs.filter(n => !n.is_read).map(n => n.id));
  const first = !S._notifLoaded; S._notifLoaded = true;
  S.notifs = data || [];
  if (!first) S.notifs.filter(n => !n.is_read && !prevUnread.has(n.id) && Date.now() - new Date(n.created_at) < 60000).forEach(n => toast('🔔 ' + n.title, 'ok'));
}
document.addEventListener('click', () => { const a = $('#bellDd'), b = $('#userDd'); if (a) a.hidden = true; if (b) b.hidden = true; });
$('#menuBtn').onclick = () => $('#nav').classList.toggle('open');

/* ---------- router ---------- */
const routes = [];
const route = (re, fn, guard) => routes.push({ re, fn, guard });
function parseHash() { const h = (location.hash || '#/').slice(1).split('#')[0]; const [path, qs] = h.split('?'); return { path: path || '/', q: new URLSearchParams(qs || '') }; }
async function render() {
  clearTimeout(S.timer);
  S.maps.forEach(m => m.remove()); S.maps = [];
  $('#nav').classList.remove('open');
  const { path, q } = parseHash();
  renderChrome();
  for (const r of routes) {
    const m = path.match(r.re);
    if (!m) continue;
    if (r.guard && !r.guard.includes(role())) { if (!S.profile) { location.replace('#/login?next=' + encodeURIComponent(location.hash)); return; } app.innerHTML = denied(r.guard); window.scrollTo(0, 0); return; }
    app.innerHTML = '<div class="loader"><div class="spin"></div></div>';
    try { await r.fn(m, q); } catch (e) { console.error(e); app.innerHTML = `<div class="wrap"><div class="card" style="margin:40px 0"><h3>Something went wrong</h3><p class="muted">${esc(errMsg(e))}</p><a class="btn" href="#/">Go home</a></div></div>`; }
    if (!location.hash.includes('#', 1)) window.scrollTo(0, 0);
    return;
  }
  app.innerHTML = `<div class="wrap"><div class="empty"><div class="e">🧭</div><h2>Page not found</h2><a class="btn" href="#/">Back home</a></div></div>`;
}
function denied(allowed) {
  const names = [...new Set(allowed.map(roleName))].join(' or ');
  return `<div class="wrap"><div class="card" style="max-width:560px;margin:60px auto;text-align:center">
    <div style="font-size:44px">🔒</div><h2>Access restricted</h2>
    <p class="muted">This page is only available to <b>${esc(names)}</b> accounts. You are currently ${S.profile ? `signed in as <b>${esc(roleName(role()))}</b>${role() === 'applicant' ? ' (your Administrator application is waiting for Super Admin approval)' : ''}` : 'not signed in'}.</p>
    <p class="small muted">Fu Jen Housing uses role-based permissions: students, landlords and the housing office each see different tools.</p>
    <div class="row" style="justify-content:center">${S.profile ? '<a class="btn ghost" href="#/">Go home</a>' : `<a class="btn" href="#/login?next=${encodeURIComponent(location.hash)}">Log in</a>`}<a class="btn ghost" href="#/about#roles">See roles</a></div></div></div>`;
}

/* ---------- listing card ---------- */
function lcard(l) {
  const fav = isRole('student') ? `<button class="fav ${S.favs.has(l.id) ? 'on' : ''}" data-fav="${l.id}" aria-label="Save">${S.favs.has(l.id) ? '♥' : '♡'}</button>` : '';
  return `<a class="lcard" href="#/listing/${l.id}">${fav}
    <div class="img">${photo(l)}<div class="tl">${chip(TYPES[l.type] || l.type)}${l.english_friendly ? chip('English OK', 'brand') : ''}</div></div>
    <div class="body">
      <div class="price">${ntd(l.price)} <small>/ month</small></div>${fxSpan(l.price)}
      <div class="t" data-noi18n>${esc(lt(l, 'title'))}</div>
      <div class="meta"><span>📍 ${esc(l.district)}</span><span>🚶 ${walk(l.distance_m)} min to campus</span></div>
      <div class="meta">${l.utilities_included ? '<span>💡 Utilities incl.</span>' : ''}${l.landlord_verified ? '<span style="color:var(--ok)">✔ Verified landlord</span>' : ''}${l.gender_pref !== 'any' ? `<span>${l.gender_pref === 'female' ? '♀ Female only' : '♂ Male only'}</span>` : ''}</div>
    </div></a>`;
}
function bindFavs(root = app) {
  $$('[data-fav]', root).forEach(b => b.onclick = async e => {
    e.preventDefault(); e.stopPropagation();
    const id = +b.dataset.fav;
    if (S.favs.has(id)) { const { error } = await sb.from('favorites').delete().eq('listing_id', id).eq('student_id', S.profile.id); if (error) return toast(errMsg(error), 'bad'); S.favs.delete(id); b.classList.remove('on'); b.textContent = '♡'; toast('Removed from saved'); }
    else { const { error } = await sb.from('favorites').insert({ listing_id: id, student_id: S.profile.id }); if (error) return toast(errMsg(error), 'bad'); S.favs.add(id); b.classList.add('on'); b.textContent = '♥'; toast('Saved ♥', 'ok'); }
  });
}

/* ---------- map ---------- */
function makeMap(el, listings, opts = {}) {
  if (!window.L) { el.innerHTML = '<div class="empty small">Map unavailable</div>'; return null; }
  const map = L.map(el, { scrollWheelZoom: false }).setView([CAMPUS.lat, CAMPUS.lng], opts.zoom || 14);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  L.marker([CAMPUS.lat, CAMPUS.lng], { icon: L.divIcon({ className: '', html: '<div class="campuspin">🎓 Fu Jen</div>', iconSize: [80, 24], iconAnchor: [40, 12] }) }).addTo(map);
  const pts = [[CAMPUS.lat, CAMPUS.lng]];
  listings.filter(l => l.lat && l.lng).forEach(l => {
    pts.push([l.lat, l.lng]);
    const m = L.marker([l.lat, l.lng], { icon: L.divIcon({ className: '', html: `<div class="pricepin">${(l.price / 1000).toFixed(1)}k</div>`, iconSize: [52, 22], iconAnchor: [26, 11] }) }).addTo(map);
    if (!opts.single) m.bindPopup(`<b>${esc(lt(l, 'title'))}</b><br>${ntd(l.price)}/mo · ${walk(l.distance_m)} min walk<br><a href="#/listing/${l.id}">View details →</a> · <a href="${gmaps(l)}" target="_blank" rel="noopener">Google Maps ↗</a>`);
  });
  if (pts.length > 1 && !opts.single) map.fitBounds(pts, { padding: [40, 40], maxZoom: 15 });
  if (opts.single && pts.length > 1) map.fitBounds(pts, { padding: [50, 50], maxZoom: 16 });
  S.maps.push(map); setTimeout(() => map.invalidateSize(), 150);
  return map;
}

/* ================= PAGES ================= */

/* ---------- Home ---------- */
route(/^\/$/, async () => {
  const { data: ls } = await sb.from('listings').select('*').eq('status', 'approved').order('views', { ascending: false });
  const L0 = ls || [];
  const avg = L0.length ? Math.round(L0.reduce((a, b) => a + b.price, 0) / L0.length) : 0;
  const near = L0.filter(l => l.distance_m <= 1000).length;
  const heroImg = L0[1]?.photos?.[0] || L0[0]?.photos?.[0] || '';
  const heroImg2 = L0[0]?.photos?.[1] || '';
  app.innerHTML = `
  <section class="hero"><div class="wrap">
    <div>
      <div class="eyebrow">🎓 Made for Fu Jen international students</div>
      <h1>Find your home <span>near Fu Jen</span>, without the stress.</h1>
      <p class="lead">Verified rooms, studios and apartments within walking distance of campus. Every listing is checked by the housing office, and you can book a viewing in English in two clicks.</p>
      <form class="searchbar" id="hs">
        <div class="f"><label>Type</label><select name="type"><option value="">Any type</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div class="f"><label>Budget</label><select name="max"><option value="">Any budget</option><option value="8000">Up to NT$ 8,000</option><option value="10000">Up to NT$ 10,000</option><option value="15000">Up to NT$ 15,000</option><option value="20000">Up to NT$ 20,000</option></select></div>
        <div class="f"><label>Distance</label><select name="dist"><option value="">Any distance</option><option value="500">≤ 6 min walk</option><option value="1000">≤ 12 min walk</option><option value="2000">≤ 25 min walk</option></select></div>
        <button class="btn lg">Search</button>
      </form>
      <div class="stats"><div><b>${L0.length}</b><span>verified homes</span></div><div><b>${near}</b><span>within 1 km of campus</span></div><div><b>${ntd(avg)}</b><span>average monthly rent</span></div></div>
    </div>
    <div class="hero-visual">
      <div class="ph p1">${heroImg ? `<img src="${esc(heroImg)}" alt="">` : ''}</div>
      <div class="ph p2">${heroImg2 ? `<img src="${esc(heroImg2)}" alt="">` : ''}</div>
      <div class="float"><div class="dot">✓</div><div><b>Viewing confirmed</b><br><span class="muted">Tomorrow 16:00 · 5 min from campus</span></div></div>
    </div>
  </div></section>

  <section class="block"><div class="wrap">
    <div class="sec-head"><div><div class="kicker">Popular right now</div><h2>Homes students are looking at</h2><p>Approved listings, sorted by views.</p></div><a class="btn ghost" href="#/search">See all ${L0.length} homes →</a></div>
    <div class="lgrid">${L0.slice(0, 6).map(lcard).join('') || '<div class="empty">No listings yet</div>'}</div>
  </div></section>

  <section class="block" style="background:#fff;border-top:1px solid var(--line);border-bottom:1px solid var(--line)"><div class="wrap">
    <div class="sec-head"><div><div class="kicker">How it works</div><h2>From search to keys in three steps</h2></div></div>
    <div class="grid g3 steps">
      <div class="card flat"><div class="num">1</div><h3>Search &amp; compare</h3><p class="muted">Filter by budget, room type, walking time to campus, English-friendly landlords and more. See everything on a map.</p></div>
      <div class="card flat"><div class="num">2</div><h3>Request a viewing</h3><p class="muted">Pick a date and send a message. The landlord accepts or proposes changes, and you follow the status live.</p></div>
      <div class="card flat"><div class="num">3</div><h3>Visit with confidence</h3><p class="muted">Every listing is reviewed by the housing office before it is published, so you only see real, safe homes.</p></div>
    </div>
  </div></section>

  <section class="block"><div class="wrap">
    <div class="sec-head"><div><div class="kicker">One platform, three roles</div><h2>Built for everyone involved</h2></div><a class="btn ghost" href="#/about#roles">Roles &amp; permissions →</a></div>
    <div class="grid g3 roles">
      <div class="card"><div class="ico">🎓</div><h3>Students</h3><p class="muted">Search and filter homes, save favourites, request viewings and track their status.</p><a href="#/register?role=student">Create a student account →</a></div>
      <div class="card"><div class="ico">🏠</div><h3>Landlords</h3><p class="muted">Publish listings with photos and map location, then accept or decline viewing requests.</p><a href="#/register?role=landlord">List your property →</a></div>
      <div class="card"><div class="ico">🛡️</div><h3>Housing office</h3><p class="muted">Approve listings, verify landlords, manage users and follow activity in the back-office dashboard.</p><a href="#/admin">Open the back office →</a></div>
    </div>
    <div class="cta" style="margin-top:40px"><div><h2 style="margin:0 0 6px">Have a room near Fu Jen?</h2><p>Reach hundreds of international students every semester. Publishing is free.</p></div><a class="btn lg" href="#/register?role=landlord">Publish a listing</a></div>
  </div></section>`;
  $('#hs').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target); const p = new URLSearchParams(); for (const [k, v] of f) if (v) p.set(k, v); location.hash = '#/search?' + p; };
  bindFavs();
});

/* ---------- Search ---------- */
route(/^\/search$/, async (m, q) => {
  const F = { q: q.get('q') || '', type: q.get('type') || '', min: q.get('min') || '', max: q.get('max') || '', dist: q.get('dist') || '', district: q.get('district') || '', en: q.get('en') === '1', util: q.get('util') === '1', furn: q.get('furn') === '1', gender: q.get('gender') || '', sort: q.get('sort') || 'recommended', view: q.get('view') || 'grid' };
  const go = patch => { const n = { ...F, ...patch }; const p = new URLSearchParams(); Object.entries(n).forEach(([k, v]) => { if (v === true) p.set(k, '1'); else if (v && v !== false && !(k === 'sort' && v === 'recommended') && !(k === 'view' && v === 'grid')) p.set(k, v); }); location.hash = '#/search' + (p.toString() ? '?' + p : ''); };
  let qy = sb.from('listings').select('*').eq('status', 'approved');
  if (F.type) qy = qy.eq('type', F.type);
  if (F.min) qy = qy.gte('price', +F.min);
  if (F.max) qy = qy.lte('price', +F.max);
  if (F.dist) qy = qy.lte('distance_m', +F.dist);
  if (F.district) qy = qy.eq('district', F.district);
  if (F.en) qy = qy.eq('english_friendly', true);
  if (F.util) qy = qy.eq('utilities_included', true);
  if (F.furn) qy = qy.eq('furnished', true);
  if (F.gender) qy = qy.in('gender_pref', ['any', F.gender]);
  if (F.q) { const t = F.q.replace(/[%,()]/g, ' ').trim(); qy = qy.or(`title.ilike.%${t}%,description.ilike.%${t}%,address.ilike.%${t}%,district.ilike.%${t}%`); }
  const order = { recommended: ['views', false], newest: ['created_at', false], price_asc: ['price', true], price_desc: ['price', false], distance: ['distance_m', true] }[F.sort] || ['views', false];
  qy = qy.order(order[0], { ascending: order[1] });
  const { data, error } = await qy; if (error) throw error;
  const seg = (name, opts) => `<div class="seg">${opts.map(([v, t]) => `<button type="button" data-k="${name}" data-v="${v}" class="${F[name] === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  app.innerHTML = `<div class="wrap"><div class="search-layout">
    <aside class="filters card">
      <h4>Keyword</h4><form id="kw"><input name="q" value="${esc(F.q)}" placeholder="e.g. balcony, MRT, Zhongzheng"></form>
      <h4>Type</h4>${seg('type', [['', 'All'], ...Object.entries(TYPES)])}
      <h4>Monthly rent (NT$)</h4><div class="row" style="flex-wrap:nowrap"><input id="pmin" type="number" min="0" step="500" placeholder="Min" value="${esc(F.min)}"><span class="muted">–</span><input id="pmax" type="number" min="0" step="500" placeholder="Max" value="${esc(F.max)}"></div>
      <h4>Walking distance to campus</h4>${seg('dist', [['', 'Any'], ['500', '≤ 6 min'], ['1000', '≤ 12 min'], ['2000', '≤ 25 min']])}
      <h4>District</h4><select id="district"><option value="">All districts</option>${DISTRICTS.map(d => `<option ${F.district === d ? 'selected' : ''}>${d}</option>`).join('')}</select>
      <h4>Must have</h4>
      <label class="check"><input type="checkbox" id="en" ${F.en ? 'checked' : ''}> English-friendly landlord</label>
      <label class="check"><input type="checkbox" id="util" ${F.util ? 'checked' : ''}> Utilities included</label>
      <label class="check"><input type="checkbox" id="furn" ${F.furn ? 'checked' : ''}> Furnished</label>
      <h4>Housemates</h4>${seg('gender', [['', 'Any'], ['female', 'Female'], ['male', 'Male']])}
      <div class="row" style="margin-top:18px"><button class="btn block" id="apply">Apply filters</button><a class="btn ghost block" href="#/search">Reset</a></div>
    </aside>
    <section>
      <div class="toolbar"><div class="grow"><h2 style="margin:0">${data.length} ${data.length === 1 ? 'home' : 'homes'} found</h2><span class="small muted">Only listings approved by the housing office are shown.</span></div>
        <select id="sort">${[['recommended', 'Most popular'], ['newest', 'Newest'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['distance', 'Closest to campus']].map(([v, t]) => `<option value="${v}" ${F.sort === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <div class="viewtoggle"><button data-view="grid" class="${F.view === 'grid' ? 'on' : ''}">Grid</button><button data-view="map" class="${F.view === 'map' ? 'on' : ''}">Map</button></div>
      </div>
      ${fxBar()}
      ${F.view === 'map' ? '<div id="map"></div>' : ''}
      <div class="lgrid" style="margin-top:${F.view === 'map' ? '22px' : '0'}">${data.map(lcard).join('') || `<div class="empty card" style="grid-column:1/-1"><div class="e">🔍</div><h3>No homes match these filters</h3><p>Try a higher budget or a longer walking distance.</p><a class="btn ghost" href="#/search">Clear filters</a></div>`}</div>
    </section></div></div>`;
  $$('.seg button').forEach(b => b.onclick = () => go({ [b.dataset.k]: b.dataset.v }));
  $('#kw').onsubmit = e => { e.preventDefault(); go({ q: e.target.q.value.trim() }); };
  $('#apply').onclick = () => go({ q: $('#kw').q.value.trim(), min: $('#pmin').value, max: $('#pmax').value, district: $('#district').value, en: $('#en').checked, util: $('#util').checked, furn: $('#furn').checked });
  $('#sort').onchange = e => go({ sort: e.target.value });
  $$('[data-view]').forEach(b => b.onclick = () => go({ view: b.dataset.view }));
  if (F.view === 'map') makeMap($('#map'), data);
  bindFavs();
  loadFx();
});

/* ---------- Listing detail ---------- */
route(/^\/listing\/(\d+)$/, async m => {
  const id = +m[1];
  const { data: l, error } = await sb.from('listings').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!l) { app.innerHTML = `<div class="wrap"><div class="empty"><div class="e">🏚️</div><h2>Listing not available</h2><p>It may have been removed or is waiting for approval.</p><a class="btn" href="#/search">Browse homes</a></div></div>`; return; }
  if (l.status === 'approved') sb.rpc('bump_views', { p_id: id }).then(() => {});
  let myReq = null;
  if (isRole('student')) { const { data } = await sb.from('viewings').select('*').eq('listing_id', id).eq('student_id', S.profile.id).in('status', ['pending', 'accepted']).maybeSingle(); myReq = data; }
  const P = l.photos || [];
  const own = S.profile && l.landlord_id === S.profile.id;
  const banner = l.status !== 'approved' ? `<div class="note ${l.status === 'rejected' ? 'bad' : 'warn'}" style="margin-top:18px"><b>Status: ${esc(l.status)}.</b> ${l.status === 'pending' ? 'This listing is waiting for the housing office to review it. Only you and the admins can see it.' : esc(l.admin_note || '')}</div>` : '';
  let side;
  if (!S.profile) side = `<p class="muted">Log in with a student account to request a viewing.</p><a class="btn block lg" href="#/login?next=${encodeURIComponent('#/listing/' + id)}">Log in to request a viewing</a><div class="small muted" style="margin-top:10px;text-align:center">New here? <a href="#/register?role=student">Create a free student account</a></div>`;
  else if (isRole('student') && myReq) side = `<div class="note brand"><b>You already requested a viewing.</b><br>Status: ${statusChip(myReq.status, VSTATUS)}<br><span class="small">${fmtDT(myReq.confirmed_at || myReq.preferred_at)}</span></div><a class="btn ghost block" style="margin-top:12px" href="#/student/requests">Track my request →</a>`;
  else if (isRole('student')) side = `<form id="vf">
      <label>Preferred date &amp; time *</label><input type="datetime-local" name="pref" required min="${localDT(Date.now() + 3600e3)}">
      <label>Alternative date (optional)</label><input type="datetime-local" name="alt" min="${localDT(Date.now() + 3600e3)}">
      <label>Planned move-in</label><input type="date" name="mi" min="${new Date().toISOString().slice(0, 10)}">
      <label>Message to the landlord *</label><textarea name="msg" required minlength="10" placeholder="Introduce yourself: program, nationality, how long you plan to stay…"></textarea>
      <div class="err" id="vfErr"></div>
      <button class="btn block lg" style="margin-top:14px">Request a viewing</button>
      <p class="tiny muted" style="margin:8px 0 0;text-align:center">The landlord gets notified instantly. No payment needed.</p></form>`;
  else if (own) side = `<div class="note brand">This is your listing.</div><a class="btn block" style="margin-top:12px" href="#/landlord/edit/${id}">Edit listing</a><a class="btn ghost block" style="margin-top:8px" href="#/landlord/requests">View requests</a>`;
  else side = `<div class="note">Viewing requests are made by <b>student</b> accounts. You are signed in as <b>${esc(role())}</b>.</div>${isStaff() ? `<a class="btn ghost block" style="margin-top:12px" href="#/admin/listings">Manage in back office</a>` : ''}`;

  app.innerHTML = `<div class="wrap">
    <div class="row" style="padding-top:22px"><a href="javascript:history.back()" class="small">← Back</a></div>${banner}
    <div class="gallery ${P.length < 2 ? 'one' : ''}">${(P.length ? P.slice(0, 3) : ['']).map((p, i) => `<div data-ph="${i}">${p ? `<img src="${esc(p)}" alt="Photo ${i + 1}" onerror="this.style.display='none'">` : '<div class="noimg">🏠</div>'}</div>`).join('')}</div>
    <div class="detail"><div>
      <div class="row">${chip(TYPES[l.type])}${chip(l.district, 'gray')}${l.english_friendly ? chip('English-friendly', 'brand') : ''}${l.utilities_included ? chip('Utilities included', 'accent') : ''}${l.gender_pref !== 'any' ? chip(l.gender_pref === 'female' ? 'Female only' : 'Male only', 'info') : ''}</div>
      <h1 style="font-size:2rem;margin-top:12px" data-noi18n>${esc(lt(l, 'title'))}</h1>
      <p class="muted">📍 ${esc(l.address)} · ${dist(l.distance_m)} from Fu Jen (about ${walk(l.distance_m)} min walk)</p>
      <div class="facts">
        <div class="fact"><b>${l.bedrooms}</b><span>Bedroom${l.bedrooms === 1 ? '' : 's'}</span></div>
        <div class="fact"><b>${l.bathrooms}</b><span>Bathroom${l.bathrooms === 1 ? '' : 's'}</span></div>
        <div class="fact"><b>${l.size_ping ? l.size_ping + ' ping' : '—'}</b><span>${l.size_ping ? '≈ ' + Math.round(l.size_ping * 3.3) + ' m²' : 'Size'}</span></div>
        <div class="fact"><b>${l.min_lease_months} mo</b><span>Minimum lease</span></div>
      </div>
      <h3>About this home</h3><p style="white-space:pre-line;color:var(--ink-2)" data-noi18n>${esc(lt(l, 'description'))}</p>
      <h3 style="margin-top:26px">What's included</h3>
      <div class="amen">${(l.amenities || []).map(a => `<div>${esc(a)}</div>`).join('') || '<span class="muted">Not specified</span>'}${l.furnished ? '<div>Furnished</div>' : ''}</div>
      <h3 style="margin-top:26px">Location</h3><div class="map sm" id="lmap"></div>
      <div class="row gmaps"><a class="btn ghost sm" target="_blank" rel="noopener" href="${gmaps(l)}">📍 Open in Google Maps ↗</a>${l.lat ? `<a class="btn ghost sm" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&origin=${CAMPUS.lat},${CAMPUS.lng}&destination=${l.lat},${l.lng}&travelmode=walking">🚶 Walking route from Fu Jen ↗</a>` : ''}</div>
      <p class="small muted" style="margin-top:8px">Exact address shared by the landlord after the viewing is confirmed.${l.lat ? ' Icons on the map show the nearest place of each kind.' : ''}</p>
      <div class="card nearcard" id="nearby" style="margin-top:18px"></div>
    </div>
    <aside><div class="card sticky">
      <div class="bigprice">${ntd(l.price)} <small>/ month</small></div>${fxSpan(l.price)}
      <div class="small muted">Deposit ${ntd(l.deposit)} ${fxSpan(l.deposit).replace('class="fx"', 'class="fx inl"')} · Available from ${fmtDate(l.available_from)}</div>
      ${fxBar()}
      <div class="landlord" style="margin:18px 0;padding:14px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)"><div class="avatar">${esc(initials(l.landlord_name))}</div><div><b>${esc(l.landlord_name || 'Landlord')}</b><div class="small ${l.landlord_verified ? '' : 'muted'}" style="${l.landlord_verified ? 'color:var(--ok)' : ''}">${l.landlord_verified ? '✔ Verified by housing office' : 'Landlord'}</div></div></div>
      ${side}
      <div class="tiny muted" style="margin-top:14px">👁 ${l.views} views · Listed ${fmtDate(l.created_at)}</div>
    </div></aside></div></div>`;
  const lmap = makeMap($('#lmap'), [l], { single: true, zoom: 15 });
  mountNearby($('#nearby'), l, lmap);
  loadFx();
  $$('[data-ph]').forEach(d => d.onclick = () => { if (!P.length) return; let i = +d.dataset.ph; const dl = modal(`<div style="position:relative"><img id="lbImg" src="${esc(P[i])}" style="width:100%;max-height:80vh;object-fit:contain;background:#000"><div class="row between" style="padding:10px"><button class="btn ghost sm" id="lbP">← Prev</button><span class="small muted" id="lbC">${i + 1} / ${P.length}</span><button class="btn ghost sm" id="lbN">Next →</button></div></div>`); dl.classList.add('lightbox'); const upd = () => { $('#lbImg').src = P[i]; $('#lbC').textContent = `${i + 1} / ${P.length}`; }; $('#lbP').onclick = () => { i = (i - 1 + P.length) % P.length; upd(); }; $('#lbN').onclick = () => { i = (i + 1) % P.length; upd(); }; });
  const vf = $('#vf');
  if (vf) vf.onsubmit = async e => {
    e.preventDefault(); const f = e.target; const btn = f.querySelector('button'); $('#vfErr').textContent = '';
    if (new Date(f.pref.value) <= new Date()) return $('#vfErr').textContent = 'Please choose a future date.';
    if (f.msg.value.trim().length < 10) return $('#vfErr').textContent = 'Please write a short message (at least 10 characters).';
    btn.disabled = true;
    const { error } = await sb.from('viewings').insert({ listing_id: id, student_id: S.profile.id, landlord_id: l.landlord_id, preferred_at: new Date(f.pref.value).toISOString(), alt_at: f.alt.value ? new Date(f.alt.value).toISOString() : null, move_in: f.mi.value || null, message: f.msg.value.trim() });
    btn.disabled = false;
    if (error) return $('#vfErr').textContent = errMsg(error);
    toast('Viewing requested! The landlord has been notified.', 'ok'); location.hash = '#/student/requests';
  };
});

/* ---------- Auth pages ---------- */
/* ---------- password helpers (same rules are enforced in the database by register_user) ---------- */
const PW_RULES = [['len', 'At least 8 characters', p => p.length >= 8], ['up', 'An uppercase letter (A–Z)', p => /[A-Z]/.test(p)], ['low', 'A lowercase letter (a–z)', p => /[a-z]/.test(p)], ['num', 'A number (0–9)', p => /[0-9]/.test(p)]];
const pwOk = p => PW_RULES.every(r => r[2](p));
const pwField = (name, label, ac = 'new-password', extra = '') => `<label>${label}</label><div class="pwwrap"><input name="${name}" type="password" required autocomplete="${ac}" ${extra}><button type="button" class="pweye" data-eye aria-label="Show password" title="Show password">👁 Show</button></div>`;
const pwRulesBox = () => `<ul class="pwrules" id="pwRules" aria-live="polite">${PW_RULES.map(([k, t]) => `<li data-r="${k}">${t}</li>`).join('')}</ul>`;
function bindPw(form, pwName = 'pw', pw2Name = 'pw2') {
  $$('[data-eye]', form).forEach(b => b.onclick = () => { const i = b.previousElementSibling, show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.textContent = show ? '🙈 Hide' : '👁 Show'; b.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); });
  const pw = form[pwName], pw2 = form[pw2Name], box = $('#pwRules', form), mm = $('#pwMatch', form);
  const upd = () => {
    if (box && pw) PW_RULES.forEach(([k, , fn]) => box.querySelector(`[data-r="${k}"]`).className = pw.value ? (fn(pw.value) ? 'ok' : 'bad') : '');
    if (mm && pw2) { mm.textContent = pw2.value && pw.value !== pw2.value ? '✕ Passwords do not match' : pw2.value ? '✓ Passwords match' : ''; mm.className = 'hint ' + (pw2.value && pw.value !== pw2.value ? 'bad' : 'ok'); }
  };
  pw?.addEventListener('input', upd); pw2?.addEventListener('input', upd); upd();
}
function authShell(inner, title, sub) {
  return `<div class="wrap"><div class="auth"><div class="pic"><h2 style="color:#fff">${title}</h2><p>${sub}</p></div><div class="frm">${inner}</div></div></div>`;
}
route(/^\/login$/, async (m, q) => {
  const next = q.get('next');
  if (S.profile) { location.hash = next || homeFor(); return; }
  app.innerHTML = authShell(`
    ${next && next.startsWith('#/admin') ? '<div class="chip brand" style="margin-bottom:10px">🛡️ Back office</div><h2>Back office login</h2><p class="muted">Housing office staff only. Log in with an admin account.</p>' : '<h2>Welcome back</h2><p class="muted">Log in to manage your viewings, listings or the back office.</p>'}
    <form id="lf"><label>Email</label><input name="email" type="email" required autocomplete="email">
    ${pwField('pw', 'Password', 'current-password')}
    <div class="row between" style="margin-top:6px"><span></span><a class="small" href="#/forgot">Forgot password?</a></div>
    <div class="err" id="lErr"></div><button class="btn block lg" style="margin-top:16px">Log in</button></form>
    <p class="small muted" style="margin-top:12px">No account? <a href="#/register">Sign up</a></p>
    <div class="divider">DEMO ACCOUNTS FOR EVALUATORS</div>
    <div class="demo-accounts">${DEMO.map(d => `<button type="button" data-demo="${d.email}"><span style="font-size:22px">${d.ico}</span><span><b>${d.name}</b><small>${d.desc}</small><small>${d.email}</small></span></button>`).join('')}</div>
    <p class="tiny muted" style="margin-top:8px">Password for all demo accounts: <code>${DEMO_PASS}</code></p>`, 'Your home near campus is waiting.', 'Verified listings, live viewing status and a housing office that has your back.');
  const doLogin = async (email, pw) => {
    $('#lErr').textContent = '';
    const { error } = await sb.auth.signInWithPassword({ email, password: pw });
    if (error) { $('#lErr').textContent = /invalid/i.test(error.message) ? 'Wrong email or password.' : /confirm/i.test(error.message) ? 'Please confirm your email first.' : error.message; return; }
    await loadProfile(); await loadNotifs();
    if (!S.profile) return;
    toast(`Welcome, ${S.profile.full_name.split(' ')[0]}!`, 'ok');
    location.hash = next || homeFor();
  };
  bindPw($('#lf'));
  $('#lf').onsubmit = e => { e.preventDefault(); doLogin(e.target.email.value.trim(), e.target.pw.value); };
  $$('[data-demo]').forEach(b => b.onclick = () => { $('#lf').email.value = b.dataset.demo; $('#lf').pw.value = DEMO_PASS; doLogin(b.dataset.demo, DEMO_PASS); });
});
function homeFor() { return { student: '#/search', landlord: '#/landlord', admin: '#/admin', super_admin: '#/admin', applicant: '#/account' }[role()] || '#/'; }

route(/^\/register$/, async (m, q) => {
  if (S.profile) { location.hash = homeFor(); return; }
  const r0 = ['landlord', 'applicant'].includes(q.get('role')) ? q.get('role') : 'student';
  app.innerHTML = authShell(`
    <h2>Create your account</h2><p class="muted">Free for students and landlords.</p>
    <form id="rf" novalidate>
      <label>I am a…</label>
      <div class="rolepick">
        <label><input type="radio" name="role" value="student" ${r0 === 'student' ? 'checked' : ''}><span><b>🎓 Student</b><span class="small muted">Looking for a home</span></span></label>
        <label><input type="radio" name="role" value="landlord" ${r0 === 'landlord' ? 'checked' : ''}><span><b>🏠 Landlord</b><span class="small muted">Renting out a property</span></span></label>
        <label><input type="radio" name="role" value="applicant" ${r0 === 'applicant' ? 'checked' : ''}><span><b>🛡️ Housing office staff</b><span class="small muted">Apply for Administrator (needs Super Admin approval)</span></span></label>
      </div>
      <div id="whyBox" ${r0 === 'applicant' ? '' : 'hidden'}><label>Why do you need Administrator access? *</label><textarea name="reason" rows="2" placeholder="e.g. I work at the International Student Office and will moderate Xinzhuang listings."></textarea><div class="hint">Your account stays <b>pending</b> until a Super Admin approves it. Until then you cannot open the back office.</div></div>
      <div class="fgrid">
        <div class="full"><label>Full name *</label><input name="name" required minlength="2" autocomplete="name"></div>
        <div class="full"><label>Email *</label><input name="email" type="email" required autocomplete="email"></div>
        <div>${pwField('pw', 'Password *')}</div>
        <div>${pwField('pw2', 'Confirm password *')}<div class="hint" id="pwMatch"></div></div>
        <div class="full">${pwRulesBox()}</div>
        <div><label>Phone</label><input name="phone" placeholder="+886 9xx xxx xxx"></div>
        <div><label>Nationality</label><input name="nat" placeholder="e.g. Spain"></div>
      </div>
      <div class="err" id="rErr"></div>
      <button class="btn block lg" style="margin-top:16px">Create account</button>
    </form><p class="small muted" style="margin-top:12px">Already registered? <a href="#/login">Log in</a></p>
    <p class="tiny muted">Administrator accounts must be approved by the Super Admin. The Super Admin account is never created here.</p>`, 'Join Fu Jen Housing', 'Students find verified homes. Landlords reach the international community at Fu Jen.');
  bindPw($('#rf'));
  $$('#rf [name=role]').forEach(r => r.onchange = () => { $('#whyBox').hidden = $('#rf').role.value !== 'applicant'; });
  $('#rf').onsubmit = async e => {
    e.preventDefault(); const f = e.target, err = $('#rErr'); err.textContent = '';
    const v = { role: f.role.value, name: f.name.value.trim(), email: f.email.value.trim(), pw: f.pw.value, pw2: f.pw2.value, reason: f.reason.value.trim() };
    if (v.name.length < 2) return err.textContent = 'Please enter your full name.';
    if (!/^\S+@\S+\.\S+$/.test(v.email)) return err.textContent = 'Please enter a valid email.';
    if (!pwOk(v.pw)) return err.textContent = 'Your password does not meet the requirements listed below.';
    if (v.pw !== v.pw2) return err.textContent = 'Passwords do not match.';
    if (v.role === 'applicant' && v.reason.length < 10) return err.textContent = 'Please explain why you need Administrator access (at least 10 characters).';
    const btn = f.querySelector('button.btn'); btn.disabled = true;
    const { error } = await sb.rpc('register_user', { p_email: v.email, p_password: v.pw, p_full_name: v.name, p_role: v.role, p_phone: f.phone.value.trim() || null, p_nationality: f.nat.value.trim() || null, p_reason: v.role === 'applicant' ? v.reason : null });
    if (error) { btn.disabled = false; return err.textContent = errMsg(error); }
    const { error: e2 } = await sb.auth.signInWithPassword({ email: v.email, password: v.pw });
    btn.disabled = false;
    if (e2) return err.textContent = 'Account created, but automatic login failed: ' + e2.message;
    await loadProfile(); await loadNotifs();
    toast(v.role === 'applicant' ? 'Application sent. A Super Admin will review it.' : 'Account created. Welcome!', 'ok'); location.hash = homeFor();
  };
});

route(/^\/forgot$/, async () => {
  app.innerHTML = authShell(`<h2>Forgot your password?</h2><p class="muted">Enter the email of your account. We will send you a secure link to choose a new password.</p>
    <form id="ff"><label>Email</label><input name="email" type="email" required autocomplete="email"><div class="err" id="fErr"></div><div id="fOk"></div>
    <button class="btn block lg" style="margin-top:16px">Send reset link</button></form><p class="small muted" style="margin-top:12px"><a href="#/login">← Back to log in</a></p>`, 'Locked out?', 'It happens. Reset links expire after one hour and can only be used once.');
  $('#ff').onsubmit = async e => {
    e.preventDefault(); const f = e.target, email = f.email.value.trim(); $('#fErr').textContent = ''; $('#fOk').innerHTML = '';
    if (!/^\S+@\S+\.\S+$/.test(email)) return $('#fErr').textContent = 'Please enter a valid email.';
    const btn = f.querySelector('button'); btn.disabled = true; btn.textContent = 'Sending…';
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    btn.disabled = false; btn.textContent = 'Send reset link';
    if (error) return $('#fErr').textContent = /rate|seconds/i.test(error.message) ? 'Too many requests. Please wait a minute and try again.' : errMsg(error);
    $('#fOk').innerHTML = '<div class="note brand" style="margin-top:12px">📧 If this email is registered, a reset link is on its way. Open it on this device to choose a new password.</div>';
  };
});
route(/^\/reset$/, async () => {
  if (!S.session) { app.innerHTML = authShell(`<h2>Reset link expired</h2><p class="muted">This page only works from a valid reset link. Please request a new one.</p><a class="btn" href="#/forgot">Request a new link</a>`, 'Choose a new password', ''); return; }
  app.innerHTML = authShell(`<h2>Choose a new password</h2><p class="muted">For ${esc(S.session.user.email)}</p>
    <form id="nf">${pwField('pw', 'New password *')}${pwField('pw2', 'Confirm new password *')}<div class="hint" id="pwMatch"></div>${pwRulesBox()}<div class="err" id="nErr"></div>
    <button class="btn block lg" style="margin-top:16px">Save new password</button></form>`, 'Choose a new password', 'Use something you have not used before.');
  bindPw($('#nf'));
  $('#nf').onsubmit = async e => {
    e.preventDefault(); const f = e.target; $('#nErr').textContent = '';
    if (!pwOk(f.pw.value)) return $('#nErr').textContent = 'Your password does not meet the requirements.';
    if (f.pw.value !== f.pw2.value) return $('#nErr').textContent = 'Passwords do not match.';
    const { error } = await sb.auth.updateUser({ password: f.pw.value });
    if (error) return $('#nErr').textContent = errMsg(error);
    S.recovery = false; await loadProfile(); await loadNotifs(); toast('Password updated. You are logged in.', 'ok'); location.hash = homeFor();
  };
});

route(/^\/account$/, async () => {
  const p = S.profile;
  app.innerHTML = `<div class="wrap" style="max-width:720px"><div class="page-head"><h1 style="font-size:2rem">My profile</h1><p>Role: ${chip(roleName(p.role), 'brand')}${ADMINS.includes(p.role) ? ' ' + chip('Scope: ' + (p.role === 'super_admin' ? 'all districts' : (p.admin_districts || []).join(', ') || 'none'), 'gray') : ''} ${p.landlord_verified ? chip('Verified landlord', 'ok') : ''}</p></div>
    <form class="card" id="pf" style="margin:20px 0 60px"><div class="fgrid">
      <div class="full"><label>Full name</label><input name="full_name" value="${esc(p.full_name)}" required></div>
      <div><label>Email</label><input value="${esc(p.email)}" disabled></div>
      <div><label>Phone</label><input name="phone" value="${esc(p.phone || '')}"></div>
      <div><label>Nationality</label><input name="nationality" value="${esc(p.nationality || '')}"></div>
      <div><label>${p.role === 'student' ? 'Department / program' : 'Company (optional)'}</label><input name="university_dept" value="${esc(p.university_dept || '')}"></div>
      <div class="full"><label>About me</label><textarea name="bio">${esc(p.bio || '')}</textarea></div>
      <div class="full">${pwField('pw', 'New password <span class="muted">(leave empty to keep)</span>', 'new-password', 'data-opt')}${pwRulesBox()}</div>
    </div><div class="row" style="margin-top:16px"><button class="btn">Save changes</button></div></form>${appCard(p)}</div>`;
  $('#pf').pw.required = false; bindPw($('#pf'));
  const af = $('#af'); if (af) af.onsubmit = async e => { e.preventDefault(); const { error } = await sb.rpc('apply_for_admin', { p_reason: e.target.reason.value.trim() }); if (error) return toast(errMsg(error), 'bad'); await loadProfile(); toast('Application sent. A Super Admin will review it.', 'ok'); render(); };
  $('#pf').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    const { error } = await sb.from('profiles').update({ full_name: f.full_name.value.trim(), phone: f.phone.value.trim() || null, nationality: f.nationality.value.trim() || null, university_dept: f.university_dept.value.trim() || null, bio: f.bio.value.trim() || null }).eq('id', p.id);
    if (error) return toast(errMsg(error), 'bad');
    if (f.pw.value) { if (!pwOk(f.pw.value)) return toast('The new password does not meet the requirements', 'bad'); const r = await sb.auth.updateUser({ password: f.pw.value }); if (r.error) return toast(errMsg(r.error), 'bad'); }
    await loadProfile(); renderChrome(); toast('Profile saved', 'ok');
  };
}, ['student', 'landlord', 'applicant', ...ADMINS]);

function appCard(p) {
  if (p.role === 'super_admin' || p.role === 'admin') return '';
  const st = p.admin_status;
  if (st === 'pending') return `<div class="card appcard pending"><h3>🛡️ Administrator application · ${statusChip('pending', LSTATUS)}</h3><p class="small">Sent ${fmtDate(p.admin_applied_at)}. A Super Admin must approve it. <b>Until then you cannot open the back office</b>: try <a href="#/admin">#/admin</a> and you will see "Access restricted".</p><p class="small muted">Your reason: ${esc(p.admin_reason || '')}</p></div>`;
  const rej = st === 'rejected' ? '<div class="note bad" style="margin-bottom:10px">Your previous application was rejected. You can apply again.</div>' : '';
  return `<form class="card appcard" id="af"><h3>🛡️ Apply for Administrator access</h3>${rej}<p class="small muted">For housing office staff only. Administrators moderate listings and viewings in the districts the Super Admin assigns them.</p><label>Why do you need access? *</label><textarea name="reason" rows="2" required minlength="10"></textarea><button class="btn ghost" style="margin-top:10px">Send application</button></form>`;
}

/* ---------- Student ---------- */
function timeline(st) {
  const steps = [['Requested', true], [st === 'declined' ? 'Declined' : st === 'cancelled' ? 'Cancelled' : 'Accepted', ['accepted', 'completed', 'declined', 'cancelled'].includes(st)], ['Visited', st === 'completed']];
  const bad = ['declined', 'cancelled'].includes(st);
  return `<div class="timeline">${steps.map(([t, d], i) => `${i ? `<div class="ln ${d && !(bad && i === 2) ? 'done' : ''}"></div>` : ''}<div class="st ${d ? (bad && i === 1 ? 'bad' : 'done') : ''}"><i>${d ? (bad && i === 1 ? '✕' : '✓') : i + 1}</i>${t}</div>`).join('')}</div>`;
}
function studentSide(active) {
  return `<aside class="side"><div class="who"><div class="row"><div class="avatar sm">${esc(initials(S.profile.full_name))}</div><div><b class="small">${esc(S.profile.full_name)}</b><div class="tiny muted">Student</div></div></div></div>
  <a href="#/student/requests" class="${active === 'req' ? 'on' : ''}">📅 My viewings</a><a href="#/student/saved" class="${active === 'saved' ? 'on' : ''}">♥ Saved homes</a><a href="#/search">🔍 Find a home</a><a href="#/account">👤 Profile</a></aside>`;
}
route(/^\/student\/requests$/, async () => {
  const { data: vs, error } = await sb.from('viewings').select('*, listing:listings(id,title,photos,price,district,address,distance_m,landlord_name)').eq('student_id', S.profile.id).order('created_at', { ascending: false });
  if (error) throw error;
  const llIds = [...new Set(vs.filter(v => ['accepted', 'completed'].includes(v.status)).map(v => v.landlord_id))];
  const contacts = {};
  if (llIds.length) { const { data } = await sb.from('profiles').select('id,full_name,phone,email').in('id', llIds); (data || []).forEach(p => contacts[p.id] = p); }
  app.innerHTML = `<div class="wrap"><div class="dash">${studentSide('req')}<section>
    <div class="row between"><div><h1 style="font-size:1.8rem">My viewing requests</h1><p class="muted">Follow the status of every visit you have requested.</p></div><a class="btn" href="#/search">+ Find more homes</a></div>
    <div class="stack" style="margin-top:16px">${vs.map(v => { const c = contacts[v.landlord_id]; return `<div class="card req">
      <a class="rimg" href="#/listing/${v.listing?.id}">${v.listing ? photo(v.listing) : ''}</a>
      <div><div class="row">${statusChip(v.status, VSTATUS)}<span class="tiny muted">Requested ${ago(v.created_at)}</span></div>
        <h3 style="margin:8px 0 2px"><a href="#/listing/${v.listing?.id}" style="color:var(--ink)">${esc(v.listing?.title || 'Listing removed')}</a></h3>
        <div class="small muted">${v.listing ? `${ntd(v.listing.price)}/mo · ${esc(v.listing.district)} · Landlord: ${esc(v.listing.landlord_name)}` : ''}</div>
        ${timeline(v.status)}
        <div class="small"><b>${v.status === 'accepted' || v.status === 'completed' ? 'Confirmed visit' : 'Preferred date'}:</b> ${fmtDT(v.confirmed_at || v.preferred_at)}${v.alt_at && v.status === 'pending' ? ` · alt. ${fmtDT(v.alt_at)}` : ''}</div>
        ${v.landlord_reply ? `<div class="note ${v.status === 'declined' ? 'bad' : 'brand'}" style="margin-top:10px"><b>Landlord:</b> ${esc(v.landlord_reply)}</div>` : ''}
        ${c ? `<div class="note" style="margin-top:10px">📞 <b>Contact:</b> ${esc(c.full_name)} · ${esc(c.phone || '—')} · ${esc(c.email)}<br><span class="small muted">Address: ${esc(v.listing?.address || '')}</span></div>` : ''}
      </div>
      <div>${['pending', 'accepted'].includes(v.status) ? `<button class="btn danger sm" data-cancel="${v.id}">Cancel</button>` : ''}</div></div>`; }).join('') || `<div class="card empty"><div class="e">📅</div><h3>No viewing requests yet</h3><p>Find a home you like and request a visit.</p><a class="btn" href="#/search">Browse homes</a></div>`}</div>
  </section></div></div>`;
  $$('[data-cancel]').forEach(b => b.onclick = async () => {
    if (!(await confirmBox('Cancel this viewing?', 'The landlord will be notified.', 'Yes, cancel', true))) return;
    const { error } = await sb.from('viewings').update({ status: 'cancelled' }).eq('id', b.dataset.cancel);
    if (error) return toast(errMsg(error), 'bad'); toast('Viewing cancelled'); render();
  });
}, ['student']);

route(/^\/student\/saved$/, async () => {
  const { data, error } = await sb.from('favorites').select('listing:listings(*)').eq('student_id', S.profile.id).order('created_at', { ascending: false });
  if (error) throw error;
  const ls = data.map(d => d.listing).filter(l => l && l.status === 'approved');
  app.innerHTML = `<div class="wrap"><div class="dash">${studentSide('saved')}<section>
    <h1 style="font-size:1.8rem">Saved homes</h1><p class="muted">Tap the heart on any listing to save it here.</p>${ls.length ? fxBar() : ''}
    <div class="lgrid">${ls.map(lcard).join('') || `<div class="card empty" style="grid-column:1/-1"><div class="e">♡</div><h3>Nothing saved yet</h3><a class="btn" href="#/search">Browse homes</a></div>`}</div></section></div></div>`;
  bindFavs();
}, ['student']);

/* ---------- Landlord ---------- */
async function landlordSide(active) {
  const { count } = await sb.from('viewings').select('id', { count: 'exact', head: true }).eq('landlord_id', S.profile.id).eq('status', 'pending');
  return `<aside class="side"><div class="who"><div class="row"><div class="avatar sm">${esc(initials(S.profile.full_name))}</div><div><b class="small">${esc(S.profile.full_name)}</b><div class="tiny ${S.profile.landlord_verified ? '' : 'muted'}" style="${S.profile.landlord_verified ? 'color:var(--ok)' : ''}">${S.profile.landlord_verified ? '✔ Verified landlord' : 'Landlord'}</div></div></div></div>
  <a href="#/landlord" class="${active === 'ov' ? 'on' : ''}">📊 Overview</a><a href="#/landlord/listings" class="${active === 'ls' ? 'on' : ''}">🏠 My listings</a><a href="#/landlord/requests" class="${active === 'rq' ? 'on' : ''}">📅 Viewing requests ${count ? `<span class="cnt">${count}</span>` : ''}</a><a href="#/landlord/new" class="${active === 'new' ? 'on' : ''}">➕ New listing</a><a href="#/account">👤 Profile</a></aside>`;
}
function listingRow(l, actions) {
  return `<tr><td><div class="row" style="flex-wrap:nowrap"><div class="thumb">${l.photos?.[0] ? `<img class="thumb" src="${esc(l.photos[0])}" alt="">` : ''}</div><div><a href="#/listing/${l.id}" style="color:var(--ink);font-weight:650">${esc(l.title)}</a><div class="tiny muted">${esc(TYPES[l.type])} · ${esc(l.district)} · #${l.id}</div></div></div></td>
    <td data-v="${l.price}">${ntd(l.price)}</td><td>${esc(l.district)}</td><td>${statusChip(l.status, LSTATUS)}${l.status === 'rejected' && l.admin_note ? `<div class="tiny" style="color:var(--bad);max-width:220px">${esc(l.admin_note)}</div>` : ''}</td><td>${l.views}</td><td class="tiny muted" data-v="${esc(l.updated_at)}">${fmtDate(l.updated_at)}</td><td><div class="row" style="flex-wrap:nowrap">${actions(l)}</div></td></tr>`;
}
route(/^\/landlord$/, async () => {
  const [{ data: ls }, { data: vs }] = await Promise.all([
    sb.from('listings').select('*').eq('landlord_id', S.profile.id).order('created_at', { ascending: false }),
    sb.from('viewings').select('*, listing:listings(title)').eq('landlord_id', S.profile.id).order('created_at', { ascending: false })]);
  const side = await landlordSide('ov');
  const c = s => ls.filter(l => l.status === s).length;
  const pend = vs.filter(v => v.status === 'pending');
  app.innerHTML = `<div class="wrap"><div class="dash">${side}<section>
    <div class="row between"><div><h1 style="font-size:1.8rem">Hello, ${esc(S.profile.full_name.split(' ')[0])} 👋</h1><p class="muted">Here is what's happening with your properties.</p></div><a class="btn" href="#/landlord/new">+ New listing</a></div>
    <div class="grid g4" style="margin:18px 0">
      <div class="kpi hl"><span>Live listings</span><b>${c('approved')}</b><small>visible to students</small></div>
      <div class="kpi"><span>Waiting for review</span><b>${c('pending')}</b><small>by the housing office</small></div>
      <div class="kpi"><span>New requests</span><b>${pend.length}</b><small>need your answer</small></div>
      <div class="kpi"><span>Total views</span><b>${ls.reduce((a, b) => a + b.views, 0)}</b><small>across all listings</small></div>
    </div>
    ${!S.profile.landlord_verified ? `<div class="note warn" style="margin-bottom:18px">Your account is not verified yet. The housing office verifies landlords after checking their first listing; verified landlords get a ✔ badge.</div>` : ''}
    <div class="grid g2">
      <div class="card"><div class="row between"><h3>Requests to answer</h3><a class="small" href="#/landlord/requests">See all →</a></div>
        ${pend.slice(0, 4).map(v => `<div class="row" style="padding:10px 0;border-top:1px solid var(--line-2)"><div class="grow"><b class="small">${esc(v.listing?.title)}</b><div class="tiny muted">${fmtDT(v.preferred_at)} · ${ago(v.created_at)}</div></div><a class="btn soft sm" href="#/landlord/requests">Answer</a></div>`).join('') || '<p class="muted small">You are all caught up ✨</p>'}</div>
      <div class="card"><div class="row between"><h3>My listings</h3><a class="small" href="#/landlord/listings">Manage →</a></div>
        ${ls.slice(0, 4).map(l => `<div class="row" style="padding:10px 0;border-top:1px solid var(--line-2);flex-wrap:nowrap"><div class="grow"><b class="small">${esc(l.title)}</b><div class="tiny muted">${ntd(l.price)} · 👁 ${l.views}</div></div>${statusChip(l.status, LSTATUS)}</div>`).join('') || '<p class="muted small">No listings yet. <a href="#/landlord/new">Create your first one</a>.</p>'}</div>
    </div></section></div></div>`;
}, ['landlord']);

route(/^\/landlord\/listings$/, async () => {
  const { data: ls, error } = await sb.from('listings').select('*').eq('landlord_id', S.profile.id).order('created_at', { ascending: false });
  if (error) throw error;
  const side = await landlordSide('ls');
  app.innerHTML = `<div class="wrap"><div class="dash">${side}<section>
    <div class="row between"><div><h1 style="font-size:1.8rem">My listings</h1><p class="muted">New listings and edits are reviewed by the housing office before they go live.</p></div><a class="btn" href="#/landlord/new">+ New listing</a></div>
    <div class="tbwrap" style="margin-top:16px"><table class="tb"><thead><tr><th>Listing</th><th>Rent</th><th>District</th><th>Status</th><th>Views</th><th>Updated</th><th></th></tr></thead><tbody>
    ${ls.map(l => listingRow(l, l => `<a class="btn ghost sm" href="#/landlord/edit/${l.id}">Edit</a>${l.status === 'archived' ? `<button class="btn soft sm" data-unarch="${l.id}">Re-publish</button>` : `<button class="btn ghost sm" data-arch="${l.id}">Archive</button>`}<button class="btn danger sm" data-del="${l.id}">Delete</button>`)).join('') || `<tr><td colspan="6"><div class="empty"><div class="e">🏠</div>No listings yet. <a href="#/landlord/new">Create one</a></div></td></tr>`}
    </tbody></table></div></section></div></div>`;
  $$('[data-arch]').forEach(b => b.onclick = async () => { const { error } = await sb.from('listings').update({ status: 'archived' }).eq('id', b.dataset.arch); if (error) return toast(errMsg(error), 'bad'); toast('Listing archived (hidden from students)'); render(); });
  $$('[data-unarch]').forEach(b => b.onclick = async () => { const { error } = await sb.from('listings').update({ status: 'pending' }).eq('id', b.dataset.unarch); if (error) return toast(errMsg(error), 'bad'); toast('Sent to the housing office for review', 'ok'); render(); });
  $$('[data-del]').forEach(b => b.onclick = async () => { if (!(await confirmBox('Delete this listing?', 'This removes the listing and its viewing requests permanently.', 'Delete', true))) return; const { error } = await sb.from('listings').delete().eq('id', b.dataset.del); if (error) return toast(errMsg(error), 'bad'); toast('Listing deleted'); render(); });
}, ['landlord']);

async function listingForm(id) {
  let l = { title: '', description: '', type: 'room', price: '', deposit: '', utilities_included: false, district: 'Xinzhuang', address: '', distance_m: '', lat: null, lng: null, bedrooms: 1, bathrooms: 1, size_ping: '', furnished: true, english_friendly: true, gender_pref: 'any', amenities: [], available_from: new Date().toISOString().slice(0, 10), min_lease_months: 6, photos: [] };
  if (id) { const { data, error } = await sb.from('listings').select('*').eq('id', id).maybeSingle(); if (error) throw error; if (!data) { app.innerHTML = '<div class="wrap"><div class="empty">Listing not found</div></div>'; return; } l = data; }
  const isAdm = isStaff();
  const side = isAdm ? '' : await landlordSide(id ? 'ls' : 'new');
  let photos = [...(l.photos || [])];
  app.innerHTML = `<div class="wrap"><div class="${isAdm ? '' : 'dash'}" style="${isAdm ? 'padding:28px 0 60px' : ''}">${side}<section>
    <h1 style="font-size:1.8rem">${id ? 'Edit listing' : 'Publish a new listing'}</h1>
    <p class="muted">${isAdm ? 'Editing as administrator.' : 'After you submit, the housing office reviews the listing (usually within 24 h). You will get a notification when it is live.'}</p>
    ${l.status === 'rejected' ? `<div class="note bad">Admin note: ${esc(l.admin_note || '')}</div>` : ''}
    <form id="lf2" class="stack" novalidate>
      <div class="card"><h3>1. Basics</h3><div class="fgrid">
        <div class="full"><label>Title *</label><input name="title" value="${esc(l.title)}" maxlength="120" placeholder="e.g. Sunny private room, 5 min walk to Fu Jen"></div>
        <div><label>Type *</label><select name="type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${l.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div><label>Housemates</label><select name="gender_pref"><option value="any">Anyone</option><option value="female" ${l.gender_pref === 'female' ? 'selected' : ''}>Female only</option><option value="male" ${l.gender_pref === 'male' ? 'selected' : ''}>Male only</option></select></div>
        <div class="full"><label>Description *</label><textarea name="description" rows="5" placeholder="Describe the home, the building, transport, house rules…">${esc(l.description)}</textarea></div>
        <div class="full zhbox"><div class="small"><b>中文版本 · Chinese version</b> <span class="muted">(optional, shown when visitors switch to 中文)</span></div>
          <label>標題 Title (中文)</label><input name="title_zh" value="${esc(l.title_zh || '')}" maxlength="120" placeholder="例如：輔大旁明亮雅房，步行5分鐘">
          <label>描述 Description (中文)</label><textarea name="description_zh" rows="3" placeholder="介紹房屋、交通、房規…">${esc(l.description_zh || '')}</textarea></div>
      </div></div>
      <div class="card"><h3>2. Price &amp; contract</h3><div class="fgrid">
        <div><label>Monthly rent (NT$) *</label><input name="price" type="number" min="1000" max="200000" step="100" value="${esc(l.price)}"></div>
        <div><label>Deposit (NT$)</label><input name="deposit" type="number" min="0" step="100" value="${esc(l.deposit)}"><div class="hint">Usually 2 months of rent</div></div>
        <div><label>Available from *</label><input name="available_from" type="date" value="${esc(l.available_from)}"></div>
        <div><label>Minimum lease (months) *</label><input name="min_lease_months" type="number" min="1" max="24" value="${esc(l.min_lease_months)}"></div>
        <div class="full"><label class="check"><input type="checkbox" name="utilities_included" ${l.utilities_included ? 'checked' : ''}> Utilities (water, electricity, internet) included in rent</label></div>
      </div></div>
      <div class="card"><h3>3. Home details</h3><div class="fgrid">
        <div><label>Bedrooms</label><input name="bedrooms" type="number" min="0" max="10" value="${esc(l.bedrooms)}"></div>
        <div><label>Bathrooms</label><input name="bathrooms" type="number" min="0" max="10" value="${esc(l.bathrooms)}"></div>
        <div><label>Size (ping, 坪)</label><input name="size_ping" type="number" min="1" max="200" step="0.5" value="${esc(l.size_ping ?? '')}"><div class="hint">1 ping ≈ 3.3 m²</div></div>
        <div><label>&nbsp;</label><label class="check"><input type="checkbox" name="furnished" ${l.furnished ? 'checked' : ''}> Furnished</label><label class="check"><input type="checkbox" name="english_friendly" ${l.english_friendly ? 'checked' : ''}> I can communicate in English</label></div>
        <div class="full"><label>Amenities</label><div class="seg" id="amen">${AMENITIES.map(a => `<button type="button" class="${(l.amenities || []).includes(a) ? 'on' : ''}" data-a="${esc(a)}">${esc(a)}</button>`).join('')}</div></div>
      </div></div>
      <div class="card"><h3>4. Location</h3><div class="fgrid">
        <div><label>District *</label><select name="district">${DISTRICTS.map(d => `<option ${l.district === d ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
        <div><label>Distance to Fu Jen (m) *</label><input name="distance_m" type="number" min="0" max="20000" value="${esc(l.distance_m)}"><div class="hint">Filled automatically when you click the map</div></div>
        <div class="full"><label>Address *</label><input name="address" value="${esc(l.address)}" placeholder="Street, lane, number"></div>
        <div class="full"><label>Pin the location on the map</label><div class="map sm" id="pickmap"></div><div class="hint" id="pinfo">${l.lat ? `Pinned at ${(+l.lat).toFixed(4)}, ${(+l.lng).toFixed(4)}` : 'Click the map to place a pin.'}</div></div>
      </div></div>
      <div class="card"><h3>5. Photos</h3><p class="small muted">Upload JPG/PNG (max 5 MB each) or paste an image URL. The first photo is the cover.</p>
        <div class="row"><label class="btn ghost" style="margin:0">📷 Upload photos<input type="file" id="ph" accept="image/*" multiple hidden></label><input id="phUrl" placeholder="https://… image URL" style="max-width:320px"><button type="button" class="btn ghost" id="phAdd">Add URL</button></div>
        <div class="photos-edit" id="phs"></div></div>
      <div class="err" id="lfErr"></div>
      <div class="row"><button class="btn lg" id="lfSave">${id ? (isAdm ? 'Save changes' : 'Save & send for review') : 'Submit for review'}</button><a class="btn ghost lg" href="${isAdm ? '#/admin/listings' : '#/landlord/listings'}">Cancel</a></div>
    </form></section></div></div>`;
  const f = $('#lf2');
  let pin = l.lat ? [l.lat, l.lng] : null;
  const drawPhotos = () => { $('#phs').innerHTML = photos.map((p, i) => `<div class="p"><img src="${esc(p)}" alt="">${i === 0 ? '<span class="cover">Cover</span>' : ''}<button type="button" data-rm="${i}">✕</button></div>`).join('') || '<span class="small muted">No photos yet. Listings with photos get 5× more requests.</span>'; $$('[data-rm]').forEach(b => b.onclick = () => { photos.splice(+b.dataset.rm, 1); drawPhotos(); }); };
  drawPhotos();
  $$('#amen button').forEach(b => b.onclick = () => b.classList.toggle('on'));
  if (window.L) {
    const map = L.map('pickmap').setView(pin || [CAMPUS.lat, CAMPUS.lng], 15);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    L.marker([CAMPUS.lat, CAMPUS.lng], { icon: L.divIcon({ className: '', html: '<div class="campuspin">🎓 Fu Jen</div>', iconSize: [80, 24], iconAnchor: [40, 12] }) }).addTo(map);
    let mk = pin ? L.marker(pin).addTo(map) : null;
    map.on('click', e => { pin = [+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)]; if (mk) mk.setLatLng(pin); else mk = L.marker(pin).addTo(map); const dm = haversine(CAMPUS.lat, CAMPUS.lng, pin[0], pin[1]); f.distance_m.value = dm; $('#pinfo').textContent = `Pinned at ${pin[0].toFixed(4)}, ${pin[1].toFixed(4)} · ${dist(dm)} from campus (${walk(dm)} min walk)`; });
    S.maps.push(map); setTimeout(() => map.invalidateSize(), 200);
  }
  $('#ph').onchange = async e => {
    const files = [...e.target.files]; e.target.value = '';
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) { toast(`${file.name} is larger than 5 MB`, 'bad'); continue; }
      const path = `${S.profile.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${(file.name.split('.').pop() || 'jpg').toLowerCase()}`;
      toast('Uploading ' + file.name + '…');
      const { error } = await sb.storage.from('listing-photos').upload(path, file, { contentType: file.type, upsert: false });
      if (error) { toast(errMsg(error), 'bad'); continue; }
      photos.push(sb.storage.from('listing-photos').getPublicUrl(path).data.publicUrl); drawPhotos();
    }
  };
  $('#phAdd').onclick = () => { const u = $('#phUrl').value.trim(); if (!/^https:\/\/\S+$/.test(u)) return toast('Please paste a valid https:// image URL', 'bad'); photos.push(u); $('#phUrl').value = ''; drawPhotos(); };
  f.onsubmit = async e => {
    e.preventDefault(); const err = $('#lfErr'); err.textContent = '';
    const v = {
      title: f.title.value.trim(), description: f.description.value.trim(), title_zh: f.title_zh.value.trim() || null, description_zh: f.description_zh.value.trim() || null, type: f.type.value, gender_pref: f.gender_pref.value,
      price: +f.price.value, deposit: +(f.deposit.value || 0), available_from: f.available_from.value, min_lease_months: +f.min_lease_months.value,
      utilities_included: f.utilities_included.checked, bedrooms: +f.bedrooms.value, bathrooms: +f.bathrooms.value, size_ping: f.size_ping.value ? +f.size_ping.value : null,
      furnished: f.furnished.checked, english_friendly: f.english_friendly.checked, amenities: $$('#amen button.on').map(b => b.dataset.a),
      district: f.district.value, distance_m: +f.distance_m.value, address: f.address.value.trim(), lat: pin ? pin[0] : null, lng: pin ? pin[1] : null, photos };
    const problems = [];
    if (v.title.length < 5) problems.push('Title must have at least 5 characters.');
    if (v.description.length < 20) problems.push('Description must have at least 20 characters.');
    if (!(v.price >= 1000 && v.price <= 200000)) problems.push('Rent must be between NT$ 1,000 and NT$ 200,000.');
    if (v.deposit < 0) problems.push('Deposit cannot be negative.');
    if (!v.available_from) problems.push('Choose an availability date.');
    if (!(v.min_lease_months >= 1 && v.min_lease_months <= 24)) problems.push('Minimum lease must be 1–24 months.');
    if (!v.address) problems.push('Address is required.');
    if (!(f.distance_m.value !== '' && v.distance_m >= 0 && v.distance_m <= 20000)) problems.push('Distance to campus is required (click the map).');
    if (problems.length) { err.innerHTML = problems.map(esc).join('<br>'); return; }
    const btn = $('#lfSave'); btn.disabled = true;
    const res = id ? await sb.from('listings').update(v).eq('id', id).select().single() : await sb.from('listings').insert({ ...v, landlord_id: S.profile.id }).select().single();
    btn.disabled = false;
    if (res.error) { err.textContent = errMsg(res.error); return; }
    toast(isAdm ? 'Listing saved' : res.data.status === 'pending' ? 'Submitted! The housing office will review it soon.' : 'Listing saved', 'ok');
    location.hash = isAdm ? '#/admin/listings' : '#/landlord/listings';
  };
}
route(/^\/landlord\/new$/, () => listingForm(null), ['landlord']);
route(/^\/landlord\/edit\/(\d+)$/, m => listingForm(+m[1]), ['landlord', ...ADMINS]);

route(/^\/landlord\/requests$/, async (m, q) => {
  const tab = q.get('tab') || 'pending';
  const { data: vs, error } = await sb.from('viewings').select('*, listing:listings(id,title,photos,price), student:profiles!viewings_student_id_fkey(full_name,email,phone,nationality,university_dept)').eq('landlord_id', S.profile.id).order('preferred_at', { ascending: true });
  if (error) throw error;
  const side = await landlordSide('rq');
  const tabs = [['pending', 'To answer'], ['accepted', 'Upcoming'], ['all', 'All']];
  const list = tab === 'all' ? vs : vs.filter(v => v.status === tab);
  app.innerHTML = `<div class="wrap"><div class="dash">${side}<section>
    <h1 style="font-size:1.8rem">Viewing requests</h1><p class="muted">Accept or decline visits. Students see your answer instantly.</p>
    <div class="seg" style="margin:14px 0 18px">${tabs.map(([k, t]) => `<button class="${tab === k ? 'on' : ''}" onclick="location.hash='#/landlord/requests?tab=${k}'">${t} (${k === 'all' ? vs.length : vs.filter(v => v.status === k).length})</button>`).join('')}</div>
    <div class="stack">${list.map(v => `<div class="card req">
      <a class="rimg" href="#/listing/${v.listing?.id}">${v.listing ? photo(v.listing) : ''}</a>
      <div><div class="row">${statusChip(v.status, VSTATUS)}<span class="tiny muted">Received ${ago(v.created_at)}</span></div>
        <h3 style="margin:8px 0 4px">${esc(v.listing?.title)}</h3>
        <div class="row small" style="gap:8px"><div class="avatar sm">${esc(initials(v.student?.full_name))}</div><b>${esc(v.student?.full_name)}</b><span class="muted">${esc(v.student?.nationality || '')}${v.student?.university_dept ? ' · ' + esc(v.student.university_dept) : ''}</span></div>
        <div class="small" style="margin-top:8px"><b>Preferred:</b> ${fmtDT(v.preferred_at)}${v.alt_at ? ` · <b>Alt:</b> ${fmtDT(v.alt_at)}` : ''}${v.move_in ? ` · <b>Move-in:</b> ${fmtDate(v.move_in)}` : ''}</div>
        <div class="note" style="margin-top:10px">“${esc(v.message)}”</div>
        ${v.landlord_reply ? `<div class="small muted" style="margin-top:8px"><b>Your reply:</b> ${esc(v.landlord_reply)}</div>` : ''}
        ${['accepted', 'completed'].includes(v.status) ? `<div class="small" style="margin-top:8px">📞 ${esc(v.student?.email || '')} ${v.student?.phone ? '· ' + esc(v.student.phone) : ''}</div>` : ''}
      </div>
      <div class="stack" style="min-width:130px">${v.status === 'pending' ? `<button class="btn ok sm block" data-acc="${v.id}">Accept</button><button class="btn danger sm block" data-dec="${v.id}">Decline</button>` : v.status === 'accepted' ? `<button class="btn soft sm block" data-done="${v.id}">Mark visited</button>` : ''}</div>
    </div>`).join('') || `<div class="card empty"><div class="e">📭</div><h3>Nothing here</h3><p>New viewing requests will appear in this list.</p></div>`}</div>
  </section></div></div>`;
  const byId = Object.fromEntries(vs.map(v => [v.id, v]));
  $$('[data-acc]').forEach(b => b.onclick = () => {
    const v = byId[b.dataset.acc];
    modal(`<div class="dh"><h3>Accept viewing</h3><p class="muted small">${esc(v.student?.full_name)} · ${esc(v.listing?.title)}</p></div><div class="db">
      <label>Confirmed date &amp; time</label><select id="aWhen"><option value="${esc(v.preferred_at)}">${fmtDT(v.preferred_at)} (preferred)</option>${v.alt_at ? `<option value="${esc(v.alt_at)}">${fmtDT(v.alt_at)} (alternative)</option>` : ''}</select>
      <label>Message to the student</label><textarea id="aMsg" placeholder="e.g. See you there! Ring the bell at 4F.">See you there!</textarea></div>
      <div class="df"><button class="btn ghost" data-close>Cancel</button><button class="btn ok" id="aOk">Accept viewing</button></div>`, d => {
      $('#aOk', d).onclick = async () => { const { error } = await sb.from('viewings').update({ status: 'accepted', confirmed_at: $('#aWhen', d).value, landlord_reply: $('#aMsg', d).value.trim() || null }).eq('id', v.id); if (error) return toast(errMsg(error), 'bad'); d.close(); toast('Viewing accepted. The student was notified.', 'ok'); render(); };
    });
  });
  $$('[data-dec]').forEach(b => b.onclick = async () => { const r = await confirmBox('Decline this viewing?', 'Let the student know why (optional).', 'Decline', true, { label: 'Reason', ph: 'e.g. The room has just been rented.' }); if (r === null) return; const { error } = await sb.from('viewings').update({ status: 'declined', landlord_reply: r || null }).eq('id', b.dataset.dec); if (error) return toast(errMsg(error), 'bad'); toast('Viewing declined'); render(); });
  $$('[data-done]').forEach(b => b.onclick = async () => { const { error } = await sb.from('viewings').update({ status: 'completed' }).eq('id', b.dataset.done); if (error) return toast(errMsg(error), 'bad'); toast('Marked as visited', 'ok'); render(); });
}, ['landlord']);

/* ---------- Admin back office ---------- */
async function adminSide(active) {
  const sup = isSuper();
  const [{ count: pl }, { count: pu }, apps] = await Promise.all([
    sb.from('listings').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    sb.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'landlord').eq('landlord_verified', false),
    sup ? sb.from('profiles').select('id', { count: 'exact', head: true }).eq('admin_status', 'pending') : Promise.resolve({ count: 0 })]);
  const a = (k, href, t, cnt) => `<a href="${href}" class="${active === k ? 'on' : ''}">${t}${cnt ? `<span class="cnt">${cnt}</span>` : ''}</a>`;
  const scope = sup ? 'All districts' : (S.profile.admin_districts || []).join(', ') || 'No district assigned';
  return `<aside class="side"><div class="who"><div class="row"><div class="avatar sm">${sup ? '👑' : '🛡️'}</div><div><b class="small">${sup ? 'Super Admin' : 'Administrator'}</b><div class="tiny muted">${esc(S.profile.full_name)}</div></div></div><div class="tiny scope">Scope: <b>${esc(scope)}</b></div></div>
    ${a('dash', '#/admin', '📊 Dashboard')}${a('mod', '#/admin/moderation', '✅ Moderation queue', pl)}${a('ls', '#/admin/listings', '🏠 All listings')}${a('us', '#/admin/users', sup ? '👥 Users & roles' : '👥 Students & landlords', pu)}${a('vw', '#/admin/viewings', '📅 Viewings')}${sup ? a('ap', '#/admin/applications', '🧑‍💼 Admin applications', apps.count) : ''}${a('log', '#/admin/activity', sup ? '🧾 Audit trail' : '🧾 My activity')}</aside>`;
}
function enhanceTable(table, key) {
  if (!table) return;
  const ths = $$('thead th', table), store = lsGet('fjh_tb_' + key) || { hide: [], sort: null };
  const save = () => lsSet('fjh_tb_' + key, store);
  const cellVal = td => { const v = td?.dataset.v ?? td?.textContent.trim() ?? ''; if (/^[\s\d.,NT$%#-]+$/.test(v) && /\d/.test(v)) return +v.replace(/[^\d.-]/g, ''); const d = /\d{4}/.test(v) && Date.parse(v); return d || v.toLowerCase(); };
  const applyHide = () => { $$('tr', table).forEach(tr => [...tr.children].forEach((c, i) => { if (c.colSpan > 1) return; c.style.display = store.hide.includes(i) ? 'none' : ''; })); };
  const applySort = () => {
    ths.forEach((th, i) => th.dataset.dir = store.sort?.i === i ? store.sort.dir : '');
    if (!store.sort) return; const { i, dir } = store.sort, tb = $('tbody', table);
    const rows = $$('tr', tb).filter(r => r.children.length > 1);
    rows.sort((a, b) => { const x = cellVal(a.children[i]), y = cellVal(b.children[i]); return (x > y ? 1 : x < y ? -1 : 0) * (dir === 'asc' ? 1 : -1); }).forEach(r => tb.append(r));
  };
  ths.forEach((th, i) => { if (!th.textContent.trim() || /actions/i.test(th.textContent)) return; th.classList.add('sortable'); th.title = 'Click to sort'; th.onclick = () => { store.sort = { i, dir: store.sort?.i === i && store.sort.dir === 'asc' ? 'desc' : 'asc' }; save(); applySort(); }; });
  const menu = document.createElement('details'); menu.className = 'colpick';
  menu.innerHTML = `<summary class="btn ghost sm">☰ Columns</summary><div class="dd">${ths.map((th, i) => th.textContent.trim() ? `<label class="check"><input type="checkbox" data-ci="${i}" ${store.hide.includes(i) ? '' : 'checked'} ${i === 0 ? 'disabled' : ''}> ${esc(th.textContent.trim())}</label>` : '').join('')}</div>`;
  table.closest('.tbwrap').before(menu);
  $$('[data-ci]', menu).forEach(c => c.onchange = () => { const i = +c.dataset.ci; store.hide = c.checked ? store.hide.filter(x => x !== i) : [...store.hide, i]; save(); applyHide(); });
  applySort(); applyHide();
}
function csv(name, rows) {
  const out = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['﻿' + out], { type: 'text/csv' })), download: name }); a.click();
}

/* ---------- Management dashboard (admin only) ----------
   Read-only: it only runs SELECT queries. Access is enforced twice: the route guard (admin) and
   Row Level Security in Supabase (is_admin() on profiles, viewings, activity_log and non-approved listings). */
const CAT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']; // validated categorical order
const ymd = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const dayStart = s => new Date(s + 'T00:00:00');
const pct = (a, b) => b ? Math.round(a / b * 100) : null;
const nfmt = n => Number(n).toLocaleString('en-US');
function chartTip() { let t = $('#ctip'); if (!t) { t = Object.assign(document.createElement('div'), { id: 'ctip', className: 'ctip', hidden: true }); document.body.append(t); } return t; }
function bindTips(root) {
  const t = chartTip();
  $$('[data-tip]', root).forEach(el => {
    el.addEventListener('mouseenter', () => { t.innerHTML = el.dataset.tip; t.hidden = false; });
    el.addEventListener('mousemove', e => { const w = t.offsetWidth; t.style.left = Math.min(e.clientX + 14, innerWidth - w - 8) + 'px'; t.style.top = (e.clientY + 14) + 'px'; });
    el.addEventListener('mouseleave', () => { t.hidden = true; });
  });
}
const dataTable = (head, rows) => `<details class="dt"><summary>View data</summary><div class="tbwrap"><table class="tb"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}" class="muted">No data</td></tr>`}</tbody></table></div></details>`;
const emptyChart = msg => `<div class="empty small" style="padding:36px 10px">${esc(msg)}</div>`;

/* Bar chart (horizontal, one series): rows = [[label, value, extra?]] */
function barChart(rows, { fmt = nfmt, color = 'var(--brand)', unit = '' } = {}) {
  if (!rows.some(r => r[1] > 0)) return emptyChart('No data in this period.');
  const mx = Math.max(...rows.map(r => r[1]));
  return `<div class="hbars">${rows.map(([k, v, x]) => `<div class="hb" data-tip="<b>${esc(k)}</b><br>${esc(fmt(v))}${unit}${x ? '<br>' + esc(x) : ''}"><span class="lb">${esc(k)}</span><div class="tr"><div class="fl" style="width:${v ? Math.max(2, v / mx * 100) : 0}%;background:${color}"></div></div><b>${esc(fmt(v))}</b></div>`).join('')}</div>`;
}
/* Donut (pie) chart: rows = [[label, value]] */
function pieChart(rows) {
  const tot = rows.reduce((a, r) => a + r[1], 0);
  if (!tot) return emptyChart('No viewing requests in this period.');
  const R = 70, r0 = 44, cx = 90, cy = 90; let a0 = -Math.PI / 2;
  const arcs = rows.map(([k, v], i) => {
    if (!v) return '';
    const a1 = a0 + v / tot * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0, P = (a, r) => `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
    const d = v === tot ? `M${cx},${cy - R}A${R},${R} 0 1 1 ${cx - .01},${cy - R}L${cx - .01},${cy - r0}A${r0},${r0} 0 1 0 ${cx},${cy - r0}Z` : `M${P(a0, R)}A${R},${R} 0 ${big} 1 ${P(a1, R)}L${P(a1, r0)}A${r0},${r0} 0 ${big} 0 ${P(a0, r0)}Z`;
    a0 = a1;
    return `<path d="${d}" fill="${CAT[i]}" stroke="#fff" stroke-width="2" data-tip="<b>${esc(k)}</b><br>${v} request${v > 1 ? 's' : ''} · ${pct(v, tot)}%"></path>`;
  }).join('');
  return `<div class="pie"><svg viewBox="0 0 180 180" width="180" height="180" role="img" aria-label="Viewing requests by status">${arcs}<text x="90" y="88" text-anchor="middle" class="pv">${tot}</text><text x="90" y="106" text-anchor="middle" class="pl">requests</text></svg>
    <ul class="legend">${rows.map(([k, v], i) => `<li><i style="background:${CAT[i]}"></i>${esc(k)}<b>${v}</b><span class="muted">${v ? pct(v, tot) + '%' : '—'}</span></li>`).join('')}</ul></div>`;
}
/* Line chart: buckets = [{label, from}], series = [{name, values[]}] */
function lineChart(buckets, series) {
  const W = 640, H = 230, L0 = 34, R0 = 16, T = 14, B = 30, iw = W - L0 - R0, ih = H - T - B;
  const mx = Math.max(1, ...series.flatMap(s => s.values));
  const step = mx <= 4 ? 1 : Math.ceil(mx / 4), top = step * Math.ceil(mx / step);
  const X = i => L0 + (buckets.length < 2 ? iw / 2 : i * iw / (buckets.length - 1)), Y = v => T + ih - v / top * ih;
  const grid = []; for (let v = 0; v <= top; v += step) grid.push(`<line x1="${L0}" x2="${W - R0}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${L0 - 6}" y="${Y(v) + 4}" text-anchor="end" class="ax">${v}</text>`);
  const every = Math.ceil(buckets.length / 7);
  const xl = buckets.map((b, i) => i % every === 0 || i === buckets.length - 1 ? `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" class="ax">${esc(b.label)}</text>` : '').join('');
  const lines = series.map((s, si) => `<polyline fill="none" stroke="${CAT[si]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${s.values.map((v, i) => X(i) + ',' + Y(v)).join(' ')}"/>${buckets.length <= 31 ? s.values.map((v, i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="3" fill="${CAT[si]}" stroke="#fff" stroke-width="1.5"/>`).join('') : ''}`).join('');
  const hits = buckets.map((b, i) => { const w = iw / Math.max(1, buckets.length - 1); return `<rect x="${X(i) - w / 2}" y="${T}" width="${w}" height="${ih}" fill="transparent" class="hit" data-x="${X(i)}" data-tip="<b>${esc(b.title)}</b>${series.map((s, si) => `<br><i class='sw' style='background:${CAT[si]}'></i>${esc(s.name)}: ${s.values[i]}`).join('')}"/>`; }).join('');
  return `<div class="lc"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Activity over time">${grid.join('')}${xl}<line class="xh" x1="0" x2="0" y1="${T}" y2="${T + ih}" style="display:none"/>${lines}${hits}</svg>
    <div class="legend row">${series.map((s, si) => `<span><i style="background:${CAT[si]}"></i>${esc(s.name)}</span>`).join('')}</div></div>`;
}
function bindCrosshair(root) {
  $$('.lc svg', root).forEach(svg => { const xh = $('.xh', svg); $$('.hit', svg).forEach(h => { h.addEventListener('mouseenter', () => { xh.setAttribute('x1', h.dataset.x); xh.setAttribute('x2', h.dataset.x); xh.style.display = ''; }); h.addEventListener('mouseleave', () => xh.style.display = 'none'); }); });
}

route(/^\/admin$/, async (m, q) => {
  const today = ymd(Date.now());
  const preset = q.get('p') || (q.get('from') || q.get('to') ? '' : '30');
  const [{ data: ls, error: e1 }, { data: us, error: e2 }, { data: vs, error: e3 }, { data: log }] = await Promise.all([
    sb.from('listings').select('id,status,type,district,price,views,created_at,reviewed_at,title'),
    sb.from('profiles').select('id,role,created_at,is_active,landlord_verified'),
    sb.from('viewings').select('id,listing_id,status,created_at,updated_at'),
    sb.from('activity_log').select('*').order('created_at', { ascending: false }).limit(8)]);
  if (e1 || e2 || e3) throw (e1 || e2 || e3);
  const firstDay = ymd(Math.min(Date.now(), ...[...ls, ...us, ...vs].map(x => +new Date(x.created_at))));
  let from, to = today;
  if (preset === 'all') from = firstDay;
  else if (preset === 'month') from = today.slice(0, 8) + '01';
  else if (preset) from = ymd(Date.now() - (+preset - 1) * 864e5);
  else { from = q.get('from') || firstDay; to = q.get('to') || today; }
  const bad = !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to;
  const side = await adminSide('dash');
  const t0 = dayStart(from), t1 = new Date(dayStart(to).getTime() + 864e5);
  const inR = x => { const t = new Date(x.created_at); return t >= t0 && t < t1; };
  const V = bad ? [] : vs.filter(inR), NL = bad ? [] : ls.filter(inR), NU = bad ? [] : us.filter(inR);
  const live = ls.filter(l => l.status === 'approved'), pend = ls.filter(l => l.status === 'pending').length;
  const unver = us.filter(u => u.role === 'landlord' && !u.landlord_verified).length;
  const vc = s => V.filter(v => v.status === s).length;
  const accepted = vc('accepted') + vc('completed'), answered = accepted + vc('declined');
  const accRate = pct(accepted, answered);
  const avg = live.length ? Math.round(live.reduce((a, b) => a + b.price, 0) / live.length) : 0;
  const stale = vs.filter(v => v.status === 'pending' && Date.now() - new Date(v.created_at) > 48 * 3600e3).length;
  // line chart buckets: per day up to 14 days, per week up to 120 days, then per month
  const days = Math.round((t1 - t0) / 864e5), gran = days <= 14 ? 'day' : days <= 120 ? 'week' : 'month', buckets = [];
  const dlab = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  if (!bad) {
    if (gran === 'day') for (let d = new Date(t0); d < t1; d.setDate(d.getDate() + 1)) buckets.push({ a: new Date(d), b: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), label: dlab(d), title: d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) });
    else if (gran === 'week') for (let d = new Date(t0); d < t1; d.setDate(d.getDate() + 7)) { const e = new Date(Math.min(t1, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7))); buckets.push({ a: new Date(d), b: e, label: dlab(d), title: `Week ${dlab(d)} – ${dlab(new Date(e - 864e5))}` }); }
    else for (let d = new Date(t0.getFullYear(), t0.getMonth(), 1); d < t1; d.setMonth(d.getMonth() + 1)) buckets.push({ a: new Date(Math.max(t0, d)), b: new Date(Math.min(t1, new Date(d.getFullYear(), d.getMonth() + 1, 1))), label: d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }), title: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) });
  }
  const inB = (x, bu) => { const t = new Date(x.created_at); return t >= bu.a && t < bu.b; };
  const series = [['Viewing requests', V], ['New listings', NL], ['New users', NU]].map(([name, arr]) => ({ name, values: buckets.map(bu => arr.filter(x => inB(x, bu)).length) }));
  const lid = Object.fromEntries(ls.map(l => [l.id, l]));
  const byDistrict = DISTRICTS.map(d => [d, V.filter(v => lid[v.listing_id]?.district === d).length, `${live.filter(l => l.district === d).length} live listing(s)`]).filter(r => r[1] || !r[2].startsWith('0')).sort((a, b) => b[1] - a[1]);
  const vStat = [['Pending', vc('pending')], ['Accepted', vc('accepted')], ['Completed', vc('completed')], ['Declined', vc('declined')], ['Cancelled', vc('cancelled')]];
  const byType = Object.entries(TYPES).map(([k, t]) => { const x = live.filter(l => l.type === k); return [t, x.length ? Math.round(x.reduce((a, b) => a + b.price, 0) / x.length) : 0, `${x.length} live listing(s)`]; });
  const presets = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['month', 'This month'], ['all', 'All time']];
  const rangeTxt = bad ? '' : `${fmtDate(t0)} – ${fmtDate(dayStart(to))} (${days} day${days > 1 ? 's' : ''})`;
  const alerts = [
    pend && `<a href="#/admin/moderation">🟠 <b>${pend}</b> listing${pend > 1 ? 's' : ''} waiting for review</a>`,
    stale && `<a href="#/admin/viewings">🟠 <b>${stale}</b> viewing request${stale > 1 ? 's' : ''} unanswered for more than 48 h</a>`,
    unver && `<a href="#/admin/users?role=landlord">🔵 <b>${unver}</b> landlord${unver > 1 ? 's' : ''} not verified yet</a>`].filter(Boolean);

  app.innerHTML = `<div class="wrap"><div class="dash">${side}<section>
    <div class="row between"><div><h1 style="font-size:1.8rem">Housing office dashboard</h1><p class="muted" style="margin:0">Read-only · scope: <b>${esc(isSuper() ? 'all districts (Super Admin)' : (S.profile.admin_districts || []).join(', '))}</b> · updated ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · auto-refreshes every 60 s</p></div><button class="btn ghost" id="dRef">↻ Refresh</button></div>
    <form class="dfilter card" id="dF">
      <div class="seg">${presets.map(([k, t]) => `<button type="button" data-p="${k}" class="${preset === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="row"><label class="small">From <input type="date" name="from" value="${esc(from)}" max="${today}"></label><label class="small">To <input type="date" name="to" value="${esc(to)}" max="${today}"></label><button class="btn sm">Apply</button></div>
      <div class="small muted grow" style="text-align:right">${bad ? '' : 'Showing ' + rangeTxt}</div>
    </form>
    ${bad ? '<div class="note bad" style="margin-bottom:16px">⚠ The start date must be on or before the end date. Please fix the range.</div>' : ''}
    ${alerts.length ? `<div class="alerts">${alerts.join('')}</div>` : ''}
    <div class="grid g5" style="margin:16px 0">
      <div class="kpi hl"><span>Viewing requests</span><b>${V.length}</b><small>created in this period</small><em class="fml">= count(requests created From…To)</em></div>
      <div class="kpi"><span>Acceptance rate</span><b>${accRate == null ? '—' : accRate + '%'}</b><small>${answered ? `${accepted} of ${answered} answered` : 'no answered requests'}</small><em class="fml">= (accepted + completed) ÷ (accepted + completed + declined)</em></div>
      <div class="kpi"><span>New listings</span><b>${NL.length}</b><small>${NL.filter(l => l.status === 'approved').length} approved · ${NL.filter(l => l.status === 'pending').length} pending</small><em class="fml">= count(listings created From…To)</em></div>
      <div class="kpi"><span>New users</span><b>${NU.length}</b><small>${NU.filter(u => u.role === 'student').length} students · ${NU.filter(u => u.role === 'landlord').length} landlords</small><em class="fml">= count(accounts registered From…To)</em></div>
      <div class="kpi"><span>Average rent (live)</span><b class="sm">${live.length ? ntd(avg) : '—'}</b><small>${live.length} live listings, right now</small><em class="fml">= Σ rent of approved listings ÷ their count</em></div>
    </div>
    <div class="card"><div class="row between"><h3 style="margin:0">Activity over time</h3><span class="small muted">per ${gran}</span></div>${bad ? emptyChart('Fix the date range to see the chart.') : lineChart(buckets, series)}
      ${dataTable(['Period', ...series.map(s => s.name)], buckets.map((b, i) => [b.title, ...series.map(s => s.values[i])]).filter(r => r.slice(1).some(Boolean)))}</div>
    <div class="grid g2" style="margin-top:20px">
      <div class="card"><h3>Viewing requests by status</h3>${pieChart(vStat)}${dataTable(['Status', 'Requests', 'Share'], vStat.map(([k, v]) => [k, v, V.length ? pct(v, V.length) + '%' : '—']))}</div>
      <div class="card"><h3>Demand by district</h3><p class="small muted" style="margin-top:-6px">Viewing requests in this period, by the listing's district</p>${barChart(byDistrict, { unit: ' requests' })}${dataTable(['District', 'Requests', 'Supply'], byDistrict)}</div>
      <div class="card"><h3>Average rent by type <span class="small muted">(live now)</span></h3>${barChart(byType, { fmt: ntd, color: 'var(--brand-2)' })}${dataTable(['Type', 'Average rent', 'Supply'], byType.map(r => [r[0], ntd(r[1]), r[2]]))}</div>
      <div class="card"><h3>Most viewed listings <span class="small muted">(all time)</span></h3>${barChart([...live].sort((a, b) => b.views - a.views).slice(0, 5).map(l => [l.title, l.views, ntd(l.price) + ' / month']), { color: 'var(--brand-2)', unit: ' views' })}</div>
    </div>
    <details class="card kdef" style="margin-top:20px"><summary><b>KPI definitions</b> <span class="small muted">(how each number is calculated)</span></summary><ul class="small">
      <li><b>Viewing requests</b> = number of viewing requests created between the start and end date. Measures student demand.</li>
      <li><b>Acceptance rate</b> = (accepted + completed) ÷ (accepted + completed + declined) for requests created in the period. Pending and cancelled requests are not counted. Measures landlord responsiveness and listing quality.</li>
      <li><b>New listings</b> = listings submitted in the period (any status). Measures supply growth.</li>
      <li><b>New users</b> = accounts registered in the period, by role.</li>
      <li><b>Average rent (live)</b> = mean monthly rent of approved listings right now (not affected by the date filter). Helps students and the office benchmark prices.</li>
      <li><b>Alerts</b>: listings pending review; viewing requests pending for more than 48 h; landlords not yet verified.</li></ul></details>
    <div class="card" style="margin-top:20px"><div class="row between"><h3>Recent activity</h3><a class="small" href="#/admin/activity">Full log →</a></div>
      ${(log || []).map(a => `<div class="row" style="padding:9px 0;border-top:1px solid var(--line-2);flex-wrap:nowrap"><span class="chip gray">${esc(a.action)}</span><span class="small grow">${esc(a.actor_name || 'System')} · ${esc(a.target || '')} ${a.details ? '· <span class="muted">' + esc(a.details) + '</span>' : ''}</span><span class="tiny muted">${ago(a.created_at)}</span></div>`).join('') || '<p class="muted small">No activity yet.</p>'}</div>
  </section></div></div>`;
  const go = p => { location.hash = '#/admin?' + new URLSearchParams(p); };
  $$('[data-p]').forEach(b => b.onclick = () => go({ p: b.dataset.p }));
  $('#dF').onsubmit = e => { e.preventDefault(); go({ from: e.target.from.value, to: e.target.to.value }); };
  $('#dRef').onclick = () => render();
  bindTips(app); bindCrosshair(app);
  S.timer = setTimeout(() => { if (parseHash().path === '/admin' && !document.hidden) { const y = scrollY; render().then(() => scrollTo(0, y)); } }, 60e3);
}, ADMINS);

route(/^\/admin\/moderation$/, async () => {
  const { data: ls, error } = await sb.from('listings').select('*').eq('status', 'pending').order('updated_at', { ascending: true });
  if (error) throw error;
  const side = await adminSide('mod');
  const checks = l => [['Has photos', (l.photos || []).length > 0], ['Description ≥ 80 chars', (l.description || '').length >= 80], ['Map location', !!l.lat], ['Deposit ≤ 3 months', l.deposit <= l.price * 3], ['Lease ≥ 3 months', l.min_lease_months >= 3]];
  app.innerHTML = `<div class="wrap"><div class="dash">${side}<section>
    <h1 style="font-size:1.8rem">Moderation queue</h1><p class="muted">Listings only become visible to students after approval. Oldest first.</p>
    <div class="stack" style="margin-top:16px">${ls.map(l => { const ck = checks(l); const ok = ck.filter(c => c[1]).length; return `<div class="card">
      <div class="req" style="grid-template-columns:160px 1fr 200px"><a class="rimg" style="width:160px;height:120px" href="#/listing/${l.id}">${photo(l)}</a>
      <div><div class="row">${statusChip(l.status, LSTATUS)}<span class="tiny muted">#${l.id} · submitted ${ago(l.updated_at)} by <b>${esc(l.landlord_name)}</b> ${l.landlord_verified ? '✔' : ''}</span></div>
        <h3 style="margin:8px 0 4px"><a href="#/listing/${l.id}" style="color:var(--ink)">${esc(l.title)}</a></h3>
        <div class="small muted">${esc(TYPES[l.type])} · ${ntd(l.price)}/mo · deposit ${ntd(l.deposit)} · ${esc(l.district)} · ${dist(l.distance_m)} · ${esc(l.address)}</div>
        <p class="small" style="margin:8px 0;color:var(--ink-2)">${esc(l.description.slice(0, 220))}${l.description.length > 220 ? '…' : ''}</p>
        <div class="row">${ck.map(([t, v]) => chip((v ? '✓ ' : '✕ ') + t, v ? 'ok' : 'bad')).join('')}</div></div>
      <div class="stack"><div class="small muted">Quality score <b style="color:var(--ink)">${ok}/${ck.length}</b></div><button class="btn ok block" data-ap="${l.id}">Approve</button><button class="btn danger block" data-rj="${l.id}">Reject…</button><a class="btn ghost block sm" href="#/listing/${l.id}">Preview</a></div></div></div>`; }).join('') || `<div class="card empty"><div class="e">🎉</div><h3>Queue is empty</h3><p>All listings have been reviewed.</p></div>`}</div>
  </section></div></div>`;
  $$('[data-ap]').forEach(b => b.onclick = async () => { b.disabled = true; const { error } = await sb.from('listings').update({ status: 'approved', admin_note: null }).eq('id', b.dataset.ap); if (error) { b.disabled = false; return toast(errMsg(error), 'bad'); } toast('Listing approved and published. The landlord was notified.', 'ok'); render(); });
  $$('[data-rj]').forEach(b => b.onclick = async () => { const r = await confirmBox('Reject listing', 'The landlord will see this note and can edit and resubmit.', 'Reject', true, { label: 'Reason for the landlord *', ph: 'e.g. Please add real photos and a full address.' }); if (r === null) return; if (!r) return toast('Please write a reason', 'bad'); const { error } = await sb.from('listings').update({ status: 'rejected', admin_note: r }).eq('id', b.dataset.rj); if (error) return toast(errMsg(error), 'bad'); toast('Listing rejected. The landlord was notified.'); render(); });
}, ADMINS);

route(/^\/admin\/listings$/, async (m, q) => {
  const st = q.get('status') || '', s = q.get('q') || '';
  const { data: all, error } = await sb.from('listings').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  const side = await adminSide('ls');
  const ls = all.filter(l => (!st || l.status === st) && (!s || (l.title + ' ' + l.landlord_name + ' ' + l.address).toLowerCase().includes(s.toLowerCase())));
  app.innerHTML = `<div class="wrap"><div class="dash">${side}<section>
    <div class="row between"><div><h1 style="font-size:1.8rem">All listings</h1><p class="muted">${all.length} listings in your scope (${esc(isSuper() ? 'all districts' : (S.profile.admin_districts || []).join(', '))}), plus approved listings elsewhere. You can only change listings in your scope.</p></div><button class="btn ghost" id="exp">⬇ Export CSV</button></div>
    <div class="row" style="margin:14px 0"><form id="sf" class="grow" style="max-width:340px"><input name="q" value="${esc(s)}" placeholder="Search title, landlord, address…"></form>
      <div class="seg">${[['', 'All'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['archived', 'Archived']].map(([k, t]) => `<button class="${st === k ? 'on' : ''}" data-st="${k}">${t} (${k ? all.filter(l => l.status === k).length : all.length})</button>`).join('')}</div></div>
    <div class="tbwrap"><table class="tb"><thead><tr><th>Listing</th><th>Rent</th><th>District</th><th>Status</th><th>Views</th><th>Updated</th><th>Actions</th></tr></thead><tbody>
    ${ls.map(l => listingRow(l, l => `${l.status !== 'approved' ? `<button class="btn ok sm" data-set="approved" data-id="${l.id}">Approve</button>` : ''}${l.status === 'approved' ? `<button class="btn ghost sm" data-set="archived" data-id="${l.id}">Unpublish</button>` : ''}<a class="btn ghost sm" href="#/landlord/edit/${l.id}">Edit</a><button class="btn danger sm" data-del="${l.id}">Delete</button>`)).join('') || '<tr><td colspan="7"><div class="empty">No listings match.</div></td></tr>'}
    </tbody></table></div></section></div></div>`;
  const go = p => { const u = new URLSearchParams({ status: st, q: s, ...p }); [...u.keys()].forEach(k => !u.get(k) && u.delete(k)); location.hash = '#/admin/listings' + (u.toString() ? '?' + u : ''); };
  $('#sf').onsubmit = e => { e.preventDefault(); go({ q: e.target.q.value.trim() }); };
  $$('[data-st]').forEach(b => b.onclick = () => go({ status: b.dataset.st }));
  $$('[data-set]').forEach(b => b.onclick = async () => { const { error } = await sb.from('listings').update({ status: b.dataset.set }).eq('id', b.dataset.id); if (error) return toast(errMsg(error), 'bad'); toast('Listing ' + b.dataset.set, 'ok'); render(); });
  $$('[data-del]').forEach(b => b.onclick = async () => { if (!(await confirmBox('Delete listing permanently?', 'This also deletes its viewing requests and favourites.', 'Delete', true))) return; const { error } = await sb.from('listings').delete().eq('id', b.dataset.del); if (error) return toast(errMsg(error), 'bad'); toast('Listing deleted'); render(); });
  enhanceTable($('.tb', app), 'listings');
  $('#exp').onclick = () => csv('fujen-housing-listings.csv', [['id', 'title', 'type', 'status', 'price', 'deposit', 'district', 'address', 'distance_m', 'landlord', 'views', 'created_at'], ...ls.map(l => [l.id, l.title, l.type, l.status, l.price, l.deposit, l.district, l.address, l.distance_m, l.landlord_name, l.views, l.created_at])]);
}, ADMINS);

route(/^\/admin\/users$/, async (m, q) => {
  const rf = q.get('role') || '', s = q.get('q') || '';
  const [{ data: us, error }, { data: ls }] = await Promise.all([sb.from('profiles').select('*').order('created_at', { ascending: false }), sb.from('listings').select('landlord_id,status')]);
  if (error) throw error;
  const side = await adminSide('us');
  const lc = {}; (ls || []).forEach(l => lc[l.landlord_id] = (lc[l.landlord_id] || 0) + 1);
  const rows = us.filter(u => (!rf || u.role === rf) && (!s || (u.full_name + ' ' + u.email).toLowerCase().includes(s.toLowerCase())));
  app.innerHTML = `<div class="wrap"><div class="dash">${side}<section>
    <div class="row between"><div><h1 style="font-size:1.8rem">${isSuper() ? 'Users &amp; roles' : 'Students &amp; landlords'}</h1><p class="muted">${isSuper() ? 'Change roles, assign Administrator districts, verify landlords and suspend accounts.' : 'Verify landlords and suspend student or landlord accounts. Role changes are reserved for the Super Admin.'}</p></div><button class="btn ghost" id="exp">⬇ Export CSV</button></div>
    <div class="row" style="margin:14px 0"><form id="sf" class="grow" style="max-width:340px"><input name="q" value="${esc(s)}" placeholder="Search name or email…"></form>
      <div class="seg">${[['', 'All'], ['student', 'Students'], ['landlord', 'Landlords'], ...(isSuper() ? [['admin', 'Administrators'], ['applicant', 'Applicants']] : [])].map(([k, t]) => `<button class="${rf === k ? 'on' : ''}" data-rf="${k}">${t} (${k ? us.filter(u => u.role === k).length : us.length})</button>`).join('')}</div></div>
    <div class="tbwrap"><table class="tb"><thead><tr><th>User</th><th>Role</th><th>Status</th><th>Landlord</th><th>Joined</th><th>Actions</th></tr></thead><tbody>
    ${rows.map(u => { const me = u.id === S.profile.id; return `<tr><td><div class="row" style="flex-wrap:nowrap"><div class="avatar sm">${esc(initials(u.full_name))}</div><div><b>${esc(u.full_name)}</b>${me ? ' <span class="tiny muted">(you)</span>' : ''}<div class="tiny muted">${esc(u.email)}${u.nationality ? ' · ' + esc(u.nationality) : ''}</div></div></div></td>
      <td>${isSuper() && !me && !['super_admin', 'applicant'].includes(u.role) ? `<select data-role="${u.id}" style="width:auto;padding:6px 10px">${['student', 'landlord', 'admin'].map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${roleName(r)}</option>`).join('')}</select>` : chip(roleName(u.role), u.role === 'super_admin' ? 'accent' : 'gray')}${u.role === 'admin' ? `<div class="tiny muted">Scope: ${esc((u.admin_districts || []).join(', ') || 'none')}${isSuper() ? ` · <a href="javascript:void 0" data-scope="${u.id}">edit</a>` : ''}</div>` : ''}</td>
      <td>${u.is_active ? chip('Active', 'ok') : chip('Suspended', 'bad')}</td>
      <td data-v="${u.role === 'landlord' ? (u.landlord_verified ? 2 : 1) : 0}">${u.role === 'landlord' ? `${u.landlord_verified ? chip('✔ Verified', 'ok') : chip('Not verified', 'warn')}<div class="tiny muted">${lc[u.id] || 0} listing(s)</div>` : '<span class="muted">—</span>'}</td>
      <td class="tiny muted" data-v="${esc(u.created_at)}">${fmtDate(u.created_at)}</td>
      <td><div class="row" style="flex-wrap:nowrap">${u.role === 'landlord' ? `<button class="btn ${u.landlord_verified ? 'ghost' : 'soft'} sm" data-ver="${u.id}" data-v="${!u.landlord_verified}">${u.landlord_verified ? 'Unverify' : 'Verify'}</button>` : ''}${me || u.role === 'super_admin' ? '' : `<button class="btn ${u.is_active ? 'danger' : 'ok'} sm" data-act="${u.id}" data-v="${!u.is_active}">${u.is_active ? 'Suspend' : 'Reactivate'}</button>`}</div></td></tr>`; }).join('') || '<tr><td colspan="6"><div class="empty">No users match.</div></td></tr>'}
    </tbody></table></div>
    <div class="note brand" style="margin-top:14px">Permissions are enforced in the database with Row Level Security, not only in the interface: a student cannot publish, a landlord cannot approve, an Administrator only sees students and landlords and cannot change roles, and only the Super Admin can change roles, approve Administrators and assign their districts.</div>
  </section></div></div>`;
  const go = p => { const u = new URLSearchParams({ role: rf, q: s, ...p }); [...u.keys()].forEach(k => !u.get(k) && u.delete(k)); location.hash = '#/admin/users' + (u.toString() ? '?' + u : ''); };
  $('#sf').onsubmit = e => { e.preventDefault(); go({ q: e.target.q.value.trim() }); };
  $$('[data-rf]').forEach(b => b.onclick = () => go({ role: b.dataset.rf }));
  const upd = async (id, patch, msg) => { const { error } = await sb.from('profiles').update(patch).eq('id', id); if (error) return toast(errMsg(error), 'bad'); toast(msg, 'ok'); render(); };
  $$('[data-role]').forEach(s2 => s2.onchange = async () => { const u = us.find(x => x.id === s2.dataset.role); if (!(await confirmBox('Change role?', `${u.full_name} will become ${roleName(s2.value)}.${s2.value === 'admin' ? ' New Administrators get the Xinzhuang district; you can change it afterwards.' : ''}`, 'Change role'))) { s2.value = u.role; return; } upd(u.id, { role: s2.value }, 'Role updated'); });
  $$('[data-scope]').forEach(a => a.onclick = () => scopeDialog(us.find(x => x.id === a.dataset.scope)));
  enhanceTable($('.tb', app), 'users');
  $$('[data-ver]').forEach(b => b.onclick = () => upd(b.dataset.ver, { landlord_verified: b.dataset.v === 'true' }, b.dataset.v === 'true' ? 'Landlord verified ✔' : 'Verification removed'));
  $$('[data-act]').forEach(b => b.onclick = async () => { const on = b.dataset.v === 'true'; if (!on && !(await confirmBox('Suspend this account?', 'The user will not be able to log in or use the platform.', 'Suspend', true))) return; upd(b.dataset.act, { is_active: on }, on ? 'Account reactivated' : 'Account suspended'); });
  $('#exp').onclick = () => csv('fujen-housing-users.csv', [['name', 'email', 'role', 'active', 'verified', 'nationality', 'phone', 'joined'], ...rows.map(u => [u.full_name, u.email, u.role, u.is_active, u.landlord_verified, u.nationality, u.phone, u.created_at])]);
}, ADMINS);

route(/^\/admin\/viewings$/, async (m, q) => {
  const st = q.get('status') || '';
  const { data: vs, error } = await sb.from('viewings').select('*, listing:listings(id,title), student:profiles!viewings_student_id_fkey(full_name,email), landlord:profiles!viewings_landlord_id_fkey(full_name)').order('created_at', { ascending: false });
  if (error) throw error;
  const side = await adminSide('vw');
  const rows = vs.filter(v => !st || v.status === st);
  app.innerHTML = `<div class="wrap"><div class="dash">${side}<section>
    <div class="row between"><div><h1 style="font-size:1.8rem">Viewing requests</h1><p class="muted">Viewing requests for listings in your scope.</p></div><button class="btn ghost" id="exp">⬇ Export CSV</button></div>
    <div class="seg" style="margin:14px 0">${[['', 'All'], ['pending', 'Pending'], ['accepted', 'Accepted'], ['completed', 'Completed'], ['declined', 'Declined'], ['cancelled', 'Cancelled']].map(([k, t]) => `<button class="${st === k ? 'on' : ''}" onclick="location.hash='#/admin/viewings${k ? '?status=' + k : ''}'">${t} (${k ? vs.filter(v => v.status === k).length : vs.length})</button>`).join('')}</div>
    <div class="tbwrap"><table class="tb"><thead><tr><th>#</th><th>Listing</th><th>Student</th><th>Landlord</th><th>Date</th><th>Status</th><th></th></tr></thead><tbody>
    ${rows.map(v => `<tr><td class="tiny muted">${v.id}</td><td><a href="#/listing/${v.listing?.id}">${esc(v.listing?.title || '—')}</a></td><td>${esc(v.student?.full_name)}<div class="tiny muted">${esc(v.student?.email)}</div></td><td>${esc(v.landlord?.full_name)}</td><td class="small" data-v="${esc(v.confirmed_at || v.preferred_at)}">${fmtDT(v.confirmed_at || v.preferred_at)}</td><td>${statusChip(v.status, VSTATUS)}</td><td>${['pending', 'accepted'].includes(v.status) ? `<button class="btn danger sm" data-cx="${v.id}">Cancel</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7"><div class="empty">No requests.</div></td></tr>'}
    </tbody></table></div></section></div></div>`;
  enhanceTable($('.tb', app), 'viewings');
  $$('[data-cx]').forEach(b => b.onclick = async () => { if (!(await confirmBox('Cancel this viewing?', 'Use this for disputes or suspicious requests. The landlord is notified.', 'Cancel viewing', true))) return; const { error } = await sb.from('viewings').update({ status: 'cancelled' }).eq('id', b.dataset.cx); if (error) return toast(errMsg(error), 'bad'); toast('Viewing cancelled'); render(); });
  $('#exp').onclick = () => csv('fujen-housing-viewings.csv', [['id', 'listing', 'student', 'student_email', 'landlord', 'date', 'status', 'created_at'], ...rows.map(v => [v.id, v.listing?.title, v.student?.full_name, v.student?.email, v.landlord?.full_name, v.confirmed_at || v.preferred_at, v.status, v.created_at])]);
}, ADMINS);

route(/^\/admin\/activity$/, async () => {
  const { data: log, error } = await sb.from('activity_log').select('*').order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  const side = await adminSide('log');
  app.innerHTML = `<div class="wrap"><div class="dash">${side}<section>
    <div class="row between"><div><h1 style="font-size:1.8rem">${isSuper() ? 'Audit trail' : 'My activity'}</h1><p class="muted">${isSuper() ? 'Written automatically by the database: who did what, to which record, when, and the values before and after (last 200 events).' : 'Your own actions. The full audit trail is visible to the Super Admin only.'}</p></div><button class="btn ghost" id="exp">⬇ Export CSV</button></div>
    <div class="tbwrap" style="margin-top:16px"><table class="tb"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>Details</th><th>Before → After</th></tr></thead><tbody>
    ${log.map(a => `<tr><td class="tiny muted" style="white-space:nowrap" data-v="${esc(a.created_at)}">${fmtDT(a.created_at)}</td><td class="small">${esc(a.actor_name || 'System')}</td><td><span class="chip gray">${esc(a.action)}</span></td><td class="small">${esc(a.target || '')}</td><td class="small muted">${esc((a.details || '').slice(0, 120))}</td><td class="small">${diffHTML(a.before_data, a.after_data)}</td></tr>`).join('') || '<tr><td colspan="6"><div class="empty">No events yet.</div></td></tr>'}
    </tbody></table></div></section></div></div>`;
  enhanceTable($('.tb', app), 'audit');
  $('#exp').onclick = () => csv('fujen-housing-audit-trail.csv', [['created_at', 'actor', 'action', 'target', 'details', 'before', 'after'], ...log.map(a => [a.created_at, a.actor_name, a.action, a.target, a.details, JSON.stringify(a.before_data || ''), JSON.stringify(a.after_data || '')])]);
}, ADMINS);

function scopeDialog(u, onDone) {
  const dl = modal(`<div style="padding:22px"><h3>Districts for ${esc(u.full_name)}</h3><p class="small muted">The Administrator can only see and change listings and viewings in these districts.</p>
    <div class="stack" style="gap:4px">${DISTRICTS.map(d => `<label class="check"><input type="checkbox" value="${d}" ${(u.admin_districts || []).includes(d) ? 'checked' : ''}> ${d}</label>`).join('')}</div>
    <div class="row" style="margin-top:14px"><button class="btn" id="scOk">Save scope</button><button class="btn ghost" id="scNo">Cancel</button></div></div>`);
  $('#scNo').onclick = () => dl.close();
  $('#scOk').onclick = async () => { const ds = $$('input:checked', dl).map(i => i.value); if (!ds.length) return toast('Choose at least one district', 'bad'); const { error } = await sb.from('profiles').update({ admin_districts: ds }).eq('id', u.id); if (error) return toast(errMsg(error), 'bad'); dl.close(); toast('Scope updated', 'ok'); onDone ? onDone() : render(); };
}
route(/^\/admin\/applications$/, async () => {
  const { data: ps, error } = await sb.from('profiles').select('*').neq('admin_status', 'none').order('admin_applied_at', { ascending: false, nullsFirst: false });
  if (error) throw error;
  const side = await adminSide('ap');
  const pend = ps.filter(p => p.admin_status === 'pending'), done = ps.filter(p => p.admin_status !== 'pending' && p.role !== 'super_admin');
  app.innerHTML = `<div class="wrap"><div class="dash">${side}<section>
    <h1 style="font-size:1.8rem">Administrator applications</h1><p class="muted">Only the Super Admin sees this page. Applicants stay <b>pending</b> and cannot open the back office until you approve them. Every decision is written to the audit trail.</p>
    <div class="stack" style="margin-top:16px">${pend.map(p => `<div class="card"><div class="req" style="grid-template-columns:1fr 260px">
      <div><div class="row">${statusChip('pending', LSTATUS)}<span class="tiny muted">applied ${p.admin_applied_at ? ago(p.admin_applied_at) : ''} · current role: ${esc(roleName(p.role))}</span></div>
        <h3 style="margin:8px 0 2px">${esc(p.full_name)}</h3><div class="small muted">${esc(p.email)}${p.nationality ? ' · ' + esc(p.nationality) : ''}</div>
        <p class="small" style="margin:8px 0 0"><b>Reason:</b> ${esc(p.admin_reason || '—')}</p></div>
      <div class="stack"><div class="small"><b>Assign districts</b></div><div class="seg dpick" data-u="${p.id}">${DISTRICTS.map(d => `<button type="button" class="${d === 'Xinzhuang' ? 'on' : ''}" data-d="${d}">${d}</button>`).join('')}</div>
        <button class="btn ok block" data-apv="${p.id}">Approve as Administrator</button><button class="btn danger block" data-rej="${p.id}">Reject</button></div></div></div>`).join('') || `<div class="card empty"><div class="e">📭</div><h3>No pending applications</h3><p>New applicants register as "Housing office staff" or apply from their profile.</p></div>`}</div>
    <h3 style="margin-top:28px">Decided applications</h3>
    <div class="tbwrap"><table class="tb"><thead><tr><th>User</th><th>Decision</th><th>Role now</th><th>Scope</th></tr></thead><tbody>
    ${done.map(p => `<tr><td><b>${esc(p.full_name)}</b><div class="tiny muted">${esc(p.email)}</div></td><td>${statusChip(p.admin_status, { approved: 'ok', rejected: 'bad' })}</td><td>${esc(roleName(p.role))}</td><td class="small">${esc((p.admin_districts || []).join(', ') || '—')}</td></tr>`).join('') || '<tr><td colspan="4"><div class="empty small">None yet.</div></td></tr>'}</tbody></table></div>
  </section></div></div>`;
  $$('.dpick button').forEach(b => b.onclick = () => b.classList.toggle('on'));
  $$('[data-apv]').forEach(b => b.onclick = async () => {
    const ds = $$(`.dpick[data-u="${b.dataset.apv}"] button.on`).map(x => x.dataset.d); if (!ds.length) return toast('Choose at least one district', 'bad');
    b.disabled = true; const { error } = await sb.from('profiles').update({ role: 'admin', admin_districts: ds }).eq('id', b.dataset.apv);
    if (error) { b.disabled = false; return toast(errMsg(error), 'bad'); } toast('Approved. The new Administrator was notified.', 'ok'); render(); });
  $$('[data-rej]').forEach(b => b.onclick = async () => { if (!(await confirmBox('Reject this application?', 'The applicant keeps their account but gets no back-office access.', 'Reject', true))) return;
    const { error } = await sb.from('profiles').update({ admin_status: 'rejected' }).eq('id', b.dataset.rej); if (error) return toast(errMsg(error), 'bad'); toast('Application rejected'); render(); });
}, ['super_admin']);

function diffHTML(b, a) {
  if (!a && !b) return '<span class="muted">—</span>';
  const keys = [...new Set([...Object.keys(b || {}), ...Object.keys(a || {})])].filter(k => k !== 'photos' || true);
  const show = v => v == null ? '∅' : typeof v === 'string' ? (v.length > 40 ? v.slice(0, 40) + '…' : v) : Array.isArray(v) ? (v.length > 3 ? v.length + ' items' : v.join(', ')) : String(v);
  return keys.map(k => `<div class="diff"><b>${esc(k)}</b>: ${b && k in b ? `<span class="old">${esc(show(b[k]))}</span> → ` : ''}<span class="new">${esc(show(a?.[k]))}</span></div>`).join('');
}

/* ---------- About / project ---------- */
route(/^\/about$/, async () => {
  const Y = '<span class="yes">✓</span>', N = '<span class="no">—</span>';
  const perm = [
    ['Data scope', 'Public listings', 'Own', 'Own listings & their requests', 'Assigned districts', 'All'],
    ['Browse & search approved listings, map, Google Maps, rents in my currency', Y, Y, Y, Y, Y], ['Create an account (student, landlord, staff applicant)', Y, N, N, N, N],
    ['Save favourite homes, request & cancel viewings', N, Y, N, N, N], ['Publish & edit own listings (go to review)', N, N, Y, N, N],
    ['Accept / decline / complete viewing requests', N, N, Y, N, N], ['See student contact after accepting', N, N, Y, N, Y],
    ['Apply for Administrator role', N, Y, Y, N, N], ['Moderate listings (approve / reject / edit / delete)', N, N, N, 'In scope', Y], ['Cancel viewings (disputes)', N, N, N, 'In scope', Y],
    ['Verify landlords, suspend students & landlords', N, N, N, Y, Y], ['Dashboard (KPIs, charts, date filter), CSV export', N, N, N, 'In scope', Y],
    ['Approve / reject Administrator applications', N, N, N, N, Y], ['Change roles, assign Administrator districts', N, N, N, N, Y], ['Suspend Administrators', N, N, N, N, Y],
    ['Full audit trail (before / after values)', N, N, N, 'Own actions', Y], ['Change own role / elevate privileges', N, N, N, N, N]];
  app.innerHTML = `<div class="wrap" style="padding-bottom:60px">
    <div class="page-head"><div class="kicker">Project overview</div><h1>How Fu Jen Housing works</h1><p>Product concept, users, requirements, roles, workflow and data design.</p></div>
    <div class="grid g2" style="margin-top:22px">
      <div class="card"><h3>💡 Product concept</h3><p><b>Fu Jen Housing</b> is a housing platform for international students at Fu Jen Catholic University. It connects students with local landlords around the Xinzhuang campus, with the university housing office checking every listing.</p><p class="muted"><b>Problem:</b> international students arrive without Chinese, without local contacts, and rely on scattered Facebook groups and 591.com.tw listings that are hard to read and sometimes unsafe.<br><b>Value:</b> verified, English-friendly listings close to campus, plus a clear and trackable way to book viewings.</p></div>
      <div class="card"><h3>👥 Target users &amp; needs</h3><p><b>International students</b> need to filter by budget and walking time, trust the listing and contact landlords in English.<br><b>Landlords</b> need an easy way to reach students and manage visit requests.<br><b>Housing office</b> needs to keep listings safe, manage users and see what is happening.</p></div>
    </div>
    <div class="card" style="margin-top:20px"><h3>🧭 Main workflow (end to end)</h3>
      <div class="flow" style="margin-top:12px"><span class="n l">🏠 Landlord publishes listing</span><span class="ar">→</span><span class="n a">🛡️ Admin reviews &amp; approves</span><span class="ar">→</span><span class="n s">🎓 Student searches &amp; filters</span><span class="ar">→</span><span class="n s">🎓 Student requests viewing</span><span class="ar">→</span><span class="n l">🏠 Landlord accepts / declines</span><span class="ar">→</span><span class="n s">🎓 Student sees status + contact</span><span class="ar">→</span><span class="n l">🏠 Landlord marks visited</span></div>
      <p class="small muted" style="margin-top:12px">Each step creates an in-app notification for the next person and an entry in the admin activity log.</p></div>
    <div class="card" style="margin-top:20px" id="roles"><h3>🔐 Roles &amp; permissions</h3><p class="small muted">Enforced in the database with Supabase Row Level Security and triggers, not only hidden in the interface. An Administrator applies, stays <b>pending</b> (no back-office access) until the Super Admin approves, and then only sees listings and viewings of the districts assigned to them. Nobody can change their own role.</p>
      <div class="tbwrap"><table class="tb perm"><thead><tr><th>Function</th><th>Visitor</th><th>Student<div class="tiny muted">Role A</div></th><th>Landlord<div class="tiny muted">Role B</div></th><th>Administrator</th><th>Super Admin</th></tr></thead><tbody>${perm.map(r => `<tr><td>${r[0]}</td>${r.slice(1).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
    <div class="grid g2" style="margin-top:20px">
      <div class="card"><h3>✅ Requirements &amp; MVP scope</h3><p><b>Must-have (built):</b></p><ul class="small" style="margin-top:0;color:var(--ink-2)"><li>Search with filters (type, price, distance, district, English, utilities, gender) + map view</li><li>Listing details with gallery and map</li><li>Registration &amp; login with roles (student / landlord / admin)</li><li>Landlord listing form with photo upload and map pin</li><li>Viewing request form and status tracking</li><li>Admin moderation and user management</li><li>Management dashboard: 5 KPIs, line, pie and bar charts, start/end date filter (admin only)</li><li>Live rent conversion to the student's home currency (Frankfurter API)</li><li>"What's nearby" for each home: MRT, bus, shops, food, clinics (OpenStreetMap / Overpass API)</li><li>Bilingual interface (EN / 中文) with Chinese listing content stored in the database</li><li>Super Admin, Administrator applications (pending → approved) and district scopes</li><li>Password rules, show/hide, confirmation and Forgot password</li><li>Notifications and audit trail with before/after values</li></ul>
        <p><b>Nice-to-have (next):</b></p><ul class="small" style="margin-top:0;color:var(--ink-2)"><li>Full Chinese translation of all back-office texts</li><li>Reviews of landlords after a stay</li><li>In-app chat between student and landlord</li><li>Email notifications and roommate matching</li></ul></div>
      <div class="card"><h3>🗄️ Data &amp; system design</h3><p class="small"><b>Front end:</b> static HTML/CSS/JS single-page app on Vercel (deployed from GitHub).<br><b>Back end:</b> Supabase (PostgreSQL, Auth, Storage for photos, Row Level Security).</p>
        <div class="tbwrap"><table class="tb"><thead><tr><th>Table</th><th>Main fields</th></tr></thead><tbody>
          <tr><td><code>profiles</code></td><td class="small">id, full_name, email, role (student / landlord / applicant / admin / super_admin), admin_status, admin_districts[], is_active, landlord_verified</td></tr>
          <tr><td><code>listings</code></td><td class="small">landlord_id, title, title_zh, description, description_zh, type, price, deposit, district, address, distance_m, lat/lng, amenities[], photos[], status, admin_note, views</td></tr>
          <tr><td><code>viewings</code></td><td class="small">listing_id, student_id, landlord_id, preferred_at, alt_at, message, status, landlord_reply, confirmed_at</td></tr>
          <tr><td><code>favorites</code></td><td class="small">student_id, listing_id</td></tr>
          <tr><td><code>notifications</code></td><td class="small">user_id, title, body, link, is_read</td></tr>
          <tr><td><code>activity_log</code></td><td class="small">actor, action, target, details, before_data, after_data, created_at</td></tr></tbody></table></div>
        <p class="small muted" style="margin-top:10px">Statuses: listing <code>pending → approved / rejected → archived</code>; viewing <code>pending → accepted / declined → completed</code> (or <code>cancelled</code>).</p></div>
    </div>
    <div class="card" style="margin-top:20px" id="apis"><h3>🔌 External APIs</h3><p class="small muted">Both are free and keyless, called from the browser with a timeout, a loading state, an error message with Retry, and a cache.</p>
      <div class="tbwrap"><table class="tb"><thead><tr><th>API</th><th>Where</th><th>Value for users</th><th>Refresh strategy</th></tr></thead><tbody>
        <tr><td><b>Frankfurter</b><div class="tiny muted">exchange rates</div></td><td class="small">Find a home, listing page, Saved homes (💱 selector)</td><td class="small">International students see each NT$ rent and deposit in their own currency (USD, EUR, JPY, KRW, VND, IDR…).</td><td class="small">Cached 60 min, then re-fetched automatically; "Refresh" button; warning if rates are old.</td></tr>
        <tr><td><b>Overpass (OpenStreetMap)</b><div class="tiny muted">places nearby</div></td><td class="small">Listing page → "What's nearby" + icons on the map</td><td class="small">Newcomers see the nearest MRT, bus stop, convenience store, supermarket, food, clinic and laundromat, with walking time.</td><td class="small">Cached 24 h per listing (places change slowly); "Refresh" button; backup server if the first fails.</td></tr>
      </tbody></table></div></div>
    <div class="card" style="margin-top:20px"><h3>🗺️ Sitemap</h3><div class="grid g4 small">
      <div><b>Public</b><br>Home · Search (grid/map) · Listing detail · How it works · Log in · Sign up</div>
      <div><b>Student</b><br>My viewings · Saved homes · Profile</div>
      <div><b>Landlord</b><br>Overview · My listings · New/Edit listing · Viewing requests · Profile</div>
      <div><b>Admin (back office)</b><br>Dashboard · Moderation queue · All listings · Users &amp; roles · Viewings · Admin applications (Super Admin) · Audit trail</div></div></div>
    <div class="card" style="margin-top:20px"><h3>🎨 Key UI/UX decisions</h3><ul class="small" style="color:var(--ink-2);margin:0">
      <li><b>Walking minutes instead of metres:</b> students think in "how long to class", so cards show "🚶 5 min to campus".</li>
      <li><b>Buttons and dropdowns instead of free text for filters</b> (type, distance, budget) so results are always valid and one tap away.</li>
      <li><b>Status timeline</b> (Requested → Accepted → Visited) so students always know what happens next.</li>
      <li><b>Approval before publishing</b> and a "verified landlord" badge build trust for newcomers.</li>
      <li><b>One-click demo accounts</b> on the login page so evaluators can test each role.</li></ul></div>
  </div>`;
  if (location.hash.includes('#roles')) setTimeout(() => $('#roles')?.scrollIntoView({ behavior: 'smooth' }), 100);
});

/* ---------- boot ---------- */
window.addEventListener('hashchange', render);
S.recovery = /type=recovery/.test(location.hash);
sb.auth.onAuthStateChange((ev, session) => { if (ev === 'SIGNED_OUT') { S.profile = null; renderChrome(); } if (ev === 'PASSWORD_RECOVERY') { S.recovery = true; S.session = session; setTimeout(() => { location.hash = '#/reset'; }, 0); } });
(async () => {
  i18n(document.body);
  try { await loadProfile(); await loadNotifs(); } catch (e) { console.error(e); }
  if (S.recovery || /access_token=|error_description=/.test(location.hash)) { const err = /error_description=([^&]+)/.exec(location.hash); history.replaceState(null, '', location.pathname + (S.recovery ? '#/reset' : '#/forgot')); if (err) toast(decodeURIComponent(err[1].replace(/\+/g, ' ')), 'bad'); }
  render();
  loadFx();
  setInterval(async () => { if (S.profile) { await loadNotifs(); const open = $('#bellDd') && !$('#bellDd').hidden; if (!open) renderChrome(); } }, 20000);
})();
})();
