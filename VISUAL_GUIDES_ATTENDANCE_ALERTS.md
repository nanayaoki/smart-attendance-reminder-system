# Attendance Alert System - Visual Guides

## System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                     NODE.JS BACKEND SERVER                          │
└─────────────────────────────────────────────────────────────────────┘
                              │
                ┌─────────────┼─────────────┐
                │             │             │
         ┌──────▼──────┐  ┌──▼──────┐  ┌──▼──────┐
         │  Scheduler  │  │  API    │  │  Manual │
         │  (8 AM)     │  │ Routes  │  │ Trigger │
         └──────┬──────┘  └──┬──────┘  └──┬──────┘
                │            │            │
                └────────────┴────────────┘
                        │
            ┌───────────▼────────────┐
            │ attendanceAlertService │
            │                        │
            │ - Zone Classification  │
            │ - Anti-Spam Check      │
            │ - Message Format       │
            │ - DB Update            │
            └───────────┬────────────┘
                        │
       ┌────────────────┼────────────────┐
       │                │                │
   ┌───▼────┐    ┌──────▼──────┐   ┌────▼─────┐
   │ MySQL  │    │   Twilio    │   │   Logs   │
   │Database│    │  WhatsApp   │   │  Console │
   │        │    │             │   │          │
   └────────┘    └─────────────┘   └──────────┘
```

## Data Flow: Daily Automated Scan

```
Time: 08:00 AM
    │
    ▼
┌─────────────────────────────────┐
│ Scheduler triggers scan job     │
└────────────┬────────────────────┘
             │
             ▼
┌─────────────────────────────────┐
│ PHASE 1: Fetch Data             │
│ - Get all student enrollments  │
│ - Get attendance records        │
│ - Get subject totals            │
└────────────┬────────────────────┘
             │
             ▼
┌─────────────────────────────────┐
│ PHASE 2: Calculate Attendance   │
│ percentage = attended/completed │
│ × 100                           │
└────────────┬────────────────────┘
             │
             ▼
┌─────────────────────────────────┐
│ PHASE 3: Determine Zone         │
│ >= 80% → SAFE                   │
│ 75-79% → WARNING                │
│ < 75%  → CRITICAL               │
└────────────┬────────────────────┘
             │
             ▼
┌─────────────────────────────────┐
│ PHASE 4: Check Anti-Spam        │
│ Query: Current alert status     │
│ if (newZone != oldZone) →       │
│   SHOULD_SEND = true            │
└────────────┬────────────────────┘
             │
    ┌────────┴────────┐
    │                 │
    ▼                 ▼
 SAFE/NO           SEND
   ALERT           ALERT
    │                 │
    │              ┌──▼─────────────┐
    │              │Send WhatsApp   │
    │              │via Twilio      │
    │              └──┬─────────────┘
    │                 │
    └─────────┬───────┘
              │
              ▼
   ┌──────────────────────────┐
   │ PHASE 5: Update Database │
   │ - INSERT/UPDATE alerts   │
   │ - Set alert_type         │
   │ - Update last_sent_at    │
   └──────────┬───────────────┘
              │
              ▼
   ┌──────────────────────────┐
   │ Return Results Summary   │
   │ - Total scanned         │
   │ - Alerts sent           │
   │ - Errors                │
   └──────────────────────────┘
```

## Decision Tree: Alert Determination

```
                    ┌─ Calculate Attendance
                    │
                    ▼
            ┌───────────────────┐
            │  Percentage = ?   │
            └─┬─────────┬─────┬─┘
              │         │     │
         ≥80% │    75-79% │ <75%
              │         │     │
         ┌────▼──┐   ┌──▼──┐ ┌─▼────┐
         │  SAFE │   │WARN │ │CRIT  │
         └────┬──┘   └──┬──┘ └──┬───┘
              │         │       │
              ▼         ▼       ▼
         ┌────────┐ ┌──────┐ ┌──────┐
         │No prev?│ │No prev?│No prev?
         │
         ├─────┬──────┬──────┬──────┬────┐
         │     │      │      │      │    │
         Y     N      Y      N      Y    N
         │     │      │      │      │    │
         ┌─────▼──┐ ┌─┴─┐ ┌─┴──┐ ┌─┴──┐│
         │Skip    │ │Send  │Send │Skip  │
         │No      │ │  │   │    │No    │
         │Alert   │ │  │   │    │Alert │
         └────────┘ │  │   │    └──────┘
                    │  │   │
                    └──┼───┘
                       │
            ┌──────────▼──────────┐
            │ Format WA Message   │
            └────────┬────────────┘
                     │
                     ▼
            ┌────────────────────┐
            │ Send via Twilio    │
            │ (WhatsApp)         │
            └────────┬───────────┘
                     │
                     ▼
            ┌────────────────────┐
            │ Update DB          │
            │ INSERT/UPDATE      │
            │ attendance_alerts  │
            └────────────────────┘
```

## Zone Transition Scenarios

```
SCENARIO 1: From Safe to Warning
┌─────────────────────────────────────┐
│ Day 1: 85% (SAFE)                  │
│ → No alert                          │
│                                     │
│ Day 5: 77% (WARNING)               │
│ → Alert sent: "Attendance Alert"   │
└─────────────────────────────────────┘

SCENARIO 2: From Warning to Critical
┌─────────────────────────────────────┐
│ Day 5: 77% (WARNING)                │
│ → Alert sent: "Attendance Alert"   │
│                                     │
│ Day 10: 73% (CRITICAL)              │
│ → Alert sent: "🚨 Critical Warning" │
└─────────────────────────────────────┘

SCENARIO 3: No Change - Anti-Spam
┌─────────────────────────────────────┐
│ Day 5: 77% (WARNING)                │
│ → Alert sent: "Attendance Alert"   │
│                                     │
│ Day 6: 77% (WARNING) - Same        │
│ → No alert (anti-spam triggered)   │
│ → Only DB updated: last_sent_at    │
└─────────────────────────────────────┘

SCENARIO 4: Recovery to Safe
┌─────────────────────────────────────┐
│ Day 10: 73% (CRITICAL)              │
│ → Alert sent: "🚨 Critical Warning" │
│                                     │
│ Day 15: 80% (SAFE)                  │
│ → Alert entry deleted from DB       │
│ → No message sent                   │
│ → Student is "cleared"              │
└─────────────────────────────────────┘
```

## Database State Transitions

```
              START
               │
               ▼
    ┌─────────────────────┐
    │ No attendance_alert │
    │ entry for S1, Sub2   │
    └──────────┬──────────┘
               │
    ┌──────────▼──────────┐
    │ Scan finds 73%      │
    │ (CRITICAL zone)     │
    └────────┬────────────┘
             │
    ┌────────▼─────────────────┐
    │ Create record:           │
    │ student_id: 5            │
    │ subject_id: 2            │
    │ alert_type: 'critical'   │
    │ percentage: 73.0         │
    │ last_sent_at: NOW        │
    └────────┬─────────────────┘
             │
    ┌────────▼──────────────────┐
    │ Send WhatsApp message     │
    │ Update last_sent_at       │
    └────────┬──────────────────┘
             │
    ┌────────▼──────────────────┐
    │ Next day: Scan again      │
    │ 73% → CRITICAL (same)     │
    └────────┬──────────────────┘
             │
    ┌────────▼──────────────────┐
    │ Check: alert_type same?   │
    │ YES → Skip message        │
    │ Update: last_sent_at      │
    └────────┬──────────────────┘
             │
    ┌────────▼──────────────────┐
    │ Day 3: Attendance improves│
    │ 82% → SAFE (leaves zone)  │
    └────────┬──────────────────┘
             │
    ┌────────▼──────────────────┐
    │ Delete attendance_alert   │
    │ entry for S1, Sub2        │
    │ No message               │
    └────────┬──────────────────┘
             │
             ▼
    ┌─────────────────────┐
    │ Status: CLEARED     │
    │ Can only get alert  │
    │ again if drops      │
    └─────────────────────┘
```

## Service Interaction Diagram

```
┌──────────────────────────────────────────────────────────────────┐
│                    ALERT ROUTES (alerts.js)                      │
│  POST /attendance-scan  GET /scheduler-status  GET /recent-alerts │
└──────────┬───────────────────┬──────────────────────┬────────────┘
           │                   │                      │
    ┌──────▼──────┐   ┌────────▼────────┐   ┌────────▼──────────┐
    │  Scheduler  │   │  Alert Service  │   │  MySQL Database   │
    │  Service    │   │  Service        │   │                   │
    └──────┬──────┘   └────────┬────────┘   └────────┬──────────┘
           │                   │                     │
           │      ┌────────────┼─────────────────┐   │
           │      │                             │   │
           ▼      ▼                             ▼   ▼
    ┌─────────────────────────────────────────────────────┐
    │  runFullAttendanceScan()                             │
    │                                                      │
    │  1. Fetch enrollments                               │
    │  2. Calculate % for each                            │
    │  3. Determine zone (SAFE/WARN/CRIT)                 │
    │  4. Check current alert status                      │
    │  5. shouldSendAlert(new, old) → bool               │
    │  6. Format & send WhatsApp message                  │
    │  7. Update DB with new alert record                 │
    │  8. Return summary                                  │
    └─────────┬──────────────────────────────────────────┘
              │
    ┌─────────▼──────────────────┐
    │   WhatsApp Service         │
    │   (whatsappService.js)     │
    │                            │
    │   sendLowAttendanceAlert() │
    │   via Twilio API           │
    └────────────────────────────┘
```

## Message Execution Timeline

```
8:00:00 AM - Scan starts
     │
     ├─ 8:00:01 - Fetch enrollment data (0.5s)
     │
     ├─ 8:00:02 - Loop enrollment 1-100 (1.5s per 20)
     │  └─ Calculate attendance
     │  └─ Check zone
     │  └─ Check anti-spam
     │
     ├─ 8:01:30 - Send WhatsApp messages (0.1s each)
     │  ├─ Message to Student A (sent)
     │  ├─ Message to Student B (sent)
     │  └─ Message to Student C (sent)
     │
     ├─ 8:02:00 - Update database (1s for batch)
     │
     └─ 8:02:01 - COMPLETE
         │
         Summary:
         - Scanned: 245 enrollments
         - Alerts: 3 sent
         - Errors: 0
         ✓ Job successf
