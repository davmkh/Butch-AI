import { beforeAll, describe, expect, it } from 'vitest';
import { loadKnowledgeBase } from './loadData.ts';
import { search, tokenize, typoDistance } from './retrieval.ts';
import type { KnowledgeEntry } from './schema.ts';

const THRESHOLD = 0.6;
let kb: KnowledgeEntry[];

beforeAll(async () => {
  kb = await loadKnowledgeBase();
});

const topId = (question: string, today = '2026-09-25') =>
  search(kb, question, { today })[0]?.entry.id;

describe('tokenize', () => {
  it('drops filler words, accents, possessives, and plurals', () => {
    expect(tokenize('Is Southside Café open right now?')).toEqual(['southside', 'cafe', 'open']);
    expect(tokenize("When is Dad's Weekend for WSU classes?")).toEqual(['dad', 'weekend', 'class']);
  });
});

describe('search against the seed knowledge base', () => {
  it.each([
    ['Is Southside open right now?', 'dining-southside-cafe'],
    ['What is the last day to drop a class?', 'fall-2026-drop-deadline'],
    ['When is Parents Weekend Fall 2026?', 'fall-2026-family-weekend'],
    ['Tell me about campus life', 'campus-life'],
    ['Tell me about the amenities in the rec center', 'rec-src-amenities'],
    ['How do I get a Cougar Card?', 'cougar-card'],
    ['What are the admission deadlines?', 'admissions-dates'],
    ['When is spring break?', 'spring-2027-spring-break'],
    ['What are the rec center hours?', 'rec-src-hours'],
    // Sprint 3 knowledge: later years, Greek life, clubs, dining, the Chinook, services
    ['When is spring break 2028?', 'spring-2028-spring-break'],
    ['When does fall 2027 start?', 'fall-2027-classes-begin'],
    ['finals week spring 2029', 'spring-2029-finals-week'],
    ['What fraternities are there?', 'greek-ifc-fraternities'],
    ['What sororities are at WSU?', 'greek-panhellenic-sororities'],
    ['Tell me about Sigma Nu', 'greek-chapter-sigma-nu'],
    ['Tell me about Pike', 'greek-chapter-pi-kappa-alpha'],
    ['Tell me about Sigma Chi', 'greek-chapter-sigma-chi'],
    ['Tell me about Kappa Kappa Gamma', 'greek-chapter-kappa-kappa-gamma'],
    ['Tell me about Kappa Delta', 'greek-chapter-kappa-delta'],
    ['Tell me about Kappa Delta Chi', 'greek-chapter-kappa-delta-chi'],
    ['Who is the president of Pike?', 'greek-chapter-pi-kappa-alpha'],
    ['Tell me about our football team', 'athletics-overview'],
    ['Tell me about the basketball team', 'athletics-overview'],
    ['intramural football', 'rec-intramurals'],
    ['How do I join a sorority?', 'greek-sorority-recruitment'],
    ['How much does a frat cost?', 'greek-costs-dues'],
    ['How do I start a club?', 'clubs-start-rso'],
    ['Is there an esports club?', 'clubs-gaming-esports'],
    ['Where can I get pizza?', 'dining-little-caesars'],
    ['Is there a gym in the Chinook?', 'rec-chinook-fitness'],
    ['How much is a parking permit?', 'parking-permits'],
    ['Who is the president of WSU?', 'wsu-president'],
    ['When is Presidents Day?', 'spring-2027-presidents-day'],
  ])('%s -> %s', (question, expectedId) => {
    const [best] = search(kb, question, { today: '2026-09-25' });
    expect(best?.entry.id).toBe(expectedId);
    expect(best?.score).toBeGreaterThanOrEqual(THRESHOLD);
  });

  it('is not confident about topics the knowledge base does not cover (US-02)', () => {
    const [best] = search(kb, 'How do I appeal a parking citation?');
    expect(best?.score ?? 0).toBeLessThan(THRESHOLD);
  });

  it('does not let time words drag in unrelated places', () => {
    const results = search(kb, 'What time does the library close?');
    expect(results.slice(0, 2).map((r) => r.entry.category)).toEqual(['library', 'library']);
    expect(results.map((r) => r.entry.category)).not.toContain('dining');
  });

  it('prefers the deadline closest to today when two semesters tie', () => {
    expect(topId('What is the last day to drop a class?', '2026-09-25')).toBe(
      'fall-2026-drop-deadline',
    );
    expect(topId('What is the last day to drop a class?', '2027-01-20')).toBe(
      'spring-2027-drop-deadline',
    );
  });

  it('returns nothing for questions with no topic words', () => {
    expect(search(kb, 'What time is it?')).toEqual([]);
  });
});

describe('understanding how students actually type', () => {
  it.each([
    // Typos
    ['wen is sprng brake', 'spring-2027-spring-break'],
    ['wheres the libary', 'library-holland-terrell'],
    ['wat time does southsid close', 'dining-southside-cafe'],
    ['last day to drop a clas', 'fall-2026-drop-deadline'],
    ['fmaily weekend', 'fall-2026-family-weekend'],
    ['how do i get studnet tickets', 'athletics-student-sports-pass'],
    ['how do i get into undergrad reserch', 'research-getting-started'],
    ['hey butch whats the deal with commencment', 'fall-2026-commencement'],
    // Synonyms, slang, and shorthand
    ['is the gym open', 'rec-src-hours'],
    ['where do i grab some grub', 'dining-overview'],
    ['where can i get tutoring for chem', 'support-tutoring'],
    ['i need a doctor', 'health-cougar-health-services'],
    ['im feeling really stressed and anxious', 'health-counseling-caps'],
    ['help with my resume', 'support-career-coaching'],
    // New topics
    ['when do the cougs play football at home', 'athletics-football-2026-home-games'],
    ['when is the apple cup', 'athletics-apple-cup-2026'],
    ['basketball games', 'athletics-mens-basketball-2026'],
    ['i wanna do research in a lab', 'research-getting-started'],
    ['when is surca', 'research-surca-2027'],
    ['research grants', 'research-awards-2027-28'],
  ])('%s -> %s', (question, expectedId) => {
    const [best] = search(kb, question, { today: '2026-09-28' });
    expect(best?.entry.id).toBe(expectedId);
    expect(best?.score).toBeGreaterThanOrEqual(THRESHOLD);
  });

  it('does not "correct" a real word into a different topic', () => {
    // "parking" must not become "park" ~ "part", and "deal" must not become "meal".
    expect(search(kb, 'who do i talk to about parking')[0]?.score ?? 0).toBeLessThan(THRESHOLD);
    expect(search(kb, 'what is the meaning of life')[0]?.score ?? 0).toBeLessThan(THRESHOLD);
    expect(search(kb, 'who won the super bowl')[0]?.score ?? 0).toBeLessThan(THRESHOLD);
  });
});

describe('typoDistance', () => {
  it('counts one typo for a swap, a missing letter, an extra letter, or a wrong letter', () => {
    expect(typoDistance('teh', 'the', 2)).toBe(1);
    expect(typoDistance('libary', 'library', 2)).toBe(1);
    expect(typoDistance('classs', 'class', 2)).toBe(1);
    expect(typoDistance('fotball', 'football', 2)).toBe(1);
    expect(typoDistance('cougar', 'cougar', 2)).toBe(0);
  });

  it('gives up past the limit', () => {
    expect(typoDistance('dining', 'research', 1)).toBe(2);
  });
});
