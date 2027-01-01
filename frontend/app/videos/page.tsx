'use client'

import api, { errorText } from '@/services/axiosInstance'
import { useAuthStore } from '@/store/authStore'
import Link from 'next/link'
import { useEffect, useState } from 'react'

interface Lesson { id: number; order: number; title: string; description: string; duration: number; progress: number; isCompleted: boolean; isLocked: boolean }
const time = (s: number) => `${Math.floor(s / 60)} мин ${String(s % 60).padStart(2, '0')} сек`

export default function VideosPage() {
	const { user } = useAuthStore()
	const [items, setItems] = useState<Lesson[] | null>(null)
	const [error, setError] = useState('')
	useEffect(() => { api.get('/video-lessons').then(r => setItems(r.data)).catch(e => { setError(errorText(e, 'Сабақтар жүктелмеді. Бетті жаңартып көріңіз.')); setItems([]) }) }, [user])
	const done = items?.filter(l => l.isCompleted).length || 0
	const current = items?.find(l => !l.isCompleted && !l.isLocked)

	return (
		<div className='min-h-screen bg-[#FBF7F4] text-[#2A3F54]'>
			<div className='mx-auto max-w-4xl px-4 py-10'>
				<h1 className='text-4xl font-bold sm:text-5xl'>Оқыту бағдарламасы</h1>
				<p className='mt-3 text-lg'>Домбыра ұстаудан нота оқуға дейін. Сабақтың 80 пайызын көргенде келесісі ашылады.</p>
				{!!items?.length && user && (
					<div className='mt-6'>
						<div className='flex justify-between'><span>Аяқталды</span><span className='tabular-nums'>{done} / {items.length}</span></div>
						<div className='mt-2 h-2 rounded-full bg-[#2A3F54]/15'><div className='h-2 rounded-full bg-[#2F8F5B]' style={{ width: `${(100 * done) / items.length}%` }} /></div>
					</div>
				)}
				{error && <p role='alert' className='mt-6 rounded-lg bg-white p-4 text-[#B4473A]'>{error}</p>}
				{items?.length === 0 && !error && <p className='mt-8 rounded-[20px] bg-white p-8'>Сабақтар әлі қосылмаған.</p>}
				<ol className='mt-8 space-y-4'>
					{items?.map(l => {
						const body = (
							<div className={`flex items-center gap-5 rounded-[20px] bg-white p-5 ${l.isLocked ? 'opacity-60' : 'shadow-sm'} ${current?.id === l.id ? 'ring-2 ring-[#E4B87C]' : ''}`}>
								<span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-bold ${l.isCompleted ? 'bg-[#2F8F5B] text-white' : 'bg-[#2A3F54] text-white'}`}>{l.isCompleted ? '✓' : l.order}</span>
								<span className='min-w-0 flex-1'>
									<span className='block text-lg font-bold'>{l.title}</span>
									<span className='block'>{l.description}</span>
									<span className='mt-1 block text-sm tabular-nums'>{time(l.duration)}{l.isLocked ? ', алдыңғы сабақтан кейін ашылады' : l.progress > 0 && !l.isCompleted ? `, ${l.progress}% көрілді` : ''}</span>
								</span>
							</div>
						)
						return <li key={l.id}>{l.isLocked ? body : <Link href={`/videos/${l.id}`}>{body}</Link>}</li>
					})}
				</ol>
				{!!items?.length && done === items.length && <Link href='/learn' className='mt-8 inline-block rounded-[20px] bg-[#E4B87C] px-6 py-3 font-semibold'>Енді алғашқы күйді таңдаңыз</Link>}
			</div>
		</div>
	)
}
