'use client'

import { celebrate } from '@/components/celebrate'
import api, { ApiError, errorText } from '@/services/axiosInstance'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

interface Lesson { id: number; title: string; description: string; videoUrl: string; duration: number; progress: number; watchedSeconds: number; isCompleted: boolean; next: { id: number; title: string; isLocked: boolean } | null }

export default function LessonPage() {
	const { id } = useParams<{ id: string }>()
	const [lesson, setLesson] = useState<Lesson | null>(null)
	const [progress, setProgress] = useState(0)
	const [done, setDone] = useState(false)
	const [error, setError] = useState<{ text: string; previousId?: number } | null>(null)
	const last = useRef<number | null>(null) // позиция прошлого тика
	const pending = useRef(0) // секунды, ещё не отправленные на сервер

	useEffect(() => {
		setLesson(null); setError(null); last.current = null; pending.current = 0
		api.get(`/video-lessons/${id}`).then(r => {
			setLesson(r.data); setProgress(r.data.progress); setDone(r.data.isCompleted)
			api.put(`/video-lessons/${id}/view`).catch(() => {})
		}).catch((e: ApiError) => setError({ text: errorText(e, 'Сабақ жүктелмеді.'), previousId: (e.response?.data as { previousId?: number })?.previousId }))
	}, [id])

	const flush = useCallback(async () => {
		const s = Math.floor(pending.current)
		if (s < 1) return
		pending.current -= s
		try {
			const { data } = await api.put(`/video-lessons/${id}/progress`, { watched: s })
			setProgress(data.progress)
			if (data.isCompleted) setDone(true)
			celebrate(data.achievements)
		} catch {
			pending.current += s // отправим вместе со следующей порцией
		}
	}, [id])
	useEffect(() => {
		const t = setInterval(flush, 5000)
		const hide = () => document.visibilityState === 'hidden' && flush()
		document.addEventListener('visibilitychange', hide)
		return () => { clearInterval(t); document.removeEventListener('visibilitychange', hide); flush() }
	}, [flush])

	// засчитываем только непрерывное воспроизведение: перемотка даёт скачок и не учитывается
	const tick = (e: React.SyntheticEvent<HTMLVideoElement>) => {
		const t = e.currentTarget.currentTime
		const d = last.current === null ? 0 : t - last.current
		if (d > 0 && d < 1.5) pending.current += d
		last.current = t
	}

	if (error) return (
		<div className='p-16 text-center text-[#2A3F54]'>
			<h1 className='text-2xl font-bold'>{error.text}</h1>
			<Link href={error.previousId ? `/videos/${error.previousId}` : '/videos'} className='mt-6 inline-block rounded-[20px] bg-[#E4B87C] px-6 py-3 font-semibold'>{error.previousId ? 'Алдыңғы сабаққа өту' : 'Сабақтар тізімі'}</Link>
		</div>
	)
	if (!lesson) return <div className='mx-auto max-w-4xl p-8'><div className='aspect-video animate-pulse rounded-[20px] bg-[#FBF7F4]' /></div>

	return (
		<div className='min-h-screen bg-[#FBF7F4] text-[#2A3F54]'>
			<div className='mx-auto max-w-4xl px-4 py-8'>
				<Link href='/videos' className='underline'>Барлық сабақтар</Link>
				<h1 className='mb-4 mt-3 text-3xl font-bold'>{lesson.title}</h1>
				<video src={lesson.videoUrl} controls playsInline preload='metadata' className='aspect-video w-full rounded-[20px] bg-black'
					onLoadedMetadata={e => { if (!lesson.isCompleted && lesson.watchedSeconds > 5) e.currentTarget.currentTime = Math.min(lesson.watchedSeconds, e.currentTarget.duration - 1) }}
					onTimeUpdate={tick} onSeeking={() => (last.current = null)} onPause={flush} onEnded={flush} />
				<div className='mt-5 flex justify-between'><span>{done ? 'Сабақ аяқталды' : 'Көру барысы'}</span><span className='tabular-nums'>{progress}%</span></div>
				<div className='mt-2 h-2 rounded-full bg-[#2A3F54]/15' role='progressbar' aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label='Көру барысы'><div className='h-2 rounded-full transition-[width]' style={{ width: `${progress}%`, background: done ? '#2F8F5B' : '#E4B87C' }} /></div>
				<p className='mt-5'>{lesson.description}</p>
				<div className='mt-6'>
					{lesson.next ? (done || !lesson.next.isLocked
						? <Link href={`/videos/${lesson.next.id}`} className='inline-block rounded-[20px] bg-[#2A3F54] px-6 py-3 font-semibold text-white'>Келесі: {lesson.next.title}</Link>
						: <p>Келесі сабақ осы видеоның 80 пайызын көргенде ашылады: {lesson.next.title}</p>)
						: done && <Link href='/learn' className='inline-block rounded-[20px] bg-[#E4B87C] px-6 py-3 font-semibold'>Алғашқы күйді таңдау</Link>}
				</div>
			</div>
		</div>
	)
}
