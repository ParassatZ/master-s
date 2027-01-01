'use strict'
const jwt = require('jsonwebtoken')
const pool = require('../db')
const { jwtSecret } = require('../config')

async function readUser(req) {
	const h = req.get('Authorization') || ''
	if (!h.startsWith('Bearer ')) return null
	const { id } = jwt.verify(h.slice(7), jwtSecret)
	const { rows } = await pool.query('SELECT id, username, role FROM users WHERE id = $1', [id])
	return rows[0] || null
}

/** Пользователь обязателен */
const authenticateToken = async (req, res, next) => {
	try {
		req.user = await readUser(req)
	} catch (e) {
		if (!(e instanceof jwt.JsonWebTokenError)) return next(e)
	}
	return req.user ? next() : res.status(401).json({ error: 'Кіру қажет' })
}

/** Пользователь необязателен: гостю отдаём данные без персональной части */
const optionalAuth = async (req, res, next) => {
	try {
		req.user = await readUser(req)
	} catch (e) {
		if (!(e instanceof jwt.JsonWebTokenError)) return next(e)
	}
	next()
}

const isAdmin = (req, res, next) =>
	req.user?.role === 'admin' ? next() : res.status(403).json({ error: 'Тек әкімші үшін' })

module.exports = { authenticateToken, optionalAuth, isAdmin }
