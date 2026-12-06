const zurichRetentionDate = new Intl.DateTimeFormat("de-CH", {
  timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit"
});

function toZurichRetentionDay(date) {
  const parts = Object.fromEntries(zurichRetentionDate.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// Der Publikationspuffer bleibt unverändert. Ein ausdrücklich belegtes
// späteres Datum schützt den Fall bis zum Ende des Zürcher Tages.
export function archiveExpiredByPublication(db, referenceDate) {
  const date = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);

  if (Number.isNaN(date.getTime())) {
    return 0;
  }

  const referenceDateOnly = date.toISOString().slice(0, 10);
  const archivedAt = date.toISOString();
  const result = db.prepare(`
    UPDATE applications
    SET workflow_status = 'archived',
        archived_at = ?,
        updated_at = ?
    WHERE IFNULL(publication_date, '') <> ''
      AND workflow_status NOT IN ('cleared', 'archived')
      AND date(publication_date, '+31 days') < date(?)
      AND NOT (
        IFNULL(deadline_provenance, '') = 'explicit'
        AND IFNULL(deadline_date, '') >= ?
        AND IFNULL(deadline_date, '') = IFNULL(date(deadline_date, '+0 days'), '')
      )
  `).run(archivedAt, archivedAt, referenceDateOnly, toZurichRetentionDay(date));
  return result.changes ?? 0;
}
