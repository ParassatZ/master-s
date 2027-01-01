'use strict'
const router = require('express').Router()
const pool = require('../db')
const h = require('../lib/h')
const { authenticateToken } = require('../middleware/authMiddleware')
const { stats, award, list } = require('../services/achievements')
const { pSuccess, update, targetDifficulty } = require('../services/difficulty/adaptive')
const { level, START } = require('../services/difficulty/engine')

router.use(authenticateToken)

router.get('/me', h(async (req, res) => {
	const s = await stats(req.user.id)
	const { rows } = await pool.query(
		`SELECT a.created_at AS at, a.rating, a.skill_after AS skill, s.id, s.title, a.difficulty_index AS index
		 FROM practice_attempts a JOIN sheet_music s ON s.id = a.sheet_music_id WHERE a.user_id = $1 ORDER BY a.created_at DESC LIMIT 30`,
		[req.user.id]
	)
	res.json({ stats: { ...s, level: level(s.skill) }, achievements: await list(req.user.id, s), history: rows.reverse() })
}))

/** Стартовая самооценка — только пока нет попыток */
router.put('/level', h(async (req, res) => {
	const skill = START[req.body.level]
	if (skill === undefined) return res.status(400).json({ error: 'beginner | intermediate | advanced' })
	const r = await pool.query('UPDATE users SET skill = $1 WHERE id = $2 AND NOT EXISTS (SELECT 1 FROM practice_attempts WHERE user_id = $2)', [skill, req.user.id])
	r.rowCount ? res.json({ skill }) : res.status(409).json({ error: 'Деңгей енді нәтижелер бойынша есептеледі' })
}))

/** Кюи, ближайшие к целевой вероятности успеха; освоенные уходят, трудные вернутся позже */
router.get('/recommendations', h(async (req, res) => {
	const { rows: [u] } = await pool.query('SELECT skill FROM users WHERE id = $1', [req.user.id])
	const target = targetDifficulty(u.skill)
	const { rows } = await pool.query(
		`SELECT s.id, s.title, s.composer, s.difficulty, s.difficulty_index AS index, s.difficulty_data->'groups' AS groups
		 FROM sheet_music s
		 WHERE s.difficulty_index IS NOT NULL
		   AND NOT EXISTS (SELECT 1 FROM practice_attempts a WHERE a.sheet_music_id = s.id AND a.user_id = $1
		     AND (a.rating >= 1 OR a.created_at > NOW() - INTERVAL '3 days'))
		 ORDER BY ABS(s.difficulty_index - $2), s.id LIMIT 5`,
		[req.user.id, target]
	)
	res.json({ skill: u.skill, target, items: rows.map(r => ({ ...r, pSuccess: +pSuccess(u.skill, r.index).toFixed(2) })) })
}))

router.post('/attempts', h(async (req, res) => {
	const rating = Number(req.body.rating)
	if (![0, 1, 2].includes(rating)) return res.status(400).json({ error: 'rating: 0, 1, 2' })
	const c = await pool.connect()
	try {
		await c.query('BEGIN')
		const { rows: [u] } = await c.query('SELECT skill FROM users WHERE id = $1 FOR UPDATE', [req.user.id])
		const { rows: [s] } = await c.query('SELECT id, difficulty_index FROM sheet_music WHERE id = $1', [parseInt(req.body.sheetMusicId) || 0])
		if (!s) {
			await c.query('ROLLBACK')
			return res.status(404).json({ error: 'Нота табылмады' })
		}
		const { rows: [dup] } = await c.query("SELECT 1 FROM practice_attempts WHERE user_id = $1 AND sheet_music_id = $2 AND created_at > NOW() - INTERVAL '10 minutes'", [req.user.id, s.id])
		if (dup) {
			await c.query('ROLLBACK')
			return res.status(429).json({ error: 'Бұл күйді жаңа ғана бағаладыңыз, 10 минуттан кейін қайталаңыз' })
		}
		const { rows: [n] } = await c.query('SELECT COUNT(*)::int AS n FROM practice_attempts WHERE user_id = $1', [req.user.id])
		const after = s.difficulty_index == null ? u.skill : update(u.skill, s.difficulty_index, rating, n.n)
		await c.query('INSERT INTO practice_attempts (user_id, sheet_music_id, rating, difficulty_index, skill_before, skill_after) VALUES ($1, $2, $3, $4, $5, $6)', [req.user.id, s.id, rating, s.difficulty_index, u.skill, after])
		await c.query('UPDATE users SET skill = $1 WHERE id = $2', [after, req.user.id])
		await c.query('COMMIT')
		res.status(201).json({ skillBefore: u.skill, skill: after, level: level(after), achievements: await award(req.user.id) })
	} catch (e) {
		await c.query('ROLLBACK').catch(() => {})
		throw e
	} finally {
		c.release()
	}
}))
module.exports = router
