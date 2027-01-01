'use strict'
/**
 * Адаптивный подбор: уровень ученика и сложность кюя лежат на одной шкале 0..10.
 * P(успех) = 1 / (1 + exp((D - θ) / S)) — модель Раша; θ обновляется по схеме Эло.
 */
const S = 0.6
const TARGET = 0.7 // желаемая вероятность успеха: посильно, но не слишком легко
const OUTCOME = [0, 0.7, 1] // трудно, в самый раз, легко

const pSuccess = (skill, d) => 1 / (1 + Math.exp((d - skill) / S))
const step = n => (n < 5 ? 0.8 : n < 15 ? 0.5 : 0.3)
const update = (skill, d, rating, attempts) =>
	Math.min(10, Math.max(0, skill + step(attempts) * S * 2 * (OUTCOME[rating] - pSuccess(skill, d))))
/** Сложность, при которой вероятность успеха равна целевой */
const targetDifficulty = skill => skill - S * Math.log(TARGET / (1 - TARGET))

module.exports = { pSuccess, update, targetDifficulty, S, TARGET, OUTCOME }
