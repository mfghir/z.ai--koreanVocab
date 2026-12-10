export interface VocabEntry {
  id: number;
  day: string;
  topic_ko: string;
  topic_fa: string;
  korean: string;
  roman: string;
  english: string;
  persian: string;
  example_ko: string;
  example_fa: string;
  emoji: string;
}

export interface Card {
  /** Unique progress key, e.g. "b42" (built-in) or "u<deckId>:3" (custom deck) */
  key: string;
  korean: string;
  roman?: string;
  english?: string;
  persian?: string;
  example_ko?: string;
  example_fa?: string;
  emoji?: string;
  /** Inline image data URI (built-in illustration or AI-generated) */
  img?: string;
  deckId: string;
  deckName: string;
  day?: string;
  topicKo?: string;
  topicFa?: string;
}

export interface Deck {
  id: string;
  name: string;
  kind: "day" | "custom";
  day?: string;
  topicKo?: string;
  topicFa?: string;
  count: number;
}

export interface CardProgress {
  /** times seen */
  s: number;
  /** times answered right */
  c: number;
  /** times answered wrong */
  w: number;
  /** 1 = known */
  k: 0 | 1;
  /** last touched (epoch ms) */
  t: number;
}

export interface QuizRecord {
  ts: number;
  deckName: string;
  score: number;
  total: number;
}

export interface CustomDeck {
  id: string;
  name: string;
  createdAt: number;
  cards: {
    korean: string;
    roman?: string;
    english?: string;
    persian?: string;
    example_ko?: string;
    example_fa?: string;
    emoji?: string;
    img?: string;
  }[];
}

export interface Settings {
  autoSpeak: boolean;
  rate: number;
  showRoman: boolean;
}

export const DEFAULT_SETTINGS: Settings = { autoSpeak: false, rate: 1, showRoman: true };
