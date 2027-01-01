'use strict'
/** Расчёт сложности загруженных нот: PDF -> Python-распознавание -> модель. Очередь по одному. */
const { execFile } = require('child_process')
const path = require('path')
const fs = require('fs/promises')
const pool = require('../db')
const { dirs, omrPython, omrEnabled } = require('../config')
const { analyse } = require('./difficulty/engine')
const { parseMusicXML } = require('./difficulty/musicxml')

const OMR = path.join(__dirname, '..', '..', 'research', 'omr.py')
const MIN_EVENTS = 40 // меньше — распознавание считаем неудачным

const recognise = file =>
	new Promise((ok, fail) =>
		execFile(omrPython, ['-I', OMR, file], { timeout: 10 * 60 * 1000, maxBuffer: 64 << 20 }, (e, out, err) =>
			e ? fail(new Error(err.split('\n').filter(Boolean).pop() || e.message)) : ok(JSON.parse(out).events)
		)
	)

async function save(id, events, tempo, source) {
	const r = events.length >= MIN_EVENTS ? analyse(events, { tempo }) : null
	if (!r) {
		await pool.query("UPDATE sheet_music SET analysis_status = 'failed' WHERE id = $1", [id])
		return null
	}
	await pool.query(
		`UPDATE sheet_music SET difficulty = $2, difficulty_index = $3, difficulty_data = $4, difficulty_source = $5,
		 analysis_status = 'done', updated_at = NOW() WHERE id = $1`,
		[id, r.level, r.index, JSON.stringify({ groups: r.groups, features: r.features, meta: r.meta }), source]
	)
	return r
}

let chain = Promise.resolve()
/** Ставит PDF в очередь; сервер отвечает сразу, результат появится на странице нот */
function enqueue(id) {
	if (!omrEnabled) return
	chain = chain.then(async () => {
		const { rows } = await pool.query("UPDATE sheet_music SET analysis_status = 'running' WHERE id = $1 RETURNING file_path, tempo", [id])
		if (!rows.length) return
		try {
			await save(id, await recognise(path.join(dirs.sheets, path.basename(rows[0].file_path))), rows[0].tempo, 'omr')
		} catch (e) {
			console.error(`Анализ нот ${id}:`, e.message)
			await pool.query("UPDATE sheet_music SET analysis_status = 'failed' WHERE id = $1", [id]).catch(() => {})
		}
	}).catch(e => console.error('Очередь анализа:', e.message))
}
async function resume() {
	const { rows } = await pool.query("SELECT id FROM sheet_music WHERE analysis_status IN ('pending', 'running')")
	rows.forEach(r => enqueue(r.id))
}
const fromMusicXML = async (id, file, tempo) => save(id, parseMusicXML(await fs.readFile(file, 'utf8')), tempo, 'musicxml')

module.exports = { enqueue, resume, fromMusicXML, recognise, save }
