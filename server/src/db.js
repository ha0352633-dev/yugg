import pg from 'pg';
import bcrypt from 'bcryptjs';
const { Pool } = pg;
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required. Copy .env.example to .env and configure PostgreSQL.');
export const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined });
export async function initDb() {
  await pool.query(`CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY, name VARCHAR(80) NOT NULL, email VARCHAR(180) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL, role VARCHAR(20) NOT NULL DEFAULT 'user', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS reports (
    id BIGSERIAL PRIMARY KEY, user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    category VARCHAR(30) NOT NULL, title VARCHAR(120) NOT NULL, description VARCHAR(1000) NOT NULL,
    governorate VARCHAR(60) NOT NULL, area VARCHAR(100) NOT NULL DEFAULT '', latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'pending', confirmations INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS report_votes (
    report_id BIGINT REFERENCES reports(id) ON DELETE CASCADE, user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(report_id,user_id)
  )`);
  await pool.query(`CREATE INDEX IF NOT EXISTS reports_location_idx ON reports(governorate, category, status)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS reports_created_idx ON reports(created_at DESC)`);
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    const hash = await bcrypt.hash(password, 12);
    await pool.query(`INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,'admin') ON CONFLICT(email) DO NOTHING`, ['NABD Admin', email.toLowerCase(), hash]);
  }
}
