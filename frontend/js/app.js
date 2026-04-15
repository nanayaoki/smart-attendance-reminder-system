const API_BASE = '/api';

function getToken() {
  return localStorage.getItem('token');
}

function getUser() {
  const raw = localStorage.getItem('user');
  return raw ? JSON.parse(raw) : null;
}

function setAuth(data) {
  localStorage.setItem('token', data.token);
  localStorage.setItem('user', JSON.stringify(data.user));
}

function clearAuth() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2600);
}

async function api(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || 'Request failed');
  }

  return data;
}

function requireRole(allowedRoles) {
  const user = getUser();
  if (!user || !allowedRoles.includes(user.role)) {
    window.location.href = '/login';
  }
}

function attachCommonActions() {
  const logoutButtons = document.querySelectorAll('[data-action="logout"]');
  logoutButtons.forEach((button) => {
    button.addEventListener('click', () => {
      clearAuth();
      window.location.href = '/login';
    });
  });

  const user = getUser();
  const userSpot = document.querySelector('[data-user-name]');
  if (userSpot && user) {
    userSpot.textContent = `${user.name} (${user.role})`;
  }
}

function buildAttendanceBadge(percent) {
  if (percent >= 85) return '<span class="badge ok">Excellent</span>';
  if (percent >= 75) return '<span class="badge warn">Borderline</span>';
  return '<span class="badge danger">Critical</span>';
}

function initLoginPage() {
  const form = document.querySelector('#loginForm');
  if (!form) return;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(form).entries());

    try {
      const data = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      setAuth(data);

      if (data.user.role === 'admin') window.location.href = '/admin-dashboard';
      else if (data.user.role === 'teacher') window.location.href = '/teacher-dashboard';
      else window.location.href = '/student-dashboard';
    } catch (error) {
      showToast(error.message);
    }
  });
}

function initSignupPage() {
  const form = document.querySelector('#signupForm');
  if (!form) return;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(form).entries());

    try {
      const data = await api('/auth/signup', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setAuth(data);
      showToast('Signup successful');
      window.location.href = '/student-dashboard';
    } catch (error) {
      showToast(error.message);
    }
  });
}

async function initAdminPage() {
  requireRole(['admin']);

  const studentsTable = document.querySelector('#studentsTable tbody');
  const teachersTable = document.querySelector('#teachersTable tbody');
  const subjectsTable = document.querySelector('#subjectsTable tbody');

  const studentForm = document.querySelector('#studentForm');
  const teacherForm = document.querySelector('#teacherForm');
  const subjectForm = document.querySelector('#subjectForm');

  async function loadAll() {
    const [students, teachers, subjects] = await Promise.all([
      api('/admin/students'),
      api('/admin/teachers'),
      api('/admin/subjects')
    ]);

    studentsTable.innerHTML = students
      .map(
        (s) => `
        <tr>
          <td>${s.name}</td>
          <td>${s.email}</td>
          <td>${s.phone}</td>
          <td>${s.course}</td>
          <td>${s.division}</td>
          <td>${s.roll_no}</td>
          <td>${s.year}</td>
          <td>${s.semester}</td>
          <td class="actions">
            <button class="btn secondary" data-edit-student='${JSON.stringify(s)}'>Edit</button>
            <button class="btn danger" data-delete-student='${s.student_id}'>Delete</button>
          </td>
        </tr>
      `
      )
      .join('');

    teachersTable.innerHTML = teachers
      .map(
        (t) => `
        <tr>
          <td>${t.name}</td>
          <td>${t.email}</td>
          <td>${t.phone}</td>
          <td>${t.subject_assigned}</td>
          <td class="actions">
            <button class="btn secondary" data-edit-teacher='${JSON.stringify(t)}'>Edit</button>
            <button class="btn danger" data-delete-teacher='${t.teacher_id}'>Delete</button>
          </td>
        </tr>
      `
      )
      .join('');

    subjectsTable.innerHTML = subjects
      .map(
        (sub) => `
        <tr>
          <td>${sub.subject_name}</td>
          <td>${sub.teacher_name || '-'}</td>
          <td>${sub.total_lectures}</td>
          <td class="actions">
            <button class="btn danger" data-delete-subject='${sub.subject_id}'>Delete</button>
          </td>
        </tr>
      `
      )
      .join('');

    const teacherSelect = document.querySelector('#teacherSelect');
    if (teacherSelect) {
      teacherSelect.innerHTML = teachers
        .map((t) => `<option value="${t.teacher_id}">${t.name}</option>`)
        .join('');
    }

    document.querySelector('#studentCount').textContent = students.length;
    document.querySelector('#teacherCount').textContent = teachers.length;
    document.querySelector('#subjectCount').textContent = subjects.length;
  }

  studentForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(studentForm).entries());
    const editId = studentForm.dataset.editId;

    try {
      if (editId) {
        await api(`/admin/students/${editId}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
      } else {
        await api('/admin/students', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
      }
      studentForm.reset();
      delete studentForm.dataset.editId;
      showToast('Student saved');
      await loadAll();
    } catch (error) {
      showToast(error.message);
    }
  });

  teacherForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(teacherForm).entries());
    const editId = teacherForm.dataset.editId;

    try {
      if (editId) {
        await api(`/admin/teachers/${editId}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
      } else {
        await api('/admin/teachers', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
      }
      teacherForm.reset();
      delete teacherForm.dataset.editId;
      showToast('Teacher saved');
      await loadAll();
    } catch (error) {
      showToast(error.message);
    }
  });

  if (subjectForm) {
    subjectForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const payload = Object.fromEntries(new FormData(subjectForm).entries());

      try {
        await api('/admin/subjects', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        subjectForm.reset();
        showToast('Subject added');
        await loadAll();
      } catch (error) {
        showToast(error.message);
      }
    });
  }

  document.body.addEventListener('click', async (event) => {
    const editStudentRaw = event.target.getAttribute('data-edit-student');
    if (editStudentRaw) {
      const s = JSON.parse(editStudentRaw);
      studentForm.dataset.editId = s.student_id;
      studentForm.name.value = s.name;
      studentForm.email.value = s.email;
      studentForm.phone.value = s.phone;
      studentForm.course.value = s.course;
      studentForm.division.value = s.division;
      studentForm.roll_no.value = s.roll_no;
      studentForm.year.value = s.year;
      studentForm.semester.value = s.semester;
      showToast('Editing student record');
      return;
    }

    const deleteStudent = event.target.getAttribute('data-delete-student');
    if (deleteStudent) {
      await api(`/admin/students/${deleteStudent}`, { method: 'DELETE' });
      showToast('Student deleted');
      await loadAll();
      return;
    }

    const editTeacherRaw = event.target.getAttribute('data-edit-teacher');
    if (editTeacherRaw) {
      const t = JSON.parse(editTeacherRaw);
      teacherForm.dataset.editId = t.teacher_id;
      teacherForm.name.value = t.name;
      teacherForm.email.value = t.email;
      teacherForm.phone.value = t.phone;
      teacherForm.subject_assigned.value = t.subject_assigned;
      showToast('Editing teacher record');
      return;
    }

    const deleteTeacher = event.target.getAttribute('data-delete-teacher');
    if (deleteTeacher) {
      await api(`/admin/teachers/${deleteTeacher}`, { method: 'DELETE' });
      showToast('Teacher deleted');
      await loadAll();
      return;
    }

    const deleteSubject = event.target.getAttribute('data-delete-subject');
    if (deleteSubject) {
      await api(`/admin/subjects/${deleteSubject}`, { method: 'DELETE' });
      showToast('Subject deleted');
      await loadAll();
    }
  });

  try {
    await loadAll();
  } catch (error) {
    showToast(error.message);
  }
}

async function initTeacherPage() {
  requireRole(['teacher']);

  const container = document.querySelector('#subjectCards');
  async function loadDashboard() {
    const data = await api('/teacher/dashboard');

    container.innerHTML = data.subjects
      .map((subject) => {
        const total = Number(subject.total_lectures || 0);
        const recorded = Number(subject.recorded_lectures || 0);
        const summary =
          total > 0
            ? `Semester total fixed: ${total} | Marked lecture days: ${recorded}`
            : 'Semester total lectures not set yet';

        return `
        <article class="card span-4">
          <h3>${subject.subject_name}</h3>
          <p class="muted">${summary}</p>
          <form class="form-grid" data-total-form="${subject.subject_id}">
            <label>
              Semester Total Lectures
              <input
                type="number"
                min="1"
                step="1"
                name="totalLectures"
                value="${total > 0 ? total : ''}"
                placeholder="e.g. 60"
                required
              />
            </label>
            <div class="actions span-12">
              <button class="btn" type="submit">Save Fixed Total</button>
              <a class="btn secondary" href="/attendance-management?subjectId=${subject.subject_id}">Mark Attendance</a>
            </div>
          </form>
        </article>
      `;
      })
      .join('');

    document.querySelector('#teacherName').textContent = data.teacher.name;
  }

  container.addEventListener('submit', async (event) => {
    const form = event.target.closest('form[data-total-form]');
    if (!form) {
      return;
    }

    event.preventDefault();
    const subjectId = form.getAttribute('data-total-form');
    const totalLectures = Number(form.totalLectures.value);

    if (!Number.isInteger(totalLectures) || totalLectures <= 0) {
      showToast('Enter a valid positive integer for semester total lectures');
      return;
    }

    try {
      await api(`/teacher/subjects/${subjectId}/semester-total`, {
        method: 'PUT',
        body: JSON.stringify({ totalLectures })
      });
      showToast('Semester total lectures saved');
      await loadDashboard();
    } catch (error) {
      showToast(error.message);
    }
  });

  await loadDashboard();
}

async function initAttendancePage() {
  requireRole(['teacher']);

  const form = document.querySelector('#attendanceQueryForm');
  const list = document.querySelector('#attendanceRows');
  const saveBtn = document.querySelector('#saveAttendanceBtn');
  const subjectSelect = document.querySelector('#subjectId');
  const attendanceMeta = document.querySelector('#attendanceMeta');

  const teacherData = await api('/teacher/dashboard');
  const subjectMap = new Map(teacherData.subjects.map((subject) => [String(subject.subject_id), subject]));

  subjectSelect.innerHTML = [
    '<option value="">Select Subject</option>',
    ...teacherData.subjects.map(
      (subject) => `<option value="${subject.subject_id}">${subject.subject_name}</option>`
    )
  ].join('');

  const params = new URLSearchParams(window.location.search);
  const initialSubject = params.get('subjectId');
  if (initialSubject) {
    subjectSelect.value = initialSubject;
  }

  async function loadStudents() {
    const subjectId = subjectSelect.value;
    const date = document.querySelector('#attendanceDate').value;
    const selectedSubject = subjectMap.get(String(subjectId));

    if (!subjectId) {
      showToast('Please select a subject first');
      return;
    }

    if (!selectedSubject || Number(selectedSubject.total_lectures || 0) <= 0) {
      showToast('Set semester total lectures from teacher dashboard before marking attendance');
      list.innerHTML = '';
      if (attendanceMeta) {
        attendanceMeta.textContent = 'Semester total lectures are not configured for this subject.';
      }
      return;
    }

    const data = await api(`/teacher/subjects/${subjectId}/students?date=${date}`);

    if (attendanceMeta) {
      const total = Number(data.subject?.total_lectures || selectedSubject.total_lectures || 0);
      const recorded = Number(selectedSubject.recorded_lectures || 0);
      attendanceMeta.textContent = `Fixed semester total: ${total} | Already marked lecture days: ${recorded}`;
    }

    list.innerHTML = data.students
      .map(
        (s) => `
        <tr>
          <td>${s.name}</td>
          <td>${s.email}</td>
          <td>
            <select data-student-id="${s.student_id}">
              <option value="present" ${s.status === 'present' ? 'selected' : ''}>Present</option>
              <option value="absent" ${s.status === 'absent' ? 'selected' : ''}>Absent</option>
            </select>
          </td>
        </tr>
      `
      )
      .join('');
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await loadStudents();
  });

  saveBtn.addEventListener('click', async () => {
    const subjectId = subjectSelect.value;
    const date = document.querySelector('#attendanceDate').value;
    const selectedSubject = subjectMap.get(String(subjectId));

    if (!subjectId) {
      showToast('Please select a subject first');
      return;
    }

    if (!selectedSubject || Number(selectedSubject.total_lectures || 0) <= 0) {
      showToast('Set semester total lectures from teacher dashboard before saving attendance');
      return;
    }

    const records = [...document.querySelectorAll('#attendanceRows select')].map((select) => ({
      studentId: select.getAttribute('data-student-id'),
      status: select.value
    }));

    await api('/teacher/attendance/mark', {
      method: 'POST',
      body: JSON.stringify({ subjectId, date, records })
    });

    showToast('Attendance saved');

    const refreshed = await api('/teacher/dashboard');
    refreshed.subjects.forEach((subject) => {
      subjectMap.set(String(subject.subject_id), subject);
    });
    await loadStudents();
  });

  if (!document.querySelector('#attendanceDate').value) {
    document.querySelector('#attendanceDate').value = new Date().toISOString().slice(0, 10);
  }

  try {
    await loadStudents();
  } catch (error) {
    showToast(error.message);
  }
}

async function initStudentPage() {
  requireRole(['student']);

  const result = await api('/student/dashboard');

  document.querySelector('#studentName').textContent = result.profile.name;
  document.querySelector('#studentProfile').innerHTML = `
    <p><strong>Course:</strong> ${result.profile.course}</p>
    <p><strong>Division:</strong> ${result.profile.division}</p>
    <p><strong>Roll No:</strong> ${result.profile.roll_no}</p>
    <p><strong>Year:</strong> ${result.profile.year}</p>
    <p><strong>Semester:</strong> ${result.profile.semester}</p>
    <p><strong>Email:</strong> ${result.profile.email}</p>
    <p><strong>Mobile:</strong> ${result.profile.phone}</p>
  `;

  document.querySelector('#overallAttendance').textContent = `${result.overallAttendance}%`;
  document.querySelector('#overallBar').style.width = `${Math.min(100, result.overallAttendance)}%`;

  const subjectSelector = document.querySelector('#subjectSelector');
  
  // Store subject stats for access from subject-details page
  window.currentSubjectStats = result.subjectStats;
  
  subjectSelector.innerHTML = `
    <option value="">Choose a subject...</option>
    ${result.subjectStats.map((s) => `<option value="${s.subject_id}">${s.subject_name}</option>`).join('')}
  `;

  subjectSelector.addEventListener('change', (event) => {
    const subjectId = event.target.value;
    if (subjectId) {
      window.location.href = `/subject-details?subjectId=${subjectId}`;
    }
  });

  const reminders = document.querySelector('#smartReminders');
  reminders.innerHTML = result.smartReminders.map((msg) => `<li>${msg}</li>`).join('') || '<li>Excellent consistency, keep going.</li>';

  const leaderboard = await api('/student/leaderboard');
  document.querySelector('#leaderboardRows').innerHTML = leaderboard
    .map(
      (row, idx) => `
      <tr>
        <td>#${idx + 1}</td>
        <td>${row.name}</td>
        <td>${row.attendance_percentage || 0}%</td>
      </tr>
    `
    )
    .join('');

  const calendarData = await api('/student/calendar');
  document.querySelector('#calendarGrid').innerHTML = calendarData
    .slice(0, 90)
    .map((d) => {
      const cls = Number(d.absent_count) > 0 ? 'absent' : 'present';
      const date = new Date(d.date);
      const label = date.toLocaleDateString(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
      return `
      <article class="day-row ${cls}">
        <span class="day-date">${label}</span>
        <span class="day-pill">Present: ${d.present_count}</span>
        <span class="day-pill">Absent: ${d.absent_count}</span>
      </article>
    `;
    })
    .join('') || '<p class="muted">No attendance entries yet.</p>';
}

async function initStudentProfilePage() {
  requireRole(['student']);
  const result = await api('/student/dashboard');

  document.querySelector('#profileDetail').innerHTML = `
    <h2>${result.profile.name}</h2>
    <p><strong>Email:</strong> ${result.profile.email}</p>
    <p><strong>Phone:</strong> ${result.profile.phone}</p>
    <p><strong>Course:</strong> ${result.profile.course}</p>
    <p><strong>Division:</strong> ${result.profile.division}</p>
    <p><strong>Roll No:</strong> ${result.profile.roll_no}</p>
    <p><strong>Year:</strong> ${result.profile.year}</p>
    <p><strong>Semester:</strong> ${result.profile.semester}</p>
    <p><strong>Overall Attendance:</strong> ${result.overallAttendance}%</p>
  `;
}

function initCgpaPage() {
  requireRole(['student']);

  const form = document.querySelector('#cgpaForm');
  const output = document.querySelector('#cgpaResult');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(form).entries());

    try {
      const query = new URLSearchParams(payload).toString();
      const result = await api(`/student/cgpa-goal?${query}`);
      output.innerHTML = result.achievable
        ? `<p class="badge ok">Achievable</p><p>${result.message}</p>`
        : `<p class="badge danger">Not Achievable</p><p>${result.message}</p>`;
    } catch (error) {
      output.textContent = error.message;
    }
  });
}

async function initSubjectDetailsPage() {
  requireRole(['student']);

  const params = new URLSearchParams(window.location.search);
  const subjectId = params.get('subjectId');

  if (!subjectId) {
    showToast('Subject not found');
    window.location.href = '/student-dashboard';
    return;
  }

  try {
    // Get subject stats - either from window or fetch fresh data
    let subjectStats = window.currentSubjectStats;
    if (!subjectStats) {
      const result = await api('/student/dashboard');
      subjectStats = result.subjectStats;
    }

    const subject = subjectStats.find((s) => s.subject_id === Number(subjectId));
    if (!subject) {
      showToast('Subject not found');
      window.location.href = '/student-dashboard';
      return;
    }

    // Extract values
    const attended = subject.attended_lectures;
    const completed = subject.lectures_completed;
    const total = subject.total_lectures;
    const requiredFor75 = subject.required_for_75;
    const lecturesNeeded = subject.lectures_needed_for_75;
    const lecturesRemaining = subject.lectures_remaining;
    const percentage = subject.attendance_percentage;
    const canReach75 = subject.can_reach_75;

    // Calculate max safe bunks
    // Max that can be skipped = remaining - needed
    const maxSafeBunks = Math.max(0, lecturesRemaining - lecturesNeeded);

    // Display basic info
    document.querySelector('#subjectTitle').textContent = subject.subject_name;
    document.querySelector('#subjectMeta').textContent = `Semester Total: ${total} lectures`;

    // Current Attendance
    document.querySelector('#currentAttendancePercentage').textContent = `${percentage}%`;
    document.querySelector('#currentAttendanceBreakdown').textContent = `${attended} attended out of ${completed} completed lectures`;

    // Semester Progress
    document.querySelector('#lecturesCompleted').textContent = completed;
    document.querySelector('#totalLectures').textContent = total;
    document.querySelector('#totalLectures2').textContent = total;
    document.querySelector('#lecturesRemaining').textContent = lecturesRemaining;

    const progressPercent = (completed / total) * 100;
    document.querySelector('#progressBar').style.width = `${Math.min(100, progressPercent)}%`;

    // 75% Threshold
    document.querySelector('#requiredFor75').textContent = requiredFor75;
    document.querySelector('#attendedLectures').textContent = attended;
    document.querySelector('#lecturesNeeded').textContent = lecturesNeeded;

    const thresholdStatusEl = document.querySelector('#thresholdStatus');
    if (canReach75) {
      thresholdStatusEl.innerHTML = `<span style="color: #16a34a;">✓ 75% is still achievable</span>`;
    } else {
      thresholdStatusEl.innerHTML = `<span style="color: #dc2626;">✗ 75% is not achievable (need ${lecturesNeeded} more, but only ${lecturesRemaining} remain)</span>`;
    }

    // Max Safe Bunks
    document.querySelector('#maxSafeBunks').textContent = maxSafeBunks;
    const maxSafeInfoEl = document.querySelector('#maxSafeInfo');
    if (lecturesNeeded === 0) {
      maxSafeInfoEl.textContent = `Already at 75% goal! Can skip up to ${maxSafeBunks} more lectures.`;
    } else if (maxSafeBunks === 0) {
      maxSafeInfoEl.textContent = `No safe bunks left. Must attend all remaining lectures to reach 75%.`;
    } else {
      maxSafeInfoEl.textContent = `If you need ${lecturesNeeded} more presents, you have ${maxSafeBunks} lectures you can safely skip.`;
    }

    // Risk Prediction Setup
    const missedSlider = document.querySelector('#missedLecturesSlider');
    const missedInput = document.querySelector('#missedLecturesInput');
    const maxMissableEl = document.querySelector('#maxMissable');

    const maxMissable = lecturesRemaining;
    missedSlider.max = maxMissable;
    missedInput.max = maxMissable;
    maxMissableEl.textContent = maxMissable;

    function updateRiskPrediction() {
      const missedCount = Number(missedInput.value);
      const futureCompleted = completed + missedCount;
      const futureAttendance = (attended / futureCompleted) * 100;

      document.querySelector('#missedCount').textContent = missedCount;
      document.querySelector('#missedLecturesSlider').value = missedCount;
      document.querySelector('#missedLecturesInput').value = missedCount;
      document.querySelector('#futureCompleted').textContent = futureCompleted;
      document.querySelector('#futureAttendance').textContent = futureAttendance.toFixed(2);

      const riskStatusEl = document.querySelector('#riskStatus');
      if (futureAttendance >= 75) {
        riskStatusEl.innerHTML = `<span style="color: #16a34a;">✓ Still above 75%</span>`;
      } else if (futureAttendance >= 65) {
        riskStatusEl.innerHTML = `<span style="color: #ea580c;">⚠ Drops below 75% but acceptable</span>`;
      } else {
        riskStatusEl.innerHTML = `<span style="color: #dc2626;">✗ Critically low attendance</span>`;
      }
    }

    missedSlider.addEventListener('input', (e) => {
      missedInput.value = e.target.value;
      updateRiskPrediction();
    });

    missedInput.addEventListener('input', (e) => {
      let value = Number(e.target.value);
      if (value > maxMissable) value = maxMissable;
      if (value < 0) value = 0;
      missedInput.value = value;
      missedSlider.value = value;
      updateRiskPrediction();
    });

    // Initial risk prediction
    updateRiskPrediction();

    // Smart Recommendations
    const recommendationsEl = document.querySelector('#recommendations');
    const recommendations = [];

    if (lecturesNeeded === 0) {
      recommendations.push(`✓ You have achieved the 75% attendance goal in ${subject.subject_name}!`);
    } else if (canReach75) {
      const riskPercent = ((lecturesNeeded / lecturesRemaining) * 100).toFixed(1);
      recommendations.push(`Attend ${lecturesNeeded} out of ${lecturesRemaining} remaining lectures (${riskPercent}% of remaining)`);
    } else {
      recommendations.push(`⚠ 75% attendance is no longer achievable. Current max possible: ${((attended / total) * 100).toFixed(2)}%`);
    }

    if (maxSafeBunks > 0) {
      recommendations.push(`You can safely skip ${maxSafeBunks} lectures without dropping below 75%.`);
    }

    recommendations.push(`Current progress: ${completed}/${total} lectures completed (${((completed / total) * 100).toFixed(1)}%)`);

    recommendationsEl.innerHTML = recommendations
      .map((r) => `<li>${r}</li>`)
      .join('');
  } catch (error) {
    showToast(error.message || 'Failed to load subject details');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  attachCommonActions();

  const page = document.body.dataset.page;

  try {
    if (page === 'login') initLoginPage();
    if (page === 'signup') initSignupPage();
    if (page === 'admin') await initAdminPage();
    if (page === 'teacher') await initTeacherPage();
    if (page === 'attendance') await initAttendancePage();
    if (page === 'student') await initStudentPage();
    if (page === 'subject-details') await initSubjectDetailsPage();
    if (page === 'profile') await initStudentProfilePage();
    if (page === 'cgpa') initCgpaPage();
  } catch (error) {
    showToast(error.message || 'Could not load page data');
  }
});
