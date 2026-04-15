const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { authRequired, allowRoles } = require('../middleware/auth');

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

router.use(authRequired, allowRoles('admin'));

router.get('/students', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
         s.student_id,
         u.id AS user_id,
         u.name,
         u.email,
         u.phone,
         s.course,
         s.division,
         s.roll_no,
         s.year,
         s.semester
       FROM students s
       JOIN users u ON s.user_id = u.id
       ORDER BY u.name ASC`
    );

    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch students', error: error.message });
  }
});

router.post('/students', async (req, res) => {
  const { name, email, password, phone, course, division, roll_no, year, semester } = req.body;

  if (!name || !email || !password || !phone || !course || !division || !roll_no || !year || !semester) {
    return res.status(400).json({ message: 'All fields are required' });
  }

  const normalizedCourse = normalizeCourse(course);
  if (!normalizedCourse) {
    return res.status(400).json({ message: 'Invalid course selected' });
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existing] = await connection.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      await connection.rollback();
      return res.status(409).json({ message: 'Email already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const [userResult] = await connection.query(
      'INSERT INTO users (name, email, password, role, phone) VALUES (?, ?, ?, ?, ?)',
      [name, email, hashedPassword, 'student', phone]
    );

    const [studentResult] = await connection.query(
      'INSERT INTO students (course, division, roll_no, year, semester, user_id) VALUES (?, ?, ?, ?, ?, ?)',
      [
        normalizedCourse,
        String(division).trim(),
        String(roll_no).trim(),
        year,
        semester,
        userResult.insertId
      ]
    );

    await connection.commit();

    return res.status(201).json({
      message: 'Student created successfully',
      student_id: studentResult.insertId,
      user_id: userResult.insertId
    });
  } catch (error) {
    await connection.rollback();
    return res.status(500).json({ message: 'Failed to create student', error: error.message });
  } finally {
    connection.release();
  }
});

router.put('/students/:studentId', async (req, res) => {
  const { studentId } = req.params;
  const { name, email, phone, course, division, roll_no, year, semester, password } = req.body;

  const normalizedCourse = normalizeCourse(course);
  if (!normalizedCourse) {
    return res.status(400).json({ message: 'Invalid course selected' });
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existing] = await connection.query(
      'SELECT s.user_id FROM students s WHERE s.student_id = ?',
      [studentId]
    );

    if (existing.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Student not found' });
    }

    const userId = existing[0].user_id;

    if (password) {
      const hashedPassword = await bcrypt.hash(password, 10);
      await connection.query(
        'UPDATE users SET name = ?, email = ?, phone = ?, password = ? WHERE id = ?',
        [name, email, phone, hashedPassword, userId]
      );
    } else {
      await connection.query(
        'UPDATE users SET name = ?, email = ?, phone = ? WHERE id = ?',
        [name, email, phone, userId]
      );
    }

    await connection.query(
      'UPDATE students SET course = ?, division = ?, roll_no = ?, year = ?, semester = ? WHERE student_id = ?',
      [normalizedCourse, String(division).trim(), String(roll_no).trim(), year, semester, studentId]
    );

    await connection.commit();

    return res.json({ message: 'Student updated successfully' });
  } catch (error) {
    await connection.rollback();
    return res.status(500).json({ message: 'Failed to update student', error: error.message });
  } finally {
    connection.release();
  }
});

router.delete('/students/:studentId', async (req, res) => {
  const { studentId } = req.params;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query('SELECT user_id FROM students WHERE student_id = ?', [studentId]);
    if (rows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Student not found' });
    }

    const userId = rows[0].user_id;

    await connection.query('DELETE FROM students WHERE student_id = ?', [studentId]);
    await connection.query('DELETE FROM users WHERE id = ?', [userId]);

    await connection.commit();
    return res.json({ message: 'Student deleted successfully' });
  } catch (error) {
    await connection.rollback();
    return res.status(500).json({ message: 'Failed to delete student', error: error.message });
  } finally {
    connection.release();
  }
});

router.get('/teachers', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
         t.teacher_id,
         t.user_id,
         t.subject_assigned,
         u.name,
         u.email,
         u.phone
       FROM teachers t
       JOIN users u ON t.user_id = u.id
       ORDER BY u.name ASC`
    );

    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch teachers', error: error.message });
  }
});

router.post('/teachers', async (req, res) => {
  const { name, email, password, phone, subject_assigned } = req.body;

  if (!name || !email || !password || !phone || !subject_assigned) {
    return res.status(400).json({ message: 'All fields are required' });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [existing] = await connection.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      await connection.rollback();
      return res.status(409).json({ message: 'Email already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const [userResult] = await connection.query(
      'INSERT INTO users (name, email, password, role, phone) VALUES (?, ?, ?, ?, ?)',
      [name, email, hashedPassword, 'teacher', phone]
    );

    const [teacherResult] = await connection.query(
      'INSERT INTO teachers (user_id, subject_assigned) VALUES (?, ?)',
      [userResult.insertId, subject_assigned]
    );

    await connection.commit();
    return res.status(201).json({
      message: 'Teacher created successfully',
      teacher_id: teacherResult.insertId
    });
  } catch (error) {
    await connection.rollback();
    return res.status(500).json({ message: 'Failed to create teacher', error: error.message });
  } finally {
    connection.release();
  }
});

router.put('/teachers/:teacherId', async (req, res) => {
  const { teacherId } = req.params;
  const { name, email, phone, subject_assigned, password } = req.body;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [existing] = await connection.query('SELECT user_id FROM teachers WHERE teacher_id = ?', [teacherId]);
    if (existing.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Teacher not found' });
    }

    const userId = existing[0].user_id;

    if (password) {
      const hashedPassword = await bcrypt.hash(password, 10);
      await connection.query(
        'UPDATE users SET name = ?, email = ?, phone = ?, password = ? WHERE id = ?',
        [name, email, phone, hashedPassword, userId]
      );
    } else {
      await connection.query(
        'UPDATE users SET name = ?, email = ?, phone = ? WHERE id = ?',
        [name, email, phone, userId]
      );
    }

    await connection.query('UPDATE teachers SET subject_assigned = ? WHERE teacher_id = ?', [subject_assigned, teacherId]);

    await connection.commit();
    return res.json({ message: 'Teacher updated successfully' });
  } catch (error) {
    await connection.rollback();
    return res.status(500).json({ message: 'Failed to update teacher', error: error.message });
  } finally {
    connection.release();
  }
});

router.delete('/teachers/:teacherId', async (req, res) => {
  const { teacherId } = req.params;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query('SELECT user_id FROM teachers WHERE teacher_id = ?', [teacherId]);
    if (rows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Teacher not found' });
    }

    const userId = rows[0].user_id;

    await connection.query('DELETE FROM teachers WHERE teacher_id = ?', [teacherId]);
    await connection.query('DELETE FROM users WHERE id = ?', [userId]);

    await connection.commit();
    return res.json({ message: 'Teacher deleted successfully' });
  } catch (error) {
    await connection.rollback();
    return res.status(500).json({ message: 'Failed to delete teacher', error: error.message });
  } finally {
    connection.release();
  }
});

router.get('/subjects', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
         s.subject_id,
         s.subject_name,
         s.teacher_id,
         s.total_lectures,
         u.name AS teacher_name
       FROM subjects s
       LEFT JOIN teachers t ON s.teacher_id = t.teacher_id
       LEFT JOIN users u ON t.user_id = u.id
       ORDER BY s.subject_name ASC`
    );

    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch subjects', error: error.message });
  }
});

router.post('/subjects', async (req, res) => {
  const { subject_name, teacher_id } = req.body;

  if (!subject_name || !teacher_id) {
    return res.status(400).json({ message: 'subject_name and teacher_id are required' });
  }

  try {
    const [result] = await pool.query(
      'INSERT INTO subjects (subject_name, teacher_id, total_lectures) VALUES (?, ?, ?)',
      [subject_name, teacher_id, 0]
    );

    return res.status(201).json({ message: 'Subject created', subject_id: result.insertId });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to create subject', error: error.message });
  }
});

router.put('/subjects/:subjectId', async (req, res) => {
  const { subjectId } = req.params;
  const { subject_name, teacher_id } = req.body;

  if (!subject_name || !teacher_id) {
    return res.status(400).json({ message: 'subject_name and teacher_id are required' });
  }

  try {
    await pool.query(
      'UPDATE subjects SET subject_name = ?, teacher_id = ? WHERE subject_id = ?',
      [subject_name, teacher_id, subjectId]
    );

    return res.json({ message: 'Subject updated successfully' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update subject', error: error.message });
  }
});

router.delete('/subjects/:subjectId', async (req, res) => {
  const { subjectId } = req.params;

  try {
    await pool.query('DELETE FROM subjects WHERE subject_id = ?', [subjectId]);
    return res.json({ message: 'Subject deleted successfully' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to delete subject', error: error.message });
  }
});

module.exports = router;
