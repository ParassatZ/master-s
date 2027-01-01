'use strict'
const router = require('express').Router()
const multer = require('multer')
const path = require('path')
const crypto = require('crypto')
const pool = require('../db')
const h = require('../lib/h')
const { dirs } = require('../config')
const { authenticateToken, optionalAuth, isAdmin } = require('../middleware/authMiddleware')
const { award } = require('../services/achievements')

const DONE = 80
const upload = multer({
	storage: multer.diskStorage({
		destination: dirs.videos,
		filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(5).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
	}),
	limits: { fileSize: 500 * 1024 * 1024 },
	fileFilter: (req, file, cb) => cb(null, /^video\//.test(file.mimetype)),
})

/** Урок открыт, если предыдущий просмотрен; гость видит первый урок */
async function lessons(userId) {
	const { rows } = await pool.query(
		`SELECT v.*, COALESCE(w.progress, 0) AS progress, COALESCE(w.watched_seconds, 0) AS watched
		 FROM video_lessons v LEFT JOIN video_views w ON w.video_id = v.id AND w.user_id = $1 ORDER BY v.id`,
		[userId || 0]
	)
	return rows.map((v, i) => ({
		id: v.id, order: i + 1, title: v.title, description: v.description || '', thumbnail: v.thumbnail_url || '', videoUrl: v.video_url,
		duration: v.duration, difficulty: v.difficulty, createdAt: v.created_at, views: v.views, likes: v.likes,
		progress: v.progress, watchedSeconds: v.watched, isCompleted: v.progress >= DONE,
		isLocked: i > 0 && rows[i - 1].progress < DONE && v.progress === 0,
	}))
}

router.get('/', optionalAuth, h(async (req, res) => {
	const q = String(req.query.search || '').toLowerCase()
	res.json((await lessons(req.user?.id)).filter(v => !q || `${v.title} ${v.description}`.toLowerCase().includes(q)))
}))

router.get('/:id(\\d+)', authenticateToken, h(async (req, res) => {
	const all = await lessons(req.user.id)
	const i = all.findIndex(v => v.id === +req.params.id)
	if (i < 0) return res.status(404).json({ error: 'Сабақ табылмады' })
	const next = all[i + 1] && { id: all[i + 1].id, title: all[i + 1].title, isLocked: all[i + 1].isLocked }
	if (all[i].isLocked) return res.status(403).json({ error: 'Алдымен алдыңғы сабақты аяқтаңыз', previousId: all[i - 1].id })
	res.json({ ...all[i], next: next || null })
}))

router.get('/:id(\\d+)/progress', authenticateToken, h(async (req, res) => {
	const { rows } = await pool.query('SELECT progress, watched_seconds FROM video_views WHERE user_id = $1 AND video_id = $2', [req.user.id, req.params.id])
	res.json({ progress: rows[0]?.progress || 0, watchedSeconds: rows[0]?.watched_seconds || 0 })
}))

/**
 * Прогресс = доля реально просмотренного времени. Клиент присылает прирост в секундах,
 * сервер не принимает больше, чем могло пройти с прошлой отметки (с запасом на скорость ×2).
 */
router.put('/:id(\\d+)/progress', authenticateToken, h(async (req, res) => {
	const delta = Math.round(Number(req.body.watched))
	if (!(delta >= 0 && delta <= 600)) return res.status(400).json({ error: 'watched: 0–600 секунд' })
	const all = await lessons(req.user.id)
	const v = all.find(x => x.id === +req.params.id)
	if (!v) return res.status(404).json({ error: 'Сабақ табылмады' })
	if (v.isLocked) return res.status(403).json({ error: 'Сабақ жабық' })
	const { rows } = await pool.query(
		`INSERT INTO video_views AS w (user_id, video_id, watched_seconds, progress)
		 VALUES ($1, $2, LEAST($3::int, 20), LEAST(100, ROUND(100.0 * LEAST($3::int, 20) / GREATEST($4::int, 1))))
		 ON CONFLICT (user_id, video_id) DO UPDATE SET
			watched_seconds = LEAST($4::int, w.watched_seconds + LEAST($3::int, CEIL(EXTRACT(EPOCH FROM NOW() - w.updated_at) * 2 + 5)::int)),
			progress = GREATEST(w.progress, LEAST(100, ROUND(100.0 *
				(w.watched_seconds + LEAST($3::int, CEIL(EXTRACT(EPOCH FROM NOW() - w.updated_at) * 2 + 5)::int)) / GREATEST($4::int, 1)))),
			updated_at = NOW()
		 RETURNING progress, watched_seconds`,
		[req.user.id, v.id, delta, v.duration]
	)
	const p = rows[0]
	const completedNow = !v.isCompleted && p.progress >= DONE
	res.json({ progress: p.progress, watchedSeconds: p.watched_seconds, isCompleted: p.progress >= DONE, completedNow, achievements: completedNow ? await award(req.user.id) : [] })
}))

router.put('/:id(\\d+)/view', h(async (req, res) => {
	await pool.query('UPDATE video_lessons SET views = views + 1 WHERE id = $1', [req.params.id])
	res.json({ ok: true })
}))

router.post('/upload', authenticateToken, isAdmin, upload.single('video'), h(async (req, res) => {
	const { title, description, thumbnail_url, duration } = req.body
	if (!req.file || !title || !(+duration > 0)) return res.status(400).json({ error: 'Видео, атауы және ұзақтығы (сек) қажет' })
	const { rows } = await pool.query(
		`INSERT INTO video_lessons (title, description, video_url, thumbnail_url, duration, author_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
		[title, description || '', `/uploads/videos/${req.file.filename}`, thumbnail_url || '', Math.round(+duration), req.user.id]
	)
	res.status(201).json({ video: rows[0] })
}))
router.put('/:id(\\d+)', authenticateToken, isAdmin, h(async (req, res) => {
	const { title, description, duration } = req.body
	const { rows } = await pool.query(
		`UPDATE video_lessons SET title = COALESCE($1, title), description = COALESCE($2, description), duration = COALESCE($3, duration), updated_at = NOW() WHERE id = $4 RETURNING *`,
		[title || null, description ?? null, duration ? Math.round(+duration) : null, req.params.id]
	)
	rows.length ? res.json({ video: rows[0] }) : res.status(404).json({ error: 'Сабақ табылмады' })
}))
router.delete('/:id(\\d+)', authenticateToken, isAdmin, h(async (req, res) => {
	await pool.query('DELETE FROM video_lessons WHERE id = $1', [req.params.id])
	res.json({ message: 'Жойылды' })
}))
module.exports = router
