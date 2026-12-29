// The clinic's current date (YYYY-MM-DD) in Dubai, wherever the server runs.
function dubaiToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

// These format the stored Dubai text directly, so no time zone can shift it.
// '2027-01-12' becomes 'Tue, 12 January 2027', or 'Tue, 12 Jan 2027' with month 'short'.
function formatDate(date, month = 'long') {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', weekday: 'short', day: 'numeric', month, year: 'numeric'
  }).format(new Date(`${date}T00:00:00Z`));
}

// '15:00' becomes '3:00 pm'.
function formatTime(time) {
  const hour = Number(time.slice(0, 2));
  return `${hour % 12 || 12}:${time.slice(3, 5)} ${hour < 12 ? 'am' : 'pm'}`;
}

module.exports = { dubaiToday, formatDate, formatTime };
