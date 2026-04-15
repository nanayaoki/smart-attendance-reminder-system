const express = require('express');
const cors = require('cors');
const path = require('path');
const morgan = require('morgan');
const dotenv = require('dotenv');

const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const teacherRoutes = require('./routes/teacher');
const studentRoutes = require('./routes/student');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const frontendRoot = path.join(__dirname, '../frontend');

app.use(cors());
app.use(express.json());
app.use(morgan('dev'));
app.use(express.static(frontendRoot));

app.get('/', (_req, res) => {
  res.sendFile(path.join(frontendRoot, 'pages', 'home.html'));
});

const pageMap = {
  '/login': 'login.html',
  '/signup': 'signup.html',
  '/admin-dashboard': 'admin-dashboard.html',
  '/teacher-dashboard': 'teacher-dashboard.html',
  '/student-dashboard': 'student-dashboard.html',
  '/attendance-management': 'attendance-management.html',
  '/student-profile': 'student-profile.html',
  '/subject-details': 'subject-details.html',
  '/cgpa-calculator': 'cgpa-calculator.html'
};

Object.entries(pageMap).forEach(([route, fileName]) => {
  app.get(route, (_req, res) => {
    res.sendFile(path.join(frontendRoot, 'pages', fileName));
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/teacher', teacherRoutes);
app.use('/api/student', studentRoutes);

app.use((err, _req, res, _next) => {
  return res.status(500).json({ message: 'Internal server error', error: err.message });
});

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Server running on port ${PORT}`);
});
