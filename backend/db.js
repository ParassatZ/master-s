'use strict'
const { Pool } = require('pg')
const { databaseUrl, dbSsl } = require('./config')

const pool = new Pool({
	connectionString: databaseUrl,
	ssl: dbSsl ? { rejectUnauthorized: false } : undefined,
	max: 10,
})
pool.on('error', err => console.error('Ошибка пула PostgreSQL:', err.message))
module.exports = pool
