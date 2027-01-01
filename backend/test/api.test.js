'use strict'
/** Сквозные проверки API. Нужна пустая база: TEST_DATABASE_URL */
const test = require('node:test')
const assert = require('node:assert/strict')
const os = require('os')
const fs = require('fs')
const path = require('path')

const url = process.env.TEST_DATABASE_URL
if (!url) test('API (пропущено: нет TEST_DATABASE_URL)', { skip: true }, () => {})
else {
	Object.assign(process.env, { DATABASE_URL: url, DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'dm-')), JWT_SECRET: 'test', OMR_ENABLED: 'false' })
	const pool = require('../db')
	const app = require('../app')
	const { streakOf } = require('../services/achievements')
	let srv, base, token, other
	const call = async (m, p, body, t = token, raw) => {
		const r = await fetch(base + p, { method: m, headers: { ...(raw ? {} : { 'Content-Type': 'application/json' }), ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: raw || (body && JSON.stringify(body)) })
		return { s: r.status, h: r.headers, b: await r.json().catch(() => null) }
	}
	test.before(async () => {
		await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
		await require('../seed').seed()
		srv = app.listen(0)
		base = `http://127.0.0.1:${srv.address().port}/api`
		for (const n of ['aidar', 'dana']) {
			assert.equal((await call('POST', '/auth/register', { username: n, email: `${n}@t.kz`, password: 'secret1' }, null)).s, 200)
			const r = await call('POST', '/auth/login', { email: `${n}@t.kz`, password: 'secret1' }, null)
			n === 'aidar' ? (token = r.b.token) : (other = r.b.token)
		}
	})
	test.after(async () => { srv.close(); await pool.end() })

	test('повторное наполнение не дублирует библиотеку', async () => {
		const n = async () => (await pool.query('SELECT COUNT(*)::int AS n FROM sheet_music')).rows[0].n
		const a = await n()
		assert.ok(a > 0)
		await require('../seed').seed()
		assert.equal(await n(), a)
	})
	test('библиотека: поиск, фильтр, сортировка, общее число', async () => {
		const r = await call('GET', '/sheet-music?limit=100&sort=easy', null, null)
		const x = r.b.map(s => s.difficultyIndex).filter(v => v != null)
		assert.deepEqual(x, [...x].sort((a, b) => a - b))
		assert.equal(+r.h.get('x-total-count') >= r.b.length, true)
		const f = await call('GET', `/sheet-music?search=${encodeURIComponent('балбыр')}`, null, null)
		assert.ok(f.b.length && f.b.every(s => /балбыр/i.test(s.title)))
		assert.equal((await call('GET', '/sheet-music?search=%25', null, null)).b.length, 0)
	})
	test('урок: открытие не засчитывает просмотр, перемотка тоже', async () => {
		const l = (await call('GET', '/video-lessons')).b
		assert.equal(l[0].isLocked, false)
		assert.equal(l[1].isLocked, true)
		assert.equal((await call('GET', `/video-lessons/${l[0].id}`)).b.progress, 0)
		assert.equal((await call('GET', `/video-lessons/${l[1].id}`)).s, 403)
		// попытка сразу приписать 600 секунд ограничивается прошедшим временем
		const p = (await call('PUT', `/video-lessons/${l[0].id}/progress`, { watched: 600 })).b
		assert.ok(p.progress < 80, `progress ${p.progress}`)
		assert.equal((await call('PUT', `/video-lessons/${l[0].id}/progress`, { watched: -5 })).s, 400)
	})
	test('урок: просмотр открывает следующий и даёт достижение', async () => {
		const l = (await call('GET', '/video-lessons')).b
		await pool.query("UPDATE video_views SET updated_at = NOW() - INTERVAL '10 minutes' WHERE video_id = $1", [l[0].id])
		const r = (await call('PUT', `/video-lessons/${l[0].id}/progress`, { watched: l[0].duration })).b
		assert.equal(r.completedNow, true)
		assert.ok(r.achievements.some(a => a.code === 'first_lesson'))
		assert.equal((await call('GET', '/video-lessons')).b[1].isLocked, false)
	})
	test('подбор: рекомендации около целевой сложности, оценка меняет уровень', async () => {
		assert.equal((await call('PUT', '/learning/level', { level: 'beginner' })).s, 200)
		const a = (await call('GET', '/learning/recommendations')).b
		assert.ok(a.items.length)
		const d = a.items.map(i => Math.abs(i.index - a.target))
		assert.deepEqual(d, [...d].sort((x, y) => x - y))
		const id = a.items[0].id
		const r = (await call('POST', '/learning/attempts', { sheetMusicId: id, rating: 2 })).b
		assert.ok(r.skill > r.skillBefore)
		assert.ok(r.achievements.some(x => x.code === 'first_kui'))
		assert.equal((await call('POST', '/learning/attempts', { sheetMusicId: id, rating: 2 })).s, 429)
		assert.ok(!(await call('GET', '/learning/recommendations')).b.items.some(i => i.id === id))
		assert.equal((await call('PUT', '/learning/level', { level: 'advanced' })).s, 409)
		assert.equal((await call('POST', '/learning/attempts', { sheetMusicId: id, rating: 9 })).s, 400)
	})
	test('загрузка: только настоящий PDF, сложность приходит из MusicXML', async () => {
		const form = (name, data, xml) => {
			const f = new FormData()
			f.set('title', 'Сынақ')
			f.set('composer', 'Автор')
			f.set('file', new Blob([data], { type: 'application/pdf' }), name)
			if (xml) f.set('musicxml', new Blob([xml]), 'a.musicxml')
			return f
		}
		assert.equal((await call('POST', '/sheet-music', null, token, form('a.pdf', 'not a pdf'))).s, 400)
		const n = (s, o) => `<note><pitch><step>${s}</step><octave>${o}</octave></pitch><duration>1</duration></note>`
		const xml = `<score-partwise><part id="P1">${'<measure>'.concat(['D', 'E', 'F', 'G', 'A', 'B', 'A', 'G'].map(s => n(s, 4)).join(''), '</measure>').repeat(12)}</part></score-partwise>`
		const r = await call('POST', '/sheet-music', null, token, form('a.pdf', '%PDF-1.4 x', xml))
		assert.equal(r.s, 201)
		const s = (await call('GET', `/sheet-music/${r.b.sheet.id}`)).b
		assert.equal(s.analysisStatus, 'done')
		assert.ok(s.difficultyIndex > 0)
		assert.equal((await call('DELETE', `/sheet-music/${s.id}`, null, other)).s, 403)
		assert.equal((await call('DELETE', `/sheet-music/${s.id}`)).s, 200)
	})
	test('страницы нот отдаются картинкой, лишней страницы нет', async () => {
		const s = (await call('GET', '/sheet-music?limit=1')).b[0]
		const r = await fetch(`${base}/sheet-music/${s.id}/page/1`)
		if (r.status === 500) return // на машине нет poppler: сайт покажет PDF
		assert.equal(r.headers.get('content-type'), 'image/png')
		assert.equal((await fetch(`${base}/sheet-music/${s.id}/page/${s.pages + 1}`)).status, 404)
	})
	test('комментарии: ответы, чужое не удалить, частота ограничена', async () => {
		const id = (await call('GET', '/sheet-music?limit=1')).b[0].id
		const c = (await call('POST', '/comments', { contentType: 'sheet_music', contentId: id, content: 'Керемет!' })).b.comment
		await call('POST', '/comments', { contentType: 'sheet_music', contentId: id, parentId: c.id, content: 'Рақмет' }, other)
		const t = (await call('GET', `/comments/sheet_music/${id}`)).b
		assert.equal(t[0].replies.length, 1)
		assert.equal((await call('DELETE', `/comments/${c.id}`, null, other)).s, 403)
		await call('POST', '/comments', { contentId: id, content: '2' })
		assert.equal((await call('POST', '/comments', { contentId: id, content: '3' })).s, 429)
		assert.equal((await call('DELETE', `/comments/${c.id}`)).s, 200)
	})
	test('доступ: без токена 401, чужие инструменты закрыты', async () => {
		for (const p of ['/favorites', '/learning/me', '/auth/profile']) assert.equal((await call('GET', p, null, null)).s, 401)
		assert.equal((await call('GET', '/debug/check-db?key=dombyra2024', null, null)).s, 404)
		assert.equal((await call('GET', '/auth/run-migration', null, null)).s, 404)
		assert.equal((await call('DELETE', '/video-lessons/1')).s, 403)
	})
	test('серия дней считается без пропусков', () => {
		assert.equal(streakOf(['2027-01-01', '2026-12-31', '2026-12-30', '2026-12-28'], '2027-01-01'), 3)
		assert.equal(streakOf(['2026-12-31'], '2027-01-01'), 1)
		assert.equal(streakOf(['2026-12-29'], '2027-01-01'), 0)
	})
}
