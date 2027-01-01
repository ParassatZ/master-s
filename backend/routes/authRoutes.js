const express = require('express')
const pool = require('../db')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const { authenticateToken } = require('../middleware/authMiddleware')
const { validationResult } = require('express-validator')
const {
	registerValidation,
	loginValidation,
} = require('../validators/authValidator')
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
// Импортируем сервис для отправки email
const emailService = require('../services/emailService')

const { jwtSecret, dirs } = require('../config')
const rateLimit = require('../lib/rateLimit')
const router = express.Router()

const avatarsDir = dirs.avatars
// защита от перебора паролей
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, key: req => `${req.ip}:${req.body?.email}`, message: 'Тым көп әрекет. 15 минуттан кейін қайталаңыз' })
const resetLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, key: req => req.ip, message: 'Тым көп сұраныс' })

router.post('/register', registerValidation, async (req, res) => {
	const errors = validationResult(req)
	if (!errors.isEmpty()) {
		return res.status(400).json({ errors: errors.array() })
	}

	try {
		const { username, email, password, language } = req.body

		const userExists = await pool.query(
			'SELECT * FROM users WHERE email = $1 OR username = $2',
			[email, username]
		)
		if (userExists.rows.length > 0) {
			return res
				.status(400)
				.json({ error: 'Email или Username уже используются' })
		}

		const hashedPassword = await bcrypt.hash(password, 10)

		const newUser = await pool.query(
			'INSERT INTO users (username, email, password, created_at) VALUES ($1, $2, $3, CURRENT_TIMESTAMP) RETURNING id, username, email',
			[username, email, hashedPassword]
		)

		// Отправляем приветственное письмо
		emailService
			.sendWelcomeEmail(email, username, language || 'kz')
			.catch(err =>
				console.error('Ошибка отправки приветственного письма:', err)
			)

		res.json({ message: 'Регистрация успешна!', user: newUser.rows[0] })
	} catch (error) {
		console.error(error)
		res.status(500).json({ error: 'Ошибка сервера' })
	}
})

// ✅ Вход в систему
router.post('/login', loginLimit, loginValidation, async (req, res) => {
	const errors = validationResult(req)
	if (!errors.isEmpty()) {
		return res.status(400).json({ errors: errors.array() })
	}

	try {
		const { email, password } = req.body

		// Проверка существования пользователя
		const user = await pool.query('SELECT * FROM users WHERE email = $1', [
			email,
		])


		if (user.rows.length === 0) {
			return res.status(401).json({ error: 'Неверный email или пароль' })
		}

		// Проверка пароля
		const isMatch = await bcrypt.compare(password, user.rows[0].password)

		if (!isMatch) {
			return res.status(401).json({ error: 'Неверный email или пароль' })
		}

		// Создание токена
		const token = jwt.sign(
			{ id: user.rows[0].id, username: user.rows[0].username },
			jwtSecret,
			{ expiresIn: '1d' }
		)


		res.json({
			message: 'Вход успешен!',
			token,
			user: {
				id: user.rows[0].id,
				username: user.rows[0].username,
				email: user.rows[0].email,
				role: user.rows[0].role,
				avatar: user.rows[0].avatar_url,
			},
		})
	} catch (error) {
		console.error('[Backend Auth] Server error during login:', error)
		res.status(500).json({ error: 'Ошибка сервера' })
	}
})

// ✅ Получение профиля пользователя
router.get('/profile', authenticateToken, async (req, res) => {
	try {

		// Проверяем, что ID пользователя валидный
		if (!req.user.id) {
			console.error('❌ ID пользователя отсутствует в запросе')
			return res.status(400).json({ error: 'ID пользователя не найден' })
		}

		// Запрашиваем данные пользователя
		const user = await pool.query(
			'SELECT id, username, email, role, skill, avatar_url AS avatar, created_at FROM users WHERE id = $1',
			[req.user.id]
		)

		// Проверяем, найден ли пользователь
		if (user.rows.length === 0) {
			console.error(
				`❌ Пользователь с ID ${req.user.id} не найден в базе данных`
			)
			return res.status(404).json({ error: 'Пользователь не найден' })
		}

		// Логируем данные перед отправкой

		// Отправляем ответ
		const userData = user.rows[0]
		res.json({
			...userData,
			registered_at: userData.created_at, // Добавляем поле для фронта
		})
	} catch (error) {
		console.error('❌ Ошибка получения профиля:', error.message)
		console.error(error.stack) // Выводим стек ошибки для отладки
		res.status(500).json({
			error: 'Ошибка сервера при получении профиля',
			details: error.message,
		})
	}
})

// ✅ Обновление профиля пользователя
router.put('/profile', authenticateToken, async (req, res) => {
	try {
		const { username, email, oldPassword, newPassword, avatar } = req.body

		// Проверяем, не занят ли email или username другим пользователем
		const existingUser = await pool.query(
			'SELECT * FROM users WHERE (email = $1 OR username = $2) AND id != $3',
			[email, username, req.user.id]
		)
		if (existingUser.rows.length > 0) {
			return res
				.status(400)
				.json({ error: 'Email или Username уже используются' })
		}

		let updateQuery = 'UPDATE users SET username = $1, email = $2'
		let queryParams = [username, email]
		let paramCount = 3

		// Обработка аватара, если он был передан
		if (avatar) {

			// Проверка, является ли аватар base64 строкой
			if (avatar.startsWith('data:image')) {
				// Извлекаем формат файла из base64 строки
				const matches = avatar.match(/^data:image\/(png|jpe?g|webp|gif);base64,/)
				if (!matches || matches.length !== 2) {
					return res.status(400).json({ error: 'Неверный формат изображения' })
				}

				const fileExtension = matches[1]
				const base64Data = avatar.replace(/^data:image\/[a-zA-Z]+;base64,/, '')

				// Создаем уникальное имя файла
				const filename = `avatar_${req.user.id}_${Date.now()}.${fileExtension}`
				const filePath = path.join(avatarsDir, filename)

				// Сохраняем файл
				fs.writeFileSync(filePath, base64Data, 'base64')

				// URL для доступа к аватару
				const avatarUrl = `/uploads/avatars/${filename}`

				// Добавляем аватар в запрос обновления
				updateQuery += `, avatar_url = $${paramCount}`
				queryParams.push(avatarUrl)
				paramCount++
			} else if (avatar.startsWith('/uploads/avatars/')) {
				// Если это путь к существующему аватару, оставляем его без изменений
				updateQuery += `, avatar_url = $${paramCount}`
				queryParams.push(avatar)
				paramCount++
			} else {
				console.warn(
					'Некорректный формат аватара:',
					avatar.substring(0, 20) + '...'
				)
			}
		}

		// Если передан пароль, проверяем старый и обновляем на новый
		if (oldPassword && newPassword) {
			const user = await pool.query(
				'SELECT password FROM users WHERE id = $1',
				[req.user.id]
			)

			const isMatch = await bcrypt.compare(oldPassword, user.rows[0].password)
			if (!isMatch) {
				return res.status(400).json({ error: 'Неверный текущий пароль' })
			}

			const hashedNewPassword = await bcrypt.hash(newPassword, 10)
			updateQuery += ', password = $' + paramCount
			queryParams.push(hashedNewPassword)
			paramCount++
		}

		updateQuery +=
			' WHERE id = $' +
			paramCount +
			' RETURNING id, username, email, avatar_url AS avatar'
		queryParams.push(req.user.id)

		const updatedUser = await pool.query(updateQuery, queryParams)

		res.json({
			message: 'Профиль успешно обновлен',
			user: updatedUser.rows[0],
		})
	} catch (error) {
		console.error('Ошибка обновления профиля:', error)
		res.status(500).json({ error: 'Ошибка сервера' })
	}
})

// ✅ Удаление аватара пользователя
router.delete('/profile/avatar', authenticateToken, async (req, res) => {
	try {
		// Получаем текущего пользователя
		const user = await pool.query(
			'SELECT avatar_url FROM users WHERE id = $1',
			[req.user.id]
		)

		const avatarPath = user.rows[0]?.avatar_url

		// Если аватар существует
		if (avatarPath) {
			// Если аватар это файл на сервере (начинается с /uploads/avatars/)
			if (avatarPath.startsWith('/uploads/avatars/')) {
				// Новый способ: ищем файл только в /data/avatars
				const fullPath = path.join(avatarsDir, path.basename(avatarPath))

				// Проверяем существование файла и удаляем его
				if (fs.existsSync(fullPath)) {
					fs.unlinkSync(fullPath)
				} else {
				}
			}

			// Обновляем запись в базе данных
			await pool.query('UPDATE users SET avatar_url = NULL WHERE id = $1', [
				req.user.id,
			])
		}

		res.json({
			message: 'Аватар успешно удален',
			user: {
				id: req.user.id,
				avatar: null,
			},
		})
	} catch (error) {
		console.error('Ошибка при удалении аватара:', error)
		res.status(500).json({ error: 'Ошибка сервера при удалении аватара' })
	}
})

// Password reset request
router.post('/reset-password', resetLimit, async (req, res) => {
	try {
		const { email, language } = req.body

		// Check if user exists
		const userResult = await pool.query(
			'SELECT * FROM users WHERE email = $1',
			[email]
		)

		if (userResult.rows.length === 0) {
			return res.json({ message: 'Егер мұндай пошта тіркелген болса, нұсқаулық жіберілді' })
		}

		// Generate reset token
		const resetToken = crypto.randomBytes(32).toString('hex')

		const resetTokenExpiry = new Date(Date.now() + 60 * 60 * 1000)

		// Save reset token in database
		await pool.query(
			'UPDATE users SET reset_token = $1, reset_token_expiry = $2 WHERE email = $3',
			[resetToken, resetTokenExpiry, email]
		)

		// Отправляем письмо через сервис SendGrid
		const result = await emailService.sendPasswordResetEmail(
			email,
			resetToken,
			language || 'kz'
		)

		if (result) {
			res.json({
				message:
					'Құпия сөзді қалпына келтіру нұсқаулары электрондық поштаға жіберілді',
			})
		} else {
			res.status(503).json({ error: 'Хат жіберу қызметі бапталмаған. Әкімшіге хабарласыңыз' })
		}
	} catch (error) {
		console.error('Password reset error:', error)
		res.status(500).json({ error: 'Сервер қатесі орын алды' })
	}
})

// Reset password with token
router.post('/new-password', async (req, res) => {
	try {
		const { token, newPassword } = req.body

		if (!token || !newPassword) {
			return res.status(400).json({
				error: 'Не указан токен или новый пароль',
			})
		}

		// Найти пользователя только по токену, без проверки времени
		const userResult = await pool.query(
			'SELECT * FROM users WHERE reset_token = $1',
			[token]
		)

		if (userResult.rows.length === 0) {
			return res.status(400).json({
				error: 'Жарамсыз немесе мерзімі өткен қалпына келтіру сілтемесі',
			})
		}

		if (new Date(userResult.rows[0].reset_token_expiry) < new Date()) {
			return res.status(400).json({
				error: 'Жарамсыз немесе мерзімі өткен қалпына келтіру сілтемесі',
			})
		}
		if (String(newPassword).length < 6) return res.status(400).json({ error: 'Құпия сөз кемінде 6 таңба' })

		// Hash new password
		const hashedPassword = await bcrypt.hash(newPassword, 10)

		// Update password and clear reset token
		await pool.query(
			'UPDATE users SET password = $1, reset_token = NULL, reset_token_expiry = NULL WHERE reset_token = $2',
			[hashedPassword, token]
		)

		res.json({ message: 'Құпия сөз сәтті өзгертілді' })
	} catch (error) {
		console.error('New password error:', error)
		res.status(500).json({ error: 'Сервер қатесі орын алды' })
	}
})

// Обновление JWT токена
router.post('/refresh-token', async (req, res) => {
	try {
		const { token } = req.body

		if (!token) {
			return res.status(400).json({ error: 'Токен не предоставлен' })
		}

		// Проверяем токен, даже если он истек
		let decoded
		try {
			// Пытаемся верифицировать токен
			decoded = jwt.verify(token, jwtSecret)
		} catch (err) {
			// Если токен истек, все равно пытаемся его декодировать для получения информации о пользователе
			if (err.name === 'TokenExpiredError') {
				decoded = jwt.decode(token)
				if (Date.now() / 1000 - decoded.exp > 7 * 24 * 3600) return res.status(403).json({ error: 'Қайта кіріңіз' })
			} else {
				return res.status(403).json({ error: 'Неверный токен' })
			}
		}

		if (!decoded || !decoded.id) {
			return res.status(403).json({ error: 'Неверная структура токена' })
		}

		// Проверяем существование пользователя
		const userResult = await pool.query(
			'SELECT id, username, role FROM users WHERE id = $1',
			[decoded.id]
		)

		if (userResult.rows.length === 0) {
			return res.status(404).json({ error: 'Пользователь не найден' })
		}

		const user = userResult.rows[0]

		// Создаем новый токен
		const newToken = jwt.sign(
			{ id: user.id, username: user.username },
			jwtSecret,
			{ expiresIn: '1d' } // Увеличиваем срок действия до 1 дня
		)

		res.json({
			message: 'Токен успешно обновлен',
			token: newToken,
			user: {
				id: user.id,
				username: user.username,
				role: user.role,
			},
		})
	} catch (error) {
		console.error('Ошибка обновления токена:', error)
		res.status(500).json({ error: 'Ошибка сервера при обновлении токена' })
	}
})

module.exports = router
