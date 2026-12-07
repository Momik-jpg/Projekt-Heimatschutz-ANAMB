const monthNumbers = new Map([
  ["januar", 1], ["februar", 2], ["märz", 3], ["marz", 3],
  ["april", 4], ["mai", 5], ["juni", 6], ["juli", 7],
  ["august", 8], ["september", 9], ["oktober", 10],
  ["november", 11], ["dezember", 12]
]);

const weekdayPattern = "(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)";
const monthPattern = "(?:januar|februar|märz|marz|april|mai|juni|juli|august|september|oktober|november|dezember)";
const numericDatePartPattern = "\\d{1,2}\\.\\d{1,2}\\.(?:20\\d{2})?";
const textualDatePartPattern = `(?:${weekdayPattern},?\\s*)?\\d{1,2}\\.\\s*${monthPattern}(?:\\s*20\\d{2})?`;
const datePartPattern = `(?:${numericDatePartPattern}|${textualDatePartPattern})`;

function isoDate(year, month, day) {
  if (!year || !month || !day) return "";
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return "";
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function normalizeDatePart(value, fallbackYear = 0) {
  const text = String(value ?? "").trim().replace(/,$/, "");
  const isoMatch = text.match(/^(20\d{2})-(\d{2})-(\d{2})$/);
  if (isoMatch) return isoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));

  const numericMatch = text.match(/^(\d{1,2})\.(\d{1,2})\.(20\d{2})?$/);
  if (numericMatch) {
    return isoDate(Number(numericMatch[3] || fallbackYear), Number(numericMatch[2]), Number(numericMatch[1]));
  }

  const textualMatch = text.match(
    new RegExp(`^(?:${weekdayPattern},?\\s*)?(\\d{1,2})\\.\\s*(${monthPattern})(?:\\s*(20\\d{2}))?$`, "i")
  );
  if (!textualMatch) return "";
  return isoDate(
    Number(textualMatch[3] || fallbackYear),
    monthNumbers.get(textualMatch[2].toLowerCase()),
    Number(textualMatch[1])
  );
}

function explicitYear(value) {
  return Number(String(value ?? "").match(/20\d{2}/)?.[0] ?? 0);
}

function parseRangeMatch(match) {
  if (!match?.[1] || !match?.[2]) return { publicationDate: "", deadlineDate: "" };

  const startYear = explicitYear(match[1]);
  const endYear = explicitYear(match[2]);
  const year = endYear || startYear;
  if (!year) return { publicationDate: "", deadlineDate: "" };

  let publicationDate = normalizeDatePart(match[1], year);
  let deadlineDate = normalizeDatePart(match[2], year);
  if (publicationDate && deadlineDate && publicationDate > deadlineDate) {
    if (!startYear) {
      publicationDate = normalizeDatePart(match[1], year - 1);
    } else if (!endYear && publicationDate.slice(5, 7) === "12" && deadlineDate.slice(5, 7) === "01") {
      deadlineDate = normalizeDatePart(match[2], year + 1);
    }
  }
  return publicationDate && deadlineDate && publicationDate <= deadlineDate
    ? { publicationDate, deadlineDate }
    : { publicationDate: "", deadlineDate: "" };
}

export function extractPublicationDateRange(value) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  const labelled = new RegExp(
    `\\b(?:öffentliche\\s+auflage|auflage(?:frist|zeitraum)?)\\s*[:–—-]?\\s*(?:vom\\s+)?` +
    `(${datePartPattern})\\s*(?:[–—-]|bis(?:\\s+und\\s+mit)?)\\s*(${datePartPattern})`,
    "gi"
  );
  const matches = [...text.matchAll(labelled)].map(parseRangeMatch);
  if (matches.length) {
    const first = matches[0];
    const consistent = first.publicationDate && matches.every((range) =>
      range.publicationDate === first.publicationDate && range.deadlineDate === first.deadlineDate
    );
    return consistent ? first : { publicationDate: "", deadlineDate: "" };
  }

  const dashMatch = text.match(new RegExp(`(${datePartPattern})\\s*[–—-]\\s*(${datePartPattern})`, "i"));
  const wordMatch = text.match(
    new RegExp(`\\bvom\\b\\s*(${datePartPattern})[\\s\\S]{0,40}?\\bbis\\b(?:\\s+und\\s+mit)?\\s*(${datePartPattern})`, "i")
  );
  return parseRangeMatch(dashMatch || wordMatch);
}

export function extractExplicitPublicationDate(value) {
  const text = String(value ?? "").replace(/\s+/g, " ");
  const labelledDate = new RegExp(
    `\\b(?:publikationsdatum|datum der publikation|publiziert(?:\\s+am)?|veröffentlicht(?:\\s+am)?)\\s*[:–-]?\\s*(20\\d{2}-\\d{2}-\\d{2}|${datePartPattern})`,
    "gi"
  );
  const dates = new Set(
    [...text.matchAll(labelledDate)].map((match) => normalizeDatePart(match[1])).filter(Boolean)
  );
  return dates.size === 1 ? [...dates][0] : "";
}

const swissCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Zurich",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

function swissDateOnly(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(swissCalendar.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function normalizeImportedDates({ publicationDate, deadlineDate, text, referenceDate = new Date() } = {}) {
  const range = extractPublicationDateRange(text);
  const declared = normalizeDatePart(publicationDate);
  const explicit = extractExplicitPublicationDate(text);
  const normalizedDeadline = range.deadlineDate || normalizeDatePart(deadlineDate);
  const today = swissDateOnly(referenceDate);
  // Older imports may have copied the end of the range into both fields.
  const declaredIsRangeEnd = Boolean(range.publicationDate && declared === range.deadlineDate &&
    declared !== range.publicationDate);
  const isPlausiblePublication = (date) =>
    date && (!today || date <= today) && (!normalizedDeadline || date <= normalizedDeadline);
  const plausibleDeclared = !declaredIsRangeEnd && isPlausiblePublication(declared);
  // A labelled date has priority only when it fits the observed timeline.
  // Keep the existing declared-date fallback for the separate deadline validation.
  let normalizedPublication = isPlausiblePublication(explicit)
    ? explicit
    : plausibleDeclared ? declared : range.publicationDate || declared;
  if (today && normalizedPublication > today) normalizedPublication = "";
  return { publicationDate: normalizedPublication, deadlineDate: normalizedDeadline };
}

export function stripMarkupTags(value) {
  let output = "";
  let insideTag = false;
  for (const character of String(value ?? "")) {
    if (character === "<") {
      insideTag = true;
    } else if (character === ">" && insideTag) {
      insideTag = false;
      output += " ";
    } else if (!insideTag) {
      output += character;
    }
  }
  return output;
}

export function cleanImportedAddress(value) {
  return stripMarkupTags(value)
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+box(?:\s+box[-\w]+){1,20}["']?(?:\s+[\s\S]*)?$/i, "")
    .replace(/\s+data-[\w-]+\s*=\s*["'][\s\S]*$/i, "")
    .replace(/\s+(?:Gegen das obenstehende|Gegen dieses Baugesuch|Einsprachen sind|Die öffentliche Auflage)\b[\s\S]*$/i, "")
    .replace(/\s+/g, " ")
    .replace(/[\s,;:–—-]+$/, "")
    .trim();
}
