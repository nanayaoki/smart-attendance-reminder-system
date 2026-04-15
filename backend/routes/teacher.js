const express = require('express');
const pool = require('../config/db');
const { authRequired, allowRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authRequired, allowRoles('teacher'));

async function getTeacherIdForUser(userId) {
  const [teacherRows] = await pool.query(
    `SELECT teacher_id, subject_assigned
     FROM teachers
     WHERE user_id = ?`,
    [userId]
  );

  if (teacherRows.length === 0) {
    return null;
  }

  return {
    teacher_id: teacherRows[0].teacher_id,
    subject_assigned: teacherRows[0].subject_assigned
  };
}

async function getTeacherSubject(subjectId, teacherId, connection = pool) {
  const [rows] = await connection.query(
    `SELECT subject_id, subject_name, total_lectures
     FROM subjects
     WHERE subject_id = ? AND teacher_id = ?`,
    [subjectId, teacherId]
  );

  return rows[0] || null;
}

router.get('/dashboard', async (req, res) => {
  try {
    const teacher = await getTeacherIdForUser(req.user.id);

    if (!teacher) {
      return res.status(404).json({ message: 'Teacher profile not found' });
    }

    const teacherId = teacher.teacher_id;

    const [subjects] = await pool.query(
      `SELECT
         s.subject_id,
         s.subject_name,
         s.total_lectures,
         COUNT(DISTINCT a.date) AS recorded_lectures
       FROM subjects s
       LEFT JOIN attendance a ON a.subject_id = s.subject_id
       WHERE s.teacher_id = ?
       GROUP BY s.subject_id, s.subject_name, s.total_lectures
       ORDER BY s.subject_name ASC`,
      [teacherId]
    );

    return res.json({
      teacher: {
        teacher_id: teacherId,
        subject_assigned: teacher.subject_assigned,
        name: req.user.name
      },
      subjects
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch teacher dashboard', error: error.message });
  }
});

router.get('/subjects/:subjectId/students', async (req, res) => {
  const { subjectId } = req.params;
  const { date } = req.query;
  const selectedDate = date || new Date().toISOString().slice(0, 10);

  try {
    const teacher = await getTeacherIdForUser(req.user.id);
    if (!teacher) {
      return res.status(404).json({ message: 'Teacher profile not found' });
    }

    const subject = await getTeacherSubject(subjectId, teacher.teacher_id);
    if (!subject) {
      return res.status(404).json({ message: 'Subject not found for this teacher' });
    }

    const [students] = await pool.query(
      `SELECT
         s.student_id,
         u.name,
         u.email,
         u.phone,
         COALESCE(a.status, 'absent') AS status
       FROM students s
       JOIN users u ON s.user_id = u.id
       LEFT JOIN attendance a
         ON a.student_id = s.student_id
         AND a.subject_id = ?
         AND a.date = ?
       ORDER BY u.name ASC`,
      [subjectId, selectedDate]
    );

    return res.json({
      date: selectedDate,
      subject: {
        subject_id: subject.subject_id,
        subject_name: subject.subject_name,
        total_lectures: Number(subject.total_lectures || 0)
      },
      students
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch students for attendance', error: error.message });
  }
});

router.put('/subjects/:subjectId/semester-total', async (req, res) => {
  const { subjectId } = req.params;
  const totalLectures = Number(req.body?.totalLectures);

  if (!Number.isInteger(totalLectures) || totalLectures <= 0) {
    return res.status(400).json({ message: 'totalLectures must be a positive integer' });
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const teacher = await getTeacherIdForUser(req.user.id);
    if (!teacher) {
      await connection.rollback();
      return res.status(404).json({ message: 'Teacher profile not found' });
    }

    const subject = await getTeacherSubject(subjectId, teacher.teacher_id, connection);
    if (!subject) {
      await connection.rollback();
      return res.status(404).json({ message: 'Subject not found for this teacher' });
    }

    const [attendanceRows] = await connection.query(
      'SELECT COUNT(DISTINCT date) AS recorded FROM attendance WHERE subject_id = ?',
      [subjectId]
    );

    const recordedLectures = Number(attendanceRows[0]?.recorded || 0);

    if (recordedLectures > 0) {
      await connection.rollback();
      return res.status(400).json({
        message: 'Semester total lectures can only be set before attendance marking starts for the subject'
      });
    }

    await connection.query('UPDATE subjects SET total_lectures = ? WHERE subject_id = ?', [
      totalLectures,
      subjectId
    ]);

    await connection.commit();
    return res.json({ message: 'Semester total lectures updated', totalLectures });
  } catch (error) {
    await connection.rollback();
    return res.status(500).json({ message: 'Failed to update semester total lectures', error: error.message });
  } finally {
    connection.release();
  }
});

router.post('/attendance/mark', async (req, res) => {
  const { subjectId, date, records } = req.body;

  if (!subjectId || !date || !Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ message: 'subjectId, date and records are required' });
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const teacher = await getTeacherIdForUser(req.user.id);
    if (!teacher) {
      await connection.rollback();
      return res.status(404).json({ message: 'Teacher profile not found' });
    }

    const subject = await getTeacherSubject(subjectId, teacher.teacher_id, connection);
    if (!subject) {
      await connection.rollback();
      return res.status(404).json({ message: 'Subject not found for this teacher' });
    }

    const fixedTotalLectures = Number(subject.total_lectures || 0);
    if (fixedTotalLectures <= 0) {
      await connection.rollback();
      return res.status(400).json({
        message: 'Set semester total lectures for this subject before marking attendance'
      });
    }

    const [dayExistsRows] = await connection.query(
      'SELECT 1 FROM attendance WHERE subject_id = ? AND date = ? LIMIT 1',
      [subjectId, date]
    );

    const [lectureCountRows] = await connection.query(
      'SELECT COUNT(DISTINCT date) AS total FROM attendance WHERE subject_id = ?',
      [subjectId]
    );

    const recordedLectures = Number(lectureCountRows[0]?.total || 0);
    const isNewLectureDate = dayExistsRows.length === 0;

    if (isNewLectureDate && recordedLectures >= fixedTotalLectures) {
      await connection.rollback();
      return res.status(400).json({
        message: `Cannot add more lecture days. Fixed semester total is ${fixedTotalLectures}`
      });
    }

    for (const record of records) {
      const { studentId, status } = record;
      if (!studentId || !['present', 'absent'].includes(status)) {
        await connection.rollback();
        return res.status(400).json({ message: 'Each record needs valid studentId and status' });
      }

      await connection.query(
        `INSERT INTO attendance (student_id, subject_id, date, status)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status)`,
        [studentId, subjectId, date, status]
      );
    }

    await connection.commit();

    const [latestCountRows] = await connection.query(
      'SELECT COUNT(DISTINCT date) AS total FROM attendance WHERE subject_id = ?',
      [subjectId]
    );

    return res.json({
      message: 'Attendance updated successfully',
      recordedLectures: Number(latestCountRows[0]?.total || 0),
      totalLectures: fixedTotalLectures
    });
  } catch (error) {
    await connection.rollback();
    return res.status(500).json({ message: 'Failed to mark attendance', error: error.message });
  } finally {
    connection.release();
  }
});

module.exports = router;
