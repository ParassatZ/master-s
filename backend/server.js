'use strict'
const app = require('./app')
const pool = require('./db')
const { port } = require('./config')
const { createTables } = require('./schema-create')

async function start() {
	for (let i = 1; ; i++) {
		try {
			await createTables()
			break
		} catch (e) {
			if (i >= 15) throw e
			console.log(`База недоступна (${e.code || e.message}), попытка ${i}`)
			await new Promise(r => setTimeout(r, 2000))
		}
	}
	if (process.env.SEED === 'true') await require('./seed').seed()
	await require('./services/analysis').resume()
	const srv = app.listen(port, () => console.log(`API: порт ${port}`))
	for (const s of ['SIGTERM', 'SIGINT'])
		process.on(s, () => srv.close(() => pool.end().then(() => process.exit(0))))
}
start().catch(e => {
	console.error('Сервер не запущен:', e)
	process.exit(1)
})
