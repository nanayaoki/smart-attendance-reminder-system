USE student_academic_db;

ALTER TABLE subjects
  ADD CONSTRAINT chk_subject_total_lectures_nonnegative
  CHECK (total_lectures >= 0);
