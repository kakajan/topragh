export type FaStatus = 'missing' | 'mt_draft' | 'reviewed';

export type PosTag =
  | 'noun'
  | 'verb'
  | 'adjective'
  | 'adverb'
  | 'pronoun'
  | 'numeral'
  | 'postposition'
  | 'conjunction'
  | 'particle'
  | 'interjection'
  | 'phrase'
  | 'multi';

export type EntryOrigin = 'native' | 'russian' | 'international';
export type EntryUsage = 'general' | 'turkmenistan_standard';

export type Sense = {
  en: string;
  fa: string | null;
};

export type DictEntry = {
  id: string;
  tk: string;
  letter: string;
  en: string;
  fa: string | null;
  fa_status: FaStatus;
  senses: Sense[];
  tags: string[];
  pos?: PosTag;
  pos_list?: string[];
  origin?: EntryOrigin;
  usage?: EntryUsage;
  domain?: string;
  native_equivalent?: string;
};

export type SearchDoc = {
  id: string;
  tk: string;
  tkFold: string;
  en: string;
  fa: string;
  letter: string;
  rv?: number;
};

export type WordDiscoveryItem = {
  id: string;
  tk: string;
  fa: string;
  en: string;
  persoArabic: string;
  posFa: string;
  posEn: string;
  syllableCount: number;
};
