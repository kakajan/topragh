export type ShareSense = {
  fa?: string;
  en?: string;
};

export type ShareWordPayload = {
  id: string;
  tk: string;
  ar: string;
  fa?: string;
  en?: string;
  posFa?: string;
  posEn?: string;
  domainFa?: string;
  domainEn?: string;
  syllables?: number;
  senses?: ShareSense[];
  url?: string;
};

export type CardFormatId = 'story' | 'post' | 'square';
export type CardThemeId = 'teke' | 'emerald' | 'parchment' | 'sunset' | 'night' | 'turquoise';
export type CardPatternId = 'gol' | 'kilim' | 'frame' | 'minimal';
export type CardLayoutStyle = 'medallion' | 'framed' | 'editorial' | 'horizon' | 'celestial' | 'kilim';

export type CardOptions = {
  locale: 'fa' | 'en';
  format: CardFormatId;
  theme: CardThemeId;
  pattern: CardPatternId;
  showScript: boolean;
  showSecondaryLang: boolean;
  showMeta: boolean;
  showExtraSenses: boolean;
  customNote: string;
};

export type CardFormatSpec = {
  id: CardFormatId;
  width: number;
  height: number;
  ratio: string;
  labelFa: string;
  labelEn: string;
  subFa: string;
  subEn: string;
  safeTop: number;
  safeBottom: number;
  sidePad: number;
};

export const CARD_FORMATS: Record<CardFormatId, CardFormatSpec> = {
  story: {
    id: 'story',
    width: 1080,
    height: 1920,
    ratio: '9:16',
    labelFa: 'استوری',
    labelEn: 'Story',
    subFa: 'اینستاگرام، تلگرام، واتساپ',
    subEn: 'Instagram & Telegram Story',
    safeTop: 230,
    safeBottom: 260,
    sidePad: 82,
  },
  post: {
    id: 'post',
    width: 1080,
    height: 1350,
    ratio: '4:5',
    labelFa: 'پست پرتره',
    labelEn: 'Portrait Post',
    subFa: 'پست اینستاگرام و کانال',
    subEn: 'Instagram Feed (4:5)',
    safeTop: 92,
    safeBottom: 92,
    sidePad: 80,
  },
  square: {
    id: 'square',
    width: 1080,
    height: 1080,
    ratio: '1:1',
    labelFa: 'پست مربع',
    labelEn: 'Square Post',
    subFa: 'پست کلاسیک، ایکس، پروفایل',
    subEn: 'Square Post & X',
    safeTop: 84,
    safeBottom: 84,
    sidePad: 78,
  },
};

export const CARD_FORMAT_LIST: CardFormatSpec[] = [
  CARD_FORMATS.story,
  CARD_FORMATS.post,
  CARD_FORMATS.square,
];

export type CardThemeSpec = {
  id: CardThemeId;
  nameFa: string;
  nameEn: string;
  isDark: boolean;
  defaultPattern: CardPatternId;
  layoutStyle: CardLayoutStyle;
  bgStops: [string, string, string];
  glowColor: string;
  glowSecondary: string;
  surfaceFill: string;
  surfaceBorder: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  accent: string;
  accentSoft: string;
  accentBorder: string;
  accentInk: string;
  crestPrimary: string;
  crestGold: string;
  crestInner: string;
  patternStroke: string;
  patternFill: string;
  pillBg: string;
  pillBorder: string;
  pillInk: string;
  swatchPreview: string;
};
