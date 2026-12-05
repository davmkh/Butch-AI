import type { ButchPose } from '@butch/shared';
import { DAY_NAME, rangesOn } from '../knowledge/liveStatus.ts';
import { isTimeWord, tokenize } from '../knowledge/retrieval.ts';
import { WEEKDAYS, type KnowledgeEntry } from '../knowledge/schema.ts';
import { daysBetween, formatMinutes, pullmanClock } from '../lib/pullmanTime.ts';
import { inButchVoice, poseFor } from '../responders/voice.ts';

export interface RoundupReply {
  text: string;
  pose: ButchPose;
  /** The entries listed, for source links and the log. */
  entries: KnowledgeEntry[];
}

type Category = KnowledgeEntry['category'];

/**
 * Questions that ask for a list rather than one fact: "What's open right now?"
 * and "What's coming up?". Search can't answer these (there's no topic to
 * match), so the list is worked out in code from every entry's hours or dates,
 * then wrapped in Butch's voice. No AI call, so nothing can be made up.
 * Returns undefined for anything else, which goes through normal search.
 */
export function roundup(
  question: string,
  entries: KnowledgeEntry[],
  now: Date,
): RoundupReply | undefined {
  const text = clean(question);
  const words = tokenize(question).filter((word) => !isTimeWord(word));

  if (OPEN_NOW.test(text)) {
    const categories = categoriesAsked(words);
    if (categories) return openNow(entries, now, categories, question);
  }
  if (COMING_UP.test(text) && words.every((word) => CALENDAR_WORDS.has(word))) {
    return comingUp(entries, now, text, words, question);
  }
  return undefined;
}

function clean(question: string): string {
  return question
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const stems = (text: string) => new Set(tokenize(text));

// ---------------------------------------------------------------------------
// What's open right now?
// ---------------------------------------------------------------------------

/** "What's open?", "Is anything open late?", "Where is open now?", not "Is Southside open?" */
const OPEN_NOW = /^(what|whats|which|where|anything|is anything|is there anything)\b.*\bopen\b/;

/** Words that pick which kinds of places to list. */
const PLACE_WORDS: [Category, Set<string>][] = [
  ['dining', stems('dining food eat eating coffee cafe restaurant meal lunch dinner breakfast')],
  ['library', stems('library libraries study')],
  ['recreation', stems('gym rec workout work out fitness pool swim swimming climbing')],
];

/** Words that don't change the answer ("What's open on campus?"). */
const PLACE_FILLER = stems('campus place places spot spots late around pullman');

/** With no kind named, these are the places people mean by "what's open". */
const DEFAULT_PLACES: Category[] = ['dining', 'library', 'recreation'];

/** The categories asked about, or undefined when the question names something else ("Southside"). */
function categoriesAsked(words: string[]): Category[] | undefined {
  const asked = new Set<Category>();
  for (const word of words) {
    if (PLACE_FILLER.has(word)) continue;
    const match = PLACE_WORDS.find(([, names]) => names.has(word));
    if (!match) return undefined;
    asked.add(match[0]);
  }
  return asked.size > 0 ? [...asked] : DEFAULT_PLACES;
}

/** At most this many places, so the reply stays readable. */
const MAX_OPEN = 8;
const MAX_NEXT = 3;

function openNow(
  entries: KnowledgeEntry[],
  now: Date,
  categories: Category[],
  question: string,
): RoundupReply {
  const { weekday, minutes } = pullmanClock(now);
  const places = entries.filter((e) => e.hours && categories.includes(e.category));

  const open = places
    .map((entry) => {
      const range = rangesOn(entry.hours!, weekday).find(([o, c]) => minutes >= o && minutes < c);
      return range && { entry, closes: range[1] };
    })
    .filter((place) => place !== undefined)
    // Open latest first: those are the ones worth walking to.
    .sort((a, b) => b.closes - a.closes || a.entry.title.localeCompare(b.entry.title));

  const category = categories.length === 1 ? categories[0]! : 'campus-life';
  const pose = categories.length === 1 ? poseFor(categories[0]!) : 'point';

  if (open.length > 0) {
    const shown = open.slice(0, MAX_OPEN);
    const lines = shown.map(
      ({ entry, closes }) => `- ${entry.title}, until ${formatMinutes(closes)}`,
    );
    if (open.length > shown.length) lines.push(`- plus ${open.length - shown.length} more`);
    const body = `Open right now:\n${lines.join('\n')}`;
    return {
      text: inButchVoice(body, category, question),
      pose,
      entries: shown.map((p) => p.entry),
    };
  }

  const next = places
    .map((entry) => ({ entry, ...nextOpening(entry, weekday, minutes) }))
    .filter((place) => place.inMinutes !== undefined)
    .sort((a, b) => a.inMinutes! - b.inMinutes! || a.entry.title.localeCompare(b.entry.title))
    .slice(0, MAX_NEXT);
  const lines = next.map(({ entry, label }) => `- ${entry.title}, ${label}`);
  const body =
    next.length > 0
      ? `Everything’s closed right now. First to open:\n${lines.join('\n')}`
      : 'Everything’s closed right now, and I don’t have regular hours for those places.';
  return { text: inButchVoice(body, category, question), pose, entries: next.map((p) => p.entry) };
}

/** When a closed place next opens: minutes from now (for sorting) and a label for the reply. */
function nextOpening(
  entry: KnowledgeEntry,
  weekday: (typeof WEEKDAYS)[number],
  minutes: number,
): { inMinutes?: number; label: string } {
  const start = WEEKDAYS.indexOf(weekday);
  for (let offset = 0; offset <= 7; offset++) {
    const day = WEEKDAYS[(start + offset) % 7]!;
    const opens = rangesOn(entry.hours!, day).find(([o]) => offset > 0 || o > minutes)?.[0];
    if (opens === undefined) continue;
    const when = offset === 0 ? 'today' : offset === 1 ? 'tomorrow' : `on ${DAY_NAME[day]}`;
    return {
      inMinutes: offset * 1440 + opens - minutes,
      label: `opens ${when} at ${formatMinutes(opens)}`,
    };
  }
  return { label: '' };
}

// ---------------------------------------------------------------------------
// What's coming up?
// ---------------------------------------------------------------------------

const COMING_UP =
  /\b(coming up|upcoming|this week|this weekend|next week|this month|whats happening|what is happening|important dates|next (few )?(deadlines?|dates?|events?))\b/;

/** Every remaining word must be one of these, so "When is finals week?" still gets normal search. */
const CALENDAR_WORDS = stems(
  'coming up upcoming next few week month happening important deadline deadlines date dates ' +
    'event events academic calendar school campus soon any',
);

const DEADLINE = stems('deadline deadlines');

/** How far ahead "this week" and friends look, in days from today. */
function windowAsked(
  text: string,
  weekdayIndex: number,
): { days: number; label: string } | undefined {
  // Through the coming Sunday (today, if it's Sunday).
  if (/\bthis weekend\b/.test(text)) return { days: (7 - weekdayIndex) % 7, label: 'this weekend' };
  if (/\bthis week\b/.test(text)) return { days: 7, label: 'in the next 7 days' };
  if (/\bnext week\b/.test(text)) return { days: 14, label: 'in the next 14 days' };
  if (/\bthis month\b/.test(text)) return { days: 31, label: 'in the next 31 days' };
  return undefined;
}

/** Dates listed when the question gives no window. */
const MAX_UPCOMING = 5;

function comingUp(
  entries: KnowledgeEntry[],
  now: Date,
  text: string,
  words: string[],
  question: string,
): RoundupReply {
  const { isoDate: today, weekday } = pullmanClock(now);
  const deadlinesOnly = words.some((word) => DEADLINE.has(word));
  const window = windowAsked(text, WEEKDAYS.indexOf(weekday));

  const upcoming = entries
    .filter((e) => e.date && daysBetween(today, e.endDate ?? e.date) >= 0)
    .filter((e) => !deadlinesOnly || e.category === 'academic-calendar')
    .sort((a, b) => a.date!.localeCompare(b.date!) || a.title.localeCompare(b.title));

  const inWindow =
    window === undefined
      ? upcoming.slice(0, MAX_UPCOMING)
      : upcoming.filter((e) => daysBetween(today, e.date!) <= window.days);

  let body: string;
  let listed: KnowledgeEntry[];
  if (inWindow.length > 0) {
    listed = inWindow;
    body = `Coming up:\n${inWindow.map((e) => `- ${describe(e, today)}`).join('\n')}`;
  } else if (upcoming[0]) {
    listed = [upcoming[0]];
    body = `Nothing on my calendar ${window!.label}. The next date I know is:\n- ${describe(upcoming[0], today)}`;
  } else {
    listed = [];
    body = 'I don’t have any upcoming dates on my calendar right now.';
  }
  return {
    text: inButchVoice(body, 'academic-calendar', question),
    pose: 'study',
    entries: listed,
  };
}

/** "Fri, Dec 11: Fall 2026: last day of classes (in 7 days)" */
function describe(entry: KnowledgeEntry, today: string): string {
  const year = today.slice(0, 4);
  const start = shortDate(entry.date!, year);
  const end = entry.endDate && entry.endDate !== entry.date ? shortDate(entry.endDate, year) : '';
  const untilStart = daysBetween(today, entry.date!);
  const when =
    untilStart < 0
      ? 'happening now'
      : untilStart === 0
        ? 'today'
        : untilStart === 1
          ? 'tomorrow'
          : `in ${untilStart} days`;
  return `${end ? `${start} to ${end}` : start}: ${entry.title} (${when})`;
}

/** "Fri, Dec 11", with the year added when it isn't this year. */
function shortDate(isoDate: string, thisYear: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: isoDate.startsWith(thisYear) ? undefined : 'numeric',
  }).format(new Date(`${isoDate}T00:00:00Z`));
}
