const express = require('express');
const { getDb } = require('../db');
const { verifyToken, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(verifyToken, requireAdmin);

router.post('/', async (req, res) => {
  try {
    const { course_name } = req.body || {};
    if (!course_name) return res.status(400).json({ error: 'course_name is required' });
    const db = await getDb();
    const result = await db.run(
      'INSERT INTO sessions (course_name, admin_id, is_active) VALUES (?, ?, 1)',
      [course_name, req.user.id]
    );
    const session = await db.get('SELECT * FROM sessions WHERE id = ?', [result.lastID]);
    res.status(201).json(session);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:id/end', async (req, res) => {
  try {
    const db = await getDb();
    const result = await db.run('UPDATE sessions SET is_active = 0 WHERE id = ?', [req.params.id]);
    if (result.changes === 0) return res.status(404).json({ error: 'Session not found' });
    const session = await db.get('SELECT * FROM sessions WHERE id = ?', [req.params.id]);
    res.json(session);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/', async (req, res) => {
  try {
    const db = await getDb();
    const sessions = await db.all('SELECT * FROM sessions ORDER BY created_at DESC, id DESC');
    res.json(sessions);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
