'use strict'
/** Разбор MusicXML в события модели (без внешних библиотек) */
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const tag = (s, t) => (s.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`)) || [])[1]
function parseMusicXML(xml) {
	if (!/<score-partwise/.test(xml)) throw new Error('Ожидается MusicXML (score-partwise)')
	const part = (xml.match(/<part\s[^>]*>[\s\S]*?<\/part>/) || [''])[0]
	let div = 1
	let bar = 0
	const ev = new Map()
	for (const m of part.match(/<measure[\s\S]*?<\/measure>/g) || []) {
		let t = 0
		let last = 0
		for (const el of m.match(/<(note|backup|forward|attributes)(?:\s[^>]*)?>[\s\S]*?<\/\1>/g) || []) {
			const kind = el.match(/^<(\w+)/)[1]
			if (kind === 'attributes') { div = +(tag(el, 'divisions') || div); continue }
			const d = +(tag(el, 'duration') || 0) / div
			if (kind === 'backup') { t -= d; continue }
			if (kind === 'forward') { t += d; continue }
			if (/<grace/.test(el)) continue
			const on = /<chord\s*\/>/.test(el) ? last : t
			if (on === t && !/<chord\s*\/>/.test(el)) { last = t; t += d }
			const p = tag(el, 'pitch')
			if (!p) continue
			const midi = 12 * (+tag(p, 'octave') + 1) + PC[tag(p, 'step').trim()] + +(tag(p, 'alter') || 0)
			const k = `${bar}:${on.toFixed(3)}`
			if (!ev.has(k)) ev.set(k, { bar, on, p: [], d })
			const e = ev.get(k)
			e.p.push(midi)
			e.d = Math.min(e.d || d, d)
		}
		bar++
	}
	const list = [...ev.values()].sort((a, b) => a.bar - b.bar || a.on - b.on)
	// длительность события — до следующей атаки внутри такта
	list.forEach((e, i) => { const n = list[i + 1]; if (n && n.bar === e.bar) e.d = n.on - e.on })
	return list.map(({ p, d, bar }) => ({ p, d, bar }))
}
module.exports = { parseMusicXML }
