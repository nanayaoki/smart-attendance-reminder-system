# Automated Attendance Alert System - Setup Guide

## Overview
This system automatically scans student attendance and sends WhatsApp alerts based on attendance zones:
- **SAFE**: >= 80% (no alert)
- **WARNING**: 75% - 79% (sends warning message)
- **CRITICAL**: < 75% (sends critical alert)

## Installation Steps

### 1. Install Required Dependency
```bash
npm install node-schedule
```

### 2. Update backend/server.js
Replace the current server.js with the following code structure:

```javascript
const express = require('express');
const cors = require('cors');
const path = require('path');
const morgan = require('morgan');
const dotenv = require('dotenv');

const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const teacherRoutes = require('./routes/teacher');
const studentRoutes = require('./routes/student');
const alertRoutes = require('./routes/alerts');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const frontendRoot = path.join(__dirname, '../frontend');

app.use(cors());
app.use(express.json());
app.use(morgan('dev'));
app.use(express.static(frontendRoot));

// Initialize scheduler (optional, requires node-schedule)
let schedulerInitialized = false;
try {
  const { initializeAttendanceAlertScheduler } = require('./services/schedulerService');
  const cronTime = process.env.ATTENDANCE_ALERT_CRON || '0 8 * * *'; // Default: 8 AM daily
  initializeAttendanceAlertScheduler(cronTime);
  schedulerInitialized = true;
  console.log('✓ Attendance alert scheduler initialized');
} catch (error) {
  console.warn('⚠ Attendance alert scheduler not initialized. Ensure node-schedule is installed.');
}

// ... rest of your server setup ...

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/teacher', teacherRoutes);
app.use('/api/student', studentRoutes);
app.use('/api/alerts', alertRoutes);  // Add this line

// ... rest of the code ...
```

### 3. Run Database Migration
Execute the following SQL to create the attendance_alerts table:

```sql
-- Run this file: database/migrations/2026-04-06-attendance-alerts.sql
```

### 4. Configure Environment Variables
Add to your `.env` file:

```env
# Twilio configuration (should already exist)
TWILIO_ACCOUNT_SID=your_account_sid
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_WHATSAPP_FROM=whatsapp:+1234567890

# Attendance Alert Scheduler (optional)
ATTENDANCE_ALERT_CRON=0 8 * * *  # 8 AM every day
```

## Files Created

1. **database/migrations/2026-04-06-attendance-alerts.sql**
   - Database schema for attendance_alerts table
   - Tracks alert history and prevents duplicate messages

2. **backend/services/attendanceAlertService.js**
   - Core attendance evaluation logic
   - Zone determination (SAFE, WARNING, CRITICAL)
   - Anti-spam mechanism
   - WhatsApp message formatting
   - Database operations

3. **backend/services/schedulerService.js**
   - Job scheduler using node-schedule
   - Runs attendance scans on configured schedule
   - Manual trigger capability for testing

4. **backend/routes/alerts.js**
   - Admin endpoints to trigger scans and view alerts
   - Student endpoint to view alert history
   - Dashboard endpoints for alert analytics

## API Endpoints

### Admin Endpoints (requires admin role)

#### Trigger Manual Attendance Scan
```
POST /api/alerts/attendance-scan
```
Returns: Scan results with number of alerts sent

#### Get Scheduler Status
```
GET /api/alerts/scheduler-status
```
Returns: Current scheduler status and next run time

#### Get Recent Alerts
```
GET /api/alerts/recent-alerts?limit=50
```
Returns: List of recent alerts across all students

#### Get Alert Summary
```
GET /api/alerts/alert-summary
```
Returns: Alert statistics grouped by type

### Student Endpoints (requires student role)

#### Get Alert History for Subject
```
GET /api/alerts/alert-history/:subjectId
```
Returns: Past alerts for the specified subject

## How It Works

### 1. Automated Scan Process
- Runs daily at 8:00 AM (configurable via ATTENDANCE_ALERT_CRON)
- Fetches all students and their enrolled subjects
- Calculates attendance percentage for each subject
- Compares with threshold rules

### 2. Threshold Rules
```
Attendance % :  Alert Type
>= 80%       :  SAFE (no alert)
75% - 79%    :  WARNING
< 75%        :  CRITICAL
```

### 3. Anti-Spam Mechanism
- Stores current alert status in database
- Only sends alert when student crosses threshold
  - Example: 80% → 77% (sends WARNING)
  - Example: 77% → 74% (sends CRITICAL)
- No duplicate messages for same alert type

### 4. Message Format

**Warning Message:**
```
Attendance Alert
Your attendance for SUBJECT_NAME is currently XX%.
You have attended XX lectures.
You still need XX lectures to maintain 75% attendance.
Please attend upcoming lectures to keep your attendance above 75%.
```

**Critical Message:**
```
🚨 Critical Attendance Warning
Your attendance for SUBJECT_NAME has fallen below 75%.
Current attendance: XX%
You have attended XX lectures.
You need XX more lectures to reach 75%.
Please attend upcoming classes to recover your attendance immediately.
```

## Database Schema

### attendance_alerts Table
```sql
- id: INT PRIMARY KEY
- student_id: INT (Foreign Key to students)
- subject_id: INT (Foreign Key to subjects)
- alert_type: ENUM('warning', 'critical')
- current_attendance_percentage: DECIMAL(5,2)
- lectures_attended: INT
- lectures_needed: INT
- last_sent_at: TIMESTAMP (auto-updates on alert)
- created_at: TIMESTAMP
```

## Testing the System

### 1. Manual Scan (Admin Only)
```bash
curl -X POST http://localhost:5000/api/alerts/attendance-scan \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN" \
  -H "Content-Type: application/json"
```

### 2. Check Scheduler Status
```bash
curl -X GET http://localhost:5000/api/alerts/scheduler-status \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN"
```

### 3. View Recent Alerts
```bash
curl -X GET "http://localhost:5000/api/alerts/recent-alerts?limit=10" \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN"
```

## Troubleshooting

### node-schedule not found
```
Error: Cannot find module 'node-schedule'
```
**Solution:** Run `npm install node-schedule`

### Twilio credentials not configured
```
Message sent: false, reason: "Twilio credentials not configured"
```
**Solution:** Ensure TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN are set in .env

### Student phone number missing
```
Message sent: false, reason: "Student phone missing"
```
**Solution:** Ensure all students have phone numbers in users table

### No alerts being sent
1. Check if scheduler is initialized: `GET /api/alerts/scheduler-status`
2. Manually trigger scan: `POST /api/alerts/attendance-scan`
3. Check attendance_alerts table for entry creation
4. Verify subject has total_lectures set
5. Verify student-subject enrollment exists

## Cron Time Format

Default: `0 8 * * *` (8:00 AM every day)

Common examples:
- `0 8 * * *` - Every day at 8:00 AM
- `0 9 * * 1` - Every Monday at 9:00 AM
- `0 */2 * * *` - Every 2 hours
- `*/30 * * * *` - Every 30 minutes

## Key Features

✓ Automatic daily scanning
✓ WhatsApp integration via Twilio
✓ Anti-spam with threshold-based alerts
✓ Attendance zone classification (SAFE/WARNING/CRITICAL)
✓ Alert history tracking
✓ Manual scan trigger for testing
✓ Admin dashboard for alert management
✓ Student alert history viewing
✓ Comprehensive error logging
