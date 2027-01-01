'use strict'
const pool = require('./db')

/** Идемпотентная схема: безопасно запускать при каждом старте, в том числе на старой базе. */
const SQL = `
CREATE TABLE IF NOT EXISTS users (
	id SERIAL PRIMARY KEY,
	username VARCHAR(255) UNIQUE NOT NULL,
	email VARCHAR(255) UNIQUE NOT NULL,
	password VARCHAR(255) NOT NULL,
	full_name VARCHAR(255),
	avatar_url VARCHAR(255),
	role VARCHAR(50) DEFAULT 'user',
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expiry TIMESTAMP;
ALTER TABLE users ALTER COLUMN reset_token_expiry TYPE TIMESTAMP;
-- уровень ученика в той же шкале 0..10, что и индекс сложности
ALTER TABLE users ADD COLUMN IF NOT EXISTS skill REAL DEFAULT 2.5;

CREATE TABLE IF NOT EXISTS sheet_music (
	id SERIAL PRIMARY KEY,
	title VARCHAR(255) NOT NULL,
	composer VARCHAR(255) NOT NULL,
	description TEXT,
	file_path VARCHAR(255),
	thumbnail_url VARCHAR(255),
	difficulty VARCHAR(50) DEFAULT 'intermediate',
	downloads INTEGER DEFAULT 0,
	views INTEGER DEFAULT 0,
	pages INTEGER DEFAULT 1,
	user_id INTEGER REFERENCES users(id),
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE sheet_music ADD COLUMN IF NOT EXISTS difficulty_index REAL;
ALTER TABLE sheet_music ADD COLUMN IF NOT EXISTS difficulty_data JSONB;
ALTER TABLE sheet_music ADD COLUMN IF NOT EXISTS difficulty_source VARCHAR(20) DEFAULT 'manual';
ALTER TABLE sheet_music ADD COLUMN IF NOT EXISTS analysis_status VARCHAR(20) DEFAULT 'none';
ALTER TABLE sheet_music ADD COLUMN IF NOT EXISTS tempo VARCHAR(120);
CREATE INDEX IF NOT EXISTS sheet_music_difficulty_idx ON sheet_music (difficulty_index);

CREATE TABLE IF NOT EXISTS sheet_music_tags (
	id SERIAL PRIMARY KEY,
	sheet_music_id INTEGER REFERENCES sheet_music(id) ON DELETE CASCADE,
	name VARCHAR(100) NOT NULL,
	UNIQUE (sheet_music_id, name)
);

CREATE TABLE IF NOT EXISTS video_lessons (
	id SERIAL PRIMARY KEY,
	title VARCHAR(255) NOT NULL,
	description TEXT,
	video_url VARCHAR(255) NOT NULL,
	thumbnail_url VARCHAR(255),
	duration INTEGER DEFAULT 0,
	difficulty VARCHAR(50) DEFAULT 'beginner',
	author_id INTEGER REFERENCES users(id),
	views INTEGER DEFAULT 0,
	likes INTEGER DEFAULT 0,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE video_lessons ADD COLUMN IF NOT EXISTS difficulty VARCHAR(50) DEFAULT 'beginner';

CREATE TABLE IF NOT EXISTS video_views (
	id SERIAL PRIMARY KEY,
	user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
	video_id INTEGER REFERENCES video_lessons(id) ON DELETE CASCADE,
	progress INTEGER DEFAULT 0,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	UNIQUE (user_id, video_id)
);
ALTER TABLE video_views ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
-- реально просмотренные секунды, а не позиция ползунка
ALTER TABLE video_views ADD COLUMN IF NOT EXISTS watched_seconds INTEGER DEFAULT 0;

CREATE TABLE IF NOT EXISTS favorites (
	id SERIAL PRIMARY KEY,
	user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
	sheet_music_id INTEGER REFERENCES sheet_music(id) ON DELETE CASCADE,
	video_id INTEGER REFERENCES video_lessons(id) ON DELETE CASCADE,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	UNIQUE (user_id, sheet_music_id)
);

CREATE TABLE IF NOT EXISTS comments (
	id SERIAL PRIMARY KEY,
	user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
	sheet_music_id INTEGER REFERENCES sheet_music(id) ON DELETE CASCADE,
	video_id INTEGER REFERENCES video_lessons(id) ON DELETE CASCADE,
	parent_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
	content TEXT NOT NULL,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE comments ADD COLUMN IF NOT EXISTS parent_id INTEGER REFERENCES comments(id) ON DELETE CASCADE;
CREATE TABLE IF NOT EXISTS comment_likes (
	id SERIAL PRIMARY KEY,
	comment_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
	user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	UNIQUE (comment_id, user_id)
);
CREATE TABLE IF NOT EXISTS comment_likes_log (
	id SERIAL PRIMARY KEY, comment_id INTEGER, liked_by INTEGER, action VARCHAR(20),
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- попытки разучивания: исходные данные адаптивного подбора
CREATE TABLE IF NOT EXISTS practice_attempts (
	id SERIAL PRIMARY KEY,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	sheet_music_id INTEGER NOT NULL REFERENCES sheet_music(id) ON DELETE CASCADE,
	rating SMALLINT NOT NULL CHECK (rating BETWEEN 0 AND 2), -- 0 трудно, 1 в самый раз, 2 легко
	difficulty_index REAL,
	skill_before REAL,
	skill_after REAL,
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS user_achievements (
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	code VARCHAR(40) NOT NULL,
	earned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (user_id, code)
);
`

async function createTables() {
	await pool.query(SQL)
}

module.exports = { createTables }
