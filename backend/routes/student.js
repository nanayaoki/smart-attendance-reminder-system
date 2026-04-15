const express = require('express');
const pool = require('../config/db');
const { authRequired, allowRoles } = require('../middleware/auth');
const {
  calculateAttendancePercentage,
  calculateAttendanceStats
} = require('../utils/attendanceMath');
const { calculateRequiredCgpa } = require('../utils/cgpaMath');

const router = express.Router();

router.use(authRequired, allowRoles('student'));

async function getStudentIdForUser(userId) {
  const [rows] = await pool.query('SELECT student_id FROM students WHERE user_id = ?', [userId]);
  return rows[0]?.student_id;
}

router.get('/dashboard', async (req, res) => {
  try {
    const studentId = await getStudentIdForUser(req.user.id);
    if (!studentId) {
      return res.status(404).json({ message: 'Student profile not found' });
    }

    const [[profile]] = await pool.query(
      `SELECT
         s.student_id,
         s.course,
        s.division,
        s.roll_no,
         s.year,
         s.semester,
         u.name,
         u.email,
         u.phone
       FROM students s
       JOIN users u ON s.user_id = u.id
       WHERE s.student_id = ?`,
      [studentId]
    );

    const [subjectStatsRaw] = await pool.query(
      `SELECT
         sub.subject_id,
         sub.subject_name,
         sub.total_lectures,
         SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS attended_lectures,
         COUNT(a.attendance_id) AS recorded_lectures
       FROM subjects sub
       LEFT JOIN attendance a
         ON a.subject_id = sub.subject_id
         AND a.student_id = ?
       GROUP BY sub.subject_id
       ORDER BY sub.subject_name`,
      [studentId]
    );

    const subjectStats = [];

    for (const row of subjectStatsRaw) {
      const attended = Number(row.attended_lectures || 0);
      const completed = Number(row.recorded_lectures || 0);
      const total = Number(row.total_lectures || 0);
      const stats = calculateAttendanceStats(attended, completed, total);

      subjectStats.push({
        subject_id: row.subject_id,
        subject_name: row.subject_name,
        total_lectures: total,
        lectures_completed: completed,
        attended_lectures: attended,
        attendance_percentage: stats.currentAttendancePercentage,
        required_for_75: stats.requiredFor75,
        lectures_remaining: stats.lecturesRemaining,
        lectures_needed_for_75: stats.lecturesNeeded,
        can_reach_75: stats.canReach75
      });
    }

    const totalAttended = subjectStats.reduce((sum, s) => sum + s.attended_lectures, 0);
    const lecturesCompleted = subjectStats.reduce((sum, s) => sum + s.lectures_completed, 0);
    const overallAttendance = calculateAttendancePercentage(totalAttended, lecturesCompleted);

    return res.json({
      profile,
      subjectStats,
      overallAttendance,
      smartReminders: subjectStats
        .filter((s) => s.attendance_percentage < 80)
        .map((s) => {
          if (!s.can_reach_75) {
            return `${s.subject_name}: 75% is not achievable now because needed lectures exceed remaining semester lectures.`;
          }
          if (s.lectures_needed_for_75 === 0) {
            return `${s.subject_name}: you are already on track for 75% based on semester total.`;
          }
          return `${s.subject_name}: attend ${s.lectures_needed_for_75} more lectures to reach 75%.`;
        })
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch student dashboard', error: error.message });
  }
});

router.get('/leaderboard', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
         s.student_id,
         u.name,
         ROUND(
           (SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) / NULLIF(COUNT(a.attendance_id), 0)) * 100,
           2
         ) AS attendance_percentage
       FROM students s
       JOIN users u ON s.user_id = u.id
       LEFT JOIN attendance a ON a.student_id = s.student_id
       GROUP BY s.student_id, u.name
       ORDER BY attendance_percentage DESC
       LIMIT 10`
    );

    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch leaderboard', error: error.message });
  }
});

router.get('/calendar', async (req, res) => {
  try {
    const studentId = await getStudentIdForUser(req.user.id);
    if (!studentId) {
      return res.status(404).json({ message: 'Student profile not found' });
    }

    const [rows] = await pool.query(
      `SELECT
         date,
         SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_count,
         SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_count
       FROM attendance
       WHERE student_id = ?
       GROUP BY date
       ORDER BY date DESC
       LIMIT 90`,
      [studentId]
    );

    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch attendance calendar', error: error.message });
  }
});

router.get('/cgpa-goal', (req, res) => {
  const { currentCgpa, targetCgpa, currentSemester, totalSemesters } = req.query;

  const result = calculateRequiredCgpa({
    currentCgpa,
    targetCgpa,
    currentSemester,
    totalSemesters
  });

  if (result.error) {
    return res.status(400).json(result);
  }

  return res.json(result);
});

module.exports = router;
