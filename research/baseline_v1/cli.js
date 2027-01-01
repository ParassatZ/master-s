#!/usr/bin/env node
'use strict'
/** Построчный JSON: {"events":[...],"tempo":"...","weights":{...}} -> результат модели */
const readline = require('readline')
const { analyse } = require('./engine')
readline.createInterface({ input: process.stdin }).on('line', l => {
	if (!l.trim()) return
	const q = JSON.parse(l)
	process.stdout.write(JSON.stringify(analyse(q.events, q)) + '\n')
})
