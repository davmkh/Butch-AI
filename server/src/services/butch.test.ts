import { describe, expect, it, vi } from 'vitest';
import { loadKnowledgeBase, loadOffices } from '../knowledge/loadData.ts';
import { OfflineResponder } from '../responders/offlineResponder.ts';
import type { Responder } from '../responders/types.ts';
import { MemoryStore } from '../store/memoryStore.ts';
import { pullman } from '../test/helpers.ts';
import { Butch } from './butch.ts';

async function buildButch(responder: Responder) {
  const warn = vi.fn();
  const butch = new Butch({
    store: new MemoryStore({ knowledge: await loadKnowledgeBase() }),
    offices: await loadOffices(),
    responder,
    backupResponder: new OfflineResponder(),
    confidenceThreshold: 0.6,
    logger: { warn },
  });
  return { butch, warn };
}

const now = pullman('2026-09-25 14:00');

describe('Butch', () => {
  it('asks DeepSeek with no facts when the knowledge base has no confident match', async () => {
    const respond = vi.fn<Responder['respond']>(async () => ({
      text: 'WSU has six campuses!',
      answered: true,
    }));
    const { butch } = await buildButch({ name: 'deepseek', respond });
    const reply = await butch.reply('How many campuses does WSU have?', [], now);
    expect(reply).toMatchObject({
      kind: 'answer',
      text: 'WSU has six campuses!',
      entryIds: [],
      generalKnowledge: true,
    });
    expect(reply.sources).toContainEqual(expect.objectContaining({ url: 'https://wsu.edu/' }));
    expect(respond.mock.calls[0]![0].facts).toEqual([]);
  });

  it('gives DeepSeek close-but-unconfident matches as context, with their sources', async () => {
    const respond = vi.fn<Responder['respond']>(async () => ({
      text: 'Sigma Nu is on Campus St!',
      answered: true,
    }));
    const { butch } = await buildButch({ name: 'deepseek', respond });
    const reply = await butch.reply('Does Sigma Nu do philanthropy work?', [], now);
    const facts = respond.mock.calls[0]![0].facts.map((f) => f.entry.id);
    expect(facts[0]).toBe('greek-chapter-sigma-nu');
    expect(reply).toMatchObject({ kind: 'answer', generalKnowledge: false });
    expect(reply.entryIds).toContain('greek-chapter-sigma-nu');
    expect(reply.sources[0]?.url).toBe('https://wsuifc.com/?page_id=33');
  });

  it('falls back when DeepSeek says an unmatched question is off-topic (FR-05)', async () => {
    const { butch } = await buildButch({
      name: 'deepseek',
      respond: async () => ({ text: '', answered: false }),
    });
    const reply = await butch.reply('Who won the NFL game last night?', [], now);
    expect(reply.kind).toBe('fallback');
  });

  it('falls back without an API call when unmatched and offline (FR-05)', async () => {
    const { butch } = await buildButch(new OfflineResponder());
    const reply = await butch.reply('How do I appeal a parking citation?', [], now);
    expect(reply.kind).toBe('fallback');
  });

  it('falls back if DeepSeek errors on an unmatched question', async () => {
    const failing: Responder = {
      name: 'deepseek',
      respond: () => Promise.reject(new Error('API down')),
    };
    const { butch, warn } = await buildButch(failing);
    const reply = await butch.reply('How many campuses does WSU have?', [], now);
    expect(reply.kind).toBe('fallback');
    expect(warn).toHaveBeenCalledOnce();
  });

  it('uses the offline backup if the main responder throws (NFR-03)', async () => {
    const failing: Responder = {
      name: 'deepseek',
      respond: () => Promise.reject(new Error('API down')),
    };
    const { butch, warn } = await buildButch(failing);
    const reply = await butch.reply('Tell me about campus life', [], now);
    expect(reply.kind).toBe('answer');
    expect(reply.text).toContain('WSU Involve');
    expect(warn).toHaveBeenCalledOnce();
  });

  it('answers small talk without searching or calling the responder', async () => {
    const respond = vi.fn();
    const { butch } = await buildButch({ name: 'deepseek', respond });
    const reply = await butch.reply('Go Cougs!', [], now);
    expect(reply).toMatchObject({ kind: 'answer', pose: 'hype', entryIds: [], sources: [] });
    expect(respond).not.toHaveBeenCalled();
  });

  it('answers roundups from the knowledge base without calling the responder', async () => {
    const respond = vi.fn();
    const { butch } = await buildButch({ name: 'deepseek', respond });
    const reply = await butch.reply('What’s open right now?', [], pullman('2026-09-21 12:00'));
    expect(reply).toMatchObject({ kind: 'answer', generalKnowledge: false });
    expect(reply.entryIds.length).toBeGreaterThan(0);
    expect(reply.sources.length).toBeGreaterThan(0);
    expect(respond).not.toHaveBeenCalled();
  });

  it('picks a pose from what the answer is about', async () => {
    const { butch } = await buildButch(new OfflineResponder());
    expect((await butch.reply('student football tickets', [], now)).pose).toBe('hype');
    expect((await butch.reply('Is the gym open?', [], now)).pose).toBe('lift');
    expect((await butch.reply('Is Southside open?', [], now)).pose).toBe('eat');
    expect((await butch.reply('When is SURCA?', [], now)).pose).toBe('study');
  });

  it('reacts to the student’s mood before the topic', async () => {
    const { butch } = await buildButch(new OfflineResponder());
    expect((await butch.reply('I missed the drop deadline, what now?', [], now)).pose).toBe('sad');
    expect((await butch.reply('I just got accepted! When is housing due?', [], now)).pose).toBe(
      'happy',
    );
    // A plain question about a deadline isn't bad news.
    expect((await butch.reply('When is the drop deadline?', [], now)).pose).toBe('study');
  });

  it('picks a pose from the question when DeepSeek answers without facts', async () => {
    const respond = vi.fn<Responder['respond']>(async () => ({ text: 'Sure!', answered: true }));
    const { butch } = await buildButch({ name: 'deepseek', respond });
    expect((await butch.reply('Where can I get pizza late at night?', [], now)).pose).toBe('eat');
    expect((await butch.reply('Is there a bench press at the Chinook?', [], now)).pose).toBe(
      'lift',
    );
    expect((await butch.reply('How many campuses does WSU have?', [], now)).pose).toBe('point');
  });

  it('keeps the facts word for word inside Butch’s offline voice', async () => {
    const { butch } = await buildButch(new OfflineResponder());
    const reply = await butch.reply('When is SURCA?', [], now);
    expect(reply.text).toContain('SURCA 2027 is Monday, March 22, 2027');
    expect(reply.text).toMatch(/!/); // an opener or sign-off with some energy
  });

  it('falls back when the responder declines to answer', async () => {
    const { butch } = await buildButch({
      name: 'deepseek',
      respond: async () => ({ text: '', answered: false }),
    });
    const reply = await butch.reply('Tell me about campus life', [], now);
    expect(reply.kind).toBe('fallback');
  });
});
