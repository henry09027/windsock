// The share card: one picture of a year, or of everything, in the app's night palette.
/* global d3 */
import { ap, airlineName, ref } from './model.js';
const C = { sky: '#07161b', sea: '#0c252d', land: '#1d4244', coast: '#33686a', lamp: '#ffdf9e', go: '#ff8a2b', hot: '#ffe2c2', ring: '#7fd6c6', ink: '#eef7f4', soft: '#a9c6c5' };
const W = 1080, H = 1350, F = (n, w = 700) => `${w} ${n}px Arial, Helvetica, sans-serif`, LL = c => [ap(c).lon, ap(c).lat];
const picture = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

export async function drawCard({ log: L, name, label, unit, land, lamps }) {
  const cv = document.createElement('canvas'), c = cv.getContext('2d'); cv.width = W; cv.height = H;
  const flags = (await Promise.all(L.lands.slice(0, 9).map(([k]) => picture(`flags/${k.toLowerCase()}.svg`)))).filter(Boolean);
  const text = (t, x, y, f, col = C.ink, side = 'left', max) => { c.font = f; c.fillStyle = col; c.textAlign = side; c.fillText(t, x, y, max); c.textAlign = 'left'; };
  c.fillStyle = C.sky; c.fillRect(0, 0, W, H);

  // Frame the globe on the places flown. Trips that span the whole world get a flat map, so none hides behind it.
  const pts = L.airports.map(([k]) => LL(k)), mid = d3.geoCentroid({ type: 'MultiPoint', coordinates: pts }), at = mid.every(Number.isFinite) ? mid : pts[0], far = Math.max(.06, ...pts.map(p => d3.geoDistance(at, p))), round = far < 1.3, X = W / 2, Y = 520;
  const R = Math.min(3200, Math.max(430, 400 / Math.sin(Math.min(far, 1.3)))), P = round ? d3.geoOrthographic().clipAngle(90).precision(.3).translate([X, Y]).scale(R).rotate([-at[0], -at[1]]).clipExtent([[-20, -20], [W + 20, H]]) : d3.geoNaturalEarth1().precision(.3).fitExtent([[30, 230], [W - 30, 810]], { type: 'Sphere' }), path = d3.geoPath(P, c);
  const shape = (o, fill, line, w) => { c.beginPath(); path(o); if (fill) { c.fillStyle = fill; c.fill(); } if (line) { c.strokeStyle = line; c.lineWidth = w; c.stroke(); } };
  if (round && R < 1400) { const g = c.createRadialGradient(X, Y, R * .97, X, Y, R * 1.13); g.addColorStop(0, 'rgba(127,214,198,.38)'); g.addColorStop(1, 'rgba(127,214,198,0)'); c.fillStyle = g; c.beginPath(); c.arc(X, Y, R * 1.13, 0, 7); c.fill(); }
  const g = (R > 800 && round && land.hi) || land.lo; shape({ type: 'Sphere' }, C.sea); shape(d3.geoGraticule().step([15, 15])(), null, '#13323b', 1.5); if (g) { shape(g.land, C.land, C.coast, 1.5); shape(g.edge, null, '#2a5557', 1.2); }
  const seen = p => !round || d3.geoDistance(p, at) < 1.5; c.fillStyle = C.lamp; c.globalAlpha = .7; for (const a of lamps) if (seen(a)) { const q = P(a); if (q) c.fillRect(q[0] - 1.2, q[1] - 1.2, 2.4, 2.4); } c.globalAlpha = 1;
  c.lineCap = 'round'; const top = L.routes[0]?.[1] || 1;
  for (const [col, w, al] of [[C.go, 20, .14], [C.go, 9, .5], [C.hot, 3.5, 1]]) for (const [k, n] of L.routes) { c.globalAlpha = al; const [a, b] = k.split('–'); shape({ type: 'LineString', coordinates: [LL(a), LL(b)] }, null, col, w * (.75 + .5 * n / top)); } c.globalAlpha = 1;
  const used = L.airports.map(([k]) => LL(k)).filter(seen).map(p => P(p)).map(q => [q[0] - 9, q[1] - 9, 18, 18]); L.airports.forEach(([k], i) => {
    const p = LL(k); if (!seen(p)) return; const q = P(p); c.beginPath(); c.arc(q[0], q[1], 8, 0, 7); c.fillStyle = C.sky; c.fill(); c.strokeStyle = C.ring; c.lineWidth = 4; c.stroke(); if (i >= 14) return;
    // Try right, left, above, then below, and skip the label only if all four are taken.
    c.font = F(30); const w = c.measureText(k).width, hit = (x, y) => x < 24 || x + w > W - 24 || used.some(u => x - 4 < u[0] + u[2] && u[0] < x + w + 4 && y - 18 < u[1] + u[3] && u[1] < y + 18), spot = [[q[0] + 18, q[1]], [q[0] - 18 - w, q[1]], [q[0] - w / 2, q[1] - 34], [q[0] - w / 2, q[1] + 34]].find(z => !hit(...z)); if (!spot) return; const [x, y] = spot; used.push([x - 4, y - 18, w + 8, 36]);
    c.lineJoin = 'round'; c.strokeStyle = C.sky; c.lineWidth = 8; c.strokeText(k, x, y + 11); c.fillStyle = C.ink; c.fillText(k, x, y + 11);
  });
  // Fades, so the words sit on calm ground.
  const fade = (y0, y1, a, b) => { const s = c.createLinearGradient(0, y0, 0, y1); s.addColorStop(0, `rgba(7,22,27,${a})`); s.addColorStop(1, `rgba(7,22,27,${b})`); c.fillStyle = s; c.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)); }; fade(0, 210, .92, 0); fade(700, 880, 0, 1); c.fillStyle = C.sky; c.fillRect(0, 880, W, H - 880);

  text(name ? `${name}’s logbook` : 'My logbook', 64, 112, F(50), C.ink, 'left', 640); text(label, W - 64, 112, F(50), C.go, 'right');
  const km = Math.round(L.dist * (unit === 'mi' ? .621371 : 1)).toLocaleString('en-GB'); text(km, 58, 980, F(150), C.ink, 'left', 800); const w = Math.min(800, c.measureText(km).width); text(unit, 58 + w + 22, 980, F(56), C.go);
  text(`${(L.dist / 40075).toFixed(1)}× around the Earth`, 64, 1034, F(34, 400), C.soft);
  for (let x = 64, j = 0; x < W - 64; x += 34, j++) { c.fillStyle = j % 2 ? '#17353d' : C.go; c.fillRect(x, 1070, Math.min(34, W - 64 - x), 6); }
  const one = (n, a, b) => [n.toLocaleString('en-GB'), n === 1 ? a : b]; [one(L.n, 'flight', 'flights'), one(Math.round(L.air / 36e5), 'hour', 'hours'), one(L.airports.length, 'airport', 'airports'), one(L.countries.length, 'country', 'countries')].forEach(([n, t], i) => { const x = 64 + i * 246; text(n, x, 1156, F(68), C.ink, 'left', 220); text(t, x, 1196, F(30, 400), C.soft); });
  flags.forEach((f, i) => c.drawImage(f, 64 + i * 58, 1240, 48, 48));
  const code = L.airlines[0]?.[0]; if (code) {
    const colour = ref.colours?.[code] || '#35666b', [r, gg, b] = [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16)), t = airlineName(code); c.font = F(32); const tw = Math.min(330, c.measureText(t).width), x = W - 64 - tw - 84;
    c.save(); c.translate(x, 1236); c.scale(1.45, 1.45); const fin = new Path2D('M2 38 19 5q1.5-3 5-3h20q3 0 2.3 3L39 38z'); c.fillStyle = colour; c.fill(fin); c.strokeStyle = 'rgba(238,247,244,.5)'; c.lineWidth = 1; c.stroke(fin); text(code, 26.5, 27, F(15), r * .299 + gg * .587 + b * .114 > 165 ? '#10282c' : '#fff', 'center'); c.restore(); text(t, W - 64, 1276, F(32), C.ink, 'right', 330);
  }
  text('Beenary', W / 2, 1328, F(26), C.soft, 'center');
  return new Promise(ok => cv.toBlob(ok, 'image/png'));
}
