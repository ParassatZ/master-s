/** Определение высоты звука методом YIN (de Cheveigné, Kawahara, 2002) */
export function detectPitch(buf: Float32Array, rate: number, fMin = 70, fMax = 800): { freq: number; clarity: number } | null {
	let rms = 0
	for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i]
	if (Math.sqrt(rms / buf.length) < 0.008) return null
	const tMin = Math.floor(rate / fMax)
	const tMax = Math.min(Math.floor(rate / fMin), buf.length >> 1)
	const n = buf.length - tMax
	const d = new Float32Array(tMax + 1)
	let sum = 0
	d[0] = 1
	for (let t = 1; t <= tMax; t++) {
		let s = 0
		for (let i = 0; i < n; i++) {
			const x = buf[i] - buf[i + t]
			s += x * x
		}
		sum += s
		d[t] = sum ? (s * t) / sum : 1
	}
	let t = tMin
	while (t <= tMax && d[t] >= 0.15) t++
	if (t > tMax) return null
	while (t + 1 <= tMax && d[t + 1] < d[t]) t++
	// параболическое уточнение минимума
	const [a, b, c] = [d[t - 1], d[t], d[Math.min(t + 1, tMax)]]
	const k = a + c - 2 * b
	const shift = k ? (a - c) / (2 * k) : 0
	return { freq: rate / (t + shift), clarity: 1 - b }
}
export const cents = (f: number, target: number) => 1200 * Math.log2(f / target)
