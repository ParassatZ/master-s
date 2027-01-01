'use strict'
require('dotenv').config()
const path = require('path')
const fs = require('fs')

const isProd = process.env.NODE_ENV === 'production'
if (isProd && !process.env.JWT_SECRET) throw new Error('Не задан JWT_SECRET')

const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'))
const dirs = {
	avatars: path.join(dataDir, 'avatars'),
	videos: path.join(dataDir, 'videos'),
	sheets: path.join(dataDir, 'sheet_music'),
	pages: path.join(dataDir, 'pages'),
}
Object.values(dirs).forEach(d => fs.mkdirSync(d, { recursive: true }))

module.exports = {
	isProd,
	port: +(process.env.PORT || 5000),
	jwtSecret: process.env.JWT_SECRET || 'dev-only-secret',
	databaseUrl: process.env.DATABASE_URL || 'postgres://dombyra:dombyra@localhost:5432/dombyra',
	dbSsl: process.env.DB_SSL === 'true',
	corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:3000').split(',').map(s => s.trim()),
	frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
	// Распознавание PDF включено, если доступен Python с OpenCV
	omrPython: process.env.OMR_PYTHON || 'python3',
	omrEnabled: process.env.OMR_ENABLED !== 'false',
	dirs,
}
