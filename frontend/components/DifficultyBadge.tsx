import { Level, LEVELS } from '@/lib/difficulty'

export default function DifficultyBadge({ level, index }: { level: Level; index?: number | null }) {
	const l = LEVELS[level] || LEVELS.intermediate
	return (
		<span className='inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold text-white' style={{ background: l.color }}>
			{l.label}
			{index != null && <span className='tabular-nums opacity-90'>{index.toFixed(1)}</span>}
		</span>
	)
}
