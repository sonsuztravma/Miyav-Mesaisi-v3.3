import type { BreedMeta, CatBreed, CatDefinition, DailyQuest, DayPhase, DifficultyLevel, ToyId } from './types';

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 860;
export const WALL_THICKNESS = 68;

export const PLAYER_SPEED = 270;
export const INTERACT_RADIUS = 108;

export const DAY_CYCLE_SECONDS = 120; // Full day + evening + night + dawn cycle

/**
 * Shared day-phase & clock helpers used consistently by both HomeScene and SaveSlotsStore.
 */
export function getDayPhaseFromDayTime(dayTime?: number): DayPhase {
  const dt = Number.isFinite(dayTime) ? (dayTime as number) : 0.12;
  if (dt < 0.5) return 'day';
  if (dt < 0.68) return 'evening';
  if (dt < 0.92) return 'night';
  return 'dawn';
}

export function formatClockFromDayTime(dayTime?: number): string {
  const dt = Number.isFinite(dayTime) ? (dayTime as number) : 0.12;
  const totalMinutes = Math.floor(((dt * 24 + 6) % 24) * 60);
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const SAVE_STORAGE_KEY = 'miyav_mesaisi_save_v1';
export const SAVE_SLOTS_INDEX_KEY = 'miyav_mesaisi_save_slots_v1';
export const SAVE_SLOT_DATA_PREFIX = 'miyav_mesaisi_slot_';
export const MAX_SAVE_SLOTS = 12;
export const HIGH_SCORE_KEY = 'miyav_mesaisi_high_score';
export const PHOTO_INDEX_KEY = 'miyav_mesaisi_photo_index_v1';
export const PHOTO_DATA_PREFIX = 'miyav_mesaisi_photo_';
export const MAX_ALBUM_PHOTOS = 10;
export const DEFAULT_OWNER_NAME = 'Kedi Dostu';
export const DEFAULT_DIFFICULTY: DifficultyLevel = 'medium';

export interface DifficultyConfig {
  id: DifficultyLevel;
  label: string;
  emoji: string;
  desc: string;
  needRateMult: number;
  waterEvapMult: number;
  stationUseMult: number;
}

export const DIFFICULTY_CONFIG: Record<DifficultyLevel, DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Kolay',
    emoji: '🌱',
    desc: 'Mama ve su daha uzun süre yeter, kumlar daha uzun temiz kalır.',
    needRateMult: 0.55,
    waterEvapMult: 0.45,
    stationUseMult: 0.55,
  },
  medium: {
    id: 'medium',
    label: 'Orta',
    emoji: '⚖️',
    desc: 'Kolay ile Zor arası dengeli mama, su ve kum tüketimi.',
    needRateMult: 0.775,
    waterEvapMult: 0.725,
    stationUseMult: 0.775,
  },
  hard: {
    id: 'hard',
    label: 'Zor',
    emoji: '🔥',
    desc: 'Klasik hızlı tempo — mama, su ve kum hızlı tükenir.',
    needRateMult: 1.0,
    waterEvapMult: 1.0,
    stationUseMult: 1.0,
  },
};

export const DIFFICULTY_ORDER: DifficultyLevel[] = ['easy', 'medium', 'hard'];

export const BREED_INFO: Record<CatBreed, BreedMeta> = {
  ginger: {
    id: 'ginger',
    name: 'Sarman',
    desc: 'Sıcak turuncu tüylü, enerjik ve sevecen',
    animBase: 'ginger',
    scale: 1.0,
    swatch: '#e08a3c',
  },
  tabby: {
    id: 'tabby',
    name: 'Tekir',
    desc: 'Klasik çizgili, akıllı ve meraklı sokak aslanı',
    animBase: 'ginger',
    tint: 0xa7a093,
    scale: 1.0,
    swatch: '#968b78',
  },
  tuxedo: {
    id: 'tuxedo',
    name: 'Smokin',
    desc: 'Şık siyah-beyaz kürk, havalı ve dik başlı',
    animBase: 'tuxedo',
    scale: 1.0,
    swatch: '#2d2d34',
  },
  siamese: {
    id: 'siamese',
    name: 'Siyam',
    desc: 'Zarif krem-kahve kürk, konuşkan ve bağlı',
    animBase: 'siamese',
    scale: 0.97,
    swatch: '#dfd0b8',
  },
  van: {
    id: 'van',
    name: 'Van Kedisi',
    desc: 'Kar beyazı tüylü, suyu seven asil dost',
    animBase: 'calico',
    tint: 0xf4f9ff,
    scale: 1.02,
    swatch: '#f2f6fa',
  },
  calico: {
    id: 'calico',
    name: 'Üç Renkli',
    desc: 'Turuncu-siyah-beyaz benekli, neşeli ve şanslı',
    animBase: 'calico',
    scale: 1.0,
    swatch: '#d9783b',
  },
  british: {
    id: 'british',
    name: 'Gri British',
    desc: 'Pofuduk mavi-gri tüylü, sakin ve keyifçi',
    animBase: 'siamese',
    tint: 0x99a9bf,
    scale: 1.08,
    swatch: '#7d8fa8',
  },
  fluffy_orange: {
    id: 'fluffy_orange',
    name: 'Pofuduk Turuncu',
    desc: 'Bal rengi tombul ve yumuşacık kucak kedisi',
    animBase: 'ginger',
    tint: 0xffa65c,
    scale: 1.12,
    swatch: '#f2782e',
  },
};

export const BREED_ORDER: CatBreed[] = [
  'ginger',
  'tabby',
  'tuxedo',
  'siamese',
  'van',
  'calico',
  'british',
  'fluffy_orange',
];

export const MAX_CATS_PER_HOUSE = 20;
export const MAX_HOUSES = 2;

/**
 * Every 5 cats in a house adds +1 food bowl, +1 water bowl, and +1 litter box:
 * 1-5 cats -> 2 each (base)
 * 6-10 cats -> 3 each
 * 11-15 cats -> 4 each
 * 16-20 cats -> 5 each
 */
export function getRequiredStationCount(catCount: number): number {
  const safeCats = Math.max(1, catCount);
  return 2 + Math.floor((safeCats - 1) / 5);
}

export function createDailyQuests(dayNumber: number): DailyQuest[] {
  const petTarget = Math.min(8, 4 + Math.floor((dayNumber - 1) / 2));
  const refillTarget = Math.min(6, 3 + Math.floor(dayNumber / 3));

  // Core daily care pair alternates for variety across days
  const core1: DailyQuest =
    dayNumber % 2 === 1
      ? {
          id: `q_happy_${dayNumber}`,
          type: 'happy_cats',
          title: '3 kediyi aynı anda mutlu et',
          reward: 65,
          progress: 0,
          target: 3,
          completed: false,
        }
      : {
          id: `q_refill_${dayNumber}`,
          type: 'refill_stations',
          title: `${refillTarget} kap doldur / temizle`,
          reward: 65,
          progress: 0,
          target: refillTarget,
          completed: false,
        };

  const core2: DailyQuest = {
    id: `q_stations_${dayNumber}`,
    type: 'all_stations_full',
    title: 'Tüm kapları %100 dolu tut',
    reward: 75,
    progress: 0,
    target: 1,
    completed: false,
  };

  // Rotating special quest pool
  const specialPool: DailyQuest[] = [
    {
      id: `q_no_acc_${dayNumber}`,
      type: 'no_accidents_day',
      title: 'Hiç kaza olmadan günü bitir',
      reward: 90,
      progress: 0,
      target: 1,
      completed: false,
      failed: false,
    },
    {
      id: `q_photo_${dayNumber}`,
      type: 'take_photo',
      title: 'Bugün 1 kedi fotoğrafı çek',
      reward: 60,
      progress: 0,
      target: 1,
      completed: false,
    },
    {
      id: `q_calm_${dayNumber}`,
      type: 'calm_cat',
      title: '1 tırlayan/yaramaz kediyi yatıştır',
      reward: 80,
      progress: 0,
      target: 1,
      completed: false,
    },
  ];
  const rotatingSpecial = specialPool[(dayNumber - 1) % specialPool.length];

  const core4: DailyQuest = {
    id: `q_pet_${dayNumber}`,
    type: 'pet_count',
    title: `Kedileri ${petTarget} kez sev / oynat`,
    reward: 55,
    progress: 0,
    target: petTarget,
    completed: false,
  };

  return [core1, core2, rotatingSpecial, core4];
}

export const INITIAL_CATS: CatDefinition[] = [
  {
    id: 'tarcin',
    name: 'Tarçın',
    breed: 'ginger',
    personality: 'playful',
    traitLabel: 'Oyuncu & Yaramaz',
    traitDesc: 'Oyun oynayınca bolca puan verir, geceleri yaramazlık yapabilir!',
    favoriteToy: 'feather',
    mischievous: true,
  },
  {
    id: 'pati',
    name: 'Pati',
    breed: 'calico',
    personality: 'curious',
    traitLabel: 'Meraklı',
    traitDesc: 'Eşyaları karıştırıp gizli oyuncaklar bulur!',
    favoriteToy: 'mouse',
    mischievous: false,
  },
  {
    id: 'biyik',
    name: 'Bıyık',
    breed: 'tuxedo',
    personality: 'grumpy',
    traitLabel: 'Huysuz',
    traitDesc: 'Mama veya kum gecikirse çabuk tırlar!',
    favoriteToy: 'laser',
    mischievous: true,
  },
];

export const ADOPTION_POOL: CatDefinition[] = [
  {
    id: 'misket',
    name: 'Misket',
    breed: 'siamese',
    personality: 'affectionate',
    traitLabel: 'Sevecen',
    traitDesc: 'Sevildiğinde mırlayarak ekstra bonus puan verir!',
    favoriteToy: 'feather',
    mischievous: false,
  },
  {
    id: 'pamuk',
    name: 'Pamuk',
    breed: 'van',
    personality: 'sleepy',
    traitLabel: 'Uykucu',
    traitDesc: 'Kedi yatağında mışıl mışıl uyuyup eve huzur katar!',
    favoriteToy: 'mouse',
    mischievous: false,
  },
  {
    id: 'duman',
    name: 'Duman',
    breed: 'british',
    personality: 'sleepy',
    traitLabel: 'Keyifçi',
    traitDesc: 'Yatakları çok sever, dinlenince çok mutlu olur!',
    favoriteToy: 'feather',
    mischievous: false,
  },
  {
    id: 'cakil',
    name: 'Çakıl',
    breed: 'tabby',
    personality: 'curious',
    traitLabel: 'Kaşif & Yaramaz',
    traitDesc: 'Evde saklı oyuncakları bulur, gece uyanıp koşabilir!',
    favoriteToy: 'laser',
    mischievous: true,
  },
  {
    id: 'balim',
    name: 'Balım',
    breed: 'fluffy_orange',
    personality: 'affectionate',
    traitLabel: 'Pofuduk',
    traitDesc: 'Sevilmeye bayılır, mırlamasıyla puan yağdırır!',
    favoriteToy: 'mouse',
    mischievous: false,
  },
  {
    id: 'zeytin',
    name: 'Zeytin',
    breed: 'tuxedo',
    personality: 'playful',
    traitLabel: 'Enerjik & Yaramaz',
    traitDesc: 'Çok hızlı koşar, gece bile oyun ister!',
    favoriteToy: 'laser',
    mischievous: true,
  },
  {
    id: 'findik',
    name: 'Fındık',
    breed: 'tabby',
    personality: 'playful',
    traitLabel: 'Yaramaz',
    traitDesc: 'Tırmalama tahtasını ve gece yaramazlığını çok sever!',
    favoriteToy: 'feather',
    mischievous: true,
  },
  {
    id: 'karamel',
    name: 'Karamel',
    breed: 'ginger',
    personality: 'sleepy',
    traitLabel: 'Miskin',
    traitDesc: 'Sıcak yataklarda kestirmeyi pek sever!',
    favoriteToy: 'mouse',
    mischievous: false,
  },
  {
    id: 'bulut',
    name: 'Bulut',
    breed: 'van',
    personality: 'curious',
    traitLabel: 'Meraklı',
    traitDesc: 'Her köşeyi inceler, sürpriz oyuncakları çabuk bulur!',
    favoriteToy: 'laser',
    mischievous: false,
  },
  {
    id: 'kopuk',
    name: 'Köpük',
    breed: 'calico',
    personality: 'affectionate',
    traitLabel: 'Uysal',
    traitDesc: 'Sakin yapılıdır, sevildiğinde hemen mutlu olur!',
    favoriteToy: 'feather',
    mischievous: false,
  },
  {
    id: 'golge',
    name: 'Gölge',
    breed: 'british',
    personality: 'grumpy',
    traitLabel: 'Titiz',
    traitDesc: 'Temiz kuma çok önem verir, gecikmeyi sevmez!',
    favoriteToy: 'mouse',
    mischievous: false,
  },
  {
    id: 'lokum',
    name: 'Lokum',
    breed: 'fluffy_orange',
    personality: 'playful',
    traitLabel: 'Neşeli',
    traitDesc: 'Oyun saatinde evin neşe kaynağı olur!',
    favoriteToy: 'laser',
    mischievous: true,
  },
  {
    id: 'boncuk',
    name: 'Boncuk',
    breed: 'siamese',
    personality: 'affectionate',
    traitLabel: 'Sırnaşık',
    traitDesc: 'Peşinden ayrılmaz, sevildikçe mırlar!',
    favoriteToy: 'feather',
    mischievous: false,
  },
  {
    id: 'susam',
    name: 'Susam',
    breed: 'tabby',
    personality: 'curious',
    traitLabel: 'Gözlemci',
    traitDesc: 'Her sesi dinler, saklı oyuncakları kolayca sezer!',
    favoriteToy: 'mouse',
    mischievous: false,
  },
  {
    id: 'badem',
    name: 'Badem',
    breed: 'ginger',
    personality: 'sleepy',
    traitLabel: 'Huzurlu',
    traitDesc: 'Güneş ışığında kıvrılıp uyumayı çok sever!',
    favoriteToy: 'feather',
    mischievous: false,
  },
  {
    id: 'ceviz',
    name: 'Ceviz',
    breed: 'tuxedo',
    personality: 'grumpy',
    traitLabel: 'Ağırbaşlı',
    traitDesc: 'Düzenli mama saatlerine bayılır, gecikmeye gelmez!',
    favoriteToy: 'laser',
    mischievous: true,
  },
  {
    id: 'limon',
    name: 'Limon',
    breed: 'fluffy_orange',
    personality: 'playful',
    traitLabel: 'Zıpır',
    traitDesc: 'Evin içinde neşeyle zıplar, oyunla coşar!',
    favoriteToy: 'feather',
    mischievous: true,
  },
  {
    id: 'inci',
    name: 'İnci',
    breed: 'van',
    personality: 'affectionate',
    traitLabel: 'Zarif',
    traitDesc: 'Taze suya ve yumuşak okşamalara bayılır!',
    favoriteToy: 'mouse',
    mischievous: false,
  },
  {
    id: 'gece',
    name: 'Gece',
    breed: 'tuxedo',
    personality: 'playful',
    traitLabel: 'Gece Kuşu',
    traitDesc: 'Geceleri uyanıp salonu turlamayı pek sever!',
    favoriteToy: 'laser',
    mischievous: true,
  },
  {
    id: 'puf',
    name: 'Puf',
    breed: 'british',
    personality: 'sleepy',
    traitLabel: 'Yastık Sever',
    traitDesc: 'Kedi yataklarının vazgeçilmez müdavimidir!',
    favoriteToy: 'feather',
    mischievous: false,
  },
  {
    id: 'kiraz',
    name: 'Kiraz',
    breed: 'calico',
    personality: 'curious',
    traitLabel: 'Neşeli Kaşif',
    traitDesc: 'Köşeleri karıştırır, sürprizler bulur!',
    favoriteToy: 'mouse',
    mischievous: false,
  },
  {
    id: 'fistik',
    name: 'Fıstık',
    breed: 'ginger',
    personality: 'playful',
    traitLabel: 'Hareketli',
    traitDesc: 'Oyuncak görünce gözleri parlar!',
    favoriteToy: 'laser',
    mischievous: true,
  },
  {
    id: 'mirmir',
    name: 'Mırmır',
    breed: 'tabby',
    personality: 'affectionate',
    traitLabel: 'Mırlayan',
    traitDesc: 'Sıcakkanlıdır, hemen kucağa gelir!',
    favoriteToy: 'feather',
    mischievous: false,
  },
  {
    id: 'sultan',
    name: 'Sultan',
    breed: 'siamese',
    personality: 'grumpy',
    traitLabel: 'Kraliyet',
    traitDesc: 'Kapların hep dolu ve temiz olmasını bekler!',
    favoriteToy: 'mouse',
    mischievous: false,
  },
  {
    id: 'kartopu',
    name: 'Kartopu',
    breed: 'van',
    personality: 'sleepy',
    traitLabel: 'Pamuksu',
    traitDesc: 'Yumuşacık uyur, ortama sakinlik katar!',
    favoriteToy: 'feather',
    mischievous: false,
  },
  {
    id: 'kahve',
    name: 'Kahve',
    breed: 'tabby',
    personality: 'curious',
    traitLabel: 'Kurnaz',
    traitDesc: 'Kapı sesini herkesten önce duyar!',
    favoriteToy: 'laser',
    mischievous: true,
  },
  {
    id: 'seker',
    name: 'Şeker',
    breed: 'calico',
    personality: 'affectionate',
    traitLabel: 'Tatlı',
    traitDesc: 'Sevildiğinde kalpler saçıp ekstra puan kazandırır!',
    favoriteToy: 'mouse',
    mischievous: false,
  },
  {
    id: 'pasa',
    name: 'Paşa',
    breed: 'british',
    personality: 'grumpy',
    traitLabel: 'Keyif Ehli',
    traitDesc: 'Rahatına düşkündür, aç kalınca hemen söylenir!',
    favoriteToy: 'feather',
    mischievous: false,
  },
  {
    id: 'poncik',
    name: 'Ponçik',
    breed: 'fluffy_orange',
    personality: 'sleepy',
    traitLabel: 'Tombik',
    traitDesc: 'Mamasını yiyip hemen yatağa kıvrılır!',
    favoriteToy: 'mouse',
    mischievous: false,
  },
  {
    id: 'cilek',
    name: 'Çilek',
    breed: 'calico',
    personality: 'playful',
    traitLabel: 'Şımarık',
    traitDesc: 'Tüy oltaya bayılır, bolca neşe saçar!',
    favoriteToy: 'feather',
    mischievous: true,
  },
  {
    id: 'raki_gri',
    name: 'Sis',
    breed: 'british',
    personality: 'curious',
    traitLabel: 'Sessiz Kaşif',
    traitDesc: 'Sessizce dolaşır, gizli eşyaları fark eder!',
    favoriteToy: 'laser',
    mischievous: false,
  },
  {
    id: 'yildiz',
    name: 'Yıldız',
    breed: 'siamese',
    personality: 'playful',
    traitLabel: 'Parlak',
    traitDesc: 'Lazer ışığının peşinden koşmaya bayılır!',
    favoriteToy: 'laser',
    mischievous: true,
  },
  {
    id: 'tarcin_2',
    name: 'Zencefil',
    breed: 'ginger',
    personality: 'affectionate',
    traitLabel: 'Sıcacık',
    traitDesc: 'Her kediyle iyi anlaşır, kolayca mutlu olur!',
    favoriteToy: 'feather',
    mischievous: false,
  },
  {
    id: 'mavis',
    name: 'Maviş',
    breed: 'van',
    personality: 'curious',
    traitLabel: 'Su Sever',
    traitDesc: 'Su kaplarını kontrol etmeyi çok sever!',
    favoriteToy: 'mouse',
    mischievous: false,
  },
  {
    id: 'korsan',
    name: 'Korsan',
    breed: 'tuxedo',
    personality: 'playful',
    traitLabel: 'Maceracı',
    traitDesc: 'Evde aksiyonu hiç eksik etmez!',
    favoriteToy: 'laser',
    mischievous: true,
  },
  {
    id: 'minnos',
    name: 'Minnoş',
    breed: 'fluffy_orange',
    personality: 'affectionate',
    traitLabel: 'Uysal',
    traitDesc: 'En sakin kucak kedilerinden biridir!',
    favoriteToy: 'feather',
    mischievous: false,
  },
  {
    id: 'poyraz',
    name: 'Poyraz',
    breed: 'tabby',
    personality: 'playful',
    traitLabel: 'Rüzgar Gibi',
    traitDesc: 'Hızlı koşar, oyunla hemen enerji toplar!',
    favoriteToy: 'mouse',
    mischievous: true,
  },
];

export const TOY_INFO: Record<ToyId, { name: string; emoji: string; happinessBonus: number; decayMult: number }> = {
  feather: { name: 'Tüy Olta', emoji: '🪶', happinessBonus: 38, decayMult: 0.85 },
  mouse: { name: 'Kedi Naneli Fare', emoji: '🐭', happinessBonus: 46, decayMult: 0.72 },
  laser: { name: 'Lazer Işığı', emoji: '🔴', happinessBonus: 55, decayMult: 0.6 },
};

export const TOY_ORDER: ToyId[] = ['feather', 'mouse', 'laser'];

export const ANIM_PACKS = [
  'player_idle',
  'player_walk',
  'player_lounge',
  'player_pour_food',
  'player_pour_water',
  'player_clean_litter',
  'player_pet',
  'cat_ginger_idle',
  'cat_ginger_walk',
  'cat_calico_idle',
  'cat_calico_walk',
  'cat_tuxedo_walk',
  'cat_siamese_walk',
] as const;

export const LAYOUT = {
  // Living room main furniture
  rug: { x: 455, y: 455 },
  sofa: { x: 440, y: 185 },
  coffeeTable: { x: 445, y: 325 },
  armchair: { x: 730, y: 280 },
  catTree: { x: 155, y: 225 },
  bookshelf: { x: 755, y: 145 },
  scratchingPost: { x: 155, y: 465 },
  cushions: [
    { x: 315, y: 475 },
    { x: 595, y: 485 },
  ],
  // Cozy cat beds where sleepy cats curl up
  catBeds: [
    { id: 'bed_1', x: 245, y: 340 },
    { id: 'bed_2', x: 645, y: 390 },
    { id: 'bed_3', x: 465, y: 655 },
    { id: 'bed_4', x: 695, y: 655 },
  ],
  // Extra beds unlocked automatically as the cat family grows in a house
  extraCatBeds: [
    { id: 'bed_5', x: 255, y: 555, unlockAtCats: 7 },
    { id: 'bed_6', x: 565, y: 270, unlockAtCats: 13 },
  ],
  // Knockable potted plants
  plants: [
    { id: 'plant_1', x: 165, y: 625 },
    { id: 'plant_2', x: 605, y: 175 },
    { id: 'plant_3', x: 785, y: 505 },
    { id: 'plant_4', x: 270, y: 175 },
  ],
  // Room entrance cards on right side of Main Living Room
  foodRoomCard: { x: 1030, y: 265, w: 280, h: 230 },
  litterRoomCard: { x: 1030, y: 605, w: 280, h: 230 },
  // Exit door inside sub-rooms (left side)
  subRoomExit: { x: 130, y: 430 },
  // Front door (bottom-left)
  door: { x: 225, y: 785 },
};
