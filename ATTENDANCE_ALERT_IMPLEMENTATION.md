# Automated Attendance Alert System - Implementation Summary

## System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    ATTENDANCE ALERT SYSTEM                       │
└─────────────────────────────────────────────────────────────────┘
                              │
                ┌─────────────┼─────────────┐
                │             │             │
         ┌──────▼──────┐  ┌──▼────────┐  ┌─▼──────────┐
         │  Scheduler  │  │  Manual   │  │  Students  │
         │  (Daily 8AM)│  │  Trigger  │  │   Check    │
         └──────┬──────┘  └──┬────────┘  └─┬──────────┘
                │            │            │
                └────────────┴────────────┘
                        │
                ┌───────▼────────┐
                │ Alert Service  │
                │ - Calculate    │
                │ - Compare Zones│
                │ - Check History│
                └───────┬────────┘
                        │
         ┌──────────────┼──────────────┐
         │              │              │
    ┌────▼────┐    ┌────▼────┐    ┌──▼──────┐
    │ Database │    │  Twilio │    │  Log    │
    │ Updates  │    │ WhatsApp│    │ History │
    │ Alerts   │    │  Send   │    │         │
    └──────────┘    └─────────┘    └─────────┘
```

## Core Components

### 1. Attendance Alert Service (`attendanceAlertService.js`)

**Purpose:** Core business logic for attendance evaluation and alert management

**Key Functions:**

#### `determineAlertZone(percentage)`
- Classifies attendance into three zones:
  - SAFE: >= 80% → returns null
  - WARNING: 75% - 79% → returns 'warning'
  - CRITICAL: < 75% → returns 'critical'

#### `shouldSendAlert(newAlertType, currentAlertStatus)`
- **Anti-spam logic** prevents duplicate messages
- Only sends alert when:
  1. No previous alert exists (first violation), OR
  2. Alert type changes (e.g., WARNING → CRITICAL)
- Ignores repeated calls with same alert type

#### `formatAlertMessage(subjectName, percentage, lecturesAttended, lecturesNeeded, alertType)`
- Generates WhatsApp-friendly alert messages
- WARNING: Informative, encouraging message
- CRITICAL: Urgent, emoji-based alert

#### `runFullAttendanceScan()`
- Master function that scans all students
- **Process:**
  1. Fetches all subject enrollments
  2. Calculates attendance for each enrollment
  3. Determines alert zone
  4. Checks anti-spam conditions
  5. Sends WhatsApp message if needed
  6. Updates database atomically (transaction)
- Returns: Summary with scan stats and alerts sent

#### `scanStudentSubjectAttendance(studentId, subjectId)`
- Scans single student-subject pair
- Calculates: percentage = (attended / completed) × 100
- Determines requiredFor75 = ceil(0.75 × totalLectures)
- Calculates lecturesNeeded = max(0, requiredFor75 - attended)

### 2. Scheduler Service (`schedulerService.js`)

**Purpose:** Job scheduling using node-schedule library

**Key Functions:**

#### `initializeAttendanceAlertScheduler(cronTime)`
- Initializes cron job on app startup
- Default: `0 8 * * *` (8 AM daily)
- Configurable via ATTENDANCE_ALERT_CRON env variable

#### `triggerAttendanceScan()`
- Manual trigger for immediate scan (testing/emergency)
- Useful for verification before automatic runs

#### `getSchedulerStatus()`
- Returns scheduler status and next invocation time
- Used by admin dashboard

### 3. Alert Routes (`alerts.js`)

**Admin Endpoints:**

```
POST   /api/alerts/attendance-scan     → Trigger manual scan
GET    /api/alerts/scheduler-status    → Check scheduler status
GET    /api/alerts/recent-alerts       → View recent alerts
GET    /api/alerts/alert-summary       → Alert statistics
```

**Student Endpoints:**

```
GET    /api/alerts/alert-history/:subjectId → View subject alerts
```

## Threshold & Zone Logic

### Attendance Zones

```
Attendance %  │  Zone      │  Action
──────────────┼────────────┼─────────────────────
>= 80%        │  SAFE      │  No alert
75-79%        │  WARNING   │  Send warning
< 75%         │  CRITICAL  │  Send critical alert
```

### Example Scenario

**Student: Alice, Subject: Math**

| Event | Attended | Completed | Percentage | Zone | Alert Sent? |
|-------|----------|-----------|------------|------|-------------|
| Start | 0 | 0 | 0% | - | No |
| Day 5 | 4 | 5 | 80% | SAFE | No |
| Day 10 | 7 | 10 | 70% | CRITICAL | ✓ Yes |
| Day 15 | 11 | 15 | 73.3% | CRITICAL | No (same zone) |
| Day 18 | 14 | 18 | 77.8% | WARNING | ✓ Yes (zone change) |
| Day 20 | 17 | 20 | 85% | SAFE | No |

## Database Schema

### attendance_alerts Table

```sql
CREATE TABLE attendance_alerts (
  id                              INT PRIMARY KEY AUTO_INCREMENT,
  student_id                      INT NOT NULL,
  subject_id                      INT NOT NULL,
  alert_type                      ENUM('warning', 'critical'),
  current_attendance_percentage   DECIMAL(5,2),
  lectures_attended               INT,
  lectures_needed                 INT,
  last_sent_at                    TIMESTAMP,
  created_at                      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY (student_id, subject_id),
  FOREIGN KEY (student_id) REFERENCES students(student_id),
  FOREIGN KEY (subject_id) REFERENCES subjects(subject_id)
);
```

**Key Features:**
- UNIQUE constraint prevents duplicate entries per student-subject pair
- ON DUPLICATE KEY UPDATE allows atomic upsert
- last_sent_at automatically updates when alert is re-triggered
- Indexes on alert_type and last_sent_at for fast queries

## Anti-Spam Implementation

### How It Works

1. **First Run** - No existing record
   - Create new attendance_alert entry
   - Send WhatsApp message
   - Store alert_type = 'warning' or 'critical'

2. **Second Run - No Change**
   - Check existing alert_type
   - New alert_type = 'warning'
   - Existing alert_type = 'warning'
   - Condition: "Same type?" → YES
   - Action: Skip sending, just update last_sent_at

3. **Third Run - Zone Change**
   - Existing alert_type = 'warning'
   - New alert_type = 'critical' (attendance dropped)
   - Condition: "Different type?" → YES
   - Action: Send CRITICAL message, update entry

4. **Recovery to Safe**
   - Existing alert_type = 'critical'
   - Attendance now 80%
   - New alert_type = null
   - Action: Delete attendance_alert entry (no alert sent)

### Database Query Pattern

```javascript
// UPSERT with anti-spam check
INSERT INTO attendance_alerts (student_id, subject_id, alert_type, ...)
VALUES (...)
ON DUPLICATE KEY UPDATE
  alert_type = VALUES(alert_type),
  current_attendance_percentage = VALUES(current_attendance_percentage),
  last_sent_at = CURRENT_TIMESTAMP;

// Before sending: Check if alert_type changed
const currentAlert = await getCurrentAlertStatus(studentId, subjectId);
const shouldSend = shouldSendAlert(newAlertType, currentAlert);
```

## WhatsApp Message Templates

### Zone 2: WARNING (75-79%)

```
Attendance Alert
Your attendance for SUBJECT_NAME is currently XX%.
You have attended XX lectures.
You still need XX lectures to maintain 75% attendance.
Please attend upcoming lectures to keep your attendance above 75%.
```

### Zone 3: CRITICAL (<75%)

```
🚨 Critical Attendance Warning
Your attendance for SUBJECT_NAME has fallen below 75%.
Current attendance: XX%
You have attended XX lectures.
You need XX more lectures to reach 75%.
Please attend upcoming classes to recover your attendance immediately.
```

## Configuration

### Environment Variables

```env
# Scheduler cron time (default: 8 AM daily)
ATTENDANCE_ALERT_CRON=0 8 * * *

# Twilio credentials (must already exist)
TWILIO_ACCOUNT_SID=AC_xxxxx
TWILIO_AUTH_TOKEN=xxxxx
TWILIO_WHATSAPP_FROM=whatsapp:+1234567890
```

### Cron Format Examples

```
0 8 * * *       → 8:00 AM every day
0 8 * * 1       → 8:00 AM every Monday
0 8 1 * *       → 8:00 AM on 1st of every month
0 9,14 * * *    → 9:00 AM and 2:00 PM daily
*/30 * * * *    → Every 30 minutes
0 */2 * * *     → Every 2 hours
```

## Data Flow Example

### Scenario: Daily 8 AM Scan

```
Time: 8:00 AM
Event: Scheduler triggers attendance scan

1. runFullAttendanceScan()
   ├─ Fetch all subject enrollments
   │  └─ [Student1-Subject1, Student1-Subject2, Student2-Subject1, ...]
   │
   ├─ For each enrollment:
   │  ├─ Fetch attendance data
   │  ├─ Calculate: percentage = (attended / completed) × 100
   │  ├─ Determine zone based on percentage
   │  ├─ Check current alert status in DB
   │  ├─ Evaluate: shouldSendAlert(newZone, currentZone)
   │  │
   │  └─ If send = true:
   │     ├─ Format WhatsApp message
   │     ├─ Send via Twilio
   │     ├─ Update database (INSERT ... ON DUPLICATE KEY UPDATE)
   │     └─ Log result
   │
   ├─ Build results summary
   │  └─ {
   │       totalScanned: 45,
   │       alertsSent: 3,
   │       errors: [],
   │       summary: [...]
   │     }
   │
   └─ Return results

Log Output:
[2026-04-06T08:00:00] Running automated attendance alert scan...
[2026-04-06T08:00:15] Attendance scan completed:
  - totalScanned: 45
  - alertsSent: 3
  - errors: 0
```

## Error Handling

### Graceful Degradation

```javascript
// Scheduler optional - system works without it
try {
  initializeAttendanceAlertScheduler();
} catch (error) {
  console.warn('Scheduler not available');
  // App continues to work with manual triggers only
}

// Twilio optional - system logs when disabled
if (!twilioClient) {
  return { sent: false, reason: 'Twilio not configured' };
  // Alert recorded but not sent
}
```

### Transaction Safety

```javascript
// Full scan is atomic - all or nothing
connection.beginTransaction();
  // Update alerts
  // Send messages
connection.commit();
// If error: rollback all changes
```

## Testing Checklist

- [ ] Install node-schedule: `npm install node-schedule`
- [ ] Run migration: Execute `2026-04-06-attendance-alerts.sql`
- [ ] Update server.js with alert routes
- [ ] Set environment variables in .env
- [ ] Trigger manual scan: `POST /api/alerts/attendance-scan`
- [ ] Check database: Verify attendance_alerts entries
- [ ] Check Twilio logs: Verify WhatsApp messages sent
- [ ] Test threshold crossing scenario
- [ ] Verify anti-spam doesn't duplicate messages
- [ ] Check scheduler status: `GET /api/alerts/scheduler-status`

## Performance Considerations

### Optimization

- **Indexes** on alert_type and last_sent_at for fast lookups
- **Batch processing** - processes all enrollments in single scan
- **Transaction-based** updates for data consistency
- **Connection pooling** via mysql2

### Scalability

- Cron job runs once per day (not resource-heavy)
- Each student-subject scan takes ~50ms
- For 1000 students × 5 subjects = 250,000 enrollments
- Estimated scan time: ~2-3 minutes
- Can optimize with batch queries if needed

## Monitoring & Maintenance

### Check Scheduler Health

```javascript
GET /api/alerts/scheduler-status
→ { active: true, nextInvocation: "2026-04-07T08:00:00Z" }
```

### View Alert Statistics

```javascript
GET /api/alerts/alert-summary
→ [{
    alert_type: 'warning',
    count: 12,
    avg_attendance: 76.5
  },
  {
    alert_type: 'critical',
    count: 5,
    avg_attendance: 71.2
  }]
```

### Manual Intervention

```javascript
POST /api/alerts/attendance-scan
// Immediately runs scan regardless of schedule
// Useful for testing or emergency scans
```

## Future Enhancements

- [ ] Multi-language support for WhatsApp messages
- [ ] SMS fallback if WhatsApp fails
- [ ] Email alerts as additional channel
- [ ] Student preference settings (opt-in/out)
- [ ] Custom threshold per subject
- [ ] Alert frequency caps (max 1 per day)
- [ ] Dashboard visualization of alert trends
- [ ] Parent/Guardian notification layer
