USE student_academic_db;

CREATE TABLE IF NOT EXISTS attendance_alerts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  subject_id INT NOT NULL,
  alert_type ENUM('warning', 'critical') NOT NULL,
  current_attendance_percentage DECIMAL(5, 2),
  lectures_attended INT,
  lectures_needed INT,
  last_sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_alert_status (student_id, subject_id),
  CONSTRAINT fk_alert_student FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
  CONSTRAINT fk_alert_subject FOREIGN KEY (subject_id) REFERENCES subjects(subject_id) ON DELETE CASCADE,
  INDEX idx_alert_type (alert_type),
  INDEX idx_last_sent (last_sent_at)
);
