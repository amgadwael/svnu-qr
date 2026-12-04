const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDb } = require('../db');
const { JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

router.post('/login', async (req, res) => {
  try {
    const { email, password, device_id } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'email and password are required' });
    }
    const db = await getDb();
    const user = await db.get('SELECT * FROM users WHERE email = ?', [email]);
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (user.role === 'student') {
      if (!device_id) {
        return res.status(400).json({ error: 'device_id is required for students' });
      }
      if (user.device_id === null || user.device_id === undefined) {
        const other = await db.get(
          'SELECT id FROM users WHERE device_id = ? AND id != ?',
          [device_id, user.id]
        );
        if (other) {
          return res.status(403).json({ error: 'This device is already registered to another account' });
        }
        await db.run('UPDATE users SET device_id = ? WHERE id = ?', [device_id, user.id]);
        user.device_id = device_id;
      } else if (user.device_id !== device_id) {
        return res.status(403).json({ error: 'This account is bound to a different device' });
      }
    }

    const token = jwt.sign({ id: user.id, role: user.role, email: user.email }, JWT_SECRET, {
      expiresIn: '7d',
    });
    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        device_id: user.device_id,
      },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
