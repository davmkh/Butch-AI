import { beforeAll, describe, expect, it } from 'vitest';
import { loadKnowledgeBase } from '../knowledge/loadData.ts';
import type { KnowledgeEntry } from '../knowledge/schema.ts';
import { pullman } from '../test/helpers.ts';
import { roundup } from './roundups.ts';

let knowledge: KnowledgeEntry[];
beforeAll(async () => {
  knowledge = await loadKnowledgeBase();
});

const mondayNoon = pullman('2026-09-21 12:00');
const midnight = pullman('2026-09-22 00:00'); // the start of Tuesday
const december = pullman('2026-12-04 12:30', '-08:00');

describe('roundup: what’s open right now (US-03)', () => {
  it('lists places open right now with their closing times', () => {
    const reply = roundup('What’s open right now?', knowledge, mondayNoon)!;
    expect(reply.text).toContain('Open right now:');
    expect(reply.text).toMatch(/- .+, until \d{1,2}:\d{2} [AP]M/);
    expect(reply.entries.length).toBeGreaterThan(0);
    expect(reply.entries.length).toBeLessThanOrEqual(8);
  });

  it('lists only the kind of place asked about', () => {
    const reply = roundup('What dining is open now?', knowledge, mondayNoon)!;
    expect(reply.text).toContain('Southside Café, until 9:00 PM');
    expect(reply.entries.every((e) => e.category === 'dining')).toBe(true);
    expect(reply.pose).toBe('eat');
  });

  it('lists the first places to open when everything is closed', () => {
    const reply = roundup('Is anything open?', knowledge, midnight)!;
    expect(reply.text).toContain('Everything’s closed right now. First to open:');
    expect(reply.text).toMatch(/opens today at \d{1,2}:\d{2} AM/);
    expect(reply.entries).toHaveLength(3);
  });
});

describe('roundup: what’s coming up (US-04)', () => {
  it('lists the next dates in order, with none in the past', () => {
    const reply = roundup('What’s coming up?', knowledge, december)!;
    const lines = reply.text.split('\n').filter((line) => line.startsWith('- '));
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe('- Fri, Dec 11: Fall 2026: last day of classes (in 7 days)');
    expect(reply.entries.every((e) => (e.endDate ?? e.date)! >= '2026-12-04')).toBe(true);
    expect(reply.pose).toBe('study');
  });

  it('keeps to the window asked about', () => {
    const reply = roundup('What’s happening this week?', knowledge, december)!;
    expect(reply.entries.map((e) => e.id)).toEqual(['fall-2026-last-day-of-classes']);
  });

  it('says when nothing falls in the window, and gives the next date', () => {
    // Friday, Dec 4: nothing before Sunday, Dec 6.
    const reply = roundup('What’s happening on campus this weekend?', knowledge, december)!;
    expect(reply.text).toContain('Nothing on my calendar this weekend.');
    expect(reply.entries.map((e) => e.id)).toEqual(['fall-2026-last-day-of-classes']);
  });

  it('lists only academic deadlines when asked for deadlines', () => {
    const reply = roundup('What deadlines are coming up?', knowledge, december)!;
    expect(reply.entries.every((e) => e.category === 'academic-calendar')).toBe(true);
  });
});

describe('roundup: everything else goes to normal search', () => {
  it.each([
    'Is Southside open right now?',
    'What time does Southside open?',
    'Is the gym open?',
    'When is finals week?',
    'Tell me about campus life',
  ])('%s', (question) => {
    expect(roundup(question, knowledge, mondayNoon)).toBeUndefined();
  });
});
