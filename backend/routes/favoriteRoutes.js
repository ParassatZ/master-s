'use strict'
const router = require('express').Router()
const pool = require('../db')
const h = require('../lib/h')
const { authenticateToken } = require('../middleware/authMiddleware')
const { award } = require('../services/achievements')

router.use(authenticateToken)

router.get('/', h(async (req, res) => {
	const { rows } = await pool.query(
		`SELECT sm.*, f.created_at AS added_to_favorites, u.username AS owner
		 FROM favorites f JOIN sheet_music sm ON f.sheet_music_id = sm.id
		 LEFT JOIN users u ON sm.user_id = u.id
		 WHERE f.user_id = $1 ORDER BY f.created_at DESC`,
		[req.user.id]
	)
	res.json(rows)
}))

const add = h(async (req, res) => {
	const id = parseInt(req.params.id ?? req.body.sheet_music_id)
	if (!(id > 0)) return res.status(400).json({ error: 'Некорректный ID ноты' })
	const sheet = await pool.query('SELECT 1 FROM sheet_music WHERE id = $1', [id])
	if (!sheet.rowCount) return res.status(404).json({ error: 'Нота не найдена' })
	const r = await pool.query(
		'INSERT INTO favorites (user_id, sheet_music_id) VALUES ($1, $2) ON CONFLICT (user_id, sheet_music_id) DO NOTHING',
		[req.user.id, id]
	)
	res.status(r.rowCount ? 201 : 200).json({ message: 'Таңдаулыға қосылды', achievements: await award(req.user.id) })
})
router.post('/', add)
router.post('/:id', add)

router.delete('/:id', h(async (req, res) => {
	await pool.query('DELETE FROM favorites WHERE user_id = $1 AND sheet_music_id = $2', [req.user.id, parseInt(req.params.id) || 0])
	res.json({ message: 'Таңдаулыдан жойылды' })
}))
module.exports = router
