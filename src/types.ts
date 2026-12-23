export type ScreenMode = 'title' | 'playing' | 'paused' | 'door' | 'customize' | 'journal' | 'album' | 'help' | 'saveload' | 'exit_confirm' | 'about' | 'gameover';

export type RoomId = 'main' | 'food_room' | 'litter_room';

export type HouseId = 1 | 2;

export type DayPhase = 'day' | 'evening' | 'night' | 'dawn';

export type TimeSpeed = 0 | 0.5 | 1 | 2 | 3;

export type DifficultyLevel = 'easy' | 'medium' | 'hard';

export interface PhotoEntry {
  id: string;
  dataUrl: string;
  caption: string;
  dayNumber: number;
  dayPhase: DayPhase;
  clockText: string;
  roomLabel: string;
  timestamp: number;
}

export type CatPersonality = 'playful' | 'curious' | 'grumpy' | 'affectionate' | 'sleepy';

export type CatBreed =
  | 'ginger'
  | 'tabby'
  | 'tuxedo'
  | 'siamese'
  | 'van'
  | 'calico'
  | 'british'
  | 'fluffy_orange';

export type CatAnimBase = 'ginger' | 'calico' | 'tuxedo' | 'siamese';

export type CatBehavior =
  | 'wander'
  | 'go_sleep'
  | 'sleep'
  | 'go_couch'
  | 'couch_cuddle'
  | 'eat'
  | 'drink'
  | 'use_litter'
  | 'happy'
  | 'freakout'
  | 'night_mischief';

export type StationType = 'food' | 'water' | 'litter';

export type ToyId = 'feather' | 'mouse' | 'laser';

export type QuestType =
  | 'happy_cats'
  | 'all_stations_full'
  | 'no_accidents_day'
  | 'pet_count'
  | 'take_photo'
  | 'calm_cat'
  | 'refill_stations';

export interface DailyQuest {
  id: string;
  type: QuestType;
  title: string;
  reward: number;
  progress: number;
  target: number;
  completed: boolean;
  failed?: boolean;
}

export interface BreedMeta {
  id: CatBreed;
  name: string;
  desc: string;
  animBase: CatAnimBase;
  tint?: number;
  scale: number;
  swatch: string;
}

export interface CatDefinition {
  id: string;
  name: string;
  breed: CatBreed;
  personality: CatPersonality;
  traitLabel: string;
  traitDesc: string;
  favoriteToy?: ToyId;
  mischievous?: boolean;
  tint?: number;
}

export interface CatSnapshot {
  id: string;
  houseId: HouseId;
  name: string;
  breed: CatBreed;
  breedName: string;
  personality: CatPersonality;
  traitLabel: string;
  favoriteToy: ToyId;
  mischievous: boolean;
  hunger: number;
  thirst: number;
  happiness: number;
  energy: number;
  behavior: CatBehavior;
  sleepingInBed: boolean;
  happinessHistory: number[];
}

export interface RoomSummary {
  foodCount: number;
  waterCount: number;
  foodAvg: number;
  waterAvg: number;
  foodLow: boolean;
  waterLow: boolean;
  litterCount: number;
  litterCleanAvg: number;
  litterDirty: boolean;
}

export interface HouseHudSummary {
  id: HouseId;
  label: string;
  catCount: number;
  maxCats: number;
  hygiene: number;
  hasWarning: boolean;
}

export interface FreakoutAlertInfo {
  id: string;
  name: string;
  houseId: HouseId;
  kind: 'freakout' | 'night_mischief';
}

export interface HudSnapshot {
  screen: ScreenMode;
  currentRoom: RoomId;
  activeHouseId: HouseId;
  secondHouseUnlocked: boolean;
  houses: HouseHudSummary[];
  ownerName: string;
  dayNumber: number;
  dayPhase: DayPhase;
  dayTime: number;
  clockText: string;
  timeSpeed: TimeSpeed;
  difficulty: DifficultyLevel;
  photoCount: number;
  score: number;
  highScore: number;
  hygiene: number;
  catCount: number;
  totalCatCount: number;
  maxCatsPerHouse: number;
  maxCats: number;
  paused: boolean;
  muted: boolean;
  restingOnCouch: boolean;
  zoom: number;
  unlockedToys: ToyId[];
  selectedToy: ToyId | 'auto';
  nearestInteractLabel: string | null;
  quests: DailyQuest[];
  warnings: {
    hygieneLow: boolean;
    hygieneGraceSeconds: number | null;
    hygieneGraceHouseId: HouseId | null;
    foodLow: boolean;
    waterLow: boolean;
    litterDirty: boolean;
    freakoutCount: number;
    freakoutCats: FreakoutAlertInfo[];
    nightMischiefNames: string[];
    doorVisitor: boolean;
    otherHouseAttention: HouseId | null;
  };
  stationSummary: {
    foodAvg: number;
    waterAvg: number;
    litterCleanAvg: number;
  };
  roomSummary: RoomSummary;
  cats: CatSnapshot[];
  allCats: CatSnapshot[];
  doorCandidate: CatDefinition | null;
}

export interface SavedCatState {
  def: CatDefinition;
  x: number;
  y: number;
  hunger: number;
  thirst: number;
  happiness: number;
  litterNeed: number;
  energy: number;
  happinessHistory?: number[];
}

export interface SavedStationState {
  id: string;
  type: StationType;
  level: number;
}

export interface SavedHouseState {
  id: HouseId;
  hygiene: number;
  cats: SavedCatState[];
  stations: SavedStationState[];
  knockedPlants: string[];
}

export interface SaveDataV1 {
  schemaVersion: 1;
  ownerName: string;
  difficulty?: DifficultyLevel;
  dayNumber?: number;
  dayTime?: number;
  score: number;
  hygiene: number;
  activeHouseId?: HouseId;
  secondHouseUnlocked?: boolean;
  houses?: SavedHouseState[];
  unlockedToys: ToyId[];
  selectedToy?: ToyId | 'auto';
  quests?: DailyQuest[];
  cats: SavedCatState[];
  remainingAdoptions: CatDefinition[];
  stations: SavedStationState[];
  knockedPlants: string[];
  doorCandidate: CatDefinition | null;
  doorSpawnTimer: number;
  savedAt: number;
  playerX?: number;
  playerY?: number;
  currentRoom?: RoomId;
}

export interface SaveSlotMeta {
  id: string;
  slotName: string;
  note: string;
  ownerName: string;
  dayNumber: number;
  dayPhase: DayPhase;
  clockText: string;
  score: number;
  difficulty: DifficultyLevel;
  catCount: number;
  houseCount: number;
  hygiene: number;
  statusSummary: string;
  savedAt: number;
}

export interface GameHandle {
  state: {
    screen: ScreenMode;
    currentRoom: RoomId;
    activeHouseId: HouseId;
    secondHouseUnlocked: boolean;
    ownerName: string;
    dayNumber: number;
    dayPhase: DayPhase;
    timeSpeed: TimeSpeed;
    difficulty: DifficultyLevel;
    photoCount: number;
    score: number;
    highScore: number;
    hygiene: number;
    catCount: number;
    totalCatCount: number;
    activeHouseCatCount: number;
    houseCatCounts: { 1: number; 2: number };
    houseHygiene: { 1: number; 2: number };
    lives: number;
    paused: boolean;
    muted: boolean;
    restingOnCouch: boolean;
    zoom: number;
    unlockedToys: ToyId[];
    foodBowlCount: number;
    waterBowlCount: number;
    litterBoxCount: number;
    player: { x: number; y: number };
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  start(): void;
  enterRoom(room: RoomId): void;
  switchHouse(houseId: HouseId): void;
  adoptNextCat(): boolean;
  jumpToCat(catId: string): void;
  setZoom(mult: number): void;
  setTimeSpeed(speed: TimeSpeed): void;
  setDifficulty(level: DifficultyLevel): void;
  setSelectedToy(toy: ToyId | 'auto'): void;
  autoServiceRoom(): void;
  interactNearest(): void;
  takePhoto(): void;
  restOnCouch(): void;
  standUpFromCouch(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
  }
}
