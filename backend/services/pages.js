'use strict'
/** Страницы PDF картинками: встроенный просмотр PDF не работает в браузерах телефонов. */
const { execFile } = require('child_process')
const path = require('path')
const fs = require('fs')
const { dirs } = require('../config')
const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { timeout: 60000 }, (e, out) => (e ? no(e) : ok(out))))

const count = file => run('pdfinfo', [file]).then(o => +(/^Pages:\s+(\d+)/m.exec(o)?.[1] || 1)).catch(() => 1)

const jobs = new Map()
let chain = Promise.resolve() // по одной странице за раз, чтобы не занять маленький сервер целиком
async function render(name, n) {
	const out = path.join(dirs.pages, `${path.basename(name, '.pdf')}-${n}`)
	if (fs.existsSync(`${out}.png`)) return `${out}.png`
	if (!jobs.has(out)) {
		const job = chain.then(async () => {
			await run('pdftoppm', ['-png', '-gray', '-singlefile', '-f', n, '-l', n, '-scale-to-x', '1400', '-scale-to-y', '-1', path.join(dirs.sheets, name), `${out}.tmp`].map(String))
			fs.renameSync(`${out}.tmp.png`, `${out}.png`)
		})
		chain = job.catch(() => {})
		jobs.set(out, job)
		chain.then(() => jobs.delete(out))
	}
	await jobs.get(out)
	return `${out}.png`
}
const forget = name => fs.readdirSync(dirs.pages).filter(f => f.startsWith(`${path.basename(name, '.pdf')}-`)).forEach(f => fs.rmSync(path.join(dirs.pages, f), { force: true }))
module.exports = { count, render, forget }
