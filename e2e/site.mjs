/** Сквозная проверка сайта в браузере: путь ученика от регистрации до подбора кюя. */
import { chromium } from 'playwright'
import fs from 'fs'

const URL = process.env.SITE || 'http://localhost:3000'
fs.mkdirSync('screens', { recursive: true })
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['microphone'] })
const page = await ctx.newPage()
const problems = []
page.on('pageerror', e => problems.push(`ошибка на ${page.url()}: ${e.message}`))
page.on('response', r => r.status() >= 500 && problems.push(`${r.status()} ${r.url()}`))
const shot = n => page.screenshot({ path: `screens/${n}.png`, fullPage: true })
const see = (t, o) => page.getByText(t, o).first().waitFor({ timeout: 20000 })
const ok = (c, m) => { if (!c) throw new Error(m); console.log('ok', m) }

try {
	await page.goto(URL)
	await see('Біздің мүмкіндіктер')
	await shot('01-home')

	await page.goto(`${URL}/sheet-music`)
	await page.locator('li h2').first().waitFor()
	ok((await page.locator('li h2').count()) >= 6, 'библиотека показывает кюи')
	await shot('02-library')
	await page.getByLabel('Іздеу').fill('балбыр')
	await see('Балбырауын')
	await page.waitForFunction(() => [...document.querySelectorAll('li h2')].every(h => /балбыр/i.test(h.textContent)))
	ok(true, 'поиск находит «Балбырауын»')
	await page.getByRole('link', { name: 'Қарау' }).first().click()
	await see('Неге мұндай күрделі?')
	await page.waitForFunction(() => { const i = document.querySelector('img[alt$="1-бет"]'); return i && i.complete && i.naturalWidth > 1000 })
	ok(true, 'страница нот показана картинкой')
	await shot('03-piece')

	await page.goto(`${URL}/model`)
	await see('Қаншалықты сенімді?')
	await see('Балбырауын')
	await shot('04-model')

	await page.goto(`${URL}/tuner`)
	await page.getByRole('button', { name: 'Микрофонды қосу' }).click()
	await page.getByRole('button', { name: 'Микрофонды өшіру' }).waitFor()
	ok(true, 'тюнер включает микрофон')
	await shot('05-tuner')

	// регистрация через API сайта и вход в тот же браузер
	const name = `u${Date.now()}`
	const r = await page.evaluate(async n => {
		const post = (u, b) => fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json())
		await post('/api/auth/register', { username: n, email: `${n}@t.kz`, password: 'secret1' })
		const l = await post('/api/auth/login', { email: `${n}@t.kz`, password: 'secret1' })
		localStorage.setItem('jwtToken', l.token)
		localStorage.setItem('auth-storage', JSON.stringify({ state: { user: l.user, token: l.token }, version: 0 }))
		document.cookie = `token=${l.token}; path=/`
		return !!l.token
	}, name)
	ok(r, 'регистрация и вход')

	await page.goto(`${URL}/learn`)
	await see('Сізге арналған күйлер')
	await page.getByRole('button', { name: 'Бастапқы' }).click()
	await shot('06-learn-start')
	await page.getByText('Осы күйден бастау').click()
	await see('Бұл күйді ойнап көрдіңіз бе?')
	await page.getByRole('button', { name: 'Дәл менің деңгейім' }).click()
	await see('Келесі күйді таңдау')
	await shot('07-attempt')
	await page.goto(`${URL}/learn`)
	await see('Алынды')
	ok(true, 'оценка кюя меняет уровень и даёт достижение')

	await page.goto(`${URL}/videos`)
	await see('Кіріспе')
	await shot('08-lessons')
	await page.getByText('Кіріспе').click()
	await page.locator('video').waitFor()
	await page.waitForTimeout(3000)
	ok((await page.getByText('0%').count()) > 0, 'открытие урока не засчитывается как просмотр')
	const played = await page.evaluate(async () => {
		const v = document.querySelector('video')
		v.muted = true
		await v.play()
		await new Promise(r => setTimeout(r, 9000))
		v.pause()
		return v.currentTime
	}).catch(() => 0)
	if (played > 5) {
		await page.waitForTimeout(1500)
		const p = await page.evaluate(async () => (await fetch(location.pathname.replace('/videos', '/api/video-lessons') + '/progress', { headers: { Authorization: `Bearer ${localStorage.jwtToken}` } })).json())
		ok(p.watchedSeconds >= 5 && p.progress < 30, `просмотр ${p.watchedSeconds} с засчитан как ${p.progress}%`)
	} else console.log('пропуск: в этом браузере нет кодека H.264')
	await shot('09-lesson')

	await page.goto(`${URL}/profile`)
	await see('Статистика')
	await shot('10-profile')

	// загрузка PDF: распознавание и расчёт сложности на сервере
	const pdf = fs.readFileSync('../library/sheets/balbyrauyn.pdf').toString('base64')
	const id = await page.evaluate(async b64 => {
		const f = new FormData()
		f.set('title', 'Жүктеу сынағы'); f.set('composer', 'Құрманғазы'); f.set('tempo', 'Жылдам')
		f.set('file', new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'application/pdf' }), 'a.pdf')
		const r = await fetch('/api/sheet-music', { method: 'POST', headers: { Authorization: `Bearer ${localStorage.jwtToken}` }, body: f })
		return (await r.json()).sheet?.id
	}, pdf)
	ok(id, 'PDF загружен')
	let s
	for (let i = 0; i < 60; i++) {
		s = await page.evaluate(i => fetch(`/api/sheet-music/${i}`).then(r => r.json()), id)
		if (['done', 'failed'].includes(s.analysisStatus)) break
		await page.waitForTimeout(3000)
	}
	ok(s.analysisStatus === 'done' && s.difficultyIndex > 0, `сложность скана рассчитана на сервере: ${s.difficultyIndex}`)
	await page.evaluate(i => fetch(`/api/sheet-music/${i}`, { method: 'DELETE', headers: { Authorization: `Bearer ${localStorage.jwtToken}` } }), id)

	await page.setViewportSize({ width: 390, height: 844 })
	for (const [n, u] of [['11-m-home', '/'], ['12-m-library', '/sheet-music'], ['13-m-learn', '/learn'], ['14-m-tuner', '/tuner']]) {
		await page.goto(URL + u)
		await page.waitForTimeout(1500)
		const w = await page.evaluate(() => document.documentElement.scrollWidth)
		ok(w <= 391, `${u} помещается на телефоне (${w}px)`)
		await shot(n)
	}
	ok(!problems.length, `без ошибок в браузере и на сервере ${problems.join('; ')}`)
} catch (e) {
	await shot('99-fail').catch(() => {})
	console.error('ПРОВАЛ:', e.message, problems)
	process.exitCode = 1
}
await browser.close()
