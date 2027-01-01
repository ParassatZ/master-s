'use client'

import { cents, detectPitch } from '@/lib/pitch'
import { useCallback, useEffect, useRef, useState } from 'react'

const TUNINGS = {
	right: { label: 'Оң бұрау (кварта)', strings: [{ name: 'D', note: 'ре', freq: 146.83 }, { name: 'G', note: 'соль', freq: 196.0 }] },
	left: { label: 'Теріс бұрау (квинта)', strings: [{ name: 'D', note: 'ре', freq: 146.83 }, { name: 'A', note: 'ля', freq: 220.0 }] },
}
type Key = keyof typeof TUNINGS
const OK = 6 // центов: меньше слух начинающего не различает

export default function TunerPage() {
	const [tuning, setTuning] = useState<Key>('right')
	const [manual, setManual] = useState<number | null>(null)
	const [on, setOn] = useState(false)
	const [error, setError] = useState('')
	const [read, setRead] = useState<{ string: number; off: number; freq: number } | null>(null)
	const ctx = useRef<AudioContext | null>(null)
	const stream = useRef<MediaStream | null>(null)
	const raf = useRef(0)
	const cfg = useRef({ tuning, manual })
	cfg.current = { tuning, manual }

	const stop = useCallback(() => {
		cancelAnimationFrame(raf.current)
		stream.current?.getTracks().forEach(t => t.stop())
		ctx.current?.close().catch(() => {})
		ctx.current = null
		stream.current = null
		setOn(false)
		setRead(null)
	}, [])
	useEffect(() => stop, [stop])

	const start = async () => {
		setError('')
		try {
			if (!navigator.mediaDevices?.getUserMedia) throw new Error('insecure')
			stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
			const ac = new AudioContext()
			ctx.current = ac
			const an = ac.createAnalyser()
			an.fftSize = 4096
			ac.createMediaStreamSource(stream.current).connect(an)
			const buf = new Float32Array(an.fftSize)
			let last: number[] = []
			let t0 = 0
			setOn(true)
			const loop = (t: number) => {
				raf.current = requestAnimationFrame(loop)
				if (t - t0 < 60) return
				t0 = t
				an.getFloatTimeDomainData(buf)
				const p = detectPitch(buf, ac.sampleRate)
				if (!p || p.clarity < 0.85) return
				last = [...last.slice(-4), p.freq]
				const freq = [...last].sort((a, b) => a - b)[last.length >> 1]
				const { strings } = TUNINGS[cfg.current.tuning]
				const i = cfg.current.manual ?? (Math.abs(cents(freq, strings[0].freq)) < Math.abs(cents(freq, strings[1].freq)) ? 0 : 1)
				setRead({ string: i, off: cents(freq, strings[i].freq), freq })
			}
			raf.current = requestAnimationFrame(loop)
		} catch (e) {
			stop()
			setError((e as Error).message === 'insecure' ? 'Микрофон тек https немесе localhost арқылы ашылған бетте жұмыс істейді.' : 'Микрофонға рұқсат берілмеді. Браузер баптауынан рұқсат беріп, қайталаңыз.')
		}
	}

	const strings = TUNINGS[tuning].strings
	const off = read?.off ?? 0
	const good = !!read && Math.abs(off) <= OK
	const angle = Math.max(-60, Math.min(60, off * 1.2))
	const hint = !on ? 'Микрофонды қосып, бір ішекті шертіңіз' : !read ? 'Ішекті шертіңіз…' : good ? 'Дәл күйде' : off < 0 ? 'Төмен: құлақты тартыңыз' : 'Жоғары: құлақты босатыңыз'

	return (
		<div className='min-h-screen bg-[#FBF7F4] px-4 py-10 text-[#2A3F54]'>
			<div className='mx-auto max-w-2xl text-center'>
				<h1 className='text-4xl font-bold sm:text-5xl'>Тюнер</h1>
				<div className='mt-6 inline-flex rounded-full bg-white p-1 shadow-sm' role='radiogroup' aria-label='Бұрау түрі'>
					{(Object.keys(TUNINGS) as Key[]).map(k => (
						<button key={k} role='radio' aria-checked={tuning === k} onClick={() => { setTuning(k); setManual(null); setRead(null) }} className={`rounded-full px-4 py-2 text-sm font-semibold ${tuning === k ? 'bg-[#2A3F54] text-white' : ''}`}>
							{TUNINGS[k].label}
						</button>
					))}
				</div>

				<svg viewBox='0 0 300 175' className='mx-auto mt-6 w-full max-w-md' role='img' aria-label={hint}>
					<path d='M 30 150 A 120 120 0 0 1 270 150' fill='none' stroke='#2A3F54' strokeOpacity='.15' strokeWidth='14' strokeLinecap='round' />
					<path d='M 135.4 31 A 120 120 0 0 1 164.6 31' fill='none' stroke={good ? '#2F8F5B' : '#E4B87C'} strokeWidth='14' />
					{[-50, -25, 0, 25, 50].map(c => (
						<line key={c} x1='150' y1='46' x2='150' y2='56' stroke='#2A3F54' strokeWidth='2' transform={`rotate(${c * 1.2} 150 150)`} />
					))}
					<g style={{ transform: `rotate(${on && read ? angle : 0}deg)`, transformOrigin: '150px 150px', transition: 'transform .15s' }}>
						<line x1='150' y1='150' x2='150' y2='52' stroke={good ? '#2F8F5B' : '#2A3F54'} strokeWidth='5' strokeLinecap='round' />
					</g>
					<circle cx='150' cy='150' r='10' fill='#2A3F54' />
				</svg>

				<p className={`text-2xl font-bold ${good ? 'text-[#2F8F5B]' : ''}`} aria-live='polite'>{hint}</p>
				<p className='mt-1 h-6 tabular-nums'>{read ? `${read.freq.toFixed(1)} Гц, ${off > 0 ? '+' : ''}${off.toFixed(0)} цент` : ''}</p>

				<div className='mt-6 flex items-center justify-center gap-4'>
					{strings.map((s, i) => (
						<button key={s.name} onClick={() => setManual(manual === i ? null : i)} aria-pressed={manual === i} className={`h-20 w-20 rounded-full text-2xl font-bold ${read?.string === i || manual === i ? 'bg-[#E4B87C]' : 'bg-white shadow-sm'}`}>
							{s.name}
							<span className='block text-xs font-medium'>{s.note}</span>
						</button>
					))}
				</div>
				<p className='mt-3 text-sm'>{manual === null ? 'Ішек өзі анықталады. Бекіту үшін ішекті басыңыз.' : 'Ішек бекітілді. Автоматты режимге қайту үшін қайта басыңыз.'}</p>

				<button onClick={on ? stop : start} className='mt-8 rounded-[30px] bg-[#2A3F54] px-8 py-3 text-lg font-semibold text-white'>
					{on ? 'Микрофонды өшіру' : 'Микрофонды қосу'}
				</button>
				{error && <p role='alert' className='mt-4 font-medium text-[#B4473A]'>{error}</p>}
				<p className='mt-6 text-sm text-[#2A3F54]/75'>Дыбыс тек сіздің құрылғыңызда өңделеді, ешқайда жіберілмейді.</p>
			</div>
		</div>
	)
}
