const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db');
const { verifyToken, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(verifyToken, requireAdmin);

router.post('/users', async (req, res) => {
  try {
    const { name, email, password, role } = req.body || {};
    if (!name || !email || !password || !role) {
      return res.status(400).json({ error: 'name, email, password and role are required' });
    }
    if (!['student', 'admin'].includes(role)) {
      return res.status(400).json({ error: "role must be 'student' or 'admin'" });
    }
    const db = await getDb();
    const exists = await db.get('SELECT id FROM users WHERE email = ?', [email]);
    if (exists) return res.status(409).json({ error: 'Email already exists' });

    const hash = await bcrypt.hash(password, 10);
    const result = await db.run(
      'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
      [name, email, hash, role]
    );
    const user = await db.get(
      'SELECT id, name, email, role, device_id, created_at FROM users WHERE id = ?',
      [result.lastID]
    );
    res.status(201).json(user);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/users', async (req, res) => {
  try {
    const db = await getDb();
    const users = await db.all(
      'SELECT id, name, email, role, device_id, created_at FROM users ORDER BY id'
    );
    res.json(users);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/users/:id/reset-device', async (req, res) => {
  try {
    const db = await getDb();
    const result = await db.run('UPDATE users SET device_id = NULL WHERE id = ?', [req.params.id]);
    if (result.changes === 0) return res.status(404).json({ error: 'User not found' });
    res.json({ message: 'Device reset successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
