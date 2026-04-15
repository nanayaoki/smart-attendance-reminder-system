USE student_academic_db;

-- Password hash for: Admin@123
INSERT INTO users (name, email, password, role, phone)
VALUES ('System Admin', 'admin@college.edu', '$2a$10$joVZYyuWBIx0xSNM6x4x6.hWDV3v9SWMCHL3ec4lWtYQ4riV9zUcq', 'admin', '+919999999999')
ON DUPLICATE KEY UPDATE name = VALUES(name);
