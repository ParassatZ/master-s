'use client'

import DifficultyBadge from '@/components/DifficultyBadge'
import { Level, LEVELS } from '@/lib/difficulty'
import api, { errorText } from '@/services/axiosInstance'
import { useAuthStore } from '@/store/authStore'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'

interface Profile { username: string; email: string; avatar: string | null; created_at: string }
interface Sheet { id: number; title: string; composer: string; difficulty: Level; difficulty_index?: number | null; difficultyIndex?: number | null }
interface Me { stats: { skill: number; level: Level; xp: number; streak: number; mastered: number; lessons: number; lessonsTotal: number; watchedSeconds: number; uploads: number }; achievements: { code: string; icon: string; title: string; description: string; earnedAt: string | null }[] }

function List({ title, empty, items, onRemove }: { title: string; empty: string; items: Sheet[]; onRemove?: (id: number) => void }) {
	return (
		<section className='rounded-[20px] bg-white p-7 shadow-sm'>
			<h2 className='text-xl font-bold'>{title}</h2>
			{!items.length ? <p className='mt-3'>{empty}</p> : (
				<ul className='mt-3 max-h-96 divide-y divide-[#2A3F54]/10 overflow-y-auto'>
					{items.map(s => (
						<li key={s.id} className='flex flex-wrap items-center justify-between gap-3 py-3'>
							<Link href={`/sheet-music/${s.id}`} className='hover:underline'><b>{s.title}</b><span className='block text-sm'>{s.composer}</span></Link>
							<span className='flex items-center gap-3'><DifficultyBadge level={s.difficulty} index={s.difficultyIndex ?? s.difficulty_index} />
								{onRemove && <button onClick={() => onRemove(s.id)} className='text-sm underline'>Жою</button>}</span>
						</li>
					))}
				</ul>
			)}
		</section>
	)
}

export default function ProfilePage() {
	const { logout } = useAuthStore()
	const [data, setData] = useState<{ profile: Profile; me: Me; mine: Sheet[]; fav: Sheet[] } | null>(null)
	const [error, setError] = useState('')
	useEffect(() => {
		Promise.all(['/auth/profile', '/learning/me', '/sheet-music/user', '/favorites'].map(u => api.get(u)))
			.then(([p, m, s, f]) => setData({ profile: p.data, me: m.data, mine: s.data, fav: f.data })).catch(e => setError(errorText(e, 'Профиль жүктелмеді. Қайта кіріп көріңіз.')))
	}, [])
	const remove = async (id: number) => {
		try {
			await api.delete(`/favorites/${id}`)
			setData(d => d && { ...d, fav: d.fav.filter(x => x.id !== id) })
		} catch (e) { toast.error(errorText(e)) }
	}
	if (error) return <p role='alert' className='p-16 text-center text-lg text-[#B4473A]'>{error}</p>
	if (!data) return <div className='mx-auto max-w-5xl p-8'><div className='h-96 animate-pulse rounded-[20px] bg-[#FBF7F4]' /></div>
	const { profile, me, mine, fav } = data
	const s = me.stats
	const earned = me.achievements.filter(a => a.earnedAt)
	const facts: [string, string | number][] = [['Деңгей', `${s.skill.toFixed(1)}, ${LEVELS[s.level].label.toLowerCase()}`], ['Ұпай', s.xp], ['Көрілген видео', `${Math.round(s.watchedSeconds / 60)} мин`], ['Сабақтар', `${s.lessons} / ${s.lessonsTotal}`], ['Меңгерілген күй', s.mastered], ['Жүктелген нота', s.uploads]]

	return (
		<div className='min-h-screen bg-[#FBF7F4] text-[#2A3F54]'>
			<div className='mx-auto max-w-5xl space-y-6 px-4 py-10'>
				<section className='flex flex-wrap items-center gap-5 rounded-[20px] bg-white p-7 shadow-sm'>
					{profile.avatar ? <img src={profile.avatar} alt='' className='h-20 w-20 rounded-full object-cover' /> : <span className='flex h-20 w-20 items-center justify-center rounded-full bg-[#E4B87C] text-3xl font-bold'>{profile.username[0]?.toUpperCase()}</span>}
					<div className='flex-1'><h1 className='text-3xl font-bold'>{profile.username}</h1><p>{profile.email}</p><p className='text-sm'>Тіркелген күні: {new Date(profile.created_at).toLocaleDateString('kk-KZ')}</p></div>
					<Link href='/profile/edit' className='rounded-[20px] bg-[#2A3F54] px-5 py-2 font-medium text-white'>Өңдеу</Link>
					<button onClick={() => { logout(); window.location.href = '/' }} className='rounded-[20px] border border-[#2A3F54] px-5 py-2 font-medium'>Шығу</button>
				</section>
				<section className='rounded-[20px] bg-white p-7 shadow-sm'>
					<div className='flex items-baseline justify-between'><h2 className='text-xl font-bold'>Статистика</h2><Link href='/learn' className='underline'>Жол картасы</Link></div>
					<dl className='mt-4 grid grid-cols-2 gap-5 sm:grid-cols-3'>{facts.map(([k, v]) => <div key={k}><dt className='text-sm'>{k}</dt><dd className='text-2xl font-bold tabular-nums'>{v}</dd></div>)}</dl>
				</section>
				<section className='rounded-[20px] bg-white p-7 shadow-sm'>
					<h2 className='text-xl font-bold'>Жетістіктер: {earned.length} / {me.achievements.length}</h2>
					{!earned.length ? <p className='mt-3'>Алғашқы сабақты аяқтаңыз немесе бір күйді бағалаңыз, сонда бірінші жетістік ашылады.</p> : <ul className='mt-4 grid gap-4 sm:grid-cols-2'>{earned.map(a => <li key={a.code} className='flex items-center gap-3'><span className='text-3xl' aria-hidden>{a.icon}</span><span><b>{a.title}</b><span className='block text-sm'>{a.description}</span></span></li>)}</ul>}
				</section>
				<List title='Таңдаулы ноталар' empty='Таңдаулы нота әлі жоқ.' items={fav} onRemove={remove} />
				<List title='Мен жүктеген ноталар' empty='Сіз әлі нота жүктемедіңіз.' items={mine} />
			</div>
		</div>
	)
}
