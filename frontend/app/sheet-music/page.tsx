'use client'

import DifficultyBadge from '@/components/DifficultyBadge'
import { Level, LEVELS } from '@/lib/difficulty'
import api, { errorText } from '@/services/axiosInstance'
import { useAuthStore } from '@/store/authStore'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import toast from 'react-hot-toast'

interface Sheet {
	id: number
	title: string
	composer: string
	difficulty: Level
	difficultyIndex: number | null
	isFavorite: boolean
}
const LIMIT = 12
const SORTS = [['new', 'Жаңалары'], ['easy', 'Оңайдан күрделіге'], ['hard', 'Күрделіден оңайға'], ['title', 'Атауы бойынша']]

function Library() {
	const { user } = useAuthStore()
	const params = useSearchParams()
	const [query, setQuery] = useState(params.get('search') || '')
	const [search, setSearch] = useState(query)
	const [level, setLevel] = useState('all')
	const [sort, setSort] = useState('easy')
	const [page, setPage] = useState(1)
	const [total, setTotal] = useState(0)
	const [items, setItems] = useState<Sheet[] | null>(null)
	const [error, setError] = useState('')

	useEffect(() => {
		const t = setTimeout(() => { setSearch(query.trim()); setPage(1) }, 300)
		return () => clearTimeout(t)
	}, [query])

	useEffect(() => {
		const c = new AbortController()
		setError('')
		api.get('/sheet-music', { params: { search: search || undefined, difficulty: level, sort, page, limit: LIMIT }, signal: c.signal })
			.then(r => { setItems(r.data); setTotal(+r.headers['x-total-count'] || r.data.length) })
			.catch(e => { if (!c.signal.aborted) { setError(errorText(e, 'Ноталар жүктелмеді. Бетті жаңартып көріңіз.')); setItems([]) } })
		return () => c.abort()
	}, [search, level, sort, page, user])

	const toggle = async (s: Sheet) => {
		const set = (v: boolean) => setItems(l => l && l.map(x => (x.id === s.id ? { ...x, isFavorite: v } : x)))
		set(!s.isFavorite)
		try {
			await (s.isFavorite ? api.delete(`/favorites/${s.id}`) : api.post(`/favorites/${s.id}`))
		} catch (e) {
			set(s.isFavorite)
			toast.error(errorText(e))
		}
	}
	const pages = Math.max(1, Math.ceil(total / LIMIT))
	const pick = 'rounded-[50px] border border-[#2A3F54]/50 bg-white px-4 py-3 text-[#2A3F54]'

	return (
		<div className='min-h-screen bg-[#FBF7F4] text-[#2A3F54]'>
			<div className='mx-auto max-w-6xl px-4 py-8'>
				<h1 className='mb-6 text-3xl font-bold sm:text-4xl'>Ноталар жинағы</h1>
				<div className='mb-8 flex flex-wrap gap-3'>
					<input type='search' aria-label='Іздеу' placeholder='Күй немесе автор атауы' value={query} onChange={e => setQuery(e.target.value)} className={`${pick} min-w-60 flex-1`} />
					<select aria-label='Деңгей' value={level} onChange={e => { setLevel(e.target.value); setPage(1) }} className={pick}>
						<option value='all'>Барлық деңгей</option>
						{Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
					</select>
					<select aria-label='Реттеу' value={sort} onChange={e => { setSort(e.target.value); setPage(1) }} className={pick}>
						{SORTS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
					</select>
					{user && <Link href='/sheet-music/upload' className='rounded-[50px] bg-[#E4B87C] px-6 py-3 font-semibold'>Нота жүктеу</Link>}
				</div>
				{error && <p role='alert' className='mb-6 rounded-lg bg-white p-4 text-[#B4473A]'>{error}</p>}
				{!items ? (
					<div className='grid gap-5 sm:grid-cols-2 lg:grid-cols-3'>{Array.from({ length: 6 }, (_, i) => <div key={i} className='h-44 animate-pulse rounded-[20px] bg-white' />)}</div>
				) : !items.length && !error ? (
					<p className='rounded-[20px] bg-white p-8 text-center text-lg'>Ештеңе табылмады. Іздеу сөзін немесе деңгейді өзгертіп көріңіз.</p>
				) : (
					<ul className='grid gap-5 sm:grid-cols-2 lg:grid-cols-3'>
						{items.map(s => (
							<li key={s.id} className='flex flex-col rounded-[20px] bg-white p-6 shadow-sm'>
								<h2 className='text-xl font-bold'>{s.title}</h2>
								<p className='mb-4'>{s.composer}</p>
								<div className='mb-5'><DifficultyBadge level={s.difficulty} index={s.difficultyIndex} /></div>
								<div className='mt-auto flex items-center justify-between'>
									<Link href={`/sheet-music/${s.id}`} className='rounded-[20px] bg-[#2A3F54] px-5 py-2 font-medium text-white'>Қарау</Link>
									{user && (
										<button onClick={() => toggle(s)} aria-pressed={s.isFavorite} aria-label={s.isFavorite ? 'Таңдаулыдан жою' : 'Таңдаулыға қосу'} className='flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#2A3F54]'>
											<svg width='20' height='20' viewBox='0 0 24 24' fill={s.isFavorite ? '#E4B87C' : 'none'} stroke={s.isFavorite ? '#E4B87C' : 'white'} strokeWidth='2'><path d='M12 21s-8-5.3-8-11a4.7 4.7 0 0 1 8-3.3A4.7 4.7 0 0 1 20 10c0 5.7-8 11-8 11Z' /></svg>
										</button>
									)}
								</div>
							</li>
						))}
					</ul>
				)}
				{pages > 1 && (
					<nav className='mt-8 flex items-center justify-center gap-4' aria-label='Беттер'>
						<button onClick={() => setPage(page - 1)} disabled={page === 1} className='rounded-[20px] bg-[#E4B87C] px-6 py-2 font-medium disabled:opacity-40'>Артқа</button>
						<span className='tabular-nums'>{page} / {pages}</span>
						<button onClick={() => setPage(page + 1)} disabled={page >= pages} className='rounded-[20px] bg-[#E4B87C] px-6 py-2 font-medium disabled:opacity-40'>Алға</button>
					</nav>
				)}
			</div>
		</div>
	)
}
export default function SheetMusicPage() {
	return <Suspense><Library /></Suspense>
}
