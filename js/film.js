// "Play my flights": a short film of a set of flights, drawn frame by frame so that it can be
// watched live or written to a video file. draw(t) depends only on t.
/* global d3 */
import { ap, distance, airlineName } from './model.js';
import { localDate } from './util.js';
const C = { sky: '#07161b', sea: '#0c252d', land: '#1d4244', coast: '#33686a', border: '#2a5557', grid: '#12313a', lamp: '#ffdf9e', go: '#ff8a2b', hot: '#ffe2c2', ring: '#7fd6c6', ink: '#eef7f4', soft: '#a9c6c5' };
const ease = x => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const LL = c => [ap(c).lon, ap(c).lat], F = (n, w = 700) => `${w} ${n}px Arial, Helvetica, sans-serif`;
export const W = 1080, H = 1920;
const INTRO = 2.4, OUTRO = 4, CY = 800;

export class Film {
  constructor({ flights, title, label, unit, land, lamps }) {
    Object.assign(this, { title, label, unit, land, lamps }); this.flags = new Map();
    const L = [...flights].sort((a, b) => a.dep.sched - b.dep.sched), hop = .45, leg = clamp(48 / L.length, .3, 2.3); let t = INTRO, km = 0; const seen = [];
    this.legs = L.map((f, i) => {
      const a = LL(f.dep.iata), b = LL(f.arr.iata), d = d3.geoDistance(a, b), jump = i && L[i - 1].arr.iata !== f.dep.iata; if (jump) t += Math.min(hop, leg);
      for (const c of [ap(f.dep.iata).cc, ap(f.arr.iata).cc]) if (!seen.includes(c)) seen.push(c);
      const r = { f, a, b, at: t, for: leg, jump, before: km, km: km += distance(f), lands: seen.length, path: d3.geoInterpolate(a, b), z: clamp(.62 / Math.max(d, .03), .95, 7) }; t += leg; return r;
    });
    this.lands = seen; this.end = t; this.length = t + OUTRO; this.total = km;
    this.proj = d3.geoOrthographic().clipAngle(90).precision(.5);
    const all = this.legs.flatMap(l => [l.a, l.b]), c = d3.geoCentroid({ type: 'MultiPoint', coordinates: all }); this.middle = c.every(Number.isFinite) ? c : this.legs[0].a;
  }
  /** Flags are drawn into the picture, so they have to be loaded first. */
  async ready() { await Promise.all(this.lands.map(c => new Promise(ok => { const i = new Image(); i.onload = () => { this.flags.set(c, i); ok(); }; i.onerror = ok; i.src = `flags/${c.toLowerCase()}.svg`; }))); return this; }
  camera(t) {
    const L = this.legs, first = L[0];
    if (t < INTRO) { const k = ease(clamp((t - .9) / (INTRO - .9))); return { at: d3.geoInterpolate([first.a[0] - 50, mix(first.a[1], 15, .6)], first.a)(ease(t / INTRO)), z: mix(.8, first.z, k) }; }
    if (t >= this.end) { const l = L.at(-1), k = ease(clamp((t - this.end) / 1.6)); return { at: d3.geoInterpolate(l.b, this.middle)(k), z: mix(l.z, .92, k) }; }
    const i = this.index(t), l = L[i], prev = L[i - 1];
    if (t < l.at) { const k = ease(1 - (l.at - t) / (l.at - (prev.at + prev.for))); return { at: d3.geoInterpolate(prev.b, l.a)(k), z: prev.z }; }
    const p = (t - l.at) / l.for; return { at: l.path(ease(p)), z: prev ? mix(prev.z, l.z, ease(clamp(p / .45))) : l.z };
  }
  /** The leg being flown, or the next one while hopping between airports. */
  index(t) { let i = 0; while (i < this.legs.length - 1 && t >= this.legs[i].at + this.legs[i].for) i++; return i; }
  draw(c, t) {
    const P = this.proj, path = d3.geoPath(P, c), cam = this.camera(t), R = 470 * cam.z, out = clamp((t - this.end) / 1.2), intro = 1 - clamp((t - INTRO + .7) / .6);
    P.translate([W / 2, CY]).scale(R).rotate([-cam.at[0], -cam.at[1]]).clipExtent([[-40, -40], [W + 40, H + 40]]);
    c.globalAlpha = 1; c.fillStyle = C.sky; c.fillRect(0, 0, W, H);
    if (R < 2400) { const g = c.createRadialGradient(W / 2, CY, R * .97, W / 2, CY, R * 1.12); g.addColorStop(0, 'rgba(127,214,198,.36)'); g.addColorStop(1, 'rgba(127,214,198,0)'); c.fillStyle = g; c.beginPath(); c.arc(W / 2, CY, R * 1.12, 0, 7); c.fill(); }
    const shape = (o, fill, line, w) => { c.beginPath(); path(o); if (fill) { c.fillStyle = fill; c.fill(); } if (line) { c.strokeStyle = line; c.lineWidth = w; c.stroke(); } };
    shape({ type: 'Sphere' }, C.sea); shape(d3.geoGraticule().step(cam.z > 2.5 ? [5, 5] : [15, 15])(), null, C.grid, 1.5);
    const g = cam.z > 1.8 && this.land.hi || this.land.lo; shape(g.land, C.land, C.coast, 2); shape(g.edge, null, C.border, 1.5);
    const near = (p, r = 1.5) => d3.geoDistance(p, cam.at) < r, k = 2.2 + Math.min(2.4, cam.z * .5); c.fillStyle = C.lamp; c.globalAlpha = .75;
    for (const a of this.lamps) if (near(a)) { const q = P(a); if (q) c.fillRect(q[0] - k / 2, q[1] - k / 2, k, k); } c.globalAlpha = 1;
    const i = this.index(t), now = this.legs[i], line = (a, b, col, w, al) => { c.globalAlpha = al; c.lineCap = 'round'; shape({ type: 'LineString', coordinates: [a, b] }, null, col, w); c.globalAlpha = 1; };
    const done = t >= this.end ? this.legs : this.legs.slice(0, i); for (const l of done) line(l.a, l.b, C.go, mix(3, 4.5, out), mix(.42, .85, out));
    const flying = t >= now.at && t < this.end, p = flying ? ease((t - now.at) / now.for) : 0, spot = flying ? now.path(p) : null;
    if (flying && p > .002) { line(now.a, spot, C.go, 26, .16); line(now.a, spot, C.go, 12, .5); line(now.a, spot, C.hot, 5, 1); }
    for (const q of new Set(done.flatMap(l => [l.f.dep.iata, l.f.arr.iata]))) { const x = LL(q); if (near(x)) this.dot(c, P(x), 6, C.ring); }
    const landed = this.legs[t >= now.at ? i - 1 : i - (now.jump ? 1 : 0)]; if (landed && t < this.end) { const s = (t - landed.at - landed.for) / .7; if (s > 0 && s < 1 && near(landed.b)) { const q = P(landed.b); c.globalAlpha = 1 - s; c.strokeStyle = C.ring; c.lineWidth = 5; c.beginPath(); c.arc(q[0], q[1], 14 + s * 90, 0, 7); c.stroke(); c.globalAlpha = 1; } }
    if (t > INTRO - .6 && t < this.end) { const A = near(now.a) && P(now.a), B = near(now.b) && P(now.b); if (A) this.place(c, A, now.f.dep.iata, 1 - p * .6); if (B) this.place(c, B, now.f.arr.iata, clamp(p * 2.5)); }
    if (flying) { const q = P(spot), e = P(now.path(Math.min(1, p + .01))), s = P(now.path(Math.max(0, p - .01))); this.plane(c, q, Math.atan2(e[1] - s[1], e[0] - s[0]), .8 + .55 * Math.sin(Math.PI * p)); }
    this.panel(c, t, i, now, p, out, intro);
  }
  dot(c, q, r, col) { if (!q) return; c.beginPath(); c.arc(q[0], q[1], r, 0, 7); c.fillStyle = C.sky; c.fill(); c.strokeStyle = col; c.lineWidth = 4; c.stroke(); }
  place(c, q, code, al) { this.dot(c, q, 10, C.ring); c.globalAlpha = al; c.font = F(38); c.textBaseline = 'middle'; const t = ap(code).city, w = c.measureText(t).width, x = clamp(q[0] - w / 2, 30, W - w - 30), y = q[1] + 48; c.lineJoin = 'round'; c.strokeStyle = C.sky; c.lineWidth = 10; c.strokeText(t, x, y); c.fillStyle = C.ink; c.fillText(t, x, y); c.globalAlpha = 1; c.textBaseline = 'alphabetic'; }
  /** A plain paper-dart aircraft of our own, nose along +x. */
  plane(c, q, a, s) { c.save(); c.translate(...q); c.rotate(a); c.scale(s, s); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 24; c.shadowOffsetY = 14; c.beginPath(); c.moveTo(58, 0); c.lineTo(-44, 42); c.lineTo(-24, 0); c.lineTo(-44, -42); c.closePath(); c.fillStyle = C.ink; c.fill(); c.shadowColor = 'transparent'; c.beginPath(); c.moveTo(58, 0); c.lineTo(-44, 42); c.lineTo(-24, 0); c.closePath(); c.fillStyle = '#c5d8d6'; c.fill(); c.restore(); }
  flagAt(c, code, x, y, r) { const i = this.flags.get(code); if (i) c.drawImage(i, x - r, y - r, r * 2, r * 2); }
  text(c, s, x, y, f, col, side = 'left', max) { c.font = f; c.fillStyle = col; c.textAlign = side; c.fillText(s, x, y, max); c.textAlign = 'left'; }
  panel(c, t, i, l, p, out, intro) {
    const g = c.createLinearGradient(0, 1180, 0, 1440); g.addColorStop(0, 'rgba(7,22,27,0)'); g.addColorStop(1, 'rgba(7,22,27,.94)'); c.fillStyle = g; c.fillRect(0, 1180, W, H - 1180);
    const num = n => Math.round(n).toLocaleString('en-GB'), un = this.unit === 'mi' ? .621371 : 1;
    if (intro > 0) { c.globalAlpha = intro * clamp(t / .5); this.text(c, this.title, W / 2, 1520, F(70), C.ink, 'center', 960); this.text(c, this.label, W / 2, 1690, F(150), C.go, 'center', 960); c.globalAlpha = 1; }
    const mid = (1 - intro) * (1 - out);
    if (mid > 0) {
      c.globalAlpha = mid; const A = ap(l.f.dep.iata), B = ap(l.f.arr.iata);
      this.flagAt(c, A.cc, 96, 1412, 32); this.text(c, l.f.dep.iata, 148, 1445, F(92), C.ink); this.text(c, l.f.arr.iata, W - 148, 1445, F(92), C.ink, 'right'); this.flagAt(c, B.cc, W - 96, 1412, 32);
      c.strokeStyle = '#3d6b6e'; c.lineWidth = 4; c.setLineDash([4, 14]); c.beginPath(); c.moveTo(385, 1414); c.lineTo(W - 385, 1414); c.stroke(); c.setLineDash([]); this.plane(c, [mix(400, W - 400, p), 1414], 0, .5);
      const [y, m, d] = localDate(l.f.dep.sched, A.tz).split('-'); this.text(c, `${+d} ${new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, 1))} ${y}`, 64, 1522, F(36, 400), C.soft); this.text(c, airlineName(l.f.al), W - 64, 1522, F(36, 400), C.soft, 'right', 520);
      c.globalAlpha = 1;
    }
    if (out > 0) { c.globalAlpha = out; this.text(c, this.title, 64, 1440, F(54), C.ink, 'left', 620); this.text(c, this.label, W - 64, 1440, F(54), C.go, 'right'); const n = Math.min(this.lands.length, 14); for (let j = 0; j < n; j++) this.flagAt(c, this.lands[j], 92 + j * 68, 1510, 28); c.globalAlpha = 1; }
    const show = 1 - intro; if (show <= 0) return; c.globalAlpha = show; const whole = t >= this.end, n = whole ? this.legs.length : i + (p > .5 ? 1 : 0), km = whole ? this.total : mix(l.before, l.km, p), lands = whole ? this.lands.length : p > .5 ? l.lands : this.legs[i - 1]?.lands || 1;
    [[num(n), n === 1 ? 'flight' : 'flights', 64, 'left'], [num(km * un), this.unit, W / 2, 'center'], [num(lands), lands === 1 ? 'country' : 'countries', W - 64, 'right']].forEach(([a, b, x, s]) => { this.text(c, a, x, 1672, F(88), C.ink, s); this.text(c, b, x, 1722, F(34, 400), C.soft, s); });
    // Progress is our striped windsock, unrolled.
    const x0 = 64, x1 = W - 64, q = clamp((t - INTRO) / (this.end - INTRO)), y = 1796; c.fillStyle = '#17353d'; c.fillRect(x0, y, x1 - x0, 14); for (let x = x0, j = 0; x < mix(x0, x1, q); x += 34, j++) { c.fillStyle = j % 2 ? C.ink : C.go; c.fillRect(x, y, Math.min(34, mix(x0, x1, q) - x), 14); }
    this.text(c, 'Beenary', W / 2, 1870, F(32), C.soft, 'center'); c.globalAlpha = 1;
  }
}
