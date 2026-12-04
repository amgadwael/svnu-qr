const path = require('path');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const bcrypt = require('bcryptjs');

let dbPromise = null;

async function init() {
  const db = await open({
    filename: path.join(__dirname, 'attendance.db'),
    driver: sqlite3.Database,
  });

  await db.exec('PRAGMA foreign_keys = ON;');

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('student', 'admin')),
      device_id TEXT UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_name TEXT NOT NULL,
      admin_id INTEGER,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER,
      student_id INTEGER,
      status TEXT NOT NULL CHECK (status IN ('present', 'absent')),
      method TEXT NOT NULL CHECK (method IN ('qr_biometric', 'manual_admin')),
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (session_id, student_id)
    );
  `);

  const { count } = await db.get('SELECT COUNT(*) AS count FROM users');
  if (count === 0) {
    const hash = await bcrypt.hash('123456', 10);
    const seed = [
      ['Admin', 'admin@uni.edu', 'admin'],
      ['Student One', 'student1@uni.edu', 'student'],
      ['Student Two', 'student2@uni.edu', 'student'],
    ];
    for (const [name, email, role] of seed) {
      await db.run(
        'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
        [name, email, hash, role]
      );
    }
    console.log('Seeded default accounts (admin, student1, student2).');
  }

  return db;
}

function getDb() {
  if (!dbPromise) dbPromise = init();
  return dbPromise;
}

module.exports = { getDb };
