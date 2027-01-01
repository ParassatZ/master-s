'use strict'
const router = require('express').Router()
const pool = require('../db')
const h = require('../lib/h')
const rateLimit = require('../lib/rateLimit')
const { authenticateToken, optionalAuth } = require('../middleware/authMiddleware')
const { award } = require('../services/achievements')

const TARGET = { sheet_music: ['sheet_music_id', 'sheet_music'], video: ['video_id', 'video_lessons'] }
const flood = rateLimit({ windowMs: 10000, max: 2, key: req => req.user.id, message: 'Пікір тым жиі жіберілді, 10 секунд күтіңіз' })

const shape = c => ({
	id: c.id, content: c.content, createdAt: c.created_at, updatedAt: c.updated_at, parentId: c.parent_id,
	user: { id: c.user_id, username: c.username, avatar: c.avatar }, likes: +c.likes, isLiked: c.liked, replies: [],
})

/** Дерево комментариев одним запросом */
router.get('/:type(sheet_music|video)/:id', optionalAuth, h(async (req, res) => {
	const [col] = TARGET[req.params.type]
	const { rows } = await pool.query(
		`SELECT c.*, u.username, u.avatar_url AS avatar,
			(SELECT COUNT(*) FROM comment_likes l WHERE l.comment_id = c.id) AS likes,
			EXISTS (SELECT 1 FROM comment_likes l WHERE l.comment_id = c.id AND l.user_id = $2) AS liked
		 FROM comments c JOIN users u ON u.id = c.user_id
		 WHERE c.${col} = $1 ORDER BY c.created_at`,
		[parseInt(req.params.id) || 0, req.user?.id || 0]
	)
	const by = new Map(rows.map(r => [r.id, shape(r)]))
	const roots = []
	for (const c of by.values()) (by.get(c.parentId)?.replies || roots).push(c)
	res.json(roots.reverse())
}))

async function create(req, res, type, id, parentId) {
	const content = String(req.body.content || '').trim()
	if (!content || content.length > 500) return res.status(400).json({ error: 'Пікір 1–500 таңба болуы керек' })
	const [col, table] = TARGET[type]
	const t = await pool.query(`SELECT 1 FROM ${table} WHERE id = $1`, [parseInt(id) || 0])
	if (!t.rowCount) return res.status(404).json({ error: 'Материал табылмады' })
	if (parentId) {
		const p = await pool.query(`SELECT 1 FROM comments WHERE id = $1 AND ${col} = $2`, [parentId, id])
		if (!p.rowCount) return res.status(400).json({ error: 'Бастапқы пікір табылмады' })
	}
	const { rows } = await pool.query(
		`INSERT INTO comments (${col}, user_id, content, parent_id) VALUES ($1, $2, $3, $4) RETURNING *`,
		[id, req.user.id, content, parentId || null]
	)
	const c = shape({ ...rows[0], username: req.user.username, avatar: null, likes: 0, liked: false })
	res.status(201).json({ comment: c, achievements: await award(req.user.id) })
}
router.post('/', authenticateToken, flood, h((req, res) => {
	const { contentType = 'sheet_music', contentId, parentId } = req.body
	if (!TARGET[contentType]) return res.status(400).json({ error: 'Белгісіз түр' })
	return create(req, res, contentType, contentId, parentId)
}))
router.post('/:sheetMusicId(\\d+)', authenticateToken, flood, h((req, res) => create(req, res, 'sheet_music', req.params.sheetMusicId)))

router.put('/:id(\\d+)', authenticateToken, h(async (req, res) => {
	const content = String(req.body.content || '').trim()
	if (!content || content.length > 500) return res.status(400).json({ error: 'Пікір 1–500 таңба болуы керек' })
	const r = await pool.query('UPDATE comments SET content = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3', [content, req.params.id, req.user.id])
	r.rowCount ? res.json({ message: 'Жаңартылды' }) : res.status(403).json({ error: 'Өңдеуге құқық жоқ' })
}))
router.delete('/:id(\\d+)', authenticateToken, h(async (req, res) => {
	const r = await pool.query('DELETE FROM comments WHERE id = $1 AND (user_id = $2 OR $3)', [req.params.id, req.user.id, req.user.role === 'admin'])
	r.rowCount ? res.json({ message: 'Жойылды' }) : res.status(403).json({ error: 'Жоюға құқық жоқ' })
}))
router.post('/:id(\\d+)/like', authenticateToken, h(async (req, res) => {
	const del = await pool.query('DELETE FROM comment_likes WHERE comment_id = $1 AND user_id = $2', [req.params.id, req.user.id])
	if (!del.rowCount) await pool.query('INSERT INTO comment_likes (comment_id, user_id) SELECT id, $2 FROM comments WHERE id = $1', [req.params.id, req.user.id])
	res.json({ liked: !del.rowCount })
}))
module.exports = router
