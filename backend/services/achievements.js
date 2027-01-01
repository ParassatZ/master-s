'use strict'
const pool = require('../db')

/** Достижения вычисляются из фактов в базе, поэтому их нельзя «накрутить» с клиента */
const LIST = [
	{ code: 'first_lesson', icon: '🎬', title: 'Алғашқы сабақ', description: 'Бірінші бейнесабақты аяқтау', goal: s => [s.lessons, 1] },
	{ code: 'three_lessons', icon: '📚', title: 'Ізденуші', description: '3 бейнесабақты аяқтау', goal: s => [s.lessons, 3] },
	{ code: 'all_lessons', icon: '🎓', title: 'Негіз қаланды', description: 'Барлық бейнесабақты аяқтау', goal: s => [s.lessons, Math.max(1, s.lessonsTotal)] },
	{ code: 'first_kui', icon: '🎵', title: 'Алғашқы күй', description: 'Бір күйді меңгеру', goal: s => [s.mastered, 1] },
	{ code: 'five_kui', icon: '🎶', title: 'Күйші', description: '5 түрлі күйді меңгеру', goal: s => [s.mastered, 5] },
	{ code: 'advanced_kui', icon: '🔥', title: 'Тәуекел', description: 'Жоғары деңгейлі күйді меңгеру', goal: s => [s.advanced, 1] },
	{ code: 'streak_3', icon: '📅', title: 'Үш күн қатар', description: '3 күн қатарынан жаттығу', goal: s => [s.streak, 3] },
	{ code: 'streak_7', icon: '⚡', title: 'Апталық ырғақ', description: '7 күн қатарынан жаттығу', goal: s => [s.streak, 7] },
	{ code: 'contributor', icon: '🤝', title: 'Үлес қосушы', description: 'Кітапханаға нота жүктеу', goal: s => [s.uploads, 1] },
	{ code: 'collector', icon: '⭐', title: 'Жинақтаушы', description: '5 нотаны таңдаулыға қосу', goal: s => [s.favorites, 5] },
]

/** Длина текущей серии дней; сегодняшний день ещё может быть пропущен */
function streakOf(days, today) {
	const set = new Set(days)
	const d = new Date(today + 'T00:00:00Z')
	const iso = () => d.toISOString().slice(0, 10)
	if (!set.has(iso())) d.setUTCDate(d.getUTCDate() - 1)
	let n = 0
	while (set.has(iso())) {
		n++
		d.setUTCDate(d.getUTCDate() - 1)
	}
	return n
}

async function stats(userId) {
	const { rows } = await pool.query(
		`SELECT
		 (SELECT COUNT(*)::int FROM video_views WHERE user_id = $1 AND progress >= 80) AS lessons,
		 (SELECT COUNT(*)::int FROM video_lessons) AS "lessonsTotal",
		 (SELECT COUNT(DISTINCT sheet_music_id)::int FROM practice_attempts WHERE user_id = $1 AND rating >= 1) AS mastered,
		 (SELECT COUNT(DISTINCT a.sheet_music_id)::int FROM practice_attempts a JOIN sheet_music s ON s.id = a.sheet_music_id
		   WHERE a.user_id = $1 AND a.rating >= 1 AND s.difficulty = 'advanced') AS advanced,
		 (SELECT COUNT(*)::int FROM practice_attempts WHERE user_id = $1) AS attempts,
		 (SELECT COUNT(*)::int FROM sheet_music WHERE user_id = $1) AS uploads,
		 (SELECT COUNT(*)::int FROM favorites WHERE user_id = $1) AS favorites,
		 (SELECT COALESCE(SUM(watched_seconds), 0)::int FROM video_views WHERE user_id = $1) AS "watchedSeconds",
		 (SELECT COALESCE(SUM(CASE WHEN rating >= 1 THEN 10 * COALESCE(difficulty_index, 3) ELSE 5 END), 0)::int
		   FROM practice_attempts WHERE user_id = $1) AS "practiceXp",
		 (SELECT skill FROM users WHERE id = $1) AS skill,
		 to_char(NOW(), 'YYYY-MM-DD') AS today,
		 ARRAY(SELECT DISTINCT to_char(d, 'YYYY-MM-DD') FROM (
		   SELECT created_at AS d FROM practice_attempts WHERE user_id = $1
		   UNION ALL SELECT updated_at FROM video_views WHERE user_id = $1 AND watched_seconds > 0) x) AS days`,
		[userId]
	)
	const s = rows[0]
	s.streak = streakOf(s.days, s.today)
	s.xp = s.practiceXp + 50 * s.lessons
	delete s.days
	delete s.today
	delete s.practiceXp
	return s
}

/** Выдаёт новые достижения и возвращает только их */
async function award(userId) {
	const s = await stats(userId)
	const out = []
	for (const a of LIST) {
		const [have, need] = a.goal(s)
		if (have < need) continue
		const r = await pool.query('INSERT INTO user_achievements (user_id, code) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, a.code])
		if (r.rowCount) out.push({ code: a.code, icon: a.icon, title: a.title, description: a.description })
	}
	return out
}

async function list(userId, s) {
	const { rows } = await pool.query('SELECT code, earned_at FROM user_achievements WHERE user_id = $1', [userId])
	const got = new Map(rows.map(r => [r.code, r.earned_at]))
	return LIST.map(a => {
		const [have, need] = a.goal(s)
		return { code: a.code, icon: a.icon, title: a.title, description: a.description, earnedAt: got.get(a.code) || null, have: Math.min(have, need), need }
	})
}
module.exports = { stats, award, list, streakOf }
