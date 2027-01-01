/** @type {import('next').NextConfig} */
// Браузер обращается только к сайту; /api и /uploads сервер Next.js передаёт бэкенду.
const backend = (process.env.BACKEND_URL || 'http://localhost:5000').replace(/\/$/, '')
module.exports = {
	output: 'standalone',
	images: { unoptimized: true },
	async rewrites() {
		return [
			{ source: '/api/:path*', destination: `${backend}/api/:path*` },
			{ source: '/uploads/:path*', destination: `${backend}/uploads/:path*` },
		]
	},
}
