'use client'

import { Groups, GROUPS, Level, LEVELS } from '@/lib/difficulty'
import research from '@/lib/research.json'
import api from '@/services/axiosInstance'
import Link from 'next/link'
import { useEffect, useState } from 'react'

interface Point { id: number; title: string; composer: string; difficulty: Level; index: number; groups: Groups }

export default function ModelPage() {
	const [items, setItems] = useState<Point[] | null>(null)
	useEffect(() => { api.get('/sheet-music/difficulty-map').then(r => setItems(r.data)).catch(() => setItems([])) }, [])
	const max = Math.max(...(items?.map(i => i.index) || [10]))

	return (
		<div className='min-h-screen bg-[#FBF7F4] text-[#2A3F54]'>
			<div className='mx-auto max-w-4xl px-4 py-10'>
				<h1 className='text-4xl font-bold'>Күрделілік моделі</h1>
				<p className='mt-4 text-lg'>Бұл баға нотаның өзінен есептеледі: жүйе сканнан дыбыстарды таниды, екі ішекте ең қолайлы саусақ қойылымын табады және бес топ белгіні өлшейді. Топтардың салмағы музыка мектебі бағдарламасындағы сыныптар бойынша бапталды: мектеп ең алдымен шығарманың көлемін ескереді екен, сондықтан көлемнің салмағы ең үлкен. Қалған топтар нақты қай техникаға көңіл бөлу керегін көрсетеді. Баға 0-ден 10-ға дейін.</p>
				<dl className='mt-8 space-y-4'>
					{(Object.keys(GROUPS) as (keyof Groups)[]).map(k => <div key={k} className='flex flex-wrap gap-x-4'><dt className='w-28 font-bold'>{GROUPS[k].label}</dt><dd className='flex-1'>{GROUPS[k].hint}</dd></div>)}
				</dl>

				<h2 className='mt-12 text-2xl font-bold'>Қаншалықты сенімді?</h2>
				<p className='mt-3'>Баға музыка мектебі бағдарламасымен және домбыра оқулықтарындағы реттілікпен салыстырылды. Төмендегі сандар зерттеу нәтижесі; корреляция 1-ге жақын болса, сәйкестік жоғары.</p>
				<table className='mt-4 w-full text-left'>
					<thead><tr className='border-b border-[#2A3F54]/30'><th className='py-2'>Тексеру</th><th>Күй саны</th><th className='text-right'>Нәтиже</th></tr></thead>
					<tbody>{research.rows.map(r => <tr key={r.name} className='border-b border-[#2A3F54]/10'><td className='py-2'>{r.name}</td><td className='tabular-nums'>{r.n}</td><td className='text-right font-semibold tabular-nums'>{r.value}</td></tr>)}</tbody>
				</table>
				<p className='mt-3'>{research.note}</p>

				<h2 className='mt-12 text-2xl font-bold'>Кітапханадағы күйлер</h2>
				{!items ? <div className='mt-4 h-96 animate-pulse rounded-[20px] bg-white' /> : !items.length ? <p className='mt-4'>Бағаланған күйлер әлі жоқ.</p> : (
					<ol className='mt-4 space-y-2 rounded-[20px] bg-white p-6'>
						{items.map(i => (
							<li key={i.id}><Link href={`/sheet-music/${i.id}`} className='grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_3rem] items-center gap-3 hover:underline'>
								<span className='truncate'>{i.title}</span>
								<span className='h-3 rounded-full' style={{ width: `${(100 * i.index) / max}%`, background: LEVELS[i.difficulty].color }} />
								<span className='text-right tabular-nums'>{i.index.toFixed(1)}</span>
							</Link></li>
						))}
					</ol>
				)}
			</div>
		</div>
	)
}
