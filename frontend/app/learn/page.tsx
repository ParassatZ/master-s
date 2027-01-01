'use client'

import DifficultyBadge from '@/components/DifficultyBadge'
import { Groups, GROUPS, hardest, Level, LEVELS } from '@/lib/difficulty'
import api, { errorText } from '@/services/axiosInstance'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'

interface Rec { id: number; title: string; composer: string; difficulty: Level; index: number; groups: Groups; pSuccess: number }
interface Attempt { at: string; rating: number; skill: number; id: number; title: string; index: number | null }
interface Me {
	stats: { skill: number; level: Level; xp: number; streak: number; mastered: number; attempts: number; lessons: number; lessonsTotal: number }
	achievements: { code: string; icon: string; title: string; description: string; earnedAt: string | null; have: number; need: number }[]
	history: Attempt[]
}
const COLORS = ['#B4473A', '#B7791F', '#2F8F5B']

/** Линия — уровень ученика после каждой попытки, точки — сложность сыгранных кюев */
function Chart({ history }: { history: Attempt[] }) {
	const W = 640, H = 220, L = 34, B = 12
	const v = history.flatMap(h => [h.skill, h.index as number])
	const lo = Math.floor(Math.min(...v) - 0.5), hi = Math.ceil(Math.max(...v) + 0.5)
	const x = (i: number) => L + ((W - L - 12) * (i + 0.5)) / history.length
	const y = (n: number) => 10 + ((H - B - 10) * (hi - n)) / (hi - lo)
	return (
		<>
			<svg viewBox={`0 0 ${W} ${H}`} className='w-full' role='img' aria-label='Деңгейдің өзгеруі'>
				{Array.from({ length: hi - lo + 1 }, (_, k) => lo + k).map(n => (
					<g key={n}>
						<line x1={L} x2={W} y1={y(n)} y2={y(n)} stroke='#2A3F54' strokeOpacity='.12' />
						<text x={L - 8} y={y(n) + 4} textAnchor='end' fontSize='12' fill='#2A3F54'>{n}</text>
					</g>
				))}
				<polyline points={history.map((h, i) => `${x(i)},${y(h.skill)}`).join(' ')} fill='none' stroke='#2A3F54' strokeWidth='3' strokeLinejoin='round' />
				{history.map((h, i) => (
					<circle key={i} cx={x(i)} cy={y(h.index as number)} r='6' fill={COLORS[h.rating]}>
						<title>{`${h.title}: ${(h.index as number).toFixed(1)}`}</title>
					</circle>
				))}
			</svg>
			<p className='mt-2 text-sm'>Сызық сіздің деңгейіңізді, нүктелер ойнаған күйлердің күрделілігін көрсетеді: қызыл қиын, сары дәл, жасыл оңай болды.</p>
		</>
	)
}

export default function LearnPage() {
	const [me, setMe] = useState<Me | null>(null)
	const [rec, setRec] = useState<{ target: number; items: Rec[] } | null>(null)
	const [error, setError] = useState('')
	const load = useCallback(
		() =>
			Promise.all([api.get('/learning/me'), api.get('/learning/recommendations')])
				.then(([a, b]) => { setMe(a.data); setRec(b.data) })
				.catch(e => setError(errorText(e, 'Деректер жүктелмеді. Қайта кіріп көріңіз.'))),
		[]
	)
	useEffect(() => { load() }, [load])
	const choose = (level: Level) => api.put('/learning/level', { level }).then(load).catch(e => setError(errorText(e)))

	if (error) return <p role='alert' className='p-16 text-center text-lg text-[#B4473A]'>{error}</p>
	if (!me || !rec) return <div className='mx-auto max-w-5xl p-8'><div className='h-96 animate-pulse rounded-[20px] bg-[#FBF7F4]' /></div>
	const s = me.stats
	const first = rec.items[0]
	const played = me.history.filter(h => h.index != null)
	const facts: [string, string | number][] = [
		['Деңгей', `${s.skill.toFixed(1)}, ${LEVELS[s.level].label.toLowerCase()}`],
		['Ұпай', s.xp],
		['Қатарынан күн', s.streak],
		['Меңгерілген күй', s.mastered],
		['Сабақ', `${s.lessons} / ${s.lessonsTotal}`],
	]

	return (
		<div className='min-h-screen bg-[#FBF7F4] text-[#2A3F54]'>
			<div className='mx-auto max-w-5xl px-4 py-10'>
				<h1 className='text-4xl font-bold sm:text-5xl'>Жол картасы</h1>
				<dl className='mt-6 flex flex-wrap gap-x-10 gap-y-4'>
					{facts.map(([k, v]) => <div key={k}><dt className='text-sm'>{k}</dt><dd className='text-2xl font-bold tabular-nums'>{v}</dd></div>)}
				</dl>

				{s.attempts === 0 && (
					<section className='mt-8 rounded-[20px] bg-[#2A3F54] p-6 text-white'>
						<h2 className='text-xl font-bold'>Қай деңгейден бастайсыз?</h2>
						<p className='mt-2 text-white/85'>Шамамен таңдаңыз. Алғашқы бірнеше күйден кейін жүйе деңгейді өзі нақтылайды.</p>
						<div className='mt-4 flex flex-wrap gap-3'>
							{(Object.keys(LEVELS) as Level[]).map(l => (
								<button key={l} onClick={() => choose(l)} aria-pressed={s.level === l} className={`rounded-[20px] border px-5 py-2 font-medium ${s.level === l ? 'border-[#E4B87C] bg-[#E4B87C] text-[#2A3F54]' : 'border-white/40'}`}>{LEVELS[l].label}</button>
							))}
						</div>
					</section>
				)}

				<section className='mt-10'>
					<h2 className='text-2xl font-bold'>Сізге арналған күйлер</h2>
					{!first ? (
						<p className='mt-4 rounded-[20px] bg-white p-6'>Ұсынатын күй қалмады. Кітапханаға жаңа нота қосылғанда осында шығады.</p>
					) : (
						<div className='mt-4 grid gap-5 lg:grid-cols-[1.3fr_1fr]'>
							<Link href={`/sheet-music/${first.id}`} className='flex flex-col rounded-[20px] bg-white p-7 shadow-sm ring-2 ring-[#E4B87C]'>
								<span className='text-3xl font-bold'>{first.title}</span>
								<span className='mt-1 text-lg'>{first.composer}</span>
								<span className='mt-4'><DifficultyBadge level={first.difficulty} index={first.index} /></span>
								<span className='mt-4'>
									Меңгеру ықтималдығы шамамен <b>{Math.round(first.pSuccess * 100)}%</b>. Назар аударыңыз: {hardest(first.groups).map(g => GROUPS[g].label.toLowerCase()).join(', ')}.
								</span>
								<span className='mt-6 self-start rounded-[20px] bg-[#2A3F54] px-6 py-3 font-semibold text-white'>Осы күйден бастау</span>
							</Link>
							<ul className='divide-y divide-[#2A3F54]/10 rounded-[20px] bg-white px-6 shadow-sm'>
								{rec.items.slice(1).map(r => (
									<li key={r.id}>
										<Link href={`/sheet-music/${r.id}`} className='flex items-center justify-between gap-3 py-4'>
											<span><span className='block font-bold'>{r.title}</span><span className='text-sm'>{r.composer}</span></span>
											<DifficultyBadge level={r.difficulty} index={r.index} />
										</Link>
									</li>
								))}
							</ul>
						</div>
					)}
				</section>

				{played.length > 1 && (
					<section className='mt-10'>
						<h2 className='mb-4 text-2xl font-bold'>Деңгейдің өзгеруі</h2>
						<div className='rounded-[20px] bg-white p-5'><Chart history={played} /></div>
					</section>
				)}

				<section className='mt-10'>
					<h2 className='text-2xl font-bold'>Жетістіктер</h2>
					<ul className='mt-4 grid gap-4 sm:grid-cols-2'>
						{me.achievements.map(a => (
							<li key={a.code} className={`flex items-center gap-4 rounded-[20px] p-4 ${a.earnedAt ? 'bg-white shadow-sm' : 'border border-dashed border-[#2A3F54]/30'}`}>
								<span className={`text-3xl ${a.earnedAt ? '' : 'opacity-40 grayscale'}`} aria-hidden>{a.icon}</span>
								<span className='flex-1'><b>{a.title}</b><span className='block text-sm'>{a.description}</span></span>
								<span className='text-sm tabular-nums'>{a.earnedAt ? 'Алынды' : `${a.have} / ${a.need}`}</span>
							</li>
						))}
					</ul>
				</section>
				<p className='mt-8'><Link href='/model' className='underline'>Күйлердің күрделілігі қалай есептеледі?</Link></p>
			</div>
		</div>
	)
}
