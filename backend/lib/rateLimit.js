'use strict'
/** Ограничение частоты по ключу в памяти процесса (сервер один) */
module.exports = ({ windowMs, max, key = req => req.ip, message = 'Тым жиі сұраныс' }) => {
	const hits = new Map()
	setInterval(() => {
		const t = Date.now()
		for (const [k, v] of hits) if (v.reset < t) hits.delete(k)
	}, windowMs).unref()
	return (req, res, next) => {
		const k = key(req)
		const t = Date.now()
		const v = hits.get(k)
		if (!v || v.reset < t) {
			hits.set(k, { n: 1, reset: t + windowMs })
			return next()
		}
		if (++v.n > max) return res.status(429).json({ error: message })
		next()
	}
}
