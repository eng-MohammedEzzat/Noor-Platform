function schoolClock(timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
}

function localMinute(formatter, value) {
  const parts = Object.fromEntries(formatter.formatToParts(new Date(value)).map(({ type, value }) => [type, value]));
  return `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function deadlineInput(dueAt, timezone) {
  return dueAt ? localMinute(schoolClock(timezone), dueAt) : '';
}

export function deadlineInstant(localTime, timezone) {
  const formatter = schoolClock(timezone);
  const timestamp = Date.parse(localTime + 'Z');
  if (!Number.isFinite(timestamp)) return null;
  // Check the offsets on both sides of the selected day to handle daylight-saving transitions.
  const day = 24 * 60 * 60 * 1000;
  const candidates = new Set([timestamp - day, timestamp, timestamp + day].map((sample) => {
    const offset = Date.parse(localMinute(formatter, sample) + 'Z') - sample;
    return timestamp - offset;
  }));
  const matches = [...candidates].filter((value) => localMinute(formatter, value) === localTime);
  return matches.length === 1 ? new Date(matches[0]).toISOString() : null;
}

export function formatAssignmentDate(value, timezone, language) {
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone })
    .format(new Date(value));
}
