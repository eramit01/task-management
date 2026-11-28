const DEFAULT_TZ = process.env.TIMEZONE || 'Asia/Kolkata';

function getDateStringInTZ(date = new Date(), timeZone = DEFAULT_TZ) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year').value;
  const month = parts.find((p) => p.type === 'month').value;
  const day = parts.find((p) => p.type === 'day').value;
  return `${year}-${month}-${day}`;
}

function getTimeStringInTZ(date = new Date(), timeZone = DEFAULT_TZ) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const hour = parts.find((p) => p.type === 'hour').value;
  const minute = parts.find((p) => p.type === 'minute').value;
  return `${hour}:${minute}`;
}

function formatReadableTime(date, timeZone = DEFAULT_TZ) {
  if (!date) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(date));
}

function isTimeAfter(timeHHMM, thresholdHHMM) {
  if (!timeHHMM || !thresholdHHMM) return false;
  const [h1, m1] = timeHHMM.split(':').map(Number);
  const [h2, m2] = thresholdHHMM.split(':').map(Number);
  return h1 * 60 + m1 > h2 * 60 + m2;
}

function formatDurationMinutes(minutes) {
  if (!minutes || minutes <= 0) return '—';
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

function getMonthDateRange(yearMonth) {
  // yearMonth: YYYY-MM
  const [year, month] = yearMonth.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return {
    startDate: `${year}-${String(month).padStart(2, '0')}-01`,
    endDate: `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
    daysInMonth: lastDay,
  };
}

function getWeekStartDate(todayStr) {
  const [y, m, d] = todayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon
  const diff = day === 0 ? 6 : day - 1; // Monday start
  dt.setUTCDate(dt.getUTCDate() - diff);
  return dt.toISOString().slice(0, 10);
}

module.exports = {
  DEFAULT_TZ,
  getDateStringInTZ,
  getTimeStringInTZ,
  formatReadableTime,
  isTimeAfter,
  formatDurationMinutes,
  getMonthDateRange,
  getWeekStartDate,
};
