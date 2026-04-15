const schedule = require('node-schedule');
const { runFullAttendanceScan } = require('./attendanceAlertService');

let scheduledJob = null;

/**
 * Initialize attendance alert scheduler
 * Runs every day at specified time (default: 8:00 AM)
 * Format: '0 8 * * *' (cron format)
 */
function initializeAttendanceAlertScheduler(cronTime = '0 8 * * *') {
  // Cancel existing job if any
  if (scheduledJob) {
    scheduledJob.cancel();
  }

  scheduledJob = schedule.scheduleJob(cronTime, async () => {
    const timestamp = new Date().toISOString();
    // eslint-disable-next-line no-console
    console.log(`[${timestamp}] Running automated attendance alert scan...`);

    try {
      const results = await runFullAttendanceScan();

      // eslint-disable-next-line no-console
      console.log(`[${timestamp}] Attendance scan completed:`, {
        totalScanned: results.totalScanned,
        alertsSent: results.alertsSent,
        errors: results.errors.length,
        summary: results.summary.length > 0 ? results.summary : 'No alerts sent'
      });
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(`[${timestamp}] Attendance scan failed:`, error.message);
    }
  });

  // eslint-disable-next-line no-console
  console.log(`Attendance alert scheduler initialized. Cron: ${cronTime}`);
  return scheduledJob;
}

/**
 * Stop the scheduler
 */
function stopAttendanceAlertScheduler() {
  if (scheduledJob) {
    scheduledJob.cancel();
    scheduledJob = null;
    // eslint-disable-next-line no-console
    console.log('Attendance alert scheduler stopped');
  }
}

/**
 * Manually trigger attendance scan (for testing or immediate execution)
 */
async function triggerAttendanceScan() {
  const timestamp = new Date().toISOString();
  // eslint-disable-next-line no-console
  console.log(`[${timestamp}] Manual attendance scan triggered`);

  try {
    const results = await runFullAttendanceScan();
    // eslint-disable-next-line no-console
    console.log(`[${timestamp}] Manual scan completed:`, results);
    return results;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error(`[${timestamp}] Manual scan failed:`, error.message);
    throw error;
  }
}

/**
 * Get scheduler status and next run time
 */
function getSchedulerStatus() {
  if (!scheduledJob) {
    return {
      active: false,
      nextInvocation: null,
      message: 'Attendance alert scheduler is not active'
    };
  }

  return {
    active: true,
    nextInvocation: scheduledJob.nextInvocation().toString(),
    message: 'Attendance alert scheduler is active'
  };
}

module.exports = {
  initializeAttendanceAlertScheduler,
  stopAttendanceAlertScheduler,
  triggerAttendanceScan,
  getSchedulerStatus
};
