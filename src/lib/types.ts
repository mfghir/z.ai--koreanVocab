/** Content-language code. The built-in packs are "ko" | "zh" | "en"; user-added
 *  languages (e.g. French via the in-app picker) use generated codes like "xabc123". */
export type PackLang = string;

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
  /** pinyin (romanization) of the example sentence — used by the Chinese pack */
  example_roman?: string;
  emoji: string;
  lang?: PackLang;
}

export interface Card {
  /** Unique progress key, e.g. "b42" (built-in ko) / "z2001" (zh) / "e3001" (en) / "u<deckId>:3" (custom deck) */
  key: string;
  /** Content language of this card (headword lives in `korean` for legacy reasons) */
  lang?: PackLang;
  korean: string;
  roman?: string;
  english?: string;
  persian?: string;
  example_ko?: string;
  example_fa?: string;
  /** pinyin (romanization) of the example sentence — Chinese cards */
  example_roman?: string;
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
  /** "smart" = whole-language random review weighted by known/unknown */
  kind: "day" | "custom" | "smart";
  /** Content language (day & smart decks; custom decks carry their own lang) */
  lang?: PackLang;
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
  /** Content language of the words in this deck (legacy decks: "ko") */
  lang?: PackLang;
  cards: {
    korean: string;
    roman?: string;
    english?: string;
    persian?: string;
    example_ko?: string;
    example_fa?: string;
    /** pinyin (romanization) of the example sentence — Chinese cards */
    example_roman?: string;
    emoji?: string;
    img?: string;
  }[];
}

export interface Settings {
  autoSpeak: boolean;
  rate: number;
  showRoman: boolean;
}

/** A user-added content language (custom codes like "xabc123"; built-ins are never stored). */
export interface UserLang {
  code: string;
  label: string;
  /** emoji used as the flag chip in the UI */
  flag: string;
}

export const DEFAULT_SETTINGS: Settings = { autoSpeak: false, rate: 1, showRoman: true };
