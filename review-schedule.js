// Calendar days in the learner's time zone. A view never counts as successful recall.
const ReviewSchedule = (() => {
  const gaps = [1, 7, 30];
  function day(time = Date.now(), offset = 0) {
    const d = new Date(time);
    d.setDate(d.getDate() + offset);
    return d.setHours(0, 0, 0, 0);
  }
  function start(now = Date.now()) {
    return { stage: 0, next: day(now, gaps[0]), updatedAt: now };
  }
  function grade(rec, choice, hinted = false, now = Date.now()) {
    if (choice === 'master') return { stage: gaps.length, next: null, updatedAt: now };
    if (choice === 'resume') return { stage: 0, next: day(now), updatedAt: now };
    // Only consecutive, unassisted recalls count toward automatic retirement.
    if (hinted || choice === 'again' || choice === 'hard') return start(now);
    // Early practice is allowed but cannot advance the schedule.
    if (rec.next == null || rec.next > day(now)) return rec;
    const stage = rec.stage + 1;
    return { stage, next: stage < gaps.length ? day(now, gaps[stage]) : null, updatedAt: now };
  }
  function valid(r) {
    return r && Number.isInteger(r.stage) && r.stage >= 0 && r.stage <= gaps.length &&
      (r.stage === gaps.length ? r.next === null : Number.isFinite(r.next)) && Number.isFinite(r.updatedAt);
  }
  return { day, start, grade, valid };
})();
