const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = matchMedia('(max-width:760px),(max-aspect-ratio:4/5)');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/* ---------- Film: Scrollen löst die Fahrt zur nächsten Szene aus, der Film läuft dorthin wie ein normales Video ---------- */
const film = $('#film'), stage = $('.stage'), picture = $('.picture');
const scenes = $$('.scene'), stops = $$('.thread button'), spots = $('.spots');
const FOCUS = { wide: [.5, .5, .5, .61, .5], small: [.46, .5, .5, .67, .46] };
const LAST = 4, STEP = 5.14, TOTAL = STEP * LAST, END = .9, PACE = 1.2;   // 50 fps x 1,2 = 60 Bilder pro Sekunde
let small = narrow.matches, stills = [], reels = [], active = null, shown = 0, goal = 0, near = true;

function build() {
  small = narrow.matches; active = null;
  picture.replaceChildren();
  const suffix = small ? '-m' : '';
  stills = [1, 2, 3, 4, 5].map((n, i) => {
    const img = new Image();
    img.alt = ''; img.src = `media/k${n}${suffix}.webp`; if (i) img.loading = 'lazy';
    img.onerror = () => { img.onerror = () => { img.hidden = true; }; setTimeout(() => { img.src += '?2'; }, 800); };   // abgerissene Verbindung: einmal neu laden
    picture.append(img); return img;
  });
  /* Zwei Rollen: vorwärts und rückwärts. So läuft der Film in beide Richtungen als echtes Video. */
  reels = [['film', 1], ['film-back', -1]].map(([name, dir]) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.tabIndex = -1; v.disableRemotePlayback = true;
    picture.append(v);
    return { v, dir, file: `media/${name}${suffix}.mp4`, ready: false, blocked: false, starting: false };
  });
  if (!calm) load(reels);
}
async function load(list) {
  for (const r of list) {
    try {
      const res = await fetch(r.file); if (!res.ok) throw 0;
      const url = URL.createObjectURL(await res.blob());
      if (list !== reels) return URL.revokeObjectURL(url);
      await new Promise((ok, no) => { r.v.onloadeddata = ok; r.v.onerror = no; r.v.src = url; r.v.load(); });
      r.ready = true; if (!active || active.v.paused) park(r);
    } catch { r.blocked = true; }
  }
}
const at = r => r.dir > 0 ? r.v.currentTime : TOTAL - r.v.currentTime;            // Stelle im Film, in Sekunden
const spot = (r, t) => clamp(r.dir > 0 ? t : TOTAL - t, 0, TOTAL - .02);
function park(r) { const t = spot(r, shown * STEP); if (Math.abs(r.v.currentTime - t) > .03) r.v.currentTime = t; }

/* Rolle starten; sichtbar wird sie erst, wenn ihr erstes Bild wirklich da ist. */
async function start(r) {
  if (r.starting) return;
  r.starting = true;
  try {
    park(r);
    if (r.v.seeking) await new Promise(ok => r.v.addEventListener('seeked', ok, { once: true }));
    r.v.playbackRate = r.rate = .85;
    await r.v.play();
    if (r.v.requestVideoFrameCallback) await new Promise(ok => { r.v.requestVideoFrameCallback(ok); setTimeout(ok, 250); });
    if (reels.includes(r)) { active?.v !== r.v && active?.v.pause(); active = r; }
  } catch { if (reels.includes(r)) r.blocked = true; }                              // z. B. Stromsparmodus: Standbilder übernehmen
  r.starting = false;
}
addEventListener('pointerup', () => reels.forEach(r => { if (r.ready) r.blocked = false; }), { passive: true });

let last = performance.now();
function advance(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (calm) { if (shown !== goal) { shown = goal; draw(); } return; }
  const dir = Math.sign(goal - shown), left = Math.abs(goal - shown) * STEP;

  if (!near) {                                                                      // Film nicht im Bild: ohne Fahrt ans Ziel
    if (active && !active.v.paused) active.v.pause();
    if (dir) { shown = goal; reels.forEach(r => r.ready && park(r)); draw(); }
    return;
  }
  if (!dir) return;
  const pace = PACE * clamp(left / STEP, 1, 2);
  const r = reels.find(r => r.dir === dir);

  if (r.ready && !r.blocked) {
    if (active !== r || r.v.paused) { start(r); return; }
    r.rate = Math.min(pace * clamp(left / .5, .7, 1), r.rate + dt * 1.2);              // sanft anfahren, sanft ankommen
    const rate = Math.round(r.rate * 20) / 20;
    if (rate !== r.v.playbackRate) r.v.playbackRate = rate;
    const s = at(r) / STEP;
    if ((goal - s) * dir <= .006 || r.v.ended) {
      r.v.pause(); shown = goal;
      reels.forEach(o => o !== r && o.ready && park(o));                            // Gegenrichtung schon bereitlegen
    } else shown = clamp(s, 0, LAST);
  } else {
    shown = dir * (goal - shown) < dt * pace / STEP * 1.6 ? goal : shown + dir * dt * pace / STEP * 1.6;
    active = null;
  }
  draw();
}
let tone = '', current = -1;

function draw(force) {
  const s = shown, i = Math.min(LAST - 1, Math.floor(s)), t = s - i;
  const box = picture.getBoundingClientRect();
  if (!box.width) return;

  const f = FOCUS[small ? 'small' : 'wide'], fx = f[i] + (f[i + 1] - f[i]) * t;
  const ar = small ? 1 : 16 / 9, w = Math.max(box.width, box.height * ar), over = w - box.width;
  const ox = over > 1 ? clamp((fx * w - box.width / 2) / over) : .5;
  picture.style.setProperty('--ox', ox * 100 + '%');

  reels.forEach(r => { r.v.style.opacity = r === active ? 1 : 0; });
  stills.forEach((im, n) => { im.style.opacity = n === i ? 1 : n === i + 1 ? clamp((t - .3) / .4) : 0; });

  scenes.forEach((el, n) => {
    const d = Math.abs(s - n), o = n === LAST ? clamp((s - 3.72) / .14) : clamp((.36 - d) / .12);
    el.style.opacity = o; el.style.transform = `translateY(${clamp(n - s, -.4, .4) * 70}px)`;
    el.style.visibility = o > 0 ? 'visible' : 'hidden';
    el.classList.toggle('on', o > .5);
  });
  picture.style.setProperty('--scrim', clamp((.42 - Math.abs(s - 1)) / .16));
  film.style.setProperty('--run', s / LAST);

  const now = Math.round(s);
  if (now !== current) { current = now; stops.forEach((b, n) => n === now ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')); }
  const next = (s > .55 && s < 1.3) || (s > 3.28 && s < 3.6) ? 'light' : 'ink';
  if (next !== tone && !document.body.classList.contains('past')) document.body.dataset.tone = tone = next;

  const store = s > 3.93; spots.classList.toggle('on', store);
  if (store) {
    const h = small ? w : w * 9 / 16;
    $$('.spot', spots).forEach(a => {
      const x = small ? (a.dataset.x * 1920 - 460) / 1080 : +a.dataset.x;
      a.style.left = x * w - over * ox + 'px';
      a.style.top = a.dataset.y * h - (h - box.height) / 2 + 'px';
    });
  }
}
/* Kleine Bewegung genügt: ab 12 % Richtung nächste Szene fährt der Film los. */
let edge = 0, way = 1;
function read() {
  const r = film.getBoundingClientRect(), run = r.height - innerHeight, pos = clamp(-r.top / run / END) * LAST;
  if (way > 0 ? pos > edge : pos < edge) edge = pos;
  else if (Math.abs(pos - edge) > .1) { way = -way; edge = pos; }
  goal = clamp(way > 0 ? Math.ceil(pos - .12) : Math.floor(pos + .12), 0, LAST);
  near = r.bottom > innerHeight * .25;
  document.body.classList.toggle('past', r.bottom < 80);
  if (r.bottom < 80 && tone !== 'ink') document.body.dataset.tone = tone = 'ink';
}
(function loop(now) { advance(now); requestAnimationFrame(loop); })(performance.now());
addEventListener('scroll', read, { passive: true });
addEventListener('resize', () => { if (narrow.matches !== small) build(); read(); draw(true); });
stops.forEach(b => b.addEventListener('click', () => {
  const run = film.offsetHeight - innerHeight;
  scrollTo({ top: film.offsetTop + run * END * b.dataset.go / LAST, behavior: calm ? 'auto' : 'smooth' });
}));
read(); shown = goal; build(); draw(true);

/* ---------- 3D-Mantel: erst laden, wenn er in die Nähe kommt ---------- */
const turn = $('.turn'); let viewer;
new IntersectionObserver(async ([e], o) => {
  if (!e.isIntersecting) return;
  o.disconnect();
  try {
    const { mount } = await import('./viewer.js');
    viewer = await mount(turn, { calm }); viewer.color($('[name=farbe]:checked').value);
    turn.classList.add('live');
  } catch (err) { console.warn('3D nicht verfügbar, Standbild bleibt.', err); }
}, { rootMargin: '120% 0px' }).observe(turn);
$$('[name=farbe]').forEach(r => r.addEventListener('change', () => { $('[data-color-name]').textContent = r.value; viewer?.color(r.value); }));

/* ---------- Warenkorb ---------- */
const ITEMS = {
  mantel: { name: 'Walkmantel', price: 489, img: 'media/p-mantel.webp' },
  pullover: { name: 'Rippenpullover', price: 179, img: 'media/p-pullover.webp' },
  hose: { name: 'Bundfaltenhose', price: 169, img: 'media/p-hose.webp' },
  schal: { name: 'Wollschal', price: 89, img: 'media/p-schal.webp' }
};
const bag = new Map(), drawer = $('.drawer'), euro = n => n.toLocaleString('de-DE') + ' €';
function add(id, note = '') {
  const key = id + note, line = bag.get(key) || { ...ITEMS[id], note, n: 0 };
  line.n++; bag.set(key, line); paint(); drawer.showModal();
}
function paint() {
  const lines = [...bag], count = lines.reduce((a, [, l]) => a + l.n, 0);
  $('[data-count]').textContent = count;
  $('[data-empty]').hidden = !!count; $('[data-sum]').hidden = $('[data-end]').hidden = !count;
  $('[data-total]').textContent = euro(lines.reduce((a, [, l]) => a + l.n * l.price, 0));
  $('[data-lines]').replaceChildren(...lines.map(([key, l]) => {
    const li = document.createElement('li'), img = new Image(), mid = document.createElement('div'), b = document.createElement('b'), del = document.createElement('button'), sum = document.createElement('span');
    img.src = l.img; img.alt = ''; b.textContent = l.name; del.type = 'button'; del.textContent = 'Entfernen'; del.setAttribute('aria-label', l.name + ' entfernen');
    del.onclick = () => { bag.delete(key); paint(); };
    mid.append(b, [l.note, l.n > 1 ? l.n + ' Stück' : ''].filter(Boolean).join(', '), document.createElement('br'), del);
    sum.textContent = euro(l.n * l.price); li.append(img, mid, sum); return li;
  }));
}
$('.buy').addEventListener('submit', e => { e.preventDefault(); const d = new FormData(e.target); add('mantel', `${d.get('farbe')}, Größe ${d.get('groesse')}`); });
$$('[data-quick]').forEach(b => b.addEventListener('click', () => add(b.dataset.quick)));
$('[data-open-bag]').addEventListener('click', () => drawer.showModal());
$('[data-close-bag]').addEventListener('click', () => drawer.close());
drawer.addEventListener('click', e => { if (e.target === drawer) drawer.close(); });
