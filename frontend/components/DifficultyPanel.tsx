import DifficultyBadge from '@/components/DifficultyBadge'
import { Groups, GROUPS, hardest, Level } from '@/lib/difficulty'
import Link from 'next/link'

interface Props {
	level: Level
	index: number | null
	status: string
	source: string
	data: { groups: Groups; meta: { events: number; bpm: number; seconds: number } } | null
	canRetry?: boolean
	onRetry?: () => void
}

export default function DifficultyPanel({ level, index, status, source, data, canRetry, onRetry }: Props) {
	if (status === 'pending' || status === 'running')
		return (
			<section className='rounded-[20px] bg-[#FBF7F4] p-6 text-[#2A3F54]' aria-live='polite'>
				<h2 className='text-xl font-bold'>Күрделілік есептелуде…</h2>
				<p className='mt-2'>Ноталар танылып жатыр. Бұл бір-екі минут алады, бет өзі жаңарады.</p>
			</section>
		)
	if (!data || index == null)
		return (
			<section className='rounded-[20px] bg-[#FBF7F4] p-6 text-[#2A3F54]'>
				<h2 className='text-xl font-bold'>Күрделілік бағасы жоқ</h2>
				<p className='mt-2'>Бұл файлдан ноталарды сенімді тану мүмкін болмады. Анығырақ сканды немесе MusicXML файлын жүктеп көріңіз.</p>
				{canRetry && (
					<button onClick={onRetry} className='mt-4 rounded-[20px] bg-[#2A3F54] px-5 py-2 font-medium text-white'>
						Қайта есептеу
					</button>
				)}
			</section>
		)
	const top = hardest(data.groups)
	return (
		<section className='rounded-[20px] bg-[#FBF7F4] p-6 text-[#2A3F54]'>
			<div className='flex flex-wrap items-center justify-between gap-3'>
				<h2 className='text-xl font-bold'>Неге мұндай күрделі?</h2>
				<DifficultyBadge level={level} index={index} />
			</div>
			<p className='mt-2'>
				Жалпы баға негізінен шығарманың көлеміне байланысты. Техникада назар аударыңыз: <b>{GROUPS[top[0]].label.toLowerCase()}</b> және <b>{GROUPS[top[1]].label.toLowerCase()}</b>.
			</p>
			<dl className='mt-4 space-y-3'>
				{(Object.keys(GROUPS) as (keyof Groups)[]).map(k => (
					<div key={k}>
						<div className='flex justify-between text-sm'>
							<dt title={GROUPS[k].hint} className='font-semibold'>{GROUPS[k].label}</dt>
							<dd className='tabular-nums'>{(data.groups[k] * 10).toFixed(1)}</dd>
						</div>
						<div className='mt-1 h-2 rounded-full bg-[#2A3F54]/15'>
							<div className='h-2 rounded-full bg-[#E4B87C]' style={{ width: `${Math.round(data.groups[k] * 100)}%` }} />
						</div>
						<p className='mt-1 text-sm text-[#2A3F54]/75'>{GROUPS[k].hint}</p>
					</div>
				))}
			</dl>
			<p className='mt-4 text-sm text-[#2A3F54]/75'>
				{data.meta.events} дыбыс, шамамен {Math.round(data.meta.bpm)} соққы/мин. {source === 'omr' && 'Баға сканнан автоматты есептелді, шағын қателік болуы мүмкін. '}
				<Link href='/model' className='underline'>Қалай есептеледі?</Link>
			</p>
		</section>
	)
}
