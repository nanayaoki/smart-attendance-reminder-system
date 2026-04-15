  const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

const ALLOWED_COURSES = [
  'computer engineering',
  'information technology',
  'electrical engineering',
  'electronics',
  'artificial intelligence',
  'instrumentation'
];

function normalizeCourse(input) {
  const value = String(input || '').trim().toLowerCase();
  return ALLOWED_COURSES.includes(value) ? value : null;
}

function generateToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, name: user.name, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: '1d' }
  );
}

router.post('/signup', async (req, res) => {
  const { name, email, password, phone, course, division, roll_no, year, semester } = req.body;

  if (!name || !email || !password || !phone || !course || !division || !roll_no || !year || !semester) {
    return res.status(400).json({ message: 'Please provide all required fields' });
  }

  const normalizedCourse = normalizeCourse(course);
  if (!normalizedCourse) {
    return res.status(400).json({ message: 'Invalid course selected' });
  }

  try {
    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(409).json({ message: 'Email is already registered' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const [userResult] = await pool.query(
      'INSERT INTO users (name, email, password, role, phone) VALUES (?, ?, ?, ?, ?)',
      [name, email, hashedPassword, 'student', phone]
    );

    await pool.query(
      'INSERT INTO students (course, division, roll_no, year, semester, user_id) VALUES (?, ?, ?, ?, ?, ?)',
      [normalizedCourse, String(division).trim(), String(roll_no).trim(), year, semester, userResult.insertId]
    );

    const token = generateToken({ id: userResult.insertId, role: 'student', name, email });

    return res.status(201).json({
      message: 'Signup successful',
      token,
      user: { id: userResult.insertId, name, email, role: 'student' }
    });
  } catch (error) {
    return res.status(500).json({ message: 'Signup failed', error: error.message });
  }
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required' });
  }

  try {
    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    if (rows.length === 0) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const user = rows[0];
    let validPassword = false;

    if (user.password.startsWith('$2')) {
      validPassword = await bcrypt.compare(password, user.password);
    } else {
      validPassword = password === user.password;
    }

    if (!validPassword) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const token = generateToken(user);

    return res.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone
      }
    });
  } catch (error) {
    return res.status(500).json({ message: 'Login failed', error: error.message });
  }
});

router.get('/me', authRequired, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, email, role, phone FROM users WHERE id = ?',
      [req.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    return res.json({ user: rows[0] });
  } catch (error) {
    return res.status(500).json({ message: 'Could not fetch profile', error: error.message });
  }
});

module.exports = router;
