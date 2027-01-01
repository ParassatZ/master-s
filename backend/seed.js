'use strict'
/** Наполняет пустую базу библиотекой из папки library. Повторный запуск ничего не дублирует. */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const bcrypt = require('bcryptjs')
const pool = require('./db')
const { dirs } = require('./config')
const { createTables } = require('./schema-create')

const LIB = process.env.LIBRARY_DIR || path.join(__dirname, '..', 'library')
const read = f => (fs.existsSync(path.join(LIB, f)) ? JSON.parse(fs.readFileSync(path.join(LIB, f), 'utf8')) : [])
const copy = (from, to) => !fs.existsSync(to) && fs.copyFileSync(from, to)

async function seed() {
	await createTables()
	// служебный владелец библиотеки: войти под ним нельзя, пароль случайный
	const { rows: [u] } = await pool.query(
		`INSERT INTO users (username, email, password) VALUES ('Dombra Master', 'library@dombra-master.local', $1)
		 ON CONFLICT (username) DO UPDATE SET username = EXCLUDED.username RETURNING id`,
		[await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10)]
	)
	if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD)
		await pool.query(
			`INSERT INTO users (username, email, password, role) VALUES ($1, $2, $3, 'admin') ON CONFLICT DO NOTHING`,
			[process.env.ADMIN_USERNAME || 'admin', process.env.ADMIN_EMAIL, await bcrypt.hash(process.env.ADMIN_PASSWORD, 10)]
		)
	let sheets = 0
	// library/channel — необязательный пакет нот, в открытый репозиторий он не входит
	const all = [...read('catalog.json').map(s => ({ ...s, dir: 'sheets' })), ...read('channel/catalog.json').map(s => ({ ...s, dir: 'channel' }))]
	for (const s of all) {
		const has = await pool.query('SELECT 1 FROM sheet_music WHERE title = $1 AND composer = $2', [s.title, s.composer])
		if (has.rowCount || !fs.existsSync(path.join(LIB, s.dir, s.file))) continue
		copy(path.join(LIB, s.dir, s.file), path.join(dirs.sheets, s.file))
		const d = s.difficulty
		await pool.query(
			`INSERT INTO sheet_music (title, composer, tempo, file_path, pages, user_id, difficulty, difficulty_index, difficulty_data, difficulty_source, analysis_status)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
			[s.title, s.composer, s.tempo || null, `uploads/sheet_music/${s.file}`, s.pages || 1, u.id, d?.level || 'intermediate', d?.index ?? null,
				d ? JSON.stringify({ groups: d.groups, features: d.features, meta: d.meta }) : null, d ? 'omr' : 'manual', d ? 'done' : 'failed']
		)
		sheets++
	}
	let lessons = 0
	for (const l of read('lessons.json')) {
		const url = `/uploads/videos/${l.file}`
		const has = await pool.query('SELECT 1 FROM video_lessons WHERE video_url = $1', [url])
		if (has.rowCount || !fs.existsSync(path.join(LIB, 'videos', l.file))) continue
		copy(path.join(LIB, 'videos', l.file), path.join(dirs.videos, l.file))
		await pool.query('INSERT INTO video_lessons (title, description, video_url, duration, author_id) VALUES ($1, $2, $3, $4, $5)', [l.title, l.description, url, l.duration, u.id])
		lessons++
	}
	console.log(`Библиотека: добавлено нот ${sheets}, уроков ${lessons}`)
}
module.exports = { seed }
if (require.main === module) seed().then(() => pool.end()).catch(e => { console.error(e); process.exit(1) })
