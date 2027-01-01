'use strict'
const express = require('express')
const cors = require('cors')
const pool = require('./db')
const { corsOrigins, dirs } = require('./config')

const app = express()
app.set('trust proxy', 1)
app.disable('x-powered-by')
app.use(cors({ origin: corsOrigins, credentials: true }))
app.use(express.json({ limit: '6mb' }))

app.use('/api/auth', require('./routes/authRoutes'))
app.use('/api/video-lessons', require('./routes/videoLessonRoutes'))
app.use('/api/sheet-music', require('./routes/sheetMusicRoutes'))
app.use('/api/favorites', require('./routes/favoriteRoutes'))
app.use('/api/comments', require('./routes/commentRoutes'))
app.use('/api/learning', require('./routes/learningRoutes'))

const files = { maxAge: '7d', index: false }
app.use('/uploads/avatars', express.static(dirs.avatars, files))
app.use('/uploads/videos', express.static(dirs.videos, files))
app.use('/uploads/sheet_music', express.static(dirs.sheets, files))

app.get('/api/health', async (req, res) => {
	try {
		await pool.query('SELECT 1')
		res.json({ status: 'ok' })
	} catch {
		res.status(503).json({ status: 'no-database' })
	}
})

app.use('/api', (req, res) => res.status(404).json({ error: 'Маршрут не найден' }))
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
	if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Файл тым үлкен' })
	if (err.expose || err.status < 500) return res.status(err.status || 400).json({ error: err.message })
	console.error(err)
	res.status(500).json({ error: 'Сервер қатесі' })
})
module.exports = app
