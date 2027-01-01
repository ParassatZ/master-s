export type Level = 'beginner' | 'intermediate' | 'advanced'
export type Groups = Record<'left' | 'strings' | 'right' | 'rhythm' | 'volume', number>

export const LEVELS: Record<Level, { label: string; color: string }> = {
	beginner: { label: 'Бастапқы', color: '#2F8F5B' },
	intermediate: { label: 'Орташа', color: '#B7791F' },
	advanced: { label: 'Жоғары', color: '#B4473A' },
}
export const GROUPS: Record<keyof Groups, { label: string; hint: string }> = {
	left: { label: 'Сол қол', hint: 'Қолдың мойын бойымен жылжуы, секірістер және саусақ созылуы' },
	strings: { label: 'Екі ішек', hint: 'Екі ішекті қатар басу және дауыстардың дербестігі' },
	right: { label: 'Оң қол', hint: 'Қағыс жиілігі және он алтылық ноталар үлесі' },
	rhythm: { label: 'Ырғақ', hint: 'Ырғақ түрленуі және такт өлшемінің өзгеруі' },
	volume: { label: 'Көлем', hint: 'Шығарма ұзақтығы және есте сақталатын материал' },
}
/** Группы, которые сильнее всего поднимают оценку этого кюя */
export const hardest = (g: Groups) =>
	(Object.keys(GROUPS) as (keyof Groups)[]).sort((a, b) => g[b] - g[a]).slice(0, 2)
