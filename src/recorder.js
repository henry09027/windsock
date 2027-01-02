// Writes a film to an MP4, faster than real time where the browser has a video encoder.
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
async function pick(width, height, framerate) {
  if (!globalThis.VideoEncoder) return null;
  for (const [codec, name] of [['avc1.640028', 'avc'], ['avc1.4d0028', 'avc'], ['avc1.42e028', 'avc'], ['vp09.00.40.08', 'vp9']]) { const config = { codec, width, height, framerate, bitrate: 6e6 }; try { if ((await VideoEncoder.isConfigSupported(config)).supported) return { config, name }; } catch { /* next */ } }
  return null;
}
/** `draw(seconds)` paints `canvas`. Returns a Blob, or null if `stopped()` turns true. */
export async function record(canvas, draw, seconds, { fps = 30, onProgress = () => {}, stopped = () => false } = {}) {
  const { width, height } = canvas, v = await pick(width, height, fps); if (!v) return live(canvas, draw, seconds, onProgress, stopped);
  const target = new ArrayBufferTarget(), mux = new Muxer({ target, video: { codec: v.name, width, height, frameRate: fps }, fastStart: 'in-memory' }); let bad = null;
  const enc = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: e => { bad = e; } }); enc.configure(v.config);
  const n = Math.ceil(seconds * fps);
  for (let i = 0; i < n; i++) {
    if (stopped()) { enc.close(); return null; } if (bad) throw bad;
    draw(i / fps); const f = new VideoFrame(canvas, { timestamp: Math.round(i / fps * 1e6), duration: Math.round(1e6 / fps) }); enc.encode(f, { keyFrame: i % (fps * 2) === 0 }); f.close();
    if (i % 4 === 0) { onProgress(i / n); await new Promise(r => setTimeout(r)); } while (enc.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 8));
  }
  await enc.flush(); if (bad) throw bad; mux.finalize(); enc.close(); return new Blob([target.buffer], { type: 'video/mp4' });
}
function live(canvas, draw, seconds, onProgress, stopped) {
  const type = ['video/mp4', 'video/webm'].find(t => globalThis.MediaRecorder?.isTypeSupported(t)); if (!type || !canvas.captureStream) return Promise.reject(new Error('unsupported'));
  return new Promise((ok, no) => { const r = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 6e6 }), parts = []; let gone = false; r.ondataavailable = e => parts.push(e.data); r.onerror = no; r.onstop = () => ok(gone ? null : new Blob(parts, { type }));
    const t0 = performance.now(), step = () => { const t = (performance.now() - t0) / 1000; gone = stopped(); if (gone || t >= seconds) return r.stop(); draw(t); onProgress(t / seconds); requestAnimationFrame(step); }; draw(0); r.start(500); step(); });
}
