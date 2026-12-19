import type { Lang } from '../i18n/translations';

export type CoachTier = 'low' | 'uci_elo' | 'max';

export interface CoachConfig {
  id: string;
  name: Record<Lang, string>;
  title: Record<Lang, string>;
  bio: Record<Lang, string>;
  elo: number;
  tier: CoachTier;
  /** Used for tier === 'low' (Elo < 1320) */
  skillLevel?: number;
  blunderChance?: number;
  multiPv?: number;
  /** Used for tier === 'uci_elo' (1320 - 3190) */
  uciElo?: number;
  depth: number;
  movetime: number;
  minThinkMs: number;
  maxThinkMs: number;
  isGalaxy?: boolean;
  /** Visual styling for avatar and seated opponent outfit tint */
  accentColor: string;
  outfitColor: string;
  skinTone: string;
  hairColor: string;
}

export const COACHES: CoachConfig[] = [
  {
    id: 'mila',
    name: { ru: 'Мила', en: 'Mila' },
    title: { ru: 'Новичок', en: 'Beginner' },
    bio: {
      ru: 'Только осваивает дебюты и любит весёлые атаки. Идеальна для первых партий.',
      en: 'Just learning openings and loves spirited attacks. Ideal for your first games.',
    },
    elo: 400,
    tier: 'low',
    skillLevel: 0,
    depth: 1,
    movetime: 60,
    blunderChance: 0.45,
    multiPv: 6,
    minThinkMs: 420,
    maxThinkMs: 850,
    accentColor: '#38bdf8',
    outfitColor: '#2c5f7c',
    skinTone: '#f1c7a6',
    hairColor: '#6b4226',
  },
  {
    id: 'artem',
    name: { ru: 'Артём', en: 'Artem' },
    title: { ru: 'Любитель', en: 'Casual Player' },
    bio: {
      ru: 'Видит простые вилки и связки, но иногда оставляет фигуры без защиты.',
      en: 'Spots simple forks and pins, though occasionally leaves pieces hanging.',
    },
    elo: 800,
    tier: 'low',
    skillLevel: 2,
    depth: 3,
    movetime: 100,
    blunderChance: 0.25,
    multiPv: 4,
    minThinkMs: 480,
    maxThinkMs: 920,
    accentColor: '#4ade80',
    outfitColor: '#2d5a46',
    skinTone: '#eac09d',
    hairColor: '#3b2c22',
  },
  {
    id: 'sofia',
    name: { ru: 'София', en: 'Sofia' },
    title: { ru: 'Клубный игрок', en: 'Club Player' },
    bio: {
      ru: 'Крепко развивает фигуры, борется за центр и уверенно наказывает грубые зевки.',
      en: 'Develops smoothly, fights for the center, and punishes obvious blunders.',
    },
    elo: 1200,
    tier: 'low',
    skillLevel: 6,
    depth: 6,
    movetime: 180,
    blunderChance: 0.09,
    multiPv: 2,
    minThinkMs: 520,
    maxThinkMs: 1050,
    accentColor: '#fbbf24',
    outfitColor: '#6e5227',
    skinTone: '#f0c9ad',
    hairColor: '#1f1816',
  },
  {
    id: 'marcus',
    name: { ru: 'Маркус', en: 'Marcus' },
    title: { ru: 'Разрядник', en: 'Tournament Player' },
    bio: {
      ru: 'Позиционный стратег с честным ограничением UCI_Elo. Ценит структуру пешек.',
      en: 'Positional strategist using Stockfish UCI_Elo. Respects sound pawn structure.',
    },
    elo: 1500,
    tier: 'uci_elo',
    uciElo: 1500,
    depth: 10,
    movetime: 350,
    minThinkMs: 560,
    maxThinkMs: 1100,
    accentColor: '#fb923c',
    outfitColor: '#5c3b2e',
    skinTone: '#b87d56',
    hairColor: '#171311',
  },
  {
    id: 'elena',
    name: { ru: 'Елена', en: 'Elena' },
    title: { ru: 'КМС', en: 'Candidate Master' },
    bio: {
      ru: 'Острая тактическая школа: ищет инициативу и опасные атаки на короля.',
      en: 'Sharp tactical style seeking initiative and relentless kingside attacks.',
    },
    elo: 1850,
    tier: 'uci_elo',
    uciElo: 1850,
    depth: 12,
    movetime: 550,
    minThinkMs: 600,
    maxThinkMs: 1200,
    accentColor: '#f472b6',
    outfitColor: '#612a46',
    skinTone: '#f2ccb1',
    hairColor: '#8d3b2b',
  },
  {
    id: 'viktor',
    name: { ru: 'Виктор', en: 'Viktor' },
    title: { ru: 'Мастер', en: 'Master' },
    bio: {
      ru: 'Хладнокровный техник. Превращает минимальный перевес в победу в эндшпиле.',
      en: 'Cold-blooded technician who converts tiny advantages in the endgame.',
    },
    elo: 2200,
    tier: 'uci_elo',
    uciElo: 2200,
    depth: 14,
    movetime: 800,
    minThinkMs: 650,
    maxThinkMs: 1300,
    accentColor: '#60a5fa',
    outfitColor: '#263859',
    skinTone: '#e8c2a6',
    hairColor: '#686e7a',
  },
  {
    id: 'kai',
    name: { ru: 'ГМ Кай', en: 'GM Kai' },
    title: { ru: 'Супергроссмейстер', en: 'Super GM' },
    bio: {
      ru: 'Глубокий расчёт вариантов и почти идеальная защита. Серьёзное испытание.',
      en: 'Deep tactical calculation and tenacious defense. A formidable challenge.',
    },
    elo: 2650,
    tier: 'uci_elo',
    uciElo: 2650,
    depth: 16,
    movetime: 1200,
    minThinkMs: 700,
    maxThinkMs: 1450,
    accentColor: '#f87171',
    outfitColor: '#2b242c',
    skinTone: '#dfb28c',
    hairColor: '#14151b',
  },
  {
    id: 'astra',
    name: { ru: 'Astra', en: 'Astra' },
    title: { ru: 'Галактический разум', en: 'Cosmic Engine' },
    bio: {
      ru: 'Максимальная сила Stockfish 19 без ограничений. Звёздная рука и космическое свечение.',
      en: 'Unrestricted Stockfish 19 peak strength. Cosmic galaxy hand and starlight trail.',
    },
    elo: 3200,
    tier: 'max',
    depth: 18,
    movetime: 1600,
    minThinkMs: 700,
    maxThinkMs: 1600,
    isGalaxy: true,
    accentColor: '#c084fc',
    outfitColor: '#160c2e',
    skinTone: '#1b1138',
    hairColor: '#8b5cf6',
  },
];

export function getCoachById(id: string): CoachConfig {
  return COACHES.find((c) => c.id === id) ?? COACHES[2];
}
