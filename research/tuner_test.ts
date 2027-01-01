/** Точность тюнера на синтезированных звуках: node --experimental-strip-types tuner_test.ts -> tuner.json
 *  Звук: 12 затухающих гармоник; слабая основная частота имитирует микрофон телефона. Реальные записи не использовались. */
import fs from 'fs'
import { cents, detectPitch } from '../frontend/lib/pitch.ts'
const rate = 48000, N = 4096
let s = 7
const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647)
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd())
function tone(f: number, snr: number, weak: boolean) {
	const a = Array.from({ length: 12 }, (_, k) => ((weak && k === 0 ? 0.1 : 1) * (0.5 + rnd())) / (k + 1)), ph = a.map(() => rnd() * 6.283)
	const x = Float32Array.from({ length: N }, (_, i) => a.reduce((v, q, k) => v + q * Math.exp((-i / rate) * (2 + k)) * Math.sin((6.283185307 * f * (k + 1) * i) / rate + ph[k]), 0))
	const p = Math.sqrt(x.reduce((u, v) => u + v * v, 0) / N), e = p / 10 ** (snr / 20)
	return x.map(v => (0.1 * (v + e * gauss())) / p)
}
/** Базовый способ: самый высокий пик спектра (прямое вычисление в диапазоне 70–800 Гц) */
function peak(x: Float32Array) {
	const df = rate / N; let best = 0, m = 0
	for (let k = Math.ceil(70 / df); k * df < 800; k++) {
		let re = 0, im = 0
		for (let i = 0; i < N; i++) { const w = 0.5 - 0.5 * Math.cos((6.283185307 * i) / N); re += w * x[i] * Math.cos((6.283185307 * k * i) / N); im += w * x[i] * Math.sin((6.283185307 * k * i) / N) }
		const v = re * re + im * im
		if (v > m) { m = v; best = k * df }
	}
	return best
}
const out: object[] = []
for (const weak of [false, true]) for (const snr of [40, 20, 10, 5]) {
	const y: number[] = [], f: number[] = []; let miss = 0; const T = 300
	for (let i = 0; i < T; i++) {
		const f0 = (i % 2 ? 146.83 : 196) * 2 ** ((rnd() * 100 - 50) / 1200), x = tone(f0, snr, weak), r = detectPitch(x, rate)
		if (r) y.push(Math.abs(cents(r.freq, f0))); else miss++
		f.push(Math.abs(cents(peak(x), f0)))
	}
	const q = (a: number[], p: number) => !a.length ? null : +[...a].sort((u, v) => u - v)[Math.floor(p * (a.length - 1))].toFixed(2), g = (a: number[]) => +(a.filter(v => v <= 5).length / T).toFixed(3)
	out.push({ weak, snr, yin: { median: q(y, .5), p95: q(y, .95), within5: g(y), none: miss / T }, fft: { median: q(f, .5), p95: q(f, .95), within5: g(f) } })
}
fs.writeFileSync('tuner.json', JSON.stringify(out, null, 1)); console.log(JSON.stringify(out).replaceAll('},{"weak', '},\n{"weak'))
