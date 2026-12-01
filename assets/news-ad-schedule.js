const brasilia = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

export function adIsOnAir(campaign, now = new Date()) {
  if (!campaign.enabled) return false;
  const parts = Object.fromEntries(brasilia.formatToParts(now).map(({ type, value }) => [type, value]));
  const date = parts.year + '-' + parts.month + '-' + parts.day;
  const time = parts.hour + ':' + parts.minute;
  let scheduleDay = date;
  if (campaign.fromTime && campaign.fromTime > campaign.untilTime && time < campaign.untilTime) {
    scheduleDay = new Date(Date.parse(date + 'T12:00:00Z') - 86_400_000).toISOString().slice(0, 10);
  }
  if (campaign.startDate && scheduleDay < campaign.startDate) return false;
  if (campaign.endDate && scheduleDay > campaign.endDate) return false;
  if (!campaign.fromTime) return true;
  if (campaign.fromTime < campaign.untilTime) return time >= campaign.fromTime && time < campaign.untilTime;
  return time >= campaign.fromTime || time < campaign.untilTime;
}
