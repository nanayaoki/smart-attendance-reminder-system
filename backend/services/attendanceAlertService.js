const pool = require('../config/db');
const { sendLowAttendanceAlert } = require('./whatsappService');
const { calculateAttendanceStats } = require('../utils/attendanceMath');

// Alert type constants
const ALERT_TYPES = {
  WARNING: 'warning',
  CRITICAL: 'critical'
};

// Attendance zones
const ZONES = {
  SAFE: 80,
  WARNING: 75,
  CRITICAL: 0
};

/**
 * Determine alert type based on attendance percentage
 * SAFE: >= 80% (no alert)
 * WARNING: 75% <= attendance < 80%
 * CRITICAL: < 75%
 */
function determineAlertZone(percentage) {
  if (percentage >= ZONES.SAFE) {
    return null; // SAFE zone - no alert
  }
  if (percentage >= ZONES.WARNING) {
    return ALERT_TYPES.WARNING;
  }
  return ALERT_TYPES.CRITICAL;
}

/**
 * Get the current alert status for a specific student-subject pair
 */
async function getCurrentAlertStatus(studentId, subjectId, connection = pool) {
  const [rows] = await connection.query(
    `SELECT id, alert_type, last_sent_at, current_attendance_percentage
     FROM attendance_alerts
     WHERE student_id = ? AND subject_id = ?`,
    [studentId, subjectId]
  );

  return rows[0] || null;
}

/**
 * Check if alert should be sent based on threshold crossing
 * Only send if:
 * 1. No previous alert exists, OR
 * 2. Student moved to a different zone (e.g., WARNING -> CRITICAL)
 */
function shouldSendAlert(newAlertType, currentAlertStatus) {
  // No previous alert = send if new alert is needed
  if (!currentAlertStatus) {
    return newAlertType !== null;
  }

  // If moving from safe zone (null) to warning/critical = send
  if (currentAlertStatus.alert_type !== newAlertType) {
    return true;
  }

  // Same alert type = don't spam (no change)
  return false;
}

/**
 * Format the WhatsApp alert message based on alert type
 */
function formatAlertMessage(subjectName, percentage, lecturesAttended, lecturesNeeded, alertType) {
  if (alertType === ALERT_TYPES.WARNING) {
    return `Attendance Alert
Your attendance for ${subjectName} is currently ${percentage}%.
You have attended ${lecturesAttended} lectures.
You still need ${lecturesNeeded} lectures to maintain 75% attendance.
Please attend upcoming lectures to keep your attendance above 75%.`;
  }

  if (alertType === ALERT_TYPES.CRITICAL) {
    return `🚨 Critical Attendance Warning
Your attendance for ${subjectName} has fallen below 75%.
Current attendance: ${percentage}%
You have attended ${lecturesAttended} lectures.
You need ${lecturesNeeded} more lectures to reach 75%.
Please attend upcoming classes to recover your attendance immediately.`;
  }

  return '';
}

/**
 * Update or insert alert status in database
 */
async function updateAlertStatus(studentId, subjectId, alertType, percentage, lecturesAttended, lecturesNeeded, connection = pool) {
  if (!alertType) {
    // Delete alert if moving back to safe zone
    await connection.query('DELETE FROM attendance_alerts WHERE student_id = ? AND subject_id = ?', [
      studentId,
      subjectId
    ]);
    return null;
  }

  const [result] = await connection.query(
    `INSERT INTO attendance_alerts (student_id, subject_id, alert_type, current_attendance_percentage, lectures_attended, lectures_needed)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       alert_type = VALUES(alert_type),
       current_attendance_percentage = VALUES(current_attendance_percentage),
       lectures_attended = VALUES(lectures_attended),
       lectures_needed = VALUES(lectures_needed),
       last_sent_at = CURRENT_TIMESTAMP`,
    [studentId, subjectId, alertType, percentage, lecturesAttended, lecturesNeeded]
  );

  return result;
}

/**
 * Scan attendance for a single student-subject pair and send alert if needed
 */
async function scanStudentSubjectAttendance(studentId, subjectId, connection = pool) {
  try {
    // Fetch attendance data
    const [attendanceRows] = await connection.query(
      `SELECT
         sub.subject_id,
         sub.subject_name,
         sub.total_lectures,
         u.phone,
         SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS attended_lectures,
         COUNT(a.attendance_id) AS recorded_lectures
       FROM subjects sub
       LEFT JOIN attendance a ON a.subject_id = sub.subject_id AND a.student_id = ?
       LEFT JOIN students s ON s.student_id = ?
       LEFT JOIN users u ON u.id = s.user_id
       WHERE sub.subject_id = ?
       GROUP BY sub.subject_id
       LIMIT 1`,
      [studentId, studentId, subjectId]
    );

    if (attendanceRows.length === 0) {
      return { success: false, reason: 'Subject or student not found' };
    }

    const row = attendanceRows[0];

    // Skip if subject has no fixed total lectures yet
    if (!row.total_lectures || row.total_lectures <= 0) {
      return { success: false, reason: 'Subject total lectures not set' };
    }

    // Calculate attendance stats
    const attended = Number(row.attended_lectures || 0);
    const completed = Number(row.recorded_lectures || 0);
    const total = Number(row.total_lectures);

    const stats = calculateAttendanceStats(attended, completed, total);
    const percentage = stats.currentAttendancePercentage;
    const lecturesNeeded = stats.lecturesNeeded;

    // Determine alert zone
    const nextAlertType = determineAlertZone(percentage);
    const currentAlert = await getCurrentAlertStatus(studentId, subjectId, connection);

    // Check if alert should be sent
    const shouldSend = shouldSendAlert(nextAlertType, currentAlert);

    // Update alert status in database
    await updateAlertStatus(studentId, subjectId, nextAlertType, percentage, attended, lecturesNeeded, connection);

    // Send WhatsApp message if needed
    let messageSent = false;
    if (shouldSend && nextAlertType && row.phone) {
      const message = formatAlertMessage(row.subject_name, percentage, attended, lecturesNeeded, nextAlertType);
      const result = await sendLowAttendanceAlert(row.phone, message);

      if (result.sent) {
        messageSent = true;
      }

      return {
        success: true,
        studentId,
        subjectId,
        subjectName: row.subject_name,
        percentage,
        alertType: nextAlertType,
        messageSent,
        result
      };
    }

    return {
      success: true,
      studentId,
      subjectId,
      subjectName: row.subject_name,
      percentage,
      alertType: nextAlertType,
      messageSent: false,
      reason: nextAlertType ? 'No threshold cross detected' : 'In safe zone'
    };
  } catch (error) {
    return { success: false, reason: error.message };
  }
}

/**
 * Master scan: Check attendance for all students across all their enrolled subjects
 * Returns summary of actions taken
 */
async function runFullAttendanceScan() {
  const connection = await pool.getConnection();
  const results = {
    totalScanned: 0,
    alertsSent: 0,
    errors: [],
    summary: []
  };

  try {
    await connection.beginTransaction();

    // Fetch all student-subject enrollments
    const [enrollments] = await connection.query(
      `SELECT DISTINCT se.student_id, se.subject_id
       FROM subject_enrollments se
       JOIN subjects s ON s.subject_id = se.subject_id
       WHERE s.total_lectures > 0
       ORDER BY se.student_id, se.subject_id`
    );

    // Process each student-subject pair
    for (const enrollment of enrollments) {
      results.totalScanned++;

      const scanResult = await scanStudentSubjectAttendance(
        enrollment.student_id,
        enrollment.subject_id,
        connection
      );

      if (scanResult.success) {
        if (scanResult.messageSent) {
          results.alertsSent++;
          results.summary.push({
            studentId: enrollment.student_id,
            subjectId: enrollment.subject_id,
            subjectName: scanResult.subjectName,
            percentage: scanResult.percentage,
            alertType: scanResult.alertType,
            messageSent: true
          });
        }
      } else {
        results.errors.push({
          studentId: enrollment.student_id,
          subjectId: enrollment.subject_id,
          reason: scanResult.reason
        });
      }
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    results.errors.push({ reason: error.message });
  } finally {
    connection.release();
  }

  return results;
}

/**
 * Get alert history for a specific student in a subject
 */
async function getAlertHistory(studentId, subjectId, limit = 10) {
  const [rows] = await pool.query(
    `SELECT id, alert_type, current_attendance_percentage, lectures_attended, lectures_needed, last_sent_at, created_at
     FROM attendance_alerts
     WHERE student_id = ? AND subject_id = ?
     ORDER BY last_sent_at DESC
     LIMIT ?`,
    [studentId, subjectId, limit]
  );

  return rows;
}

module.exports = {
  ALERT_TYPES,
  ZONES,
  determineAlertZone,
  getCurrentAlertStatus,
  shouldSendAlert,
  formatAlertMessage,
  updateAlertStatus,
  scanStudentSubjectAttendance,
  runFullAttendanceScan,
  getAlertHistory
};
