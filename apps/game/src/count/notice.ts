/**
 * What players are told about visit counts, shown in Settings, "Your data". The same words are the draft for the terms
 * (docs/compliance/terms-visit-counts.md), and build/notice.test.ts keeps the two alike. DRAFT, pending lawyer review (C-30).
 */
export const VISIT_COUNTS_NOTICE: readonly string[] = [
  'We count visits with our own analytics, to see how Kitchen Quest is played: which screens are opened, and which of our dishes, quests and market rounds are finished.',
  'We never count your dietary rules, allergies or anything else about your health. Your meal log, notes and talks with the Pan are left out too, and so are the pages where you set your rules and settings.',
  'Counts carry no name, email or account, and set no cookies. They include your browser, device type and rough location. Counting is off in Family Table mode, and if your browser sends Global Privacy Control.',
];
