'use client'

import Comment, { CommentType } from '@/components/Comment'
import DifficultyBadge from '@/components/DifficultyBadge'
import DifficultyPanel from '@/components/DifficultyPanel'
import { useModal } from '@/components/ModalManager'
import PracticeBox from '@/components/PracticeBox'
import { celebrate } from '@/components/celebrate'
import { Groups, Level } from '@/lib/difficulty'
import api, { ApiError, errorText } from '@/services/axiosInstance'
import { useAuthStore } from '@/store/authStore'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'

interface Sheet {
	id: number
	title: string
	composer: string
	description: string
	fileUrl: string | null
	tempo: string | null
	difficulty: Level
	difficultyIndex: number | null
	difficultySource: string
	analysisStatus: string
	pages: number
	difficultyData: { groups: Groups; meta: { events: number; bpm: number; seconds: number } } | null
	authorId: number
	isFavorite: boolean
}

export default function SheetPage() {
	const { id } = useParams<{ id: string }>()
	const { user } = useAuthStore()
	const { openModal } = useModal()
	const [sheet, setSheet] = useState<Sheet | null>(null)
	const [error, setError] = useState('')
	const [comments, setComments] = useState<CommentType[] | null>(null)
	const [text, setText] = useState('')
	const [asPdf, setAsPdf] = useState(false) // запасной показ, если сервер не смог сделать картинки
	const [busy, setBusy] = useState(false)

	const load = useCallback(() =>
		api.get(`/sheet-music/${id}`).then(r => setSheet(r.data)).catch((e: ApiError) => setError(e.response?.status === 404 ? 'Мұндай нота жоқ немесе ол жойылған.' : errorText(e))), [id])
	const loadComments = useCallback(() => api.get(`/comments/sheet_music/${id}`).then(r => setComments(r.data)).catch(() => setComments([])), [id])
	useEffect(() => { load(); loadComments() }, [load, loadComments, user])

	// пока сложность считается, обновляем страницу раз в 5 секунд
	const waiting = sheet?.analysisStatus === 'pending' || sheet?.analysisStatus === 'running'
	useEffect(() => {
		if (!waiting) return
		const t = setInterval(load, 5000)
		return () => clearInterval(t)
	}, [waiting, load])

	const favorite = async () => {
		if (!user) return openModal('login')
		if (!sheet) return
		const was = sheet.isFavorite
		setSheet({ ...sheet, isFavorite: !was })
		try {
			const r = await (was ? api.delete(`/favorites/${id}`) : api.post(`/favorites/${id}`))
			celebrate(r.data.achievements)
		} catch (e) {
			setSheet({ ...sheet, isFavorite: was })
			toast.error(errorText(e))
		}
	}
	const act = async (fn: () => Promise<{ data?: { achievements?: Parameters<typeof celebrate>[0] } }>) => {
		setBusy(true)
		try {
			const r = await fn()
			celebrate(r.data?.achievements)
			await loadComments()
			return true
		} catch (e) {
			toast.error(errorText(e))
			return false
		} finally {
			setBusy(false)
		}
	}
	const publish = async () => { if (await act(() => api.post('/comments', { contentType: 'sheet_music', contentId: +id, content: text }))) setText('') }

	if (error) return (
		<div className='p-16 text-center text-[#2A3F54]'>
			<h1 className='text-3xl font-bold'>{error}</h1>
			<Link href='/sheet-music' className='mt-6 inline-block underline'>Ноталар жинағына оралу</Link>
		</div>
	)
	if (!sheet) return <div className='mx-auto max-w-6xl p-8'><div className='h-[70vh] animate-pulse rounded-[20px] bg-[#FBF7F4]' /></div>

	return (
		<div className='bg-white text-[#2A3F54]'>
			<div className='mx-auto max-w-6xl px-4 py-8'>
				<Link href='/sheet-music' className='underline'>Барлық ноталар</Link>
				<div className='mt-3 flex flex-wrap items-start justify-between gap-4'>
					<div>
						<h1 className='text-3xl font-bold sm:text-4xl'>{sheet.title}</h1>
						<p className='mt-1 text-lg'>{sheet.composer}{sheet.tempo && `, ${sheet.tempo.toLowerCase()}`}</p>
						<div className='mt-3'><DifficultyBadge level={sheet.difficulty} index={sheet.difficultyIndex} /></div>
					</div>
					<div className='flex flex-wrap gap-3'>
						{sheet.fileUrl && <a href={`/api/sheet-music/${sheet.id}/download`} className='rounded-[20px] bg-[#E4B87C] px-5 py-2 font-semibold'>Жүктеп алу</a>}
						<button onClick={favorite} aria-pressed={sheet.isFavorite} className='rounded-[20px] bg-[#2A3F54] px-5 py-2 font-semibold text-white'>{sheet.isFavorite ? 'Таңдаулыда' : 'Таңдаулыға қосу'}</button>
					</div>
				</div>
				{sheet.description && <p className='mt-4 max-w-3xl'>{sheet.description}</p>}

				<div className='mt-8 grid gap-6 lg:grid-cols-[1fr_340px]'>
					<div>
						{sheet.fileUrl ? (
							<>
								{asPdf ? (
									<iframe src={`${sheet.fileUrl}#view=FitH&navpanes=0`} title={`${sheet.title} нотасы`} className='h-[80vh] w-full rounded-[20px] border border-[#2A3F54]/15' />
								) : (
									<div className='space-y-4'>
										{Array.from({ length: sheet.pages || 1 }, (_, i) => (
											// eslint-disable-next-line @next/next/no-img-element
											<img key={i} src={`/api/sheet-music/${sheet.id}/page/${i + 1}`} alt={`${sheet.title}, ${i + 1}-бет`} loading={i ? 'lazy' : 'eager'} onError={() => setAsPdf(true)}
												className='min-h-40 w-full rounded-[20px] border border-[#2A3F54]/15 bg-white' />
										))}
									</div>
								)}
								<a href={sheet.fileUrl} target='_blank' rel='noopener noreferrer' className='mt-3 inline-block underline'>PDF түрінде ашу</a>
							</>
						) : <p className='rounded-[20px] bg-[#FBF7F4] p-8'>Бұл шығармаға файл тіркелмеген.</p>}
					</div>
					<div className='space-y-6'>
						<PracticeBox sheetId={sheet.id} />
						<DifficultyPanel level={sheet.difficulty} index={sheet.difficultyIndex} status={sheet.analysisStatus} source={sheet.difficultySource} data={sheet.difficultyData}
							canRetry={!!user && (user.id === sheet.authorId || user.role === 'admin')}
							onRetry={() => api.post(`/sheet-music/${id}/analyse`).then(load).catch(e => toast.error(errorText(e)))} />
					</div>
				</div>

				<section className='mt-12'>
					<h2 className='mb-4 text-2xl font-bold'>Пікірлер</h2>
					{user ? (
						<div className='mb-6'>
							<textarea aria-label='Пікір' maxLength={500} value={text} onChange={e => setText(e.target.value)} placeholder='Пікіріңізді жазыңыз' className='min-h-24 w-full rounded-lg border border-[#2A3F54]/40 p-3' />
							<button onClick={publish} disabled={busy || !text.trim()} className='mt-2 rounded-[20px] bg-[#2A3F54] px-5 py-2 font-medium text-white disabled:opacity-40'>Жариялау</button>
						</div>
					) : <p className='mb-6'><button onClick={() => openModal('login')} className='font-semibold underline'>Кіріңіз</button>, сонда пікір қалдыра аласыз.</p>}
					{comments?.length === 0 && <p>Әзірге пікір жоқ. Бірінші болып жазыңыз.</p>}
					<div className='space-y-4'>
						{comments?.map(c => (
							<Comment key={c.id} comment={c}
								onReply={(pid, content) => act(() => api.post('/comments', { contentType: 'sheet_music', contentId: +id, parentId: pid, content }))}
								onEdit={(cid, content) => act(() => api.put(`/comments/${cid}`, { content }))}
								onDelete={cid => act(() => api.delete(`/comments/${cid}`))} />
						))}
					</div>
				</section>
			</div>
		</div>
	)
}
