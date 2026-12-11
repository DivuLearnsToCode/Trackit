const $ = id => document.getElementById(id);
const load = (k, d) => { try { return JSON.parse(localStorage[k]) } catch { return d } };
const save = () => { try { localStorage.cfg = JSON.stringify(cfg); localStorage.days = JSON.stringify(days); localStorage.acts = JSON.stringify(acts); if (appReady) hasLocalData = true } catch { $('status').textContent = 'Storage is full. Delete old activities.' } };
const DEFAULT_CFG = { height: 170, weight: 65, goal: 8000, sens: 1.2 };
const localDataExists = ['cfg', 'days', 'acts'].some(k => localStorage.getItem(k) != null);
let hasLocalData = localDataExists;
const localOwner = localStorage.getItem('stride.ownerId');
const cfg = load('cfg', { ...DEFAULT_CFG }), days = load('days', {}), acts = load('acts', []);
let appReady = false, authClient = null, authUser = null, pullSucceeded = false, syncInProgress = false, lastSyncedData = null;
let motionListener = null;
let passwordRecoveryMode = false;
const syncWaiters = [];
const key = (d = new Date()) => d.toLocaleDateString('en-CA');
const day = () => days[key()] ||= { steps: 0, dist: 0, active: 0, brisk: 0, hours: Array(24).fill(0), cad: Array(5).fill(0), best: 0, bout: 0 };
const fmt = s => [s / 3600, s / 60 % 60, s % 60].map(v => String(v | 0).padStart(2, '0')).join(':');
const pace = (sec, m) => m > 20 ? `${(sec / (m / 1000) / 60) | 0}:${String((sec / (m / 1000) % 60) | 0).padStart(2, '0')}/km` : '–';
const cards = (id, list) => $(id).innerHTML = list.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
const bars = (id, v, lab) => { const max = Math.max(...v, 1), w = 320 / v.length;
  $(id).innerHTML = '<svg viewBox="0 0 320 100">' + v.map((n, i) => `<rect x="${i * w + 1}" y="${85 - n / max * 80}" width="${w - 2}" height="${n / max * 80}"><title>${n | 0}</title></rect><text x="${i * w + 1}" y="97">${lab[i]}</text>`).join('') + `<text x="0" y="8">${max | 0}</text></svg>` };

let act = null, map, line, routeHalo, positionMarker, routeSegments = [];
function onSteps(n, gap) {
  if (act?.type === 'Ride') return;
  const d = day(), spm = gap ? 60000 / gap : 100, h = cfg.height / 100;
  const stride = h * .415 * Math.min(1.5, Math.max(.85, 1 + (spm - 110) * .006));
  const sec = Math.min(gap || 600, 1500) / 1000 * n;
  d.steps += n; d.dist += stride * n; d.active += sec; d.hours[new Date().getHours()] += n;
  d.cad[spm < 80 ? 0 : spm < 100 ? 1 : spm < 120 ? 2 : spm < 140 ? 3 : 4] += n;
  if (spm >= 100) d.brisk += sec;
  d.bout = n > 1 ? sec : d.bout + sec; d.best = Math.max(d.best, d.bout);
  if (act && !act.paused) act.steps += n;
}
function render() {
  const d = day();
  $('steps').textContent = d.steps; $('bar').value = d.steps / cfg.goal;
  $('goalPercent').textContent = Math.min(100, Math.round(d.steps / cfg.goal * 100)) + '%';
  $('goalText').textContent = `of ${cfg.goal} steps`;
  cards('stats', [[(d.dist / 1000).toFixed(2) + ' km', 'Distance'], [Math.round(d.dist / 1000 * cfg.weight * .75), 'Walking kcal'], [fmt(d.active), 'Active time'], [fmt(d.brisk), 'Brisk (100+ spm)']]);
  bars('hourly', d.hours, d.hours.map((_, i) => i % 6 ? '' : i));
  if ($('insights').hidden) return;
  const dates = n => [...Array(n)].map((_, i) => { const x = new Date(); x.setDate(x.getDate() - n + 1 + i); return x });
  const last = dates(14), v = last.map(x => days[key(x)]?.steps || 0);
  let streak = 0; for (let i = v.length - 1; i >= 0; i--) { if (v[i] >= cfg.goal) streak++; else if (i < v.length - 1) break }
  const now = new Date(), frac = (now.getHours() * 60 + now.getMinutes()) / 1440;
  const past = Object.entries(days).filter(([k]) => k !== key()).map(x => x[1]);
  const share = past.reduce((s, p) => s + p.hours.slice(0, now.getHours()).reduce((a, b) => a + b, 0), 0) / (past.reduce((s, p) => s + p.steps, 0) || 1);
  const awake = d.hours.slice(7, now.getHours() + 1); let idle = 0, gap = 0; awake.forEach(n => idle = Math.max(idle, gap = n < 50 ? gap + 1 : 0));
  cards('facts', [[Math.round(share > .1 ? d.steps / share : d.steps / Math.max(frac, .1)), 'Projected steps today'], [streak + ' days', 'Goal streak (14d max)'],
    [d.steps ? (d.dist / d.steps * 100).toFixed(0) + ' cm' : '–', 'Average stride'], [fmt(d.best), 'Longest nonstop walk'], [idle + ' h', 'Longest idle stretch after 7am'], [Math.max(0, cfg.goal - d.steps), 'Steps to goal']]);
  bars('days', v, last.map(x => x.getDate()));
  bars('cad', d.cad, ['<80', '80–99', '100–119', '120–139', '140+']);
  const wk = dates(7), max = Math.max(1, ...wk.flatMap(x => days[key(x)]?.hours || [0]));
  $('heat').innerHTML = '<svg viewBox="0 0 320 90">' + wk.map((x, r) => `<text x="0" y="${r * 13 + 9}">${x.toLocaleDateString('en', { weekday: 'short' })}</text>` + [...Array(24)].map((_, h) => `<rect x="${30 + h * 12}" y="${r * 13}" width="11" height="12" opacity="${.08 + .92 * (days[key(x)]?.hours[h] || 0) / max}"/>`).join('')).join('') + '</svg>';
  const w = [...Array(7)].map(() => []); Object.entries(days).forEach(([k, p]) => w[new Date(k + 'T12:00').getDay()].push(p.steps));
  bars('week', w.map(a => a.reduce((s, n) => s + n, 0) / (a.length || 1)), ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
}

const wake = () => navigator.wakeLock?.request('screen').catch(() => {});
let counting = false, askingMotionPermission = false;
async function startCounting(fromGesture = false) {
  if (counting || askingMotionPermission) return;
  if (typeof DeviceMotionEvent === 'undefined') {
    $('status').textContent = 'Motion sensors are unavailable in this browser. Open Stride over HTTPS on a phone.';
    return;
  }
  if (DeviceMotionEvent.requestPermission && !fromGesture) {
    $('status').textContent = 'Tap anywhere once to allow motion access and start counting. Keep this page open with your screen on.';
    return;
  }
  askingMotionPermission = true;
  try {
    if (DeviceMotionEvent.requestPermission && await DeviceMotionEvent.requestPermission() !== 'granted') {
      $('status').textContent = 'Motion access was not allowed. Enable it in your browser settings, then tap the page to retry.';
      return;
    }
    motionListener = Pedometer(onSteps, () => +cfg.sens);
    addEventListener('devicemotion', motionListener);
    counting = true;
    $('status').textContent = 'Counting steps. Keep Stride open with your screen on.';
    wake();
  } catch {
    $('status').textContent = 'Motion access unavailable. Open Stride over HTTPS on a phone and allow motion sensors.';
  } finally {
    askingMotionPermission = false;
  }
}
if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) {
  $('status').textContent = 'Tap anywhere once to allow motion access and start counting. Keep this page open with your screen on.';
  document.addEventListener('touchend', () => { if (appReady && !counting) startCounting(true) }, { passive: true });
}
document.addEventListener('visibilitychange', () => document.hidden ? (appReady && save()) : (appReady && (wake(), counting || startCounting())));

// Activity recording
const dist = (a, b) => L.latLng(a[0], a[1]).distanceTo([b[0], b[1]]);
function initMap() {
  if (!window.L) return;
  if (!map) {
    const previous = acts.find(a => a.pts?.length)?.pts.at(-1);
    map = L.map('map', { zoomControl: false, preferCanvas: true }).setView(previous ? previous.slice(0, 2) : [20, 78], previous ? 15 : 4);
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      className: 'stride-map-tile',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    routeHalo = L.polyline([], { color: '#ffffff', weight: 10, opacity: .96, lineCap: 'round', lineJoin: 'round' }).addTo(map);
    line = L.polyline([], { color: '#236b4c', weight: 6, opacity: 1, lineCap: 'round', lineJoin: 'round' }).addTo(map);
    if (!previous && navigator.geolocation) navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => { if (map && !act) map.setView([c.latitude, c.longitude], 15) },
      () => {},
      { enableHighAccuracy: false, maximumAge: 300000, timeout: 8000 }
    );
  }
  map.invalidateSize();
}
function fix({ coords: c, timestamp: t }) {
  $('gps').textContent = `GPS accuracy ${c.accuracy | 0} m`;
  if (!act || act.paused || c.accuracy > 30) return;
  const p = [c.latitude, c.longitude, c.altitude, t, act.dist, act.moving, act.seg], q = act.pts.at(-1);
  if (q && q[6] === act.seg) {
    const m = dist(q, p), v = m / ((t - q[3]) / 1000);
    if (m < 4 || v > (act.type === 'Ride' ? 25 : 10)) return;
    act.dist += m; p[4] = act.dist; act.lastMove = Date.now(); act.max = Math.max(act.max, c.speed || v);
  }
  if (c.altitude != null) { act.ref ??= c.altitude; const dz = c.altitude - act.ref; if (Math.abs(dz) > 4) { if (dz > 0) act.gain += dz; act.ref = c.altitude } }
  const latlng = p.slice(0, 2);
  if (!q || q[6] !== act.seg) routeSegments.push([]);
  routeSegments[routeSegments.length - 1].push(latlng);
  act.pts.push(p); routeHalo.setLatLngs(routeSegments); line.setLatLngs(routeSegments);
  if (!positionMarker) positionMarker = L.circleMarker(latlng, { radius: 7, color: '#ffffff', weight: 3, fillColor: '#236b4c', fillOpacity: 1 }).addTo(map);
  else positionMarker.setLatLng(latlng);
  if (!q) map.setView(latlng, 16);
  else map.panTo(latlng, { animate: true, duration: .35 });
  if (act.dist >= (act.splits.length + 1) * 1000) act.splits.push(act.moving - act.splits.reduce((a, b) => a + b, 0));
}
function tick() {
  if (!act) return;
  const auto = Date.now() - act.lastMove > 6000;
  if (!act.paused) { act.elapsed++; if (!auto) act.moving++ }
  cards('live', [[(act.dist / 1000).toFixed(2) + ' km', 'Distance'], [fmt(act.moving), act.paused ? 'Paused' : auto ? 'Auto-paused' : 'Moving time'],
    [act.type === 'Ride' ? (act.dist / (act.moving || 1) * 3.6).toFixed(1) + ' km/h' : pace(act.moving, act.dist), 'Average pace / speed'], [Math.round(act.gain) + ' m', 'Elevation gain'], [act.steps, 'Steps'], [fmt(act.elapsed), 'Elapsed']]);
  $('splits').innerHTML = act.splits.map((s, i) => `<div class="item">Km ${i + 1}: ${fmt(s)}</div>`).join('') + act.laps.map((l, i) => `<div class="item">Lap ${i + 1}: ${fmt(l[0])}, ${(l[1] / 1000).toFixed(2)} km</div>`).join('');
}
$('go').onclick = () => {
  if (!act) {
    if (!window.L || !navigator.geolocation) return $('gps').textContent = 'Map or GPS unavailable. Check your connection.';
    if (!counting && typeof DeviceMotionEvent !== 'undefined' && !DeviceMotionEvent.requestPermission) startCounting();
    act = { type: $('type').value, date: Date.now(), dist: 0, moving: 0, elapsed: 0, gain: 0, max: 0, steps: 0, pts: [], splits: [], laps: [], mark: [0, 0], seg: 0, lastMove: 0 };
    line.setLatLngs([]); routeHalo.setLatLngs([]); routeSegments = [];
    if (positionMarker) { map.removeLayer(positionMarker); positionMarker = null }
    $('gps').textContent = 'Waiting for GPS…'; wake();
    act.watch = navigator.geolocation.watchPosition(fix, e => $('gps').textContent = e.message, { enableHighAccuracy: true, maximumAge: 0 });
    act.timer = setInterval(tick, 1000); $('lap').hidden = $('stop').hidden = false; $('go').textContent = 'Pause';
  } else { act.paused = !act.paused; if (!act.paused) act.seg++; $('go').textContent = act.paused ? 'Resume' : 'Pause' }
};
$('lap').onclick = () => { act.laps.push([act.moving - act.mark[0], act.dist - act.mark[1]]); act.mark = [act.moving, act.dist] };
$('stop').onclick = () => {
  navigator.geolocation.clearWatch(act.watch); clearInterval(act.timer);
  const { watch, timer, ref, mark, lastMove, paused, ...done } = act; acts.unshift(done); act = null; save();
  syncNow();
  $('lap').hidden = $('stop').hidden = true; $('go').textContent = 'Start activity'; $('gps').textContent = 'Activity saved to History.';
};

// History
function best(a, m) { let r = Infinity, j = 0; a.pts.forEach(p => { while (p[4] - a.pts[j][4] >= m) { r = Math.min(r, p[5] - a.pts[j][5]); j++ } }); return r }
function history() {
  const runs = acts.filter(a => a.type === 'Run'), pr = m => { const r = Math.min(Infinity, ...runs.map(a => best(a, m))); return r < Infinity ? fmt(r) : '–' };
  const week = acts.filter(a => Date.now() - a.date < 6048e5);
  cards('prs', [[pr(1000), 'Fastest 1 km run'], [pr(5000), 'Fastest 5 km run'], [(Math.max(0, ...acts.map(a => a.dist)) / 1000).toFixed(2) + ' km', 'Longest activity'], [(week.reduce((s, a) => s + a.dist, 0) / 1000).toFixed(1) + ' km', 'Last 7 days']]);
  $('list').innerHTML = acts.length ? acts.map((a, i) => `<div class="item"><b>${a.type}, ${new Date(a.date).toLocaleString()}</b><br>${(a.dist / 1000).toFixed(2)} km, ${fmt(a.moving)}, ${pace(a.moving, a.dist)}, ${a.gain | 0} m up, top ${(a.max * 3.6).toFixed(1)} km/h<br><button onclick="gpx(${i})">Export GPX</button> <button onclick="del(${i})">Delete</button></div>`).join('') : '<p>No activities yet. Start one from Record.</p>';
}
window.gpx = i => { const a = acts[i], x = `<?xml version="1.0"?><gpx version="1.1" creator="Stride" xmlns="http://www.topografix.com/GPX/1/1"><trk><type>${a.type}</type>` + [...new Set(a.pts.map(p => p[6]))].map(s => '<trkseg>' + a.pts.filter(p => p[6] === s).map(p => `<trkpt lat="${p[0]}" lon="${p[1]}">${p[2] != null ? `<ele>${p[2]}</ele>` : ''}<time>${new Date(p[3]).toISOString()}</time></trkpt>`).join('') + '</trkseg>').join('') + '</trk></gpx>';
  const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([x])); l.download = `activity-${a.date}.gpx`; l.click() };
window.del = i => { if (confirm('Delete this activity?')) { acts.splice(i, 1); save(); history(); syncNow() } };

function showSection(t) {
  if (!$(t)) return;
  document.querySelectorAll('section').forEach(s => s.hidden = s.id !== t);
  document.querySelectorAll('.nav-item').forEach(b => { b.classList.toggle('on', b.dataset.t === t); b.setAttribute('aria-current', b.dataset.t === t ? 'page' : 'false') });
  if (t === 'record') initMap(); if (t === 'history') history(); render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
document.querySelector('nav').onclick = e => {
  const button = e.target.closest('[data-t]'); if (!button) return;
  showSection(button.dataset.t);
};
document.querySelector('.brand').onclick = e => { e.preventDefault(); showSection('today') };
document.querySelectorAll('[data-open]').forEach(button => button.onclick = () => showSection(button.dataset.open));
for (const k in cfg) { $(k).value = cfg[k]; $(k).onchange = e => { cfg[k] = +e.target.value || cfg[k]; save(); render() } }
document.querySelector('nav button').className = 'nav-item on';
document.querySelector('nav button').setAttribute('aria-current', 'page');
const dateLabel = $('dateLabel');
dateLabel.textContent = new Date().toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase();

function setAuthMessage(message = '', kind = '') {
  $('authMessage').textContent = message;
  $('authMessage').className = `auth-message${kind ? ` ${kind}` : ''}`;
}
function setSyncStatus(message, state = '') {
  const status = $('syncStatus');
  status.textContent = message;
  status.dataset.state = state;
}
function releaseSync() {
  syncInProgress = false;
  syncWaiters.splice(0).forEach(resolve => resolve());
}
function showAuthView(view = 'login', message = '', kind = '') {
  $('authGate').hidden = false;
  $('authLoading').hidden = true;
  $('authForms').hidden = false;
  for (const name of ['login', 'signup', 'forgot', 'reset']) $(`${name}Form`).hidden = name !== view;
  setAuthMessage(message, kind);
}
function setBusy(form, busy, label) {
  const button = form.querySelector('[type="submit"]');
  button.disabled = busy;
  if (busy) { button.dataset.label = button.textContent; button.textContent = label || 'Please wait…' }
  else if (button.dataset.label) { button.textContent = button.dataset.label; delete button.dataset.label }
}
function currentData() {
  return JSON.parse(JSON.stringify({ cfg, days, acts }));
}
function applyData(data) {
  for (const key of Object.keys(cfg)) delete cfg[key];
  Object.assign(cfg, DEFAULT_CFG, data?.cfg || {});
  for (const key of Object.keys(days)) delete days[key];
  Object.assign(days, data?.days || {});
  acts.splice(0, acts.length, ...(Array.isArray(data?.acts) ? data.acts : []));
  for (const key of Object.keys(cfg)) if ($(key)) $(key).value = cfg[key];
  save();
  render();
}
function mergeData(local, cloud) {
  const localCfg = hasLocalData && localMergeAllowed ? local.cfg || {} : {};
  const merged = { cfg: { ...DEFAULT_CFG, ...(cloud?.cfg || {}), ...localCfg }, days: {}, acts: [] };
  const dayKeys = new Set([...Object.keys(cloud?.days || {}), ...Object.keys(local?.days || {})]);
  for (const date of dayKeys) {
    const here = local?.days?.[date], there = cloud?.days?.[date];
    if (!here) merged.days[date] = there;
    else if (!there) merged.days[date] = here;
    else merged.days[date] = Number(here.steps || 0) > Number(there.steps || 0) ? here : there;
  }
  const activities = new Map();
  for (const activity of cloud?.acts || []) if (activity?.date != null) activities.set(String(activity.date), activity);
  if (hasLocalData && localMergeAllowed) {
    for (const activity of local?.acts || []) if (activity?.date != null) activities.set(String(activity.date), activity);
  }
  merged.acts = [...activities.values()].sort((a, b) => Number(b.date) - Number(a.date));
  return merged;
}
let localMergeAllowed = !localOwner;

function accountName(user) {
  return user?.user_metadata?.name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Stride account';
}
function setAccountDetails(user) {
  $('accountName').textContent = accountName(user);
  $('accountEmail').textContent = user?.email || '';
}
function showApp(user, offline = false) {
  authUser = user;
  appReady = true;
  $('authGate').hidden = true;
  document.querySelector('.app-shell').hidden = false;
  document.querySelector('.bottom-nav').hidden = false;
  document.querySelectorAll('.page-section').forEach(section => section.hidden = section.id !== 'today');
  document.querySelectorAll('.nav-item').forEach(button => {
    button.classList.toggle('on', button.dataset.t === 'today');
    button.setAttribute('aria-current', button.dataset.t === 'today' ? 'page' : 'false');
  });
  setAccountDetails(user);
  for (const key of Object.keys(cfg)) if ($(key)) $(key).value = cfg[key];
  render();
  if (!counting) startCounting();
  if (offline) setSyncStatus('Offline · using saved movement on this device. Sync will resume when you’re online.', 'offline');
  else setSyncStatus('Checking your cloud data…');
}
function resetLocalData() {
  for (const key of Object.keys(cfg)) delete cfg[key];
  Object.assign(cfg, DEFAULT_CFG);
  for (const key of Object.keys(days)) delete days[key];
  acts.splice(0, acts.length);
  for (const key of ['cfg', 'days', 'acts', 'stride.ownerId', 'stride.localIdentity']) localStorage.removeItem(key);
  hasLocalData = false;
  localMergeAllowed = false;
  if (motionListener) removeEventListener('devicemotion', motionListener);
  motionListener = null;
  counting = false;
}
async function pushData(payload = currentData()) {
  if (!authClient || !authUser || !pullSucceeded || !navigator.onLine) return false;
  setSyncStatus('Syncing changes…');
  const { error } = await authClient.from('userdata').upsert({
    user_id: authUser.id,
    data: payload,
    updated_at: new Date().toISOString()
  }, { onConflict: 'user_id' });
  if (error) {
    setSyncStatus(`Couldn’t sync: ${error.message}`, 'error');
    return false;
  }
  lastSyncedData = JSON.stringify(payload);
  setSyncStatus('All movement is synced.', 'ok');
  return true;
}
async function pullAndMerge() {
  if (!authClient || !authUser || !navigator.onLine || syncInProgress) return false;
  syncInProgress = true;
  setSyncStatus('Loading your cloud movement…');
  try {
    const { data, error } = await authClient.from('userdata').select('data').eq('user_id', authUser.id).maybeSingle();
    if (error) throw error;
    const local = currentData();
    const cloud = data?.data && typeof data.data === 'object' ? data.data : null;
    const merged = mergeData(local, cloud);
    pullSucceeded = true;
    localMergeAllowed = true;
    hasLocalData = true;
    localStorage.setItem('stride.ownerId', authUser.id);
    applyData(merged);
    lastSyncedData = cloud ? JSON.stringify(cloud) : null;
    const mergedJson = JSON.stringify(currentData());
    if (mergedJson !== lastSyncedData && !(await pushData(currentData()))) return false;
    if (mergedJson === lastSyncedData) setSyncStatus('All movement is synced.', 'ok');
    return true;
  } catch (error) {
    setSyncStatus(`Cloud sync unavailable: ${error.message || 'Check your connection and userdata table.'} Your saved data is still available offline.`, navigator.onLine ? 'error' : 'offline');
    return false;
  } finally {
    releaseSync();
  }
}
async function syncTick() {
  if (!authUser || syncInProgress) return;
  if (!navigator.onLine) {
    setSyncStatus('Offline · changes are saved on this device and will sync when you reconnect.', 'offline');
    return;
  }
  if (!pullSucceeded) { await pullAndMerge(); return }
  if (JSON.stringify(currentData()) !== lastSyncedData) await syncNow();
}
async function syncNow() {
  while (syncInProgress) await new Promise(resolve => syncWaiters.push(resolve));
  if (!authUser) return true;
  if (!navigator.onLine) {
    setSyncStatus('Offline · changes are saved on this device.', 'offline');
    return false;
  }
  if (!pullSucceeded) return pullAndMerge();
  if (JSON.stringify(currentData()) === lastSyncedData) return true;
  syncInProgress = true;
  try { return await pushData() }
  finally { releaseSync() }
}
async function activateAccount(user) {
  if (localOwner && localOwner !== user.id) {
    resetLocalData();
  } else {
    localMergeAllowed = true;
  }
  localStorage.setItem('stride.ownerId', user.id);
  localStorage.setItem('stride.localIdentity', JSON.stringify({ id: user.id, email: user.email, user_metadata: user.user_metadata || {} }));
  showApp(user);
  pullSucceeded = false;
  lastSyncedData = null;
  await syncTick();
}
async function syncTickSafe() {
  try { await syncTick() } catch (error) { setSyncStatus(`Cloud sync failed: ${error.message}`, 'error') }
}
async function submitForm(form, callback) {
  const button = form.querySelector('[type="submit"]');
  setBusy(form, true, button.textContent === 'Log in' ? 'Logging in…' : undefined);
  setAuthMessage('');
  try { await callback(new FormData(form)) }
  catch (error) { setAuthMessage(error.message || 'Something went wrong. Please try again.', 'error') }
  finally { setBusy(form, false) }
}
function clearAccountUi() {
  appReady = false;
  authUser = null;
  pullSucceeded = false;
  lastSyncedData = null;
  document.querySelector('.app-shell').hidden = true;
  document.querySelector('.bottom-nav').hidden = true;
  $('authGate').hidden = false;
  showAuthView('login', 'You’ve logged out. Log in to continue.', 'success');
}
async function logOut() {
  $('logoutButton').disabled = true;
  setSyncStatus('Saving your latest changes before logging out…');
  let synced = false;
  try { synced = await syncNow() } catch { synced = false }
  if (!synced && !confirm('Cloud sync did not finish. If you log out now, this device’s saved movement will be cleared and unsynced changes may be lost. Continue?')) {
    $('logoutButton').disabled = false;
    setSyncStatus('Still signed in. Your movement remains saved on this device.', 'offline');
    return;
  }
  if (authClient) {
    const { error } = await authClient.auth.signOut({ scope: 'local' });
    if (error) {
      $('logoutButton').disabled = false;
      setSyncStatus(`Couldn’t log out: ${error.message}`, 'error');
      return;
    }
  } else localStorage.removeItem('sb-ldkroslimukndndgjsdi-auth-token');
  resetLocalData();
  clearAccountUi();
  $('logoutButton').disabled = false;
}
function bindAuthForms() {
  document.querySelector('.auth-brand').onclick = event => event.preventDefault();
  document.querySelectorAll('[data-auth-view]').forEach(button => button.onclick = () => showAuthView(button.dataset.authView));
  $('loginForm').addEventListener('submit', event => {
    event.preventDefault();
    submitForm(event.currentTarget, async values => {
      if (!authClient) throw new Error('Account service is unavailable. Reconnect and reload Stride.');
      const { data, error } = await authClient.auth.signInWithPassword({ email: values.get('email'), password: values.get('password') });
      if (error) throw error;
      await activateAccount(data.user);
    });
  });
  $('signupForm').addEventListener('submit', event => {
    event.preventDefault();
    submitForm(event.currentTarget, async values => {
      if (!authClient) throw new Error('Account service is unavailable. Reconnect and reload Stride.');
      const { data, error } = await authClient.auth.signUp({
        email: values.get('email'), password: values.get('password'),
        options: { data: { name: values.get('name').trim() } }
      });
      if (error) throw error;
      if (data.session) await activateAccount(data.user);
      else showAuthView('login', 'Account created. Check your email to confirm, then log in.', 'success');
    });
  });
  $('forgotForm').addEventListener('submit', event => {
    event.preventDefault();
    submitForm(event.currentTarget, async values => {
      if (!authClient) throw new Error('Account service is unavailable. Reconnect and reload Stride.');
      const redirectTo = `${location.origin}${location.pathname}#reset-password`;
      const { error } = await authClient.auth.resetPasswordForEmail(values.get('email'), { redirectTo });
      if (error) throw error;
      setAuthMessage('If an account exists for this email, a reset link is on its way.', 'success');
    });
  });
  $('resetForm').addEventListener('submit', event => {
    event.preventDefault();
    submitForm(event.currentTarget, async values => {
      const password = values.get('password');
      if (password !== values.get('confirm')) throw new Error('The passwords do not match.');
      if (!authClient) throw new Error('Account service is unavailable. Reconnect and reload Stride.');
      const { data, error } = await authClient.auth.updateUser({ password });
      if (error) throw error;
      passwordRecoveryMode = false;
      window.history.replaceState(null, '', `${location.pathname}${location.search}`);
      await activateAccount(data.user);
    });
  });
  $('logoutButton').onclick = logOut;
}
async function bootAccounts() {
  bindAuthForms();
  $('authLoading').hidden = false;
  $('authForms').hidden = true;
  if (!window.supabase?.createClient) {
    const savedUser = load('stride.localIdentity', null);
    if (!navigator.onLine && savedUser) {
      localMergeAllowed = true;
      showApp(savedUser, true);
    } else {
      showAuthView('login', 'Account services could not load. Reconnect and reload Stride.', 'error');
    }
    return;
  }
  authClient = window.supabase.createClient(
    'https://ldkroslimukndndgjsdi.supabase.co',
    'sb_publishable_xxKyw4lvk09hvwt5ooQbhg_31wzlTEi',
    { auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true } }
  );
  authClient.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      passwordRecoveryMode = true;
      setTimeout(() => {
        appReady = false;
        document.querySelector('.app-shell').hidden = true;
        document.querySelector('.bottom-nav').hidden = true;
        showAuthView('reset', 'Choose a new password for your account.');
      }, 0);
    }
  });
  const savedUser = load('stride.localIdentity', null);
  if (!navigator.onLine && savedUser) {
    localMergeAllowed = true;
    showApp(savedUser, true);
  }
  try {
    const { data, error } = await authClient.auth.getSession();
    if (error) throw error;
    if (passwordRecoveryMode || location.hash.includes('reset-password')) showAuthView('reset');
    else if (data.session?.user) await activateAccount(data.session.user);
    else if (!navigator.onLine && savedUser) return;
    else showAuthView('login');
  } catch (error) {
    if (!navigator.onLine && savedUser) {
      localMergeAllowed = true;
      if (!appReady) showApp(savedUser, true);
    } else showAuthView('login', `Couldn’t restore your session: ${error.message}`, 'error');
  }
}
setInterval(() => { if (appReady) render() }, 1000);
setInterval(() => { if (appReady) save() }, 5000);
setInterval(syncTickSafe, 30000);
addEventListener('online', syncTickSafe);
addEventListener('pagehide', () => { if (appReady) save() });
if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
bootAccounts();
