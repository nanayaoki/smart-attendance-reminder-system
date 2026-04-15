USE student_academic_db;

ALTER TABLE students
  ADD COLUMN division VARCHAR(20) NOT NULL DEFAULT 'A' AFTER course,
  ADD COLUMN roll_no VARCHAR(30) NOT NULL DEFAULT 'PENDING' AFTER division;

ALTER TABLE students
  ADD UNIQUE KEY uniq_student_roll (course, year, semester, division, roll_no);
