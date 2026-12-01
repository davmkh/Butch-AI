import type { ButchPose, SourceLink } from '@butch/shared';
import { pick } from '../responders/voice.ts';

export interface SmallTalkReply {
  text: string;
  pose: ButchPose;
  sources: SourceLink[];
}

const CRISIS_SUPPORT: SourceLink = {
  label: 'Cougar Health: Crisis Support',
  url: 'https://cougarhealth.wsu.edu/crisis-support/',
};

/**
 * Anything that sounds like someone may be in danger. Checked before
 * everything else, anywhere in the message, and answered calmly (no hype).
 */
const CRISIS =
  /\b(suicid\w*|kill (my ?self|me)|end my life|end it all|want to die|wanna die|hurt(ing)? (my ?self)|self[- ]?harm|(its an|this is an|i have an|having an|theres an|medical|mental health) emergency|^emergency$|in danger|overdos\w*)\b/;

interface Intent {
  /** Matched against the whole message after cleanup, so "hi, when is spring break?" still gets answered. */
  pattern: RegExp;
  pose: ButchPose;
  replies: string[];
  sources?: SourceLink[];
}

const INTENTS: Intent[] = [
  {
    pattern:
      /^(hi+|hello+|hey+|heya|hiya|howdy|yo+|sup|whats up|wassup|good (morning|afternoon|evening))( there| again)?$/,
    pose: 'wave',
    replies: [
      'HEY HEY, Coug! So good to see you! What can I help you with? Dining, deadlines, sports, research, the Rec, you name it!',
      'Well hey there, Coug! I’ve been bouncing off the walls waiting for a question. Hit me!',
      'Howdy, Coug! Butch here, fully caffeinated and ready to help. What’s on your mind?',
    ],
  },
  {
    pattern:
      /^(how are you( doing)?( today)?|how are ya|how r u|hows it going|how you doing|how ya doing|you good|hows (your|ur) (day|morning|afternoon|evening|week)( going| been)?( so far)?|how is your (day|morning|afternoon|evening|week)( going)?( so far)?|how was your (day|weekend)|having a good day|hows life|how are things|what are you up to|whatcha up to|wyd)$/,
    pose: 'hype',
    replies: [
      'I’m FANTASTIC, thanks for asking! Every day on the Palouse is a good day. What can I do for you?',
      'Living my best cougar life! Crimson in my veins and a question-answering fire in my heart. What’s up?',
      'Pretty great! I’ve been prowling campus and answering questions all day. How can I help, Coug?',
    ],
  },
  {
    pattern:
      /^(who (made|built|created|designed|programmed|coded) (you|butch)|who (made|built|created|designed|programmed|coded)|who are your (creators|makers|developers)|who is your (creator|maker|developer))$/,
    pose: 'point',
    replies: [
      'Two WSU students built me for their Software Engineering class: Davit Mkhoyan (my look and mascot art) and Kaiden Penney (my brains, data, and AI). I’m a student project, not an official WSU service. Go Cougs!',
    ],
  },
  {
    pattern:
      /^(how (do|does) (you|butch) work|how (were|was) (you|butch) (made|built|created|designed|trained)|how are you (made|built|designed)|what are you (made|built) with|what (ai|model|tech|technology) (are you|do you use)|what powers you|are you chatgpt)$/,
    pose: 'point',
    replies: [
      'Great question! When you ask me something, I search my knowledge base of facts from official WSU websites and work out live details, like whether a dining hall is open right now. Then an AI (DeepSeek) puts those facts in my voice, and I link my sources. If I’m not sure, I send you to the WSU office that knows instead of guessing.',
    ],
  },
  {
    pattern:
      /^(thanks+|thank you+( so much| very much)?|thx|ty|tysm|appreciate (it|you)|awesome|nice|perfect|cool)$/,
    pose: 'thumbsup',
    replies: [
      'Anytime, Coug! That’s what I’m here for. Go Cougs! 🐾',
      'You got it! Come back anytime, I’ll be right here bleeding crimson.',
      'Aww, happy to help! Anything else? I’ve got energy for DAYS!',
    ],
  },
  {
    pattern:
      /^(you rock|youre (the best|awesome|amazing)|i love you|love you|ily|best mascot( ever)?)$/,
    pose: 'happy',
    replies: [
      'AWW, stop it, you’re gonna make me blush through all this fur! You’re the best too, Coug! 🐾',
      'That just made my whole day! Cougs take care of Cougs. Go Cougs!',
    ],
  },
  {
    pattern:
      /^(i (just )?(got|was) (in|accepted|admitted)( to wsu)?|i got into wsu|im (officially )?a coug( now)?|i passed( my (exam|test|class|final|midterm))?|i aced (it|my (exam|test|final|midterm))|i got (the job|an internship|a scholarship))$/,
    pose: 'happy',
    replies: [
      'WOOHOO!!! That’s HUGE, Coug! I’m doing a happy dance right now. So proud of you! 🐾',
      'YES YES YES! Look at you go! Crimson-and-gray proud of you, Coug!',
    ],
  },
  {
    pattern:
      /^(im|i am|i feel|feeling)( so| really| super| kinda| kind of| a (bit|little))? (sad|stressed( out)?|homesick|lonely|down|anxious|overwhelmed|burnt out|burned out|having a (bad|rough) (day|week))$/,
    pose: 'sad',
    replies: [
      'Aw, Coug, I’m sorry. That’s a lot to carry, and you don’t have to carry it alone. Cougar Health’s counseling service (CAPS) is there for students, and talking to a friend, RA, or advisor helps too. I’m rooting for you. 🐾',
      'Sending you the biggest cougar hug, Coug. Rough days happen to everyone on the Palouse. If it keeps weighing on you, CAPS at Cougar Health is there to help. You’ve got people here.',
    ],
    sources: [
      {
        label: 'Cougar Health: Counseling and Psychological Services',
        url: 'https://cougarhealth.wsu.edu/counseling/',
      },
    ],
  },
  {
    pattern: /^(go+ coug(ar)?s*|go+ coug(ar)?s+ go+|wazzu+|coug it up)$/,
    pose: 'hype',
    replies: [
      'GO COUGS!!! 🐾 Now THAT’S what I like to hear! Once a Coug, always a Coug!',
      'GOOO COUGS! Crimson and gray all day, every day! What can I help you with, Coug?',
    ],
  },
  {
    pattern:
      /^(who are you|what are you|whats your name|who is butch|tell me about (yourself|you)|are you (a bot|real|ai|an ai))$/,
    pose: 'hype',
    replies: [
      'I’m Butch T. Cougar, WSU’s one-and-only mascot and your extremely enthusiastic guide to all things WSU! I’m a student project chatbot that answers from official WSU websites, so I always link my sources. Ask me about dining, deadlines, sports, research, health services, and more. Go Cougs!',
    ],
  },
  {
    pattern:
      /^(help|what can you do|what do you know|what can i ask( you)?|what should i ask|menu|options)$/,
    pose: 'point',
    replies: [
      'Ooh, lots! Try me on dining hours, academic deadlines, admissions, Cougar sports and student tickets, undergrad research and SURCA, tutoring and career help, Cougar Health, housing, the Rec, and campus life. Fire away, Coug!',
    ],
  },
  {
    pattern:
      /^(bye+|goodbye|see ya|see you( later)?|later|cya|peace|gotta go|good night|goodnight)$/,
    pose: 'wave',
    replies: ['See ya later, Coug! Go Cougs! 🐾', 'Bye for now! Stay crimson, Coug!'],
  },
];

/** Lowercase, no punctuation, no "Butch" at the start or end: "Hey Butch!!" -> "hey". */
function clean(message: string): string {
  return message
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^butch\s+|\s+butch$/g, '')
    .trim();
}

/**
 * Greetings, thanks, "Go Cougs!", and other chit-chat that isn't a WSU
 * question. Returns undefined when the message is a real question.
 */
export function smallTalk(message: string): SmallTalkReply | undefined {
  const text = clean(message);
  if (CRISIS.test(text)) {
    return {
      text: 'I’m really glad you reached out. If you’re in danger or this is an emergency, please call 911 right now. You can call or text 988 (the Suicide & Crisis Lifeline) any time, day or night, and WSU’s counseling service (CAPS) has an after-hours line at 509-335-2159. You matter, Coug, and people want to help.',
      pose: 'idle',
      sources: [CRISIS_SUPPORT],
    };
  }
  const intent = INTENTS.find(({ pattern }) => pattern.test(text));
  if (!intent) return undefined;
  return { text: pick(intent.replies, text), pose: intent.pose, sources: intent.sources ?? [] };
}
