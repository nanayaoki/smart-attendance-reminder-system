function toNonNegativeNumber(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) {
    return 0;
  }
  return numeric;
}

function calculateAttendancePercentage(attendedLectures, lecturesCompleted) {
  const attended = toNonNegativeNumber(attendedLectures);
  const completed = toNonNegativeNumber(lecturesCompleted);

  if (completed <= 0) {
    return 0;
  }

  return Number(((attended / completed) * 100).toFixed(2));
}

function calculateAttendanceStats(attendedLectures, lecturesCompleted, totalLectures) {
  const attended = toNonNegativeNumber(attendedLectures);
  const completed = Math.floor(toNonNegativeNumber(lecturesCompleted));
  const total = Math.floor(toNonNegativeNumber(totalLectures));

  const currentAttendancePercentage = calculateAttendancePercentage(attended, completed);
  const requiredFor75 = Math.ceil(0.75 * total);
  const lecturesRemaining = Math.max(0, total - completed);
  const lecturesNeeded = Math.max(0, requiredFor75 - attended);
  const canReach75 = lecturesNeeded <= lecturesRemaining;

  return {
    currentAttendancePercentage,
    requiredFor75,
    lecturesRemaining,
    lecturesNeeded,
    canReach75
  };
}

module.exports = {
  calculateAttendancePercentage,
  calculateAttendanceStats
};
