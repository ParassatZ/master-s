'use strict'
/**
 * Интерпретируемая модель сложности домбрового кюя.
 *
 * Вход: события [{ p: [midi, ...], d: длительность в четвертях, bar: номер такта }]
 * 1. Оптимальная аппликатура: динамическое программирование по положению руки.
 * 2. Признаки пяти групп (левая рука, две струны, правая рука, ритм, объём).
 * 3. Индекс 0..10: взвешенное среднее групп; каждая группа — среднее нормированных признаков.
 *
 * Веса групп — неотрицательные, откалиброваны по классам школьной программы (research/weights.py).
 */
const OPEN_LOW = 62 // D4 — нижняя открытая струна в нотной записи
const MAX_FRET = 24
const SPAN = 6 // предельный охват кисти (с большим пальцем), лады
const STRETCH = 0.35 // цена растяжки относительно перемещения кисти
const SKIP = 0.15 // цена пропуска события: одиночный далёкий звук дешевле счесть ошибкой распознавания
const GROUPS = {
	left: ['shift', 'bigShift', 'stretch', 'register'],
	strings: ['independence'],
	right: ['density', 'fast'],
	rhythm: ['rhythmEntropy', 'meterVar'],
	volume: ['length', 'vocabulary'],
}
// Половинное насыщение x/(x+k): k — медиана признака по опорному корпусу (calibration.json)
const CAL = require('./calibration.json')

const TEMPO = [
	[/өте жылдам|presto/i, 168],
	[/жылдам|шапшаң|екпінді|жүрдек|тегеурін|allegro|быстр|скоро/i, 138],
	[/орташа|moderato|умерен/i, 104],
	[/байсалды|сазды|сазбен|кербез|баяу|andante|adagio|медлен|largo/i, 76],
]
function tempoBpm(text) {
	if (typeof text === 'number' && text > 20) return Math.min(text, 260)
	for (const [re, v] of TEMPO) if (re.test(text || '')) return v
	return 112
}

/** Расстояние от порожка до лада в долях мензуры */
const pos = f => 1 - Math.pow(2, -f / 12)

/**
 * Строй: кварта (D–G) или квинта (D–A). Нижняя струна опускается, только если звук ниже D
 * встречается не реже чем в 2% событий: единичные низкие «ноты» — ошибки распознавания.
 */
function tuning(events) {
	const freq = {}
	events.forEach(e => e.p.forEach(p => p < OPEN_LOW && (freq[p] = (freq[p] || 0) + 1)))
	const low = Math.min(OPEN_LOW, ...Object.keys(freq).filter(p => freq[p] >= 0.02 * events.length && p >= OPEN_LOW - 5).map(Number))
	// выбираем интервал строя по тому, какая открытая верхняя струна звучит чаще
	let q4 = 0
	let q5 = 0
	for (const e of events) {
		if (e.p.includes(low + 5)) q4++
		if (e.p.includes(low + 7)) q5++
	}
	return [low, low + (q5 > q4 * 1.5 ? 7 : 5)]
}

/** Варианты расположения события на грифе: [лад нижней струны | null, лад верхней | null] */
function placements(p, [lo, hi]) {
	const ok = f => f >= 0 && f <= MAX_FRET
	const out = []
	if (p.length === 1) {
		if (ok(p[0] - lo)) out.push([p[0] - lo, null])
		if (ok(p[0] - hi)) out.push([null, p[0] - hi])
	} else {
		const [a, b] = [p[0], p[p.length - 1]]
		if (ok(a - lo) && ok(b - hi)) out.push([a - lo, b - hi])
		if (a !== b && ok(b - lo) && ok(a - hi)) out.push([b - lo, a - hi])
	}
	return out
}

/** Минимальная по суммарной работе аппликатура (алгоритм Витерби) с возможностью пропустить событие */
function fingering(events, tun, skip = SKIP) {
	let prev = new Map([[1, { c: 0, back: null }]])
	const layers = []
	const used = []
	events.forEach((e, i) => {
		const cur = new Map()
		for (const pl of placements(e.p, tun)) {
			const fr = pl.filter(f => f > 0)
			const mn = fr.length ? Math.min(...fr) : 0
			const mx = fr.length ? Math.max(...fr) : 0
			if (mx - mn > SPAN + 3) continue
			const from = fr.length ? Math.max(1, mx - SPAN) : 1
			const to = fr.length ? Math.max(1, mn) : MAX_FRET
			for (let h = Math.min(from, to); h <= to; h++) {
				const st = fr.length ? Math.max(0, pos(mx) - pos(h)) / (pos(h + SPAN) - pos(h)) : 0
				const own = STRETCH * st * (pos(h + 1) - pos(h - 1))
				for (const [ph, s] of prev) {
					if (!fr.length && ph !== h) continue // открытые струны не двигают кисть
					const c = s.c + Math.abs(pos(h) - pos(ph)) + own
					const o = cur.get(h)
					if (!o || c < o.c - 1e-12) cur.set(h, { c, back: ph, pl, st })
				}
			}
		}
		for (const [h, s] of prev) {
			const o = cur.get(h)
			if (!o || s.c + skip < o.c - 1e-12) cur.set(h, { c: s.c + skip, back: h, pl: null, st: 0 })
		}
		layers.push(cur)
		used.push(i)
		prev = cur
	})
	if (!layers.length) return []
	let h = [...prev.entries()].reduce((a, b) => (b[1].c < a[1].c ? b : a))[0]
	const path = []
	for (let i = layers.length - 1; i >= 0; i--) {
		const s = layers[i].get(h)
		if (s.pl) path.push({ i: used[i], hand: h, pl: s.pl, stretch: s.st })
		h = s.back
	}
	return path.reverse()
}

const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0)
const entropy = list => {
	const c = {}
	list.forEach(x => (c[x] = (c[x] || 0) + 1))
	return -Object.values(c).reduce((s, n) => s + (n / list.length) * Math.log2(n / list.length), 0)
}

function features(events, { tempo, skip } = {}) {
	const ev = events
		.filter(e => e.p && e.p.length)
		.map(e => ({ ...e, p: [...new Set(e.p)].sort((a, b) => a - b), d: e.d || 0.5 }))
	if (ev.length < 4) return null
	const bpm = tempoBpm(tempo)
	const tun = tuning(ev)
	const path = fingering(ev, tun, skip)
	const sec = (ev.reduce((s, e) => s + e.d, 0) * 60) / bpm
	const moves = path.slice(1).map((s, k) => Math.abs(pos(s.hand) - pos(path[k].hand)))
	const two = path.filter(s => s.pl[0] > 0 && s.pl[1] > 0)
	// независимость голосов: обе струны меняют лад одновременно
	let indep = 0
	for (let k = 1; k < path.length; k++) {
		const [a, b] = [path[k - 1].pl, path[k].pl]
		if (a[0] !== null && a[1] !== null && b[0] !== null && b[1] !== null && a[0] !== b[0] && a[1] !== b[1]) indep++
	}
	const perBar = {}
	ev.forEach(e => (perBar[e.bar || 0] = (perBar[e.bar || 0] || 0) + 1))
	const bars = Object.values(perBar)
	const mb = mean(bars)
	const f = {
		shift: (moves.reduce((a, b) => a + b, 0) / sec) * 100, // % мензуры в секунду
		bigShift: (moves.filter(m => m > 0.1).length / sec) * 60, // скачков в минуту
		stretch: mean(path.map(s => s.stretch)),
		register: mean(path.map(s => Math.max(s.pl[0] || 0, s.pl[1] || 0))),
		fretted2: two.length / path.length,
		independence: indep / path.length,
		density: ev.length / sec,
		fast: ev.filter(e => e.d <= 0.25).length / ev.length,
		rhythmEntropy: entropy(ev.slice(1).map((e, k) => `${ev[k].d}>${e.d}`)),
		meterVar: bars.length > 1 ? Math.sqrt(mean(bars.map(b => (b - mb) ** 2))) / mb : 0,
		length: ev.length,
		vocabulary: entropy(ev.map(e => e.p.join('+'))),
	}
	return { features: f, meta: { bpm, tuning: tun, events: ev.length, placed: path.length, seconds: Math.round(sec) }, path }
}

function score(f, weights) {
	const groups = {}
	const norm = {}
	for (const [g, names] of Object.entries(GROUPS)) {
		names.forEach(n => (norm[n] = f[n] / (f[n] + CAL.half[n] || 1)))
		groups[g] = mean(names.map(n => norm[n]))
	}
	const w = weights || CAL.weights || { left: 1, strings: 1, right: 1, rhythm: 1, volume: 1 }
	const sw = Object.values(w).reduce((a, b) => a + b, 0)
	const index = (10 * Object.entries(groups).reduce((s, [g, v]) => s + v * w[g], 0)) / sw
	return { index, groups, norm }
}

const level = x => (x < CAL.cut[0] ? 'beginner' : x < CAL.cut[1] ? 'intermediate' : 'advanced')

function analyse(events, opt = {}) {
	const r = features(events, opt)
	if (!r) return null
	const s = score(r.features, opt.weights)
	return { index: +s.index.toFixed(2), level: level(s.index), groups: s.groups, features: r.features, meta: r.meta }
}

/** Стартовый уровень ученика: середина каждой зоны шкалы */
const START = { beginner: CAL.cut[0] - 0.5, intermediate: (CAL.cut[0] + CAL.cut[1]) / 2, advanced: CAL.cut[1] + 0.5 }

module.exports = { START, analyse, features, score, fingering, tuning, tempoBpm, pos, level, GROUPS }
