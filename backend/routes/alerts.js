const express = require('express');
const pool = require('../config/db');
const { authRequired, allowRoles } = require('../middleware/auth');
const { triggerAttendanceScan, getSchedulerStatus } = require('../services/schedulerService');
const { getAlertHistory } = require('../services/attendanceAlertService');

const router = express.Router();

/**
 * Admin: Manually trigger attendance alert scan
 * Useful for testing or immediate execution
 */
router.post('/attendance-scan', authRequired, allowRoles('admin'), async (req, res) => {
  try {
    const results = await triggerAttendanceScan();
    return res.json({
      message: 'Attendance scan completed',
      results
    });
  } catch (error) {
    return res.status(500).json({
      message: 'Attendance scan failed',
      error: error.message
    });
  }
});

/**
 * Admin: Get scheduler status
 */
router.get('/scheduler-status', authRequired, allowRoles('admin'), (_req, res) => {
  const status = getSchedulerStatus();
  return res.json(status);
});

/**
 * Student: Get alert history for a specific subject
 */
router.get('/alert-history/:subjectId', authRequired, allowRoles('student'), async (req, res) => {
  const { subjectId } = req.params;

  try {
    const [studentRows] = await pool.query(
      'SELECT student_id FROM students WHERE user_id = ?',
      [req.user.id]
    );

    if (studentRows.length === 0) {
      return res.status(404).json({ message: 'Student not found' });
    }

    const studentId = studentRows[0].student_id;
    const history = await getAlertHistory(studentId, subjectId, 20);

    return res.json({
      subjectId,
      history
    });
  } catch (error) {
    return res.status(500).json({
      message: 'Failed to fetch alert history',
      error: error.message
    });
  }
});

/**
 * Admin: Get all recent alerts across system
 */
router.get('/recent-alerts', authRequired, allowRoles('admin'), async (req, res) => {
  const limit = req.query.limit || 50;

  try {
    const [alerts] = await pool.query(
      `SELECT
         aa.id,
         aa.student_id,
         aa.subject_id,
         aa.alert_type,
         aa.current_attendance_percentage,
         aa.lectures_attended,
         aa.lectures_needed,
         aa.last_sent_at,
         u.name AS student_name,
         u.email,
         u.phone,
         sub.subject_name
       FROM attendance_alerts aa
       JOIN students s ON s.student_id = aa.student_id
       JOIN users u ON u.id = s.user_id
       JOIN subjects sub ON sub.subject_id = aa.subject_id
       ORDER BY aa.last_sent_at DESC
       LIMIT ?`,
      [limit]
    );

    return res.json({
      totalAlerts: alerts.length,
      alerts
    });
  } catch (error) {
    return res.status(500).json({
      message: 'Failed to fetch alerts',
      error: error.message
    });
  }
});

/**
 * Admin: Get alert summary by type
 */
router.get('/alert-summary', authRequired, allowRoles('admin'), async (req, res) => {
  try {
    const [summary] = await pool.query(
      `SELECT
         alert_type,
         COUNT(*) AS count,
         AVG(current_attendance_percentage) AS avg_attendance,
         MIN(current_attendance_percentage) AS min_attendance,
         MAX(current_attendance_percentage) AS max_attendance
       FROM attendance_alerts
       GROUP BY alert_type`
    );

    return res.json(summary);
  } catch (error) {
    return res.status(500).json({
      message: 'Failed to fetch alert summary',
      error: error.message
    });
  }
});

module.exports = router;
