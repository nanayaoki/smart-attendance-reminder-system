function calculateRequiredCgpa({
  currentCgpa,
  targetCgpa,
  currentSemester,
  totalSemesters = 8
}) {
  const curr = Number(currentCgpa);
  const target = Number(targetCgpa);
  const currentSem = Number(currentSemester);
  const totalSem = Number(totalSemesters);

  if ([curr, target, currentSem, totalSem].some(Number.isNaN)) {
    return {
      error: 'Invalid numeric values provided'
    };
  }

  if (currentSem <= 0 || totalSem <= 0 || currentSem >= totalSem) {
    return {
      error: 'Current semester must be between 1 and totalSemesters - 1'
    };
  }

  const remainingSemesters = totalSem - currentSem;
  const requiredTotalPoints = target * totalSem;
  const earnedPoints = curr * currentSem;
  const requiredPointsInRemaining = requiredTotalPoints - earnedPoints;
  const requiredCgpaPerRemainingSemester = Number((requiredPointsInRemaining / remainingSemesters).toFixed(2));

  const achievable = requiredCgpaPerRemainingSemester <= 10;

  return {
    achievable,
    remainingSemesters,
    requiredCgpaPerRemainingSemester,
    message: achievable
      ? `You need an average CGPA of ${requiredCgpaPerRemainingSemester} in the remaining semesters.`
      : 'Goal is not achievable in the remaining semesters because required CGPA exceeds 10.'
  };
}

module.exports = {
  calculateRequiredCgpa
};
