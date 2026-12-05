import type { ButchPose, ReplyKind, SourceLink } from '@butch/shared';
import { liveStatus } from '../knowledge/liveStatus.ts';
import { search, type ScoredEntry } from '../knowledge/retrieval.ts';
import type { KnowledgeEntry, OfficesFile } from '../knowledge/schema.ts';
import { pullmanClock } from '../lib/pullmanTime.ts';
import { DeepSeekApiError } from '../responders/deepseekResponder.ts';
import type { GroundedFact, HistoryTurn, Responder, ResponderResult } from '../responders/types.ts';
import { moodPose, poseFor, topicPose } from '../responders/voice.ts';
import type { Store } from '../store/types.ts';
import { buildFallback } from './fallback.ts';
import { roundup } from './roundups.ts';
import { smallTalk } from './smallTalk.ts';

/** Below the confidence threshold but close enough to hand DeepSeek as context. */
const RELATED_MIN_SCORE = 0.45;

export interface ButchReply {
  text: string;
  kind: ReplyKind;
  sources: SourceLink[];
  /** How the avatar acts out this reply. */
  pose: ButchPose;
  /** Knowledge entries the answer was based on (empty for fallbacks and general-knowledge answers). */
  entryIds: string[];
  /** Answered from the AI's general knowledge, not verified facts (T-46). */
  generalKnowledge: boolean;
}

export interface ButchOptions {
  store: Store;
  offices: OfficesFile;
  responder: Responder;
  /** Used if the main responder errors, e.g. the DeepSeek API is down (NFR-03). */
  backupResponder: Responder;
  confidenceThreshold: number;
  maxFacts?: number;
  logger?: Pick<Console, 'warn'>;
}

/**
 * Butch's answer pipeline:
 *   0. small talk ("hi", "thanks", "Go Cougs!") or a crisis -> a canned reply, no search
 *      a roundup ("What's open right now?", "What's coming up?") -> a list worked out in code
 *   1. search the knowledge base for the question
 *   2. not confident?  -> let DeepSeek answer WSU questions from what it knows, with
 *      no made-up dates or hours; off-topic or offline -> fallback with a link to the
 *      right WSU office (FR-05)
 *   3. add live status (open now / deadline passed) to each match
 *   4. have the responder (DeepSeek or offline) write the reply from those facts
 */
export class Butch {
  private readonly options: Required<ButchOptions>;

  constructor(options: ButchOptions) {
    this.options = { maxFacts: 4, logger: console, ...options };
  }

  get responderName(): Responder['name'] {
    return this.options.responder.name;
  }

  async reply(question: string, history: HistoryTurn[], now: Date): Promise<ButchReply> {
    const { store, confidenceThreshold, maxFacts } = this.options;

    const chat = smallTalk(question);
    if (chat) return { ...chat, kind: 'answer', entryIds: [], generalKnowledge: false };

    const knowledge = await store.listKnowledge();
    const listed = roundup(question, knowledge, now);
    if (listed) {
      return {
        text: listed.text,
        kind: 'answer',
        sources: uniqueLinks(listed.entries),
        pose: listed.pose,
        entryIds: listed.entries.map((e) => e.id),
        generalKnowledge: false,
      };
    }

    const found = search(knowledge, question, {
      limit: maxFacts,
      today: pullmanClock(now).isoDate,
    });
    const toFact = (match: ScoredEntry): GroundedFact => ({
      ...match,
      liveStatus: liveStatus(match.entry, now),
    });
    const matches = found.filter((match) => match.score >= confidenceThreshold);

    if (matches.length === 0) {
      // Not confident, but close matches ("Who is the president of Pike?" half-matches the
      // Pike entry) still give DeepSeek something real to work from.
      const related = found.filter((match) => match.score >= RELATED_MIN_SCORE).slice(0, 3);
      return this.answerWithoutFacts(question, history, now, related.map(toFact));
    }

    const facts: GroundedFact[] = matches.map(toFact);

    const result = await this.respond({ question, history, facts, now });
    if (!result.answered) return this.fallback(question);

    return {
      text: result.text,
      kind: 'answer',
      // Links from the best matches only: "Sigma Chi" shouldn't cite Chi Sigma Alpha's page.
      sources: uniqueLinks(
        facts.filter((f) => f.score >= facts[0]!.score - 0.01).map((f) => f.entry),
      ),
      pose: moodPose(question) ?? poseFor(facts[0]!.entry.category),
      entryIds: facts.map((f) => f.entry.id),
      generalKnowledge: false,
    };
  }

  private async respond(input: Parameters<Responder['respond']>[0]): Promise<ResponderResult> {
    const { responder, backupResponder, logger } = this.options;
    try {
      return await responder.respond(input);
    } catch (error) {
      const detail =
        error instanceof DeepSeekApiError ? `${error.status} ${error.name}` : String(error);
      logger.warn(`[butch] ${responder.name} responder failed (${detail}); using backup.`);
      return backupResponder.respond(input);
    }
  }

  /**
   * Nothing in the knowledge base matched confidently, so DeepSeek answers from the
   * closely related entries (if any) and general WSU knowledge, or declines
   * (off-topic) and Butch falls back. The offline responder can't tell whether a
   * half-match answers the question, and a failed API call isn't worth an offline
   * backup either, so both go straight to the fallback.
   */
  private async answerWithoutFacts(
    question: string,
    history: HistoryTurn[],
    now: Date,
    related: GroundedFact[],
  ): Promise<ButchReply> {
    const { responder, offices, logger } = this.options;
    if (responder.name === 'offline') return this.fallback(question);

    let result: ResponderResult;
    try {
      result = await responder.respond({ question, history, facts: related, now });
    } catch (error) {
      const detail =
        error instanceof DeepSeekApiError ? `${error.status} ${error.name}` : String(error);
      logger.warn(`[butch] ${responder.name} responder failed (${detail}); using fallback.`);
      return this.fallback(question);
    }
    if (!result.answered) return this.fallback(question);

    // Point to the related entries' sources first, then to where the student can double-check.
    const sources = [
      ...uniqueLinks(related.map((f) => f.entry)),
      ...buildFallback(question, offices).sources,
    ];
    return {
      text: result.text,
      kind: 'answer',
      sources: [...new Map(sources.map((s) => [s.url, s])).values()].slice(0, 3),
      pose:
        moodPose(question) ??
        topicPose(question) ??
        (related[0] ? poseFor(related[0].entry.category) : 'point'),
      entryIds: related.map((f) => f.entry.id),
      // With related entries the answer has verified facts to stand on; without, it's general knowledge.
      generalKnowledge: related.length === 0,
    };
  }

  private fallback(question: string): ButchReply {
    return {
      ...buildFallback(question, this.options.offices),
      kind: 'fallback',
      // Still sympathetic when the student shared bad news ("I failed my midterm...").
      pose: moodPose(question) === 'sad' ? 'sad' : 'shrug',
      entryIds: [],
      generalKnowledge: false,
    };
  }
}

function uniqueLinks(entries: KnowledgeEntry[]): SourceLink[] {
  const byUrl = new Map<string, SourceLink>();
  for (const link of entries.flatMap((e) => e.links)) {
    if (!byUrl.has(link.url)) byUrl.set(link.url, link);
  }
  return [...byUrl.values()].slice(0, 3);
}
