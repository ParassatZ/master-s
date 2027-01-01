import axios, { AxiosError } from 'axios'
import Cookies from 'js-cookie'

export type ApiError = AxiosError<{ error?: string }>

const api = axios.create({ baseURL: '/api', timeout: 20000 })

export const getToken = () =>
	typeof window === 'undefined' ? null : localStorage.getItem('jwtToken') || Cookies.get('token') || null

api.interceptors.request.use(config => {
	const token = getToken()
	if (token) config.headers.Authorization = `Bearer ${token}`
	return config
})

api.interceptors.response.use(
	r => r,
	async (error: ApiError) => {
		// просроченная сессия: один раз выходим, страница сама предложит войти
		if (error.response?.status === 401 && getToken()) {
			const { useAuthStore } = await import('@/store/authStore')
			useAuthStore.getState().logout()
		}
		return Promise.reject(error)
	}
)

export const errorText = (e: unknown, fallback = 'Қате орын алды. Қайталап көріңіз.') =>
	(e as ApiError)?.response?.data?.error || fallback

export default api
