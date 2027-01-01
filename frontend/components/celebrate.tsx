import toast from 'react-hot-toast'

export interface Achievement {
	code: string
	icon: string
	title: string
	description: string
}
export const celebrate = (list?: Achievement[]) =>
	list?.forEach(a => toast(`Жетістік: ${a.title}. ${a.description}`, { icon: a.icon, duration: 5000 }))
