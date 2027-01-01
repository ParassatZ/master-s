'use strict'
const router = require('express').Router()
const multer = require('multer')
const path = require('path')
const crypto = require('crypto')
const fs = require('fs/promises')
const { validationResult } = require('express-validator')
const pool = require('../db')
const h = require('../lib/h')
const { dirs } = require('../config')
const { authenticateToken, optionalAuth } = require('../middleware/authMiddleware')
const { sheetMusicValidation } = require('../validators/sheetMusicValidator')
const { award } = require('../services/achievements')
const analysis = require('../services/analysis')
const pages = require('../services/pages')

const bad = msg => Object.assign(new Error(msg), { status: 400 })
const upload = multer({
	storage: multer.diskStorage({
		destination: dirs.sheets,
		filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(5).toString('hex')}${file.fieldname === 'musicxml' ? '.musicxml' : '.pdf'}`),
	}),
	limits: { fileSize: 15 * 1024 * 1024 },
	fileFilter: (req, file, cb) => {
		const ok = file.fieldname === 'musicxml' ? /\.(musicxml|xml)$/i.test(file.originalname) : file.mimetype === 'application/pdf'
		cb(ok ? null : bad(file.fieldname === 'musicxml' ? 'MusicXML файлы қажет' : 'Тек PDF файлдарға рұқсат'), ok)
	},
}).fields([{ name: 'file', maxCount: 1 }, { name: 'musicxml', maxCount: 1 }])
const rm = f => f && fs.unlink(path.join(dirs.sheets, path.basename(f))).catch(() => {})
const valid = (req, res, next) => {
	const e = validationResult(req)
	return e.isEmpty() ? next() : res.status(400).json({ error: e.array()[0].msg, errors: e.array() })
}

const shape = s => ({
	id: s.id, title: s.title, composer: s.composer, description: s.description || '',
	fileUrl: s.file_path ? `/${s.file_path}` : null, file_path: s.file_path ? `/${s.file_path}` : null,
	difficulty: s.difficulty, difficultyIndex: s.difficulty_index, difficultySource: s.difficulty_source, analysisStatus: s.analysis_status,
	tempo: s.tempo, createdAt: s.created_at, downloads: s.downloads, views: s.views, pages: s.pages,
	authorId: s.user_id, authorName: s.owner_username, owner_username: s.owner_username, isFavorite: !!s.is_favorite, is_favorite: !!s.is_favorite, tags: s.tags || [],
})
const SELECT = `SELECT sm.*, u.username AS owner_username,
	ARRAY(SELECT name FROM sheet_music_tags t WHERE t.sheet_music_id = sm.id) AS tags,
	EXISTS (SELECT 1 FROM favorites f WHERE f.sheet_music_id = sm.id AND f.user_id = $1) AS is_favorite
	FROM sheet_music sm LEFT JOIN users u ON u.id = sm.user_id`
const ORDER = { new: 'sm.created_at DESC, sm.id DESC', easy: 'sm.difficulty_index ASC NULLS LAST, sm.id', hard: 'sm.difficulty_index DESC NULLS LAST, sm.id', title: 'sm.title, sm.id' }

router.get('/', optionalAuth, h(async (req, res) => {
	const limit = Math.min(Math.max(parseInt(req.query.limit) || 12, 1), 100)
	const page = Math.max(parseInt(req.query.page) || 1, 1)
	const par = [req.user?.id || 0]
	const where = []
	if (req.query.search) {
		par.push(`%${String(req.query.search).toLowerCase().replace(/[%_\\]/g, '\\$&')}%`)
		where.push(`(LOWER(sm.title) LIKE $${par.length} OR LOWER(sm.composer) LIKE $${par.length})`)
	}
	if (['beginner', 'intermediate', 'advanced'].includes(req.query.difficulty)) {
		par.push(req.query.difficulty)
		where.push(`sm.difficulty = $${par.length}`)
	}
	const w = where.length ? ` WHERE ${where.join(' AND ')}` : ''
	const total = await pool.query(`SELECT COUNT(*)::int AS n FROM sheet_music sm${w.replace(/\$(\d+)/g, (m, n) => `$${n - 1}`)}`, par.slice(1))
	const { rows } = await pool.query(
		`${SELECT}${w} ORDER BY ${ORDER[req.query.sort] || ORDER.new} LIMIT $${par.length + 1} OFFSET $${par.length + 2}`,
		[...par, limit, (page - 1) * limit]
	)
	res.set('X-Total-Count', String(total.rows[0].n)).json(rows.map(shape))
}))

router.get('/user', authenticateToken, h(async (req, res) => {
	const { rows } = await pool.query(`${SELECT} WHERE sm.user_id = $1 ORDER BY sm.created_at DESC`, [req.user.id])
	res.json(rows.map(shape))
}))

/** Распределение сложности по библиотеке — для страницы модели */
router.get('/difficulty-map', h(async (req, res) => {
	const { rows } = await pool.query(
		`SELECT id, title, composer, difficulty, difficulty_index AS index, difficulty_data->'groups' AS groups
		 FROM sheet_music WHERE difficulty_index IS NOT NULL ORDER BY difficulty_index`
	)
	res.json(rows)
}))

router.get('/:id(\\d+)', optionalAuth, h(async (req, res) => {
	const { rows } = await pool.query(`${SELECT} WHERE sm.id = $2`, [req.user?.id || 0, req.params.id])
	if (!rows.length) return res.status(404).json({ error: 'Нота табылмады' })
	await pool.query('UPDATE sheet_music SET views = views + 1 WHERE id = $1', [req.params.id])
	res.json({ ...shape(rows[0]), difficultyData: rows[0].difficulty_data })
}))

router.get('/:id(\\d+)/page/:n(\\d+)', h(async (req, res) => {
	const { rows } = await pool.query('SELECT file_path, pages FROM sheet_music WHERE id = $1', [req.params.id])
	const n = +req.params.n
	if (!rows[0]?.file_path || n < 1 || n > rows[0].pages) return res.status(404).json({ error: 'Бет табылмады' })
	res.set('Cache-Control', 'public, max-age=86400').sendFile(await pages.render(path.basename(rows[0].file_path), n))
}))

router.get('/:id(\\d+)/download', h(async (req, res) => {
	const { rows } = await pool.query('UPDATE sheet_music SET downloads = downloads + 1 WHERE id = $1 RETURNING title, file_path', [req.params.id])
	if (!rows[0]?.file_path) return res.status(404).json({ error: 'Файл табылмады' })
	res.download(path.join(dirs.sheets, path.basename(rows[0].file_path)), `${rows[0].title.replace(/[\\/:*?"<>|]/g, ' ')}.pdf`)
}))

router.post('/', authenticateToken, (req, res, next) => upload(req, res, e => (e && !e.status && !e.code ? next(bad(e.message)) : next(e))), sheetMusicValidation, valid, h(async (req, res) => {
	const pdf = req.files?.file?.[0]
	const xml = req.files?.musicxml?.[0]
	if (!pdf) return res.status(400).json({ error: 'PDF файлы міндетті' })
	const head = Buffer.alloc(5)
	const fd = await fs.open(pdf.path)
	await fd.read(head, 0, 5, 0)
	await fd.close()
	if (head.toString() !== '%PDF-') {
		await rm(pdf.filename)
		return res.status(400).json({ error: 'Файл PDF емес' })
	}
	const { title, composer, description, tempo, tags } = req.body
	const manual = ['beginner', 'intermediate', 'advanced'].includes(req.body.difficulty) ? req.body.difficulty : null
	const { rows } = await pool.query(
		`INSERT INTO sheet_music (title, composer, description, tempo, file_path, difficulty, analysis_status, user_id, pages)
		 VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $8) RETURNING *`,
		[title, composer, description || '', tempo || null, `uploads/sheet_music/${pdf.filename}`, manual || 'intermediate', req.user.id, Math.min(await pages.count(pdf.path), 200)]
	)
	const id = rows[0].id
	for (const t of [].concat(tags || []).map(t => String(t).trim()).filter(Boolean).slice(0, 10))
		await pool.query('INSERT INTO sheet_music_tags (sheet_music_id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, t.slice(0, 100)])
	let result = null
	if (xml) {
		try {
			result = await analysis.fromMusicXML(id, xml.path, tempo)
		} catch (e) {
			console.warn('MusicXML:', e.message)
		}
		await rm(xml.filename)
	}
	if (!result) analysis.enqueue(id)
	res.status(201).json({ message: 'Нота қосылды', sheet: shape({ ...rows[0], owner_username: req.user.username }), achievements: await award(req.user.id) })
}))

const own = h(async (req, res, next) => {
	const { rows } = await pool.query('SELECT * FROM sheet_music WHERE id = $1', [req.params.id])
	if (!rows.length) return res.status(404).json({ error: 'Нота табылмады' })
	if (rows[0].user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Құқық жоқ' })
	req.sheet = rows[0]
	next()
})
router.put('/:id(\\d+)', authenticateToken, own, sheetMusicValidation, valid, h(async (req, res) => {
	const { title, composer, description } = req.body
	const { rows } = await pool.query('UPDATE sheet_music SET title = $1, composer = $2, description = $3, updated_at = NOW() WHERE id = $4 RETURNING *', [title, composer, description || '', req.params.id])
	res.json({ message: 'Жаңартылды', sheet: shape(rows[0]) })
}))
router.post('/:id(\\d+)/analyse', authenticateToken, own, h(async (req, res) => {
	await pool.query("UPDATE sheet_music SET analysis_status = 'pending' WHERE id = $1", [req.params.id])
	analysis.enqueue(+req.params.id)
	res.status(202).json({ status: 'pending' })
}))
router.delete('/:id(\\d+)', authenticateToken, own, h(async (req, res) => {
	await pool.query('DELETE FROM sheet_music WHERE id = $1', [req.params.id])
	await rm(req.sheet.file_path)
	if (req.sheet.file_path) pages.forget(path.basename(req.sheet.file_path))
	res.json({ message: 'Жойылды' })
}))
module.exports = router
