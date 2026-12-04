const express = require('express');
const { getDb } = require('../db');
const { verifyToken, requireAdmin, requireStudent } = require('../middleware/auth');

const router = express.Router();
router.use(verifyToken);

const UPSERT = `
  INSERT INTO attendance (session_id, student_id, status, method, timestamp)
  VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
  ON CONFLICT(session_id, student_id) DO UPDATE SET
    status = excluded.status,
    method = excluded.method,
    timestamp = CURRENT_TIMESTAMP
`;

router.post('/scan', requireStudent, async (req, res) => {
  try {
    const { session_id, qr_timestamp } = req.body || {};
    if (!session_id || qr_timestamp === undefined || qr_timestamp === null) {
      return res.status(400).json({ error: 'session_id and qr_timestamp are required' });
    }
    const db = await getDb();
    const session = await db.get('SELECT * FROM sessions WHERE id = ?', [session_id]);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    if (!session.is_active) return res.status(400).json({ error: 'Session is not active' });

    const ts = Number(qr_timestamp);
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 5000) {
      return res.status(400).json({ error: 'QR code expired or invalid' });
    }

    await db.run(UPSERT, [session_id, req.user.id, 'present', 'qr_biometric']);
    res.json({ message: 'Attendance recorded', session_id: session.id, course_name: session.course_name });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/manual', requireAdmin, async (req, res) => {
  try {
    const { session_id, student_email, status } = req.body || {};
    if (!session_id || !student_email || !['present', 'absent'].includes(status)) {
      return res.status(400).json({
        error: "session_id, student_email and status ('present' | 'absent') are required",
      });
    }
    const db = await getDb();
    const session = await db.get('SELECT id FROM sessions WHERE id = ?', [session_id]);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    const student = await db.get(
      "SELECT id FROM users WHERE email = ? AND role = 'student'",
      [student_email]
    );
    if (!student) return res.status(404).json({ error: 'Student not found' });

    await db.run(UPSERT, [session_id, student.id, status, 'manual_admin']);
    res.json({ message: 'Attendance updated', session_id, student_email, status });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/session/:sessionId', requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    const rows = await db.all(
      `SELECT a.id, a.session_id, a.student_id, u.name, u.email, a.status, a.method, a.timestamp
       FROM attendance a
       JOIN users u ON u.id = a.student_id
       WHERE a.session_id = ?
       ORDER BY a.timestamp DESC`,
      [req.params.sessionId]
    );
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/my-history', requireStudent, async (req, res) => {
  try {
    const db = await getDb();
    const rows = await db.all(
      `SELECT a.id, a.session_id, s.course_name, a.status, a.method, a.timestamp,
              DATE(s.created_at) AS date
       FROM attendance a
       JOIN sessions s ON s.id = a.session_id
       WHERE a.student_id = ?
       ORDER BY a.timestamp DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
