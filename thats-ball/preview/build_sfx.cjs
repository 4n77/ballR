// Packs the sound clips into sfx.mp3 and prints where each one starts. All clips are CC0 (see ../DATA_SOURCES.md).
// Usage: node build_sfx.cjs <cc0-public-domain-sounds> <free-sfx-library>   (needs playwright and @breezystack/lamejs)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const [, , LAV, ROB, LAME = require.resolve('@breezystack/lamejs/dist/lamejs.iife.js')] = process.argv;
const W = LAV + '/40-cc0-water-splash-slime-sfx/', F = LAV + '/warfork-cc0/sounds/world/', K = LAV + '/kenney_impactsounds/Audio/', Z = ROB + '/sounds/soundkit/sfx/', R = ROB + '/sounds/redeclipse-ambience/';
// name: [file, from, to (seconds), peak, loop]
const CLIPS = {
  in: [F + 'water_in.ogg', 0, 1.07, .9], out: [F + 'water_out.ogg', 0, .68, .8], plunge: [W + 'splash_04.ogg', 0, 1.01, .95], splash: [W + 'splash_08.ogg', 0, .69, .9], splish: [W + 'splash_07.ogg', 0, 1.26, .9],
  b1: [W + 'bubble_01.ogg', .03, .62, .9], b2: [W + 'bubble_02.ogg', .02, .33, .9], b3: [W + 'bubble_03.ogg', .03, .55, .9],
  bell: [K + 'impactBell_heavy_001.ogg', 0, 1.74, .9], thud: [K + 'impactSoft_heavy_000.ogg', 0, .5, .95], gong: [LAV + '/100-CC0-SFX/gong_01.ogg', 0, 1.42, .9],
  crowd: [Z + 'stadium-crowd-applause.wav', 0, 5.8, .9], buzz: [Z + 'sports-buzzer.wav', .7, 3.1, .9],
  lap: [LAV + '/100-cc0-sfx-2/sfx100v2_loop_water_01.ogg', 0, 6.37, .8, 1], under: [F + 'underwater.ogg', 0, 4.23, .8, 1], fizz: [W + 'loop_bubbles_02.ogg', 0, 7.33, .8, 1], deep: [R + 'eerie_ambience.ogg', 4, 14, .8, 1],
};
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  await p.addScriptTag({ path: LAME });
  const files = Object.fromEntries(Object.entries(CLIPS).map(([n, c]) => [n, [fs.readFileSync(c[0]).toString('base64'), ...c.slice(1)]]));
  const out = await p.evaluate(async files => {
    const SR = 44100, GAP = .12, PAD = .12, FADE = .35, all = [], at = {}; let len = Math.round(GAP * SR); all.push(new Float32Array(len));
    const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    for (const [n, [b64, from, to, peak, loop]] of Object.entries(files)) {
      const a = await new OfflineAudioContext(1, SR, SR).decodeAudioData(bytes(b64).buffer), A = Math.round(from * SR), Z = Math.min(a.length, Math.round(to * SR));
      let x = new Float32Array(Z - A); for (let c = 0; c < a.numberOfChannels; c++) { const d = a.getChannelData(c); for (let i = A; i < Z; i++) x[i - A] += d[i] / a.numberOfChannels }
      if (loop) { // blend the tail into the head, then add a little of each end so a decoder's offset does not matter
        const f = Math.round(FADE * SR), L = x.length - f, y = x.slice(0, L); for (let i = 0; i < f; i++) { const t = i / f; y[i] = x[i] * Math.sqrt(t) + x[L + i] * Math.sqrt(1 - t) }
        const q = Math.round(PAD * SR); x = new Float32Array(L + 2 * q); for (let i = 0; i < x.length; i++) x[i] = y[(i - q + L) % L];
        at[n] = [(len + q) / SR, L / SR, 1];
      } else { const f = Math.round(.03 * SR); for (let i = 0; i < f; i++) x[x.length - 1 - i] *= i / f; at[n] = [len / SR, x.length / SR] }
      let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] *= peak / m;
      all.push(x, new Float32Array(Math.round(GAP * SR))); len += x.length + Math.round(GAP * SR);
    }
    const pcm = new Int16Array(len); let o = 0; for (const x of all) { for (let i = 0; i < x.length; i++) pcm[o + i] = x[i] * 32000; o += x.length }
    const enc = new lamejs.Mp3Encoder(1, SR, 80), parts = []; for (let i = 0; i < len; i += 1152) parts.push(...enc.encodeBuffer(pcm.subarray(i, i + 1152))); parts.push(...enc.flush());
    // Measure how far the decoder shifts everything
    const d = (await new OfflineAudioContext(1, SR, SR).decodeAudioData(Uint8Array.from(parts).buffer)).getChannelData(0); let best = 0, off = 0; const s = Math.round(at.thud[0] * SR);
    for (let k = -200; k < 3000; k++) { let c = 0; for (let i = 0; i < 3000; i++) c += pcm[s + i] * (d[s + i + k] || 0); if (c > best) { best = c; off = k } }
    let bin = ''; for (const v of parts) bin += String.fromCharCode(v & 255); return { mp3: btoa(bin), at, off: off / SR, secs: len / SR };
  }, files);
  fs.writeFileSync(path.join(__dirname, 'sfx.mp3'), Buffer.from(out.mp3, 'base64'));
  const r = v => Math.round(v * 1e4) / 1e4;
  console.log('shift', out.off, 'length', out.secs, 'bytes', fs.statSync(path.join(__dirname, 'sfx.mp3')).size);
  console.log('const CLIP=' + JSON.stringify(Object.fromEntries(Object.entries(out.at).map(([n, [s, l, k]]) => [n, k ? [r(s + out.off), r(l), 1] : [r(s + out.off), r(l)]]))) + ';');
  await b.close();
})();
