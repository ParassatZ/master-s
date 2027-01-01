'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { analyse, fingering, tuning, features } = require('../services/difficulty/engine')
const { parseMusicXML } = require('../services/difficulty/musicxml')
const { pSuccess, update, targetDifficulty, TARGET } = require('../services/difficulty/adaptive')

const seq = (ps, d = 0.5) => ps.map((p, i) => ({ p, d, bar: i >> 2 }))
const rep = (a, n) => Array.from({ length: n }, () => a).flat()

test('открытые струны не требуют движения руки', () => {
	const e = seq(rep([[62, 67]], 32))
	assert.deepEqual(tuning(e), [62, 67])
	const r = features(e).features
	assert.equal(r.shift, 0)
	assert.equal(r.fretted2, 0)
})
test('аппликатура выбирает позицию, в которой рука остаётся на месте', () => {
	const e = seq(rep([[62, 69], [64, 69], [65, 70]], 8))
	const p = fingering(e, [62, 67])
	assert.equal(p.length, e.length)
	assert.equal(new Set(p.map(x => x.hand)).size, 1)
})
test('быстрее, длиннее и с большими скачками — сложнее', () => {
	const near = seq(rep([[62, 69], [64, 69], [65, 70], [64, 69]], 20))
	const far = seq(rep([[62, 69], [74, 81], [65, 70], [76, 81]], 20))
	const d = x => analyse(x.e, { tempo: x.t }).index
	assert.ok(d({ e: near, t: 160 }) > d({ e: near, t: 80 }))
	assert.ok(analyse(far).groups.left > analyse(near).groups.left)
	assert.ok(d({ e: [...near, ...near], t: 112 }) > d({ e: near, t: 112 }))
})
test('одиночный ошибочный звук не превращается в скачок руки', () => {
	const e = seq(rep([[62, 69], [64, 69], [65, 70], [64, 69]], 20))
	const bad = e.map((x, i) => (i % 20 === 7 ? { ...x, p: [88] } : x))
	assert.ok(features(bad).features.shift < 1.2 * features(e).features.shift + 0.1)
	assert.ok(features(bad, { skip: 9 }).features.shift > 2 * features(bad).features.shift)
})
test('индекс ограничен шкалой 0–10, а слишком короткий фрагмент не оценивается', () => {
	assert.equal(analyse(seq([[62], [64]])), null)
	const r = analyse(seq(rep([[62, 69], [80, 86], [63, 75]], 300), 0.125), { tempo: 200 })
	assert.ok(r.index > 0 && r.index <= 10)
})
test('MusicXML: аккорды и два голоса собираются в одно событие', () => {
	const n = (s, o, x = '') => `<note>${x}<pitch><step>${s}</step><octave>${o}</octave></pitch><duration>1</duration></note>`
	const xml = `<score-partwise><part id="P1"><measure><attributes><divisions>2</divisions></attributes>${n('D', 4)}${n('A', 4, '<chord/>')}${n('E', 4)}<backup><duration>1</duration></backup>${n('B', 4)}</measure></part></score-partwise>`
	const e = parseMusicXML(xml)
	assert.deepEqual(e.map(x => x.p), [[62, 69], [64, 71]])
	assert.equal(e[0].d, 0.5)
	assert.throws(() => parseMusicXML('<html/>'))
})
test('адаптивная модель: успех повышает уровень, неудача снижает, цель соответствует 70%', () => {
	assert.ok(update(4, 4, 2, 0) > 4)
	assert.ok(update(4, 4, 0, 0) < 4)
	assert.ok(Math.abs(pSuccess(5, targetDifficulty(5)) - TARGET) < 1e-9)
	assert.ok(update(0, 9, 0, 0) >= 0 && update(10, 0, 2, 0) <= 10)
})
