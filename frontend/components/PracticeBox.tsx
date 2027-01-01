'use client'

import { LEVELS, Level } from '@/lib/difficulty'
import api, { errorText } from '@/services/axiosInstance'
import { useAuthStore } from '@/store/authStore'
import Link from 'next/link'
import { useState } from 'react'
import { celebrate } from './celebrate'
import { useModal } from './ModalManager'

const OPTIONS = [
	{ rating: 0, label: 'Қиын болды' },
	{ rating: 1, label: 'Дәл менің деңгейім' },
	{ rating: 2, label: 'Оңай болды' },
]

export default function PracticeBox({ sheetId }: { sheetId: number }) {
	const { user } = useAuthStore()
	const { openModal } = useModal()
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState('')
	const [done, setDone] = useState<{ skillBefore: number; skill: number; level: Level } | null>(null)

	const send = async (rating: number) => {
		if (!user) return openModal('login')
		setBusy(true)
		setError('')
		try {
			const { data } = await api.post('/learning/attempts', { sheetMusicId: sheetId, rating })
			setDone(data)
			celebrate(data.achievements)
		} catch (e) {
			setError(errorText(e))
		} finally {
			setBusy(false)
		}
	}

	return (
		<section className='rounded-[20px] bg-[#2A3F54] p-6 text-white'>
			<h2 className='text-xl font-bold'>Бұл күйді ойнап көрдіңіз бе?</h2>
			{done ? (
				<div aria-live='polite'>
					<p className='mt-2'>
						Деңгейіңіз: <b className='tabular-nums'>{done.skillBefore.toFixed(1)} → {done.skill.toFixed(1)}</b> ({LEVELS[done.level].label.toLowerCase()})
					</p>
					<Link href='/learn' className='mt-4 inline-block rounded-[20px] bg-[#E4B87C] px-5 py-2 font-semibold text-[#2A3F54]'>
						Келесі күйді таңдау
					</Link>
				</div>
			) : (
				<>
					<p className='mt-2 text-white/85'>Жауабыңыз деңгейіңізді нақтылап, келесі күйді таңдауға көмектеседі.</p>
					<div className='mt-4 flex flex-wrap gap-3'>
						{OPTIONS.map(o => (
							<button key={o.rating} disabled={busy} onClick={() => send(o.rating)} className='rounded-[20px] border border-white/40 px-4 py-2 font-medium hover:bg-white/10 disabled:opacity-50'>
								{o.label}
							</button>
						))}
					</div>
				</>
			)}
			{error && <p role='alert' className='mt-3 text-[#FFD0C7]'>{error}</p>}
		</section>
	)
}
