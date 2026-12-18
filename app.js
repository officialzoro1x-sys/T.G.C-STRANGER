const $ = id => document.getElementById(id);
let ws, cfg = {}, banned = false, inChat = false, searching = false, peerId = null, rec = null, photo = localStorage.photo || '', last = 0;
const cid = localStorage.cid || (localStorage.cid = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()).replace(/-/g, ''));
const send = o => ws && ws.readyState === 1 && ws.send(JSON.stringify(o));
if (localStorage.getItem('dark')) document.documentElement.classList.add('dark');
document.querySelectorAll('.theme').forEach(b => b.onclick = () => localStorage.setItem('dark', document.documentElement.classList.toggle('dark') ? '1' : ''));
let ac; const unlock = () => { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); };
addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
function chime(notes) { if (!ac || localStorage.getItem('mute')) return; notes.forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .12; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.18, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .5); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .55); }); }
const I = { Male: '<circle cx="10" cy="14" r="6"/><path d="M14.5 9.5 20 4M15 4h5v5"/>', Female: '<circle cx="12" cy="9" r="6"/><path d="M12 15v7M8.5 19h7"/>', Other: '<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4"/>', any: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M3 20a5 5 0 0 1 10 0M11 20a5 5 0 0 1 10 0"/>' };
const icon = g => I[g] ? '<svg class="gi ' + g + '" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">' + I[g] + '</svg>' : '';
document.querySelectorAll('[data-i]').forEach(e => e.insertAdjacentHTML('afterbegin', icon(e.dataset.i)));
const pick = n => (document.querySelector('input[name=' + n + ']:checked') || {}).value || '';
const img = (el, src) => { src && src.startsWith('data:image/') ? el.src = src : el.removeAttribute('src'); };
const ready = () => $('start').disabled = !($('agree').checked && !banned && !cfg.maintenance && ws && ws.readyState === 1);
$('agree').onchange = ready;
{ const g = localStorage.gender, w = localStorage.want, c1 = g && document.querySelector('input[name=g][value="' + g + '"]'), c2 = w && document.querySelector('input[name=w][value="' + w + '"]'); if (c1) c1.checked = true; if (c2) c2.checked = true; $('name').value = localStorage.name || ''; img($('pv'), photo); }

function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  ws.onopen = () => { send({ t: 'hello', id: cid }); ready(); };
  ws.onmessage = e => { if (e.data !== 'pong') on(JSON.parse(e.data)); };
  ws.onclose = () => { ready(); if (inChat || searching) { toHome(); alert('Connection lost. Please try again.'); } setTimeout(connect, 2000); };
}
setInterval(() => ws && ws.readyState === 1 && ws.send('ping'), 25000);
function applyCfg() {
  for (const k of ['heading', 'tagline', 'rules', 'credit', 'mTitle', 'mText']) if (cfg[k]) $(k).textContent = cfg[k];
  if (cfg.siteName) { document.title = cfg.siteName; document.querySelectorAll('.site').forEach(e => e.textContent = cfg.siteName); }
  if (/^https:\/\//.test(cfg.support)) document.querySelectorAll('.support').forEach(e => e.href = cfg.support);
  $('notice').textContent = cfg.notice || ''; $('mnt').hidden = !cfg.maintenance;
  document.querySelectorAll('main').forEach(m => m.inert = !!cfg.maintenance);
  if (cfg.maintenance && (inChat || searching)) toHome(); ready();
}
function on(m) {
  if (m.t === 'online') $('online').textContent = m.n;
  else if (m.t === 'config') { cfg = m.cfg || {}; applyCfg(); }
  else if (m.t === 'banned') { banned = true; toHome(); alert('You have been blocked. Contact support.'); ready(); }
  else if (m.t === 'error') alert(m.e === 'name' ? 'Choose another name' : 'Something went wrong');
  else if (m.t === 'searching') { searching = true; $('chat').classList.add('searching'); $('status').textContent = 'Finding someone...'; }
  else if (m.t === 'matched') {
    searching = false; inChat = true; peerId = m.peer.id; $('chat').classList.remove('searching'); $('msgs').textContent = '';
    $('pname').textContent = m.peer.name; $('pname').insertAdjacentHTML('beforeend', icon(m.peer.gender)); img($('pav'), m.peer.photo); $('status').textContent = 'Connected'; chime([523, 659, 784]);
  }
  else if (m.t === 'msg') { show(m, false); chime([880, 1320]); }
  else if (m.t === 'ended') { inChat = false; $('status').textContent = 'Chat ended. Tap Next.'; }
  else if (m.t === 'reported') alert('Report sent');
}
function show(m, me) {
  const d = document.createElement('div'); d.className = 'm' + (me ? ' me' : '');
  if (m.audio) { if (!m.audio.startsWith('data:audio/')) return; const a = document.createElement('audio'); a.controls = true; a.src = m.audio; d.append(a); } else d.textContent = String(m.text);
  $('msgs').append(d); $('msgs').scrollTop = 1e9;
}
$('photo').onchange = e => { const f = e.target.files[0]; if (!f) return; const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 128; const s = Math.min(i.width, i.height); c.getContext('2d').drawImage(i, (i.width - s) / 2, (i.height - s) / 2, s, s, 0, 0, 128, 128); photo = c.toDataURL('image/jpeg', .7); localStorage.photo = photo; img($('pv'), photo); URL.revokeObjectURL(i.src); }; i.src = URL.createObjectURL(f); };
function find() { send({ t: 'find', want: pick('w') || 'any', p: { name: $('name').value.trim(), gender: pick('g'), photo } }); }
$('start').onclick = () => {
  if (!$('name').value.trim() || !pick('g')) return alert('Add your name and gender');
  localStorage.name = $('name').value.trim(); localStorage.gender = pick('g'); localStorage.want = pick('w') || 'any';
  $('home').hidden = true; $('chat').hidden = false; $('msgs').textContent = ''; find();
};
function toHome() { if (rec) { rec.cancel = true; rec.stop(); } inChat = searching = false; $('chat').classList.remove('searching'); $('chat').hidden = true; $('home').hidden = false; $('msgs').textContent = ''; }
$('end').onclick = () => { send({ t: 'leave' }); toHome(); };
$('next').onclick = () => { send({ t: 'leave' }); inChat = false; $('msgs').textContent = ''; find(); };
$('send').onclick = () => { const t = $('text').value.trim(); if (t && inChat && Date.now() - last > 400) { last = Date.now(); send({ t: 'msg', text: t }); show({ text: t }, true); $('text').value = ''; } };
$('text').onkeydown = e => { if (e.key === 'Enter') $('send').click(); };
$('report').onclick = () => { if (!peerId) return; const why = prompt('What happened?'); if (why !== null) send({ t: 'report', peer: peerId, why }); };
$('block').onclick = () => { if (!peerId || !confirm('Block this person?')) return; send({ t: 'block', peer: peerId }); inChat = false; peerId = null; $('msgs').textContent = ''; find(); };
const snd = () => $('sound').textContent = localStorage.getItem('mute') ? 'Sound off' : 'Sound on';
$('sound').onclick = () => { localStorage.setItem('mute', localStorage.getItem('mute') ? '' : '1'); snd(); chime([880]); }; snd();
$('mic').onclick = async () => {
  if (rec) return rec.stop();
  if (!inChat) return alert('Wait until someone connects');
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true }), parts = [], r = new MediaRecorder(s, { audioBitsPerSecond: 24000 });
    let sec = 0, tick; const ui = v => { $('mic').classList.toggle('on', v); $('recbar').hidden = !v; };
    rec = r; r.ondataavailable = e => parts.push(e.data);
    r.onstop = () => { clearInterval(tick); s.getTracks().forEach(t => t.stop()); rec = null; ui(false); if (r.cancel || !inChat) return; const f = new FileReader(); f.onload = () => { send({ t: 'voice', audio: f.result }); show({ audio: f.result }, true); }; f.readAsDataURL(new Blob(parts, { type: r.mimeType.split(';')[0] })); };
    r.start(); ui(true); $('time').textContent = '0:00';
    tick = setInterval(() => { $('time').textContent = '0:' + String(++sec).padStart(2, '0'); if (sec >= 30) r.stop(); }, 1000);
  } catch (e) { alert('Allow microphone access'); }
};
$('cancel').onclick = () => { if (rec) { rec.cancel = true; rec.stop(); } };
connect();
