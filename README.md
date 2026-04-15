# Student Academic Management and Attendance Tracking

Complete responsive web application with role-based access for Admin, Teacher, and Student, built using HTML, CSS, JavaScript, Node.js/Express, and MySQL.

## Features

- Authentication with JWT
- Role-based dashboards (Admin, Teacher, Student)
- Admin management of students, teachers, and subjects
- Teacher daily attendance marking by subject
- Student attendance dashboard with:
  - Subject-wise attendance percentage
  - Overall attendance percentage
  - Required lectures to reach 75%
  - Low-attendance notifications
  - Attendance prediction if upcoming lectures are missed
  - Leaderboard and attendance calendar
- Auto WhatsApp low-attendance alerts when attendance is below 80%
- CGPA Goal Calculator with achievable/not-achievable logic
- Mobile-responsive modern UI with cards, tables, charts, and progress bars

## Project Structure

frontend/
- pages/
- css/
- js/

backend/
- config/
- middleware/
- routes/
- services/
- utils/

database/
- schema.sql
- seed.sql

## Prerequisites

- Node.js 18+
- MySQL 8+

## Setup Steps

1. Import database schema:

   - Run `database/schema.sql`
   - Run `database/seed.sql`
   - If your DB already exists, run `database/migrations/2026-04-05-add-division-rollno.sql`

2. Configure backend environment:

   - Copy `backend/.env.example` to `backend/.env`
   - Update DB credentials and JWT secret
   - (Optional) Add Twilio WhatsApp credentials

3. Install backend dependencies:

   ```bash
   cd backend
   npm install
   ```

4. Start the backend server:

   ```bash
   npm run dev
   ```

5. Open in browser:

   - `http://localhost:5000`

## Default Admin Login

- Email: `admin@college.edu`
- Password: `Admin@123`

## API Routes Overview

- `/api/auth/*`
- `/api/admin/*`
- `/api/teacher/*`
- `/api/student/*`

## Allowed Course Values

- computer engineering
- information technology
- electrical engineering
- electronics
- artificial intelligence
- instrumentation

## WhatsApp Notifications

Low attendance alerts are sent when subject attendance drops below 80%.

To enable:

- Set `TWILIO_ACCOUNT_SID`
- Set `TWILIO_AUTH_TOKEN`
- Set `TWILIO_WHATSAPP_FROM`

If Twilio is not configured, the system continues to work and records in-app notifications.
