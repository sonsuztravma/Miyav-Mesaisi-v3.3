import Phaser from 'phaser';
import { gameEvents } from '../events';
import {
  ADOPTION_POOL,
  ANIM_PACKS,
  BREED_INFO,
  DAY_CYCLE_SECONDS,
  DEFAULT_DIFFICULTY,
  DEFAULT_OWNER_NAME,
  DIFFICULTY_CONFIG,
  INITIAL_CATS,
  INTERACT_RADIUS,
  LAYOUT,
  MAX_CATS_PER_HOUSE,
  MAX_HOUSES,
  PLAYER_SPEED,
  TOY_INFO,
  TOY_ORDER,
  WALL_THICKNESS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  createDailyQuests,
  formatClockFromDayTime,
  getDayPhaseFromDayTime,
  getRequiredStationCount,
} from '../config';
import { gameAudio } from '../audio';
import { compressSnapshotToDataUrl, type PhotoCaptureMeta } from '../album';
import { computeDayNightLighting } from '../systems/dayNight';
import { playFoodPourVfx, playLitterCleanVfx, playWaterPourVfx } from '../systems/stationVfx';
import type {
  CatBehavior,
  CatBreed,
  CatDefinition,
  CatSnapshot,
  DailyQuest,
  DayPhase,
  DifficultyLevel,
  FreakoutAlertInfo,
  HouseHudSummary,
  HouseId,
  HudSnapshot,
  QuestType,
  RoomId,
  SaveDataV1,
  SavedCatState,
  SavedHouseState,
  ScreenMode,
  StationType,
  TimeSpeed,
  ToyId,
} from '../types';

const HYGIENE_GRACE_SECONDS = 15;
const MIN_ZOOM_MULT = 0.45;
const MAX_ZOOM_MULT = 2.0;
const COUCH_REST_DRAIN_MULT = 0.12;

interface CouchSpot {
  x: number;
  y: number;
  onCouch: boolean;
  depthOffset: number;
}

interface AnimMeta {
  origin?: [number, number];
  cycleSeconds?: number;
  strideHeights?: number;
}

interface StationEntity {
  id: string;
  houseId: HouseId;
  type: StationType;
  room: 'food_room' | 'litter_room';
  x: number;
  y: number;
  baseScale: number;
  level: number; // food/water: 100 = full, 0 = empty; litter: 100 = clean, 0 = filthy
  shadow: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Sprite;
  barBg: Phaser.GameObjects.Rectangle;
  barFill: Phaser.GameObjects.Rectangle;
  warnBadge: Phaser.GameObjects.Text;
}

interface PlantEntity {
  id: string;
  x: number;
  y: number;
  knocked: boolean;
  sprite: Phaser.GameObjects.Sprite;
  warnBadge: Phaser.GameObjects.Text;
}

interface CatBedEntity {
  id: string;
  x: number;
  y: number;
  sprite: Phaser.GameObjects.Image;
  unlockAtCats: number;
  isCushion?: boolean;
}

interface SubRoomVisitorSlot {
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  baseY: number;
  phase: number;
}

interface HiddenToyEntity {
  houseId: HouseId;
  x: number;
  y: number;
  toyId: ToyId;
  sprite: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Arc;
}

interface CatEntity {
  def: CatDefinition;
  houseId: HouseId;
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
  alertRing: Phaser.GameObjects.Arc;
  nameText: Phaser.GameObjects.Text;
  moodBubble: Phaser.GameObjects.Text;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  hunger: number; // 100 = full, 0 = starving
  thirst: number; // 100 = hydrated, 0 = parched
  happiness: number; // 100 = ecstatic, 0 = miserable
  litterNeed: number; // 0 = fine, 100 = urgent
  energy: number; // 100 = rested, 0 = sleepy
  behavior: CatBehavior;
  stateTimer: number;
  petCooldown: number;
  playCooldown: number;
  freakoutCooldown: number;
  heldStillTimer: number;
  stuckTimer: number;
  freakoutMessTimer: number;
  curiousTimer: number;
  sleepZTimer: number;
  bedId: string | null;
  couchSpot: CouchSpot | null;
  happinessHistory: number[];
  currentAnim: string;
  facingLeft: boolean;
}

interface HouseState {
  id: HouseId;
  hygiene: number;
  hygieneGraceTimer: number;
  cats: CatEntity[];
  stations: StationEntity[];
  plantKnocked: Record<string, boolean>;
  bedOccupants: Record<string, string | null>;
  savedMainPlayerX: number;
  savedMainPlayerY: number;
}

interface NightLightPool {
  sprite: Phaser.GameObjects.Image;
  baseAlpha: number;
  room: RoomId | 'all';
}

interface DustMote {
  sprite: Phaser.GameObjects.Image;
  baseX: number;
  baseY: number;
  phase: number;
  speedX: number;
  speedY: number;
  ampX: number;
  ampY: number;
  baseAlpha: number;
  nightLamp: boolean;
}

interface RoomCardUI {
  room: 'food_room' | 'litter_room';
  x: number;
  y: number;
  w: number;
  h: number;
  countText: Phaser.GameObjects.Text;
  statusText: Phaser.GameObjects.Text;
  barFill: Phaser.GameObjects.Rectangle;
  barFill2?: Phaser.GameObjects.Rectangle;
  warnBadge: Phaser.GameObjects.Text;
}

interface InteractTarget {
  kind: 'cat' | 'station' | 'plant' | 'toy' | 'door' | 'room_enter' | 'room_exit' | 'sofa';
  x: number;
  y: number;
  label: string;
  ref: CatEntity | StationEntity | PlantEntity | HiddenToyEntity | RoomId | null;
}

export { gameEvents };

export class HomeScene extends Phaser.Scene {
  private screen: ScreenMode = 'title';
  private previousScreen: ScreenMode = 'playing';
  private currentRoom: RoomId = 'main';
  private activeHouseId: HouseId = 1;
  private secondHouseUnlocked = false;
  private ownerName = DEFAULT_OWNER_NAME;

  private score = 0;
  private highScore = 0;
  private dayNumber = 1;
  private dayTime = 0.12; // Start in bright morning
  private dayPhase: DayPhase = 'day';
  private timeSpeed: TimeSpeed = 1;
  private difficulty: DifficultyLevel = DEFAULT_DIFFICULTY;
  private photoCount = 0;
  private simTimeAccum = 0;
  private quests: DailyQuest[] = [];

  private unlockedToys: ToyId[] = [];
  private selectedToy: ToyId | 'auto' = 'auto';
  private autoServiceQueue: StationEntity[] = [];
  private remainingAdoptions: CatDefinition[] = [];
  private doorCandidate: CatDefinition | null = null;
  private doorSpawnTimer = 26;
  private warningChimeTimer = 0;
  private hudEmitTimer = 0;
  private scorePassiveTimer = 0;
  private hiddenToyCooldown = 12;
  private journalSampleTimer = 0;
  private nightMischiefCooldown = 9;

  // Camera zoom & pan
  private baseFitZoom = 1.0;
  private userZoomMult = 1.0;
  private currentZoom = 1.0;
  private cameraFollowing = false;
  private isPanDragging = false;
  private panDragStartX = 0;
  private panDragStartY = 0;
  private panCamStartX = 0;
  private panCamStartY = 0;
  private manualCamPan = false;
  private pinchStartDist = 0;
  private pinchStartZoom = 1.0;
  private isCapturingPhoto = false;

  // Player
  private player!: Phaser.GameObjects.Sprite;
  private playerShadow!: Phaser.GameObjects.Image;
  private ownerNameText!: Phaser.GameObjects.Text;
  private playerX = 460;
  private playerY = 470;
  private playerFacingLeft = false;
  private playerAnim = '';
  private playerActionAnim: string | null = null;
  private playerActionTimer = 0;
  private isRestingOnCouch = false;
  private couchRestCooldown = 0;
  private restParticleTimer = 0;
  private couchSteamTimer = 0;
  private couchPurrTimer = 0;
  private couchRestElapsed = 0;
  private couchLoungeBaseScale = 0.4;
  private couchCamTransitioningOut = false;
  private couchWarmGlow?: Phaser.GameObjects.Image;
  private couchGlowAlpha = 0;
  private moveGoal: { x: number; y: number; autoInteract?: InteractTarget } | null = null;
  private moveMarker!: Phaser.GameObjects.Arc;

  // Room display layers
  private mainRoomObjs: Phaser.GameObjects.GameObject[] = [];
  private foodRoomObjs: Phaser.GameObjects.GameObject[] = [];
  private litterRoomObjs: Phaser.GameObjects.GameObject[] = [];
  private mainFloor!: Phaser.GameObjects.TileSprite;
  private mainRug!: Phaser.GameObjects.Image;
  private mainCushionSprites: Phaser.GameObjects.Image[] = [];
  private subRoomVisitorSlots: SubRoomVisitorSlot[] = [];
  private housePlaqueText!: Phaser.GameObjects.Text;
  private foodRoomHeaderText!: Phaser.GameObjects.Text;
  private litterRoomHeaderText!: Phaser.GameObjects.Text;

  // Room entrance cards on main screen
  private foodRoomCardUI!: RoomCardUI;
  private litterRoomCardUI!: RoomCardUI;

  // Multi-house state & shared stage visuals
  private houses!: Record<HouseId, HouseState>;
  private plants: PlantEntity[] = [];
  private catBeds: CatBedEntity[] = [];
  private hiddenToy: HiddenToyEntity | null = null;
  private mainFurnitureBounds: Phaser.Geom.Rectangle[] = [];

  // Day/Night & atmospheric visual layers
  private sunbeamGraphics!: Phaser.GameObjects.Graphics;
  private windowSkyGraphics!: Phaser.GameObjects.Graphics;
  private wallClockHands!: Phaser.GameObjects.Graphics;
  private ambientOverlay!: Phaser.GameObjects.Rectangle;
  private vignetteOverlay!: Phaser.GameObjects.Image;
  private nightLights: NightLightPool[] = [];
  private lampBulbGlows: Phaser.GameObjects.Arc[] = [];
  private dustMotes: DustMote[] = [];
  private lastWindowSkyKey = '';

  // Door visuals
  private doorBadge!: Phaser.GameObjects.Text;
  private doorGlow!: Phaser.GameObjects.Arc;

  // Prompt & highlight
  private interactRing!: Phaser.GameObjects.Arc;
  private interactPrompt!: Phaser.GameObjects.Text;
  private nearestTarget: InteractTarget | null = null;

  // Controls
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: {
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
    e: Phaser.Input.Keyboard.Key;
    space: Phaser.Input.Keyboard.Key;
    p: Phaser.Input.Keyboard.Key;
    esc: Phaser.Input.Keyboard.Key;
  };
  private gamepadInteractLatch = false;

  // Resize handler ref
  private boundOnResize?: (size: Phaser.Structs.Size) => void;

  constructor() {
    super({ key: 'HomeScene' });
  }

  private get activeHouse(): HouseState {
    return this.houses[this.activeHouseId];
  }

  private get unlockedHouses(): HouseState[] {
    return this.secondHouseUnlocked ? [this.houses[1], this.houses[2]] : [this.houses[1]];
  }

  private get allCats(): CatEntity[] {
    return this.secondHouseUnlocked
      ? [...this.houses[1].cats, ...this.houses[2].cats]
      : this.houses[1].cats;
  }

  private createEmptyHouseState(id: HouseId): HouseState {
    const plantKnocked: Record<string, boolean> = {};
    for (const p of LAYOUT.plants) {
      plantKnocked[p.id] = false;
    }
    const bedOccupants: Record<string, string | null> = {};
    for (const b of LAYOUT.catBeds) {
      bedOccupants[b.id] = null;
    }
    for (const eb of LAYOUT.extraCatBeds) {
      bedOccupants[eb.id] = null;
    }
    LAYOUT.cushions.forEach((_c, idx) => {
      bedOccupants[`cushion_${idx + 1}`] = null;
    });
    return {
      id,
      hygiene: 100,
      hygieneGraceTimer: HYGIENE_GRACE_SECONDS,
      cats: [],
      stations: [],
      plantKnocked,
      bedOccupants,
      savedMainPlayerX: 460,
      savedMainPlayerY: 470,
    };
  }

  init(): void {
    this.currentRoom = 'main';
    this.activeHouseId = 1;
    this.secondHouseUnlocked = false;
    this.score = 0;
    this.dayNumber = 1;
    this.dayTime = 0.12;
    this.dayPhase = 'day';
    this.timeSpeed = 1;
    this.simTimeAccum = 0;
    this.quests = createDailyQuests(1);
    this.unlockedToys = [];
    this.selectedToy = 'auto';
    this.autoServiceQueue = [];
    this.remainingAdoptions = ADOPTION_POOL.map((c) => ({ ...c }));
    this.doorCandidate = null;
    this.doorSpawnTimer = 24;
    this.warningChimeTimer = 0;
    this.hudEmitTimer = 0;
    this.scorePassiveTimer = 0;
    this.hiddenToyCooldown = 12;
    this.journalSampleTimer = 0;
    this.nightMischiefCooldown = 8;

    this.baseFitZoom = 1.0;
    this.userZoomMult = 1.0;
    this.currentZoom = 1.0;
    this.cameraFollowing = false;
    this.isPanDragging = false;
    this.manualCamPan = false;
    this.pinchStartDist = 0;
    this.isCapturingPhoto = false;

    this.playerX = 460;
    this.playerY = 470;
    this.playerFacingLeft = false;
    this.playerAnim = '';
    this.playerActionAnim = null;
    this.playerActionTimer = 0;
    this.isRestingOnCouch = false;
    this.couchRestCooldown = 0;
    this.restParticleTimer = 0;
    this.couchSteamTimer = 0;
    this.couchPurrTimer = 0;
    this.couchRestElapsed = 0;
    this.couchLoungeBaseScale = 0.4;
    this.couchCamTransitioningOut = false;
    this.couchWarmGlow = undefined;
    this.couchGlowAlpha = 0;
    this.moveGoal = null;

    this.mainRoomObjs = [];
    this.foodRoomObjs = [];
    this.litterRoomObjs = [];
    this.houses = {
      1: this.createEmptyHouseState(1),
      2: this.createEmptyHouseState(2),
    };
    this.plants = [];
    this.catBeds = [];
    this.mainCushionSprites = [];
    this.subRoomVisitorSlots = [];
    this.hiddenToy = null;
    this.mainFurnitureBounds = [];
    this.nightLights = [];
    this.lampBulbGlows = [];
    this.dustMotes = [];
    this.lastWindowSkyKey = '';
    this.nearestTarget = null;
  }

  setHighScore(val: number): void {
    if (Number.isFinite(val) && val > this.highScore) {
      this.highScore = val;
    }
  }

  setPhotoCount(count: number): void {
    this.photoCount = Math.max(0, Math.floor(count));
    if (this.sys?.isActive()) {
      this.emitHudSnapshot();
    }
  }

  private formatClockText(): string {
    return formatClockFromDayTime(this.dayTime);
  }

  private applySimulationAnimationFreeze(frozen: boolean): void {
    if (frozen) {
      if (this.player?.anims) this.player.anims.pause();
      for (const c of this.allCats) {
        if (c.sprite?.anims) c.sprite.anims.pause();
      }
      this.tweens.pauseAll();
    } else {
      if (this.player?.anims) this.player.anims.resume();
      for (const c of this.allCats) {
        if (c.sprite?.anims) c.sprite.anims.resume();
      }
      this.tweens.resumeAll();
    }
  }

  cycleTimeSpeed(): void {
    const order: TimeSpeed[] = [1, 2, 3, 0];
    const idx = order.indexOf(this.timeSpeed);
    const next = order[(idx + 1) % order.length];
    this.setTimeSpeed(next);
  }

  interactNearest(): void {
    if (this.screen !== 'playing' || this.timeSpeed <= 0) return;
    if (this.isRestingOnCouch) this.standUpFromCouch();
    else this.tryInteractNearest();
  }

  setTimeSpeed(speed: TimeSpeed): void {
    if (this.screen === 'title' || this.screen === 'gameover') return;
    if (this.screen === 'paused') {
      this.screen = 'playing';
    }
    const prevSpeed = this.timeSpeed;
    this.timeSpeed = speed;
    gameAudio.play('ui_click', 0.55);

    if (speed === 0) {
      this.applySimulationAnimationFreeze(true);
      this.moveGoal = null;
      this.moveMarker.setVisible(false);
    } else {
      if (prevSpeed === 0) {
        this.applySimulationAnimationFreeze(false);
        this.manualCamPan = false;
        this.applyCameraZoomImmediate();
      }
    }

    this.emitHudSnapshot();
  }

  create(): void {
    this.buildSharedFloorAndWalls();
    this.buildMainRoom();
    this.buildFoodRoom();
    this.buildLitterRoom();
    this.buildDayNightAtmosphere();
    this.buildPlayer();
    this.spawnInitialCats();
    this.syncStationCountForHouse(this.houses[1], false);
    this.syncHouseDecor();
    this.applyRoomVisibility();
    this.updateRoomCards();
    this.setupInput();
    this.setupCameraAndLayout();

    this.events.once('shutdown', () => {
      if (this.boundOnResize) {
        this.scale.off('resize', this.boundOnResize);
        this.boundOnResize = undefined;
      }
    });

    this.emitHudSnapshot();
    gameEvents.emit('scene-ready');
    this.startBackgroundAssetLoads();
  }

  private startBackgroundAssetLoads(): void {
    // Decode audio asynchronously without blocking title screen readiness
    void gameAudio.init();

    // Stream video-generated animation packs in the background after the scene is already playable
    if (!this.anims.exists('player_idle') && !this.load.isLoading()) {
      this.load.on('loaderror', (file: { key?: string }) => {
        console.warn('[HomeScene] background asset failed:', file?.key);
      });
      for (const packName of ANIM_PACKS) {
        this.load.pack(`${packName}_pack`, `assets/${packName}/pack.json`);
      }
      this.load.once('complete', () => this.onBackgroundAnimsLoaded());
      this.load.start();
    }
  }

  private onBackgroundAnimsLoaded(): void {
    if (!this.sys?.isActive()) return;
    if (!this.isRestingOnCouch && !this.playerActionAnim && this.anims.exists('player_idle')) {
      this.playerAnim = 'player_idle';
      this.applySpriteOriginAndAnim(this.player, 'player_idle', true, 1);
    }
    for (const c of this.allCats) {
      if (c.behavior !== 'couch_cuddle') {
        c.currentAnim = '';
        this.applyBreedVisuals(c, false);
      }
    }
  }

  // ---- Public API called by HUD / main.ts / window.game ----

  setDifficulty(level: DifficultyLevel, silent = false): void {
    if (!DIFFICULTY_CONFIG[level]) return;
    const changed = this.difficulty !== level;
    this.difficulty = level;
    if (!silent) {
      gameAudio.play('ui_click', 0.55);
      if (changed && this.screen !== 'title') {
        const cfg = DIFFICULTY_CONFIG[level];
        gameEvents.emit('toast', `${cfg.emoji} Zorluk seviyesi: ${cfg.label} — ${cfg.desc}`);
      }
    }
    if (this.sys?.isActive()) {
      this.emitHudSnapshot();
    }
  }

  startNewGame(ownerName?: string, difficulty?: DifficultyLevel): void {
    gameAudio.unlockAndStartBgm();
    gameAudio.play('ui_click', 0.65);
    if (ownerName && ownerName.trim()) {
      this.ownerName = ownerName.trim().slice(0, 18);
    }
    if (difficulty && DIFFICULTY_CONFIG[difficulty]) {
      this.difficulty = difficulty;
    }
    if (this.screen === 'gameover' || this.screen === 'paused') {
      this.screen = 'playing';
      this.scene.restart();
      return;
    }
    this.ownerNameText.setText(this.ownerName);
    this.screen = 'playing';
    this.timeSpeed = 1;
    this.applySimulationAnimationFreeze(false);
    this.currentRoom = 'main';
    this.activeHouseId = 1;
    this.syncHouseDecor();
    this.applyRoomVisibility();
    this.emitHudSnapshot();
    const diffCfg = DIFFICULTY_CONFIG[this.difficulty];
    gameEvents.emit('toast', `🐾 Hoş geldin ${this.ownerName}! Mesai başladı (${diffCfg.emoji} ${diffCfg.label})!`);
    gameEvents.emit('autosave');
  }

  continueFromSave(save: SaveDataV1): void {
    gameAudio.unlockAndStartBgm();
    gameAudio.play('ui_click', 0.7);
    if (this.isRestingOnCouch) {
      this.standUpFromCouch(true);
    }
    this.playerActionAnim = null;
    this.playerActionTimer = 0;
    this.hydrateFromSave(save);
    this.screen = 'playing';
    this.timeSpeed = 1;
    this.applySimulationAnimationFreeze(false);
    const savedRoom: RoomId =
      save.currentRoom === 'food_room' || save.currentRoom === 'litter_room' ? save.currentRoom : 'main';
    this.currentRoom = savedRoom;
    if (Number.isFinite(save.playerX) && Number.isFinite(save.playerY)) {
      this.playerX = Phaser.Math.Clamp(save.playerX!, WALL_THICKNESS + 24, WORLD_WIDTH - WALL_THICKNESS - 24);
      this.playerY = Phaser.Math.Clamp(save.playerY!, WALL_THICKNESS + 30, WORLD_HEIGHT - WALL_THICKNESS - 18);
    }
    this.player.setPosition(this.playerX, this.playerY).setDepth(this.playerY);
    this.playerShadow.setVisible(true).setPosition(this.playerX, this.playerY + 4);
    this.ownerNameText.setPosition(this.playerX, this.playerY + 12);
    this.syncPlantVisualsForActiveHouse();
    this.syncHouseDecor();
    this.applyRoomVisibility();
    this.updateRoomCards();
    this.emitHudSnapshot();
    gameEvents.emit('toast', `💾 Hoş geldin ${this.ownerName}! Kaldığın yerden devam ediyorsun!`);
  }

  restartGame(): void {
    gameAudio.unlockAndStartBgm();
    gameAudio.play('ui_click', 0.65);
    this.screen = 'playing';
    this.scene.restart();
  }

  togglePause(): void {
    if (this.screen === 'playing') {
      this.pauseGame();
    } else if (this.screen === 'paused') {
      this.resumeGame();
    }
  }

  pauseGame(): void {
    if (this.screen !== 'playing') return;
    gameAudio.play('ui_click', 0.6);
    this.screen = 'paused';
    this.emitHudSnapshot();
  }

  resumeGame(): void {
    if (
      this.screen !== 'paused' &&
      this.screen !== 'door' &&
      this.screen !== 'customize' &&
      this.screen !== 'journal' &&
      this.screen !== 'album' &&
      this.screen !== 'help' &&
      this.screen !== 'saveload'
    ) {
      return;
    }
    gameAudio.play('ui_click', 0.6);
    this.screen = 'playing';
    if (this.timeSpeed === 0) {
      this.applySimulationAnimationFreeze(true);
    }
    this.emitHudSnapshot();
  }

  openSaveLoadModal(): void {
    if (this.screen === 'gameover') return;
    if (this.screen !== 'saveload') {
      this.previousScreen =
        this.screen === 'title' ? 'title' : this.screen === 'paused' ? 'paused' : 'playing';
    }
    this.screen = 'saveload';
    this.emitHudSnapshot();
  }

  closeSaveLoadModal(): void {
    if (this.screen !== 'saveload') return;
    gameAudio.play('ui_click', 0.55);
    this.screen = this.previousScreen;
    this.emitHudSnapshot();
  }

  openCustomizeModal(): void {
    if (this.screen === 'title' || this.screen === 'gameover') return;
    gameAudio.play('ui_click', 0.6);
    if (this.screen !== 'customize') {
      this.previousScreen = this.screen === 'paused' ? 'paused' : 'playing';
    }
    this.screen = 'customize';
    this.emitHudSnapshot();
  }

  closeCustomizeModal(): void {
    if (this.screen !== 'customize') return;
    gameAudio.play('ui_click', 0.6);
    this.screen = this.previousScreen === 'paused' ? 'paused' : 'playing';
    this.emitHudSnapshot();
  }

  openJournalModal(): void {
    if (this.screen === 'title' || this.screen === 'gameover') return;
    gameAudio.play('ui_click', 0.6);
    if (this.screen !== 'journal') {
      this.previousScreen = this.screen === 'paused' ? 'paused' : 'playing';
    }
    this.screen = 'journal';
    this.emitHudSnapshot();
  }

  closeJournalModal(): void {
    if (this.screen !== 'journal') return;
    gameAudio.play('ui_click', 0.6);
    this.screen = this.previousScreen === 'paused' ? 'paused' : 'playing';
    this.emitHudSnapshot();
  }

  openAlbumModal(): void {
    if (this.screen === 'title' || this.screen === 'gameover') return;
    gameAudio.play('ui_click', 0.6);
    if (this.screen !== 'album') {
      this.previousScreen = this.screen === 'paused' ? 'paused' : 'playing';
    }
    this.screen = 'album';
    this.emitHudSnapshot();
  }

  closeAlbumModal(): void {
    if (this.screen !== 'album') return;
    gameAudio.play('ui_click', 0.6);
    this.screen = this.previousScreen === 'paused' ? 'paused' : 'playing';
    this.emitHudSnapshot();
  }

  openHelpModal(): void {
    if (this.screen === 'title' || this.screen === 'gameover') return;
    gameAudio.play('ui_click', 0.6);
    if (this.screen !== 'help') {
      this.previousScreen = this.screen === 'paused' ? 'paused' : 'playing';
    }
    this.screen = 'help';
    this.emitHudSnapshot();
  }

  closeHelpModal(): void {
    if (this.screen !== 'help') return;
    gameAudio.play('ui_click', 0.6);
    this.screen = this.previousScreen === 'paused' ? 'paused' : 'playing';
    this.emitHudSnapshot();
  }

  openExitConfirmModal(): void {
    if (this.screen === 'title' || this.screen === 'gameover') return;
    gameAudio.play('ui_click', 0.6);
    if (this.screen !== 'exit_confirm') {
      this.previousScreen = this.screen === 'paused' ? 'paused' : 'playing';
    }
    this.screen = 'exit_confirm';
    this.emitHudSnapshot();
  }

  closeExitConfirmModal(): void {
    if (this.screen !== 'exit_confirm') return;
    gameAudio.play('ui_click', 0.55);
    this.screen = this.previousScreen === 'paused' ? 'paused' : 'playing';
    this.emitHudSnapshot();
  }

  openAboutModal(): void {
    if (this.screen === 'gameover') return;
    gameAudio.play('ui_click', 0.6);
    if (this.screen !== 'about') {
      this.previousScreen =
        this.screen === 'title' ? 'title' : this.screen === 'paused' ? 'paused' : 'playing';
    }
    this.screen = 'about';
    this.emitHudSnapshot();
  }

  closeAboutModal(): void {
    if (this.screen !== 'about') return;
    gameAudio.play('ui_click', 0.55);
    this.screen = this.previousScreen;
    this.emitHudSnapshot();
  }

  returnToTitle(): void {
    gameAudio.play('ui_click', 0.6);
    if (this.timeSpeed === 0) {
      this.applySimulationAnimationFreeze(false);
    }
    this.screen = 'title';
    this.scene.restart();
  }

  startCouchRest(): void {
    if (this.screen !== 'playing' || this.currentRoom !== 'main' || this.isRestingOnCouch) return;

    const hasCrisis = this.activeHouse.cats.some(
      (c) => c.behavior === 'freakout' || c.behavior === 'night_mischief',
    );
    if (hasCrisis) {
      gameAudio.play('warning', 0.45);
      gameEvents.emit('toast', '⚠️ Önce tırlayan veya yaramazlık yapan kedileri sakinleştir!');
      return;
    }
    if (this.couchRestCooldown > 0) {
      gameEvents.emit(
        'toast',
        `⏳ Biraz daha mesai! Koltukta dinlenmek için ${Math.ceil(this.couchRestCooldown)} sn bekle.`,
      );
      return;
    }

    this.playerActionAnim = null;
    this.playerActionTimer = 0;
    this.isRestingOnCouch = true;
    this.couchRestElapsed = 0;
    this.restParticleTimer = 0.9;
    this.couchSteamTimer = 0.45;
    this.couchPurrTimer = 3.2;
    this.couchCamTransitioningOut = false;
    this.manualCamPan = false;
    this.moveGoal = null;
    this.moveMarker.setVisible(false);

    // Pause follow so the close-up camera can smoothly glide onto the sofa
    const cam = this.cameras.main;
    if (this.cameraFollowing) {
      cam.stopFollow();
      this.cameraFollowing = false;
    }

    // Transition player into the dedicated cozy lounging pose/animation nestled naturally onto the sofa seat cushions
    this.playerX = LAYOUT.sofa.x - 2;
    this.playerY = LAYOUT.sofa.y + 8;
    this.playerFacingLeft = false;
    this.player.setFlipX(false);
    this.player.setOrigin(0.5, 0.5);
    this.player.setAngle(-11);

    if (this.anims.exists('player_lounge')) {
      this.playerAnim = 'player_lounge';
      this.couchLoungeBaseScale = 0.88;
      this.player.setOrigin(0.5, 0.68);
      this.player.play('player_lounge', true);
      if (this.player.anims) {
        this.player.anims.timeScale = 0.85;
      }
    } else if (this.textures.exists('player_lounge_static')) {
      this.player.anims?.stop();
      this.playerAnim = 'player_lounge_static';
      this.couchLoungeBaseScale = 0.4;
      this.player.setTexture('player_lounge_static');
    } else {
      this.couchLoungeBaseScale = 1.0;
      this.player.setAngle(-84);
    }

    // Smoothly settle onto the soft sofa cushions
    this.player.setScale(this.couchLoungeBaseScale * 0.94);
    this.player.setPosition(this.playerX, this.playerY - 8);
    this.player.setDepth(LAYOUT.sofa.y + 12);
    this.tweens.killTweensOf(this.player);
    this.tweens.add({
      targets: this.player,
      y: this.playerY,
      scaleX: this.couchLoungeBaseScale,
      scaleY: this.couchLoungeBaseScale,
      duration: 360,
      ease: 'Back.easeOut',
    });

    this.playerShadow.setVisible(false);
    this.ownerNameText.setPosition(LAYOUT.sofa.x - 36, LAYOUT.sofa.y - 72);

    // Invite active house cats to curl up on the owner's blanket/lap, sofa cushions, backrest, and rug right in front
    const couchSpots: CouchSpot[] = [
      { x: LAYOUT.sofa.x + 12, y: LAYOUT.sofa.y + 16, onCouch: true, depthOffset: 26 }, // Lap / blanket (petted!)
      { x: LAYOUT.sofa.x + 64, y: LAYOUT.sofa.y + 4, onCouch: true, depthOffset: 24 }, // By feet on right cushion
      { x: LAYOUT.sofa.x - 62, y: LAYOUT.sofa.y - 4, onCouch: true, depthOffset: 16 }, // Snuggled by pillows
      { x: LAYOUT.sofa.x + 22, y: LAYOUT.sofa.y - 34, onCouch: true, depthOffset: 6 }, // Top backrest perch
      { x: LAYOUT.sofa.x + 92, y: LAYOUT.sofa.y - 16, onCouch: true, depthOffset: 20 }, // Right armrest
      { x: LAYOUT.sofa.x - 58, y: LAYOUT.sofa.y + 56, onCouch: false, depthOffset: 0 }, // Warm rug front-left
      { x: LAYOUT.sofa.x + 58, y: LAYOUT.sofa.y + 56, onCouch: false, depthOffset: 0 }, // Warm rug front-right
      { x: LAYOUT.sofa.x - 108, y: LAYOUT.sofa.y + 42, onCouch: false, depthOffset: 0 }, // Beside left armrest
      { x: LAYOUT.sofa.x + 112, y: LAYOUT.sofa.y + 40, onCouch: false, depthOffset: 0 }, // Beside right armrest
    ];

    const sortedCats = [...this.activeHouse.cats].sort(
      (a, b) =>
        Phaser.Math.Distance.Between(a.x, a.y, LAYOUT.sofa.x, LAYOUT.sofa.y) -
        Phaser.Math.Distance.Between(b.x, b.y, LAYOUT.sofa.x, LAYOUT.sofa.y),
    );

    sortedCats.forEach((cat, idx) => {
      if (idx < couchSpots.length) {
        this.releaseCatBed(this.activeHouse, cat);
        cat.couchSpot = { ...couchSpots[idx] };
        cat.behavior = 'go_couch';
        cat.stateTimer = 999;
      } else {
        cat.couchSpot = null;
        cat.behavior = 'sleep';
        cat.stateTimer = 999;
        cat.sleepZTimer = Phaser.Math.FloatBetween(0.6, 2.2);
      }
    });

    gameAudio.play('purr', 0.85);
    this.spawnParticles(LAYOUT.sofa.x, LAYOUT.sofa.y - 16, 'p_heart', 10, 0xff8fab);
    this.spawnParticles(LAYOUT.sofa.x, LAYOUT.sofa.y - 22, 'p_sparkle', 6, 0xffe49c);
    gameEvents.emit('toast', '🛋️ Koltuğa uzandın! Kediler yanına kıvrılıp mırlarken mutlulukları artıyor ❤️');
    this.emitHudSnapshot();
  }

  standUpFromCouch(silent = false): void {
    if (!this.isRestingOnCouch) return;
    this.isRestingOnCouch = false;
    this.couchCamTransitioningOut = true;

    // Place player cleanly in front of the sofa (between sofa and coffee table)
    this.tweens.killTweensOf(this.player);
    this.playerX = LAYOUT.sofa.x;
    this.playerY = LAYOUT.sofa.y + 48;
    this.player.setAngle(0);
    this.player.setScale(1);
    const idleKey = this.anims.exists('player_idle') ? 'player_idle' : null;
    if (!idleKey) {
      this.player.setTexture('player_static');
    }
    this.applySpriteOriginAndAnim(this.player, idleKey, true, 1);
    this.playerAnim = idleKey ?? '';
    this.player.setPosition(this.playerX, this.playerY).setDepth(this.playerY);
    this.playerShadow.setVisible(true).setPosition(this.playerX, this.playerY + 4);
    this.ownerNameText.setPosition(this.playerX, this.playerY + 12);

    // Gently release cuddling cats back onto the floor and restore their standing/walking sprites
    const sofaRect = this.mainFurnitureBounds[0];
    for (const c of this.allCats) {
      if (c.behavior === 'go_couch' || c.behavior === 'couch_cuddle') {
        const wasOnCouch = Boolean(c.couchSpot?.onCouch) || Boolean(sofaRect && sofaRect.contains(c.x, c.y));
        if (wasOnCouch) {
          c.x = Phaser.Math.Clamp(c.x, LAYOUT.sofa.x - 90, LAYOUT.sofa.x + 90);
          c.y = LAYOUT.sofa.y + 46 + Phaser.Math.Between(0, 14);
        }
        c.couchSpot = null;
        c.sprite.setAngle(0);
        c.currentAnim = '';
        c.shadow.setVisible(c.houseId === this.activeHouseId && this.currentRoom === 'main');
        const bMeta = BREED_INFO[c.def.breed] ?? BREED_INFO.ginger;
        c.sprite.setScale(bMeta.scale);
        c.behavior = 'wander';
        c.stateTimer = Phaser.Math.FloatBetween(2.0, 4.2);
        this.pickRandomCatTarget(c);
        this.syncCatVisual(c, false, 0);
      } else if (c.behavior === 'sleep' && c.stateTimer > 120) {
        c.stateTimer = Phaser.Math.FloatBetween(3.0, 6.0);
      }
    }

    if (!silent) {
      this.couchRestCooldown = 8;
      gameAudio.play('ui_click', 0.55);
      gameEvents.emit('toast', '🚶 Koltuktan kalktın, mesaiye devam!');
    }
    this.emitHudSnapshot();
  }

  capturePhoto(onCaptured: (dataUrl: string, meta: PhotoCaptureMeta) => void): void {
    if (this.screen === 'title' || this.isCapturingPhoto) return;
    this.isCapturingPhoto = true;
    this.incrementQuest('take_photo');
    gameAudio.unlockAndStartBgm();
    gameAudio.playShutter();

    // Hide transient interactive markers for a clean postcard-style snapshot
    const wasMoveMarker = this.moveMarker.visible;
    const wasInteractRing = this.interactRing.visible;
    const wasInteractPrompt = this.interactPrompt.visible;
    this.moveMarker.setVisible(false);
    this.interactRing.setVisible(false);
    this.interactPrompt.setVisible(false);

    const roomLabel =
      this.currentRoom === 'main'
        ? this.secondHouseUnlocked
          ? `${this.activeHouseId}. Ev • Ana Oda`
          : 'Ana Oda'
        : this.currentRoom === 'food_room'
          ? 'Mama & Su Odası'
          : 'Kum Odası';

    const visibleCats = this.currentRoom === 'main' ? this.activeHouse.cats.slice(0, 3).map((c) => c.def.name) : [];
    const phaseLabel =
      this.dayPhase === 'night'
        ? 'Gece'
        : this.dayPhase === 'evening'
          ? 'Akşam'
          : this.dayPhase === 'dawn'
            ? 'Şafak'
            : 'Gündüz';
    const catNote =
      visibleCats.length > 0
        ? ` • ${visibleCats.join(', ')}${this.activeHouse.cats.length > 3 ? ` +${this.activeHouse.cats.length - 3}` : ''}`
        : '';

    const meta: PhotoCaptureMeta = {
      caption: `Gün ${this.dayNumber} (${phaseLabel}) • ${roomLabel}${catNote}`,
      dayNumber: this.dayNumber,
      dayPhase: this.dayPhase,
      clockText: this.formatClockText(),
      roomLabel,
    };

    const restore = () => {
      this.moveMarker.setVisible(wasMoveMarker);
      this.interactRing.setVisible(wasInteractRing);
      this.interactPrompt.setVisible(wasInteractPrompt);
      this.isCapturingPhoto = false;
    };

    try {
      this.game.renderer.snapshot((snap) => {
        restore();
        if (snap instanceof HTMLImageElement) {
          const dataUrl = compressSnapshotToDataUrl(snap, 540, 0.74);
          if (dataUrl) {
            onCaptured(dataUrl, meta);
            return;
          }
        }
        // Fallback: try reading canvas directly
        if (this.game.canvas) {
          const dataUrl = compressSnapshotToDataUrl(this.game.canvas, 540, 0.74);
          if (dataUrl) onCaptured(dataUrl, meta);
        }
      });
    } catch {
      restore();
      if (this.game.canvas) {
        const dataUrl = compressSnapshotToDataUrl(this.game.canvas, 540, 0.74);
        if (dataUrl) onCaptured(dataUrl, meta);
      }
    }
  }

  setOwnerName(name: string): void {
    const clean = name.trim().slice(0, 18) || DEFAULT_OWNER_NAME;
    this.ownerName = clean;
    this.ownerNameText.setText(clean);
    gameAudio.play('pickup', 0.6);
    gameEvents.emit('toast', `👤 Kedi sahibi adı "${clean}" olarak güncellendi!`);
    this.emitHudSnapshot();
  }

  customizeCat(catId: string, newName: string, newBreed: CatBreed): void {
    const cat = this.allCats.find((c) => c.def.id === catId);
    if (!cat) return;
    const cleanName = newName.trim().slice(0, 14) || cat.def.name;
    cat.def.name = cleanName;
    cat.def.breed = newBreed;
    cat.nameText.setText(cleanName);
    this.applyBreedVisuals(cat, false);
    gameAudio.play('meow_happy', 0.75);
    if (cat.houseId === this.activeHouseId && this.currentRoom === 'main') {
      this.spawnParticles(cat.x, cat.y - 24, 'p_star', 8, 0xffe169);
    }
    const bName = BREED_INFO[newBreed]?.name ?? newBreed;
    gameEvents.emit('toast', `🐱 ${cleanName} (${bName}) güncellendi!`);
    this.emitHudSnapshot();
  }

  enterRoom(room: RoomId): void {
    if (this.screen !== 'playing' && this.screen !== 'paused') return;
    if (this.currentRoom === room) return;
    if (this.isRestingOnCouch) this.standUpFromCouch(true);

    gameAudio.play('ui_click', 0.65);
    if (this.currentRoom === 'main') {
      this.activeHouse.savedMainPlayerX = this.playerX;
      this.activeHouse.savedMainPlayerY = this.playerY;
    }

    this.currentRoom = room;
    this.autoServiceQueue = [];
    this.playerActionAnim = null;
    this.playerActionTimer = 0;
    this.moveGoal = null;
    this.moveMarker.setVisible(false);

    if (room === 'main') {
      this.playerX = this.activeHouse.savedMainPlayerX;
      this.playerY = this.activeHouse.savedMainPlayerY;
      this.playerFacingLeft = true;
    } else {
      this.playerX = LAYOUT.subRoomExit.x + 92;
      this.playerY = LAYOUT.subRoomExit.y + 10;
      this.playerFacingLeft = false;
    }

    this.player.setPosition(this.playerX, this.playerY).setFlipX(this.playerFacingLeft).setDepth(this.playerY);
    this.playerShadow.setPosition(this.playerX, this.playerY + 4);
    this.ownerNameText.setPosition(this.playerX, this.playerY + 12);

    this.applyRoomVisibility();
    this.cameras.main.fadeIn(140, 69, 38, 22);
    this.emitHudSnapshot();
  }

  switchHouse(houseId: HouseId): void {
    if (this.screen !== 'playing' && this.screen !== 'paused') return;
    if (houseId === 2 && !this.secondHouseUnlocked) return;
    if (this.activeHouseId === houseId) return;
    if (this.isRestingOnCouch) this.standUpFromCouch(true);

    gameAudio.play('ui_click', 0.7);
    if (this.currentRoom === 'main') {
      this.activeHouse.savedMainPlayerX = this.playerX;
      this.activeHouse.savedMainPlayerY = this.playerY;
    }

    this.activeHouseId = houseId;
    this.currentRoom = 'main';
    this.autoServiceQueue = [];
    this.moveGoal = null;
    this.moveMarker.setVisible(false);

    this.playerX = this.activeHouse.savedMainPlayerX;
    this.playerY = this.activeHouse.savedMainPlayerY;

    this.syncPlantVisualsForActiveHouse();
    this.syncHouseDecor();
    this.applyRoomVisibility();
    this.updateRoomCards();
    this.cameras.main.fadeIn(140, 69, 38, 22);
    gameEvents.emit('toast', `🏠 ${houseId}. Eve geçildi (${this.activeHouse.cats.length} kedi)`);
    this.emitHudSnapshot();
  }

  jumpToCat(catId: string): void {
    if (this.screen !== 'playing' && this.screen !== 'paused') return;
    const cat = this.allCats.find((c) => c.def.id === catId);
    if (!cat) return;
    if (this.isRestingOnCouch) this.standUpFromCouch(true);

    if (this.screen === 'paused') {
      this.screen = 'playing';
    }

    gameAudio.play('ui_click', 0.7);

    // Switch house if needed
    if (cat.houseId !== this.activeHouseId) {
      if (this.currentRoom === 'main') {
        this.activeHouse.savedMainPlayerX = this.playerX;
        this.activeHouse.savedMainPlayerY = this.playerY;
      }
      this.activeHouseId = cat.houseId;
      this.syncPlantVisualsForActiveHouse();
      this.syncHouseDecor();
    }

    // Switch to main room if player was in food or litter room
    if (this.currentRoom !== 'main') {
      this.currentRoom = 'main';
    }

    // Find a furniture-free spot right beside the cat (close enough for instant [E]/click or one step to hug)
    const offsets = [
      { dx: -82, dy: 8 },
      { dx: 82, dy: 8 },
      { dx: 0, dy: 82 },
      { dx: 0, dy: -82 },
      { dx: -64, dy: -56 },
      { dx: 64, dy: 56 },
    ];
    let destX = Phaser.Math.Clamp(cat.x - 80, WALL_THICKNESS + 28, WORLD_WIDTH - WALL_THICKNESS - 28);
    let destY = Phaser.Math.Clamp(cat.y + 6, WALL_THICKNESS + 34, WORLD_HEIGHT - WALL_THICKNESS - 22);
    for (const off of offsets) {
      const cx = Phaser.Math.Clamp(cat.x + off.dx, WALL_THICKNESS + 28, 865);
      const cy = Phaser.Math.Clamp(cat.y + off.dy, WALL_THICKNESS + 34, WORLD_HEIGHT - WALL_THICKNESS - 22);
      if (!this.mainFurnitureBounds.some((r) => r.contains(cx, cy))) {
        destX = cx;
        destY = cy;
        break;
      }
    }

    this.playerX = destX;
    this.playerY = destY;
    this.playerFacingLeft = cat.x < this.playerX;
    this.moveGoal = null;
    this.moveMarker.setVisible(false);

    // Hold the cat still so the player can calm it effortlessly!
    cat.heldStillTimer = Math.max(cat.heldStillTimer, 6.0);

    this.player.setPosition(this.playerX, this.playerY);
    this.player.setFlipX(this.playerFacingLeft);
    this.player.setDepth(this.playerY);
    this.playerShadow.setPosition(this.playerX, this.playerY + 4);
    this.ownerNameText.setPosition(this.playerX, this.playerY + 12);

    this.applyRoomVisibility();
    this.updateRoomCards();
    this.updateNearestHighlight();

    this.spawnParticles(this.playerX, this.playerY - 16, 'p_star', 8, 0xffe169);
    gameEvents.emit('toast', `⚡ ${cat.def.name} yanına geldin! Yaklaş, [E]'ye bas veya tıkla!`);
    this.emitHudSnapshot();
  }

  zoomIn(): void {
    this.setZoomMult(this.userZoomMult + 0.15);
  }

  zoomOut(): void {
    this.setZoomMult(this.userZoomMult - 0.15);
  }

  resetZoom(): void {
    this.setZoomMult(1.0);
  }

  setZoomMult(mult: number): void {
    const clamped = Phaser.Math.Clamp(Math.round(mult * 100) / 100, MIN_ZOOM_MULT, MAX_ZOOM_MULT);
    this.userZoomMult = clamped;
    this.emitHudSnapshot();
  }

  setSelectedToy(toy: ToyId | 'auto'): void {
    if (toy !== 'auto' && !this.unlockedToys.includes(toy)) return;
    if (this.selectedToy === toy) {
      this.selectedToy = 'auto';
      gameEvents.emit('toast', '🎁 Oyuncak seçimi: Otomatik (kedinin favorisi öncelikli)');
    } else {
      this.selectedToy = toy;
      if (toy === 'auto') {
        gameEvents.emit('toast', '🎁 Oyuncak seçimi: Otomatik');
      } else {
        const info = TOY_INFO[toy];
        gameEvents.emit('toast', `🎁 Aktif oyuncak: ${info.emoji} ${info.name}`);
      }
    }
    gameAudio.play('ui_click', 0.55);
    this.emitHudSnapshot();
  }

  startAutoServiceRoom(): void {
    if (this.screen !== 'playing' || this.currentRoom === 'main') return;
    const targets = this.activeHouse.stations.filter(
      (st) => st.room === this.currentRoom && st.level < 96,
    );
    if (targets.length === 0) {
      gameEvents.emit('toast', '✨ Bu odadaki tüm kaplar zaten tertemiz ve dolu!');
      return;
    }
    // Sort greedily by nearest distance starting from current player position
    const pool = [...targets];
    const ordered: StationEntity[] = [];
    let cx = this.playerX;
    let cy = this.playerY;
    while (pool.length > 0) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < pool.length; i++) {
        const d = Phaser.Math.Distance.Between(cx, cy, pool[i].x, pool[i].y);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const next = pool.splice(bestIdx, 1)[0];
      ordered.push(next);
      cx = next.x;
      cy = next.y;
    }
    this.autoServiceQueue = ordered;
    gameAudio.play('ui_click', 0.6);
    gameEvents.emit('toast', `⚡ ${ordered.length} kap sırayla bakıma alındı!`);
    this.advanceAutoServiceQueue();
  }

  private advanceAutoServiceQueue(): void {
    while (this.autoServiceQueue.length > 0) {
      const next = this.autoServiceQueue[0];
      if (next.room !== this.currentRoom || next.houseId !== this.activeHouseId || next.level >= 98) {
        this.autoServiceQueue.shift();
        continue;
      }
      const label =
        next.type === 'food' ? '🍗 Mama Doldur' : next.type === 'water' ? '💧 Su Tazele' : '🪣 Kumu Temizle';
      this.moveGoal = {
        x: next.x,
        y: next.y,
        autoInteract: { kind: 'station', x: next.x, y: next.y, label, ref: next },
      };
      this.moveMarker.setPosition(next.x, next.y).setVisible(true);
      return;
    }
    this.autoServiceQueue = [];
  }

  openDoorModal(): void {
    if (!this.doorCandidate || this.screen !== 'playing') return;
    gameAudio.play('meow_happy', 0.75);
    this.screen = 'door';
    this.emitHudSnapshot();
  }

  adoptNextCatDebug(): boolean {
    if (this.allCats.length >= MAX_CATS_PER_HOUSE * MAX_HOUSES) return false;
    if (!this.doorCandidate) {
      const next = this.remainingAdoptions.shift();
      if (!next) return false;
      this.doorCandidate = next;
    }
    this.adoptDoorCat(true);
    return true;
  }

  adoptDoorCat(accept: boolean): void {
    if (!this.doorCandidate) {
      this.screen = 'playing';
      this.emitHudSnapshot();
      return;
    }
    const candidate = { ...this.doorCandidate };
    this.doorCandidate = null;
    this.doorSpawnTimer = 38;
    this.screen = 'playing';

    if (accept) {
      let targetHouse: HouseState;
      let justUnlockedSecondHouse = false;

      if (this.houses[1].cats.length < MAX_CATS_PER_HOUSE) {
        targetHouse = this.houses[1];
      } else {
        if (!this.secondHouseUnlocked) {
          this.secondHouseUnlocked = true;
          justUnlockedSecondHouse = true;
          this.syncStationCountForHouse(this.houses[2], false);
        }
        if (this.houses[2].cats.length < MAX_CATS_PER_HOUSE) {
          targetHouse = this.houses[2];
        } else {
          this.emitHudSnapshot();
          return;
        }
      }

      gameAudio.play('pickup', 0.85);
      gameAudio.play('meow_happy', 0.8);
      this.spawnCatInHouse(targetHouse, candidate, LAYOUT.door.x + 25, LAYOUT.door.y - 65);
      this.syncStationCountForHouse(targetHouse, !justUnlockedSecondHouse);

      if (justUnlockedSecondHouse) {
        if (this.currentRoom === 'main') {
          this.houses[1].savedMainPlayerX = this.playerX;
          this.houses[1].savedMainPlayerY = this.playerY;
        }
        this.activeHouseId = 2;
        this.currentRoom = 'main';
        this.moveGoal = null;
        this.moveMarker.setVisible(false);
        this.playerX = targetHouse.savedMainPlayerX;
        this.playerY = targetHouse.savedMainPlayerY;
        this.syncPlantVisualsForActiveHouse();
        this.syncHouseDecor();
        this.cameras.main.fadeIn(180, 69, 38, 22);
      }

      this.applyRoomVisibility();
      this.updateRoomCards();
      if (targetHouse.id === this.activeHouseId && this.currentRoom === 'main') {
        this.addScore(50, LAYOUT.door.x, LAYOUT.door.y - 40, `+50 ${candidate.name} Eve Geldi!`);
        this.spawnParticles(LAYOUT.door.x, LAYOUT.door.y - 45, 'p_heart', 12, 0xff6b8b);
      } else {
        this.score += 50;
        if (this.score > this.highScore) {
          this.highScore = this.score;
          gameEvents.emit('high-score', Math.floor(this.highScore));
        }
      }

      const bMeta = BREED_INFO[candidate.breed] ?? BREED_INFO.ginger;
      if (justUnlockedSecondHouse) {
        gameEvents.emit(
          'toast',
          `🏠 20 kediyi geçtin! 2. Ev tutuldu! ${candidate.name} (${bMeta.name}) 2. Eve yerleşti!`,
        );
      } else if (this.secondHouseUnlocked) {
        gameEvents.emit(
          'toast',
          `❤️ ${candidate.name} (${bMeta.name}) ${targetHouse.id}. Eve yerleşti!`,
        );
      } else {
        gameEvents.emit('toast', `❤️ ${candidate.name} (${bMeta.name}) aileye katıldı!`);
      }
      gameEvents.emit('autosave');
    } else {
      gameAudio.play('ui_click', 0.6);
      this.remainingAdoptions.push(candidate);
      gameEvents.emit('toast', `${candidate.name} şimdilik bahçede oynuyor, sonra tekrar uğrayacak!`);
    }
    this.emitHudSnapshot();
  }

  private serializeHouse(house: HouseState): SavedHouseState {
    return {
      id: house.id,
      hygiene: Math.round(house.hygiene * 10) / 10,
      cats: house.cats.map((c) => ({
        def: { ...c.def },
        x: Math.round(c.x),
        y: Math.round(c.y),
        hunger: Math.round(c.hunger),
        thirst: Math.round(c.thirst),
        happiness: Math.round(c.happiness),
        litterNeed: Math.round(c.litterNeed),
        energy: Math.round(c.energy),
        happinessHistory: [...c.happinessHistory],
      })),
      stations: house.stations.map((s) => ({
        id: s.id,
        type: s.type,
        level: Math.round(s.level),
      })),
      knockedPlants: Object.entries(house.plantKnocked)
        .filter(([, knocked]) => knocked)
        .map(([id]) => id),
    };
  }

  buildSavePayload(): SaveDataV1 | null {
    if (this.screen === 'title' || this.screen === 'gameover' || this.allCats.length === 0) {
      return null;
    }
    const serializedHouses = this.unlockedHouses.map((h) => this.serializeHouse(h));
    const h1 = serializedHouses[0];
    return {
      schemaVersion: 1,
      ownerName: this.ownerName,
      difficulty: this.difficulty,
      dayNumber: this.dayNumber,
      dayTime: Math.round(this.dayTime * 1000) / 1000,
      score: Math.floor(this.score),
      hygiene: h1.hygiene,
      activeHouseId: this.activeHouseId,
      secondHouseUnlocked: this.secondHouseUnlocked,
      houses: serializedHouses,
      unlockedToys: [...this.unlockedToys],
      selectedToy: this.selectedToy,
      quests: this.quests.map((q) => ({ ...q })),
      cats: h1.cats,
      remainingAdoptions: this.remainingAdoptions.map((a) => ({ ...a })),
      stations: h1.stations,
      knockedPlants: h1.knockedPlants,
      doorCandidate: this.doorCandidate ? { ...this.doorCandidate } : null,
      doorSpawnTimer: Math.round(this.doorSpawnTimer),
      savedAt: Date.now(),
      playerX: Math.round(this.playerX),
      playerY: Math.round(this.playerY),
      currentRoom: this.currentRoom,
    };
  }

  private clearHouseEntities(house: HouseState): void {
    for (const c of house.cats) {
      c.sprite.destroy();
      c.shadow.destroy();
      c.alertRing.destroy();
      c.nameText.destroy();
      c.moodBubble.destroy();
    }
    house.cats = [];

    for (const st of house.stations) {
      st.shadow.destroy();
      st.sprite.destroy();
      st.barBg.destroy();
      st.barFill.destroy();
      st.warnBadge.destroy();
    }
    house.stations = [];

    for (const b of LAYOUT.catBeds) {
      house.bedOccupants[b.id] = null;
    }
    for (const eb of LAYOUT.extraCatBeds) {
      house.bedOccupants[eb.id] = null;
    }
    LAYOUT.cushions.forEach((_c, idx) => {
      house.bedOccupants[`cushion_${idx + 1}`] = null;
    });
    for (const p of LAYOUT.plants) {
      house.plantKnocked[p.id] = false;
    }
    house.hygieneGraceTimer = HYGIENE_GRACE_SECONDS;
  }

  private hydrateSingleHouse(
    house: HouseState,
    hygiene: number,
    savedCats: SavedCatState[],
    savedStations: Array<{ id: string; type: StationType; level: number }>,
    knockedPlants: string[],
  ): void {
    house.hygiene = Number.isFinite(hygiene) ? Phaser.Math.Clamp(hygiene, 15, 100) : 100;
    house.hygieneGraceTimer = HYGIENE_GRACE_SECONDS;

    for (const sc of savedCats) {
      const safeBreed: CatBreed = BREED_INFO[sc.def?.breed] ? sc.def.breed : 'ginger';
      const def: CatDefinition = {
        id: sc.def?.id || `cat_${Math.random().toString(36).slice(2, 7)}`,
        name: sc.def?.name || 'Mırmır',
        breed: safeBreed,
        personality: sc.def?.personality || 'playful',
        traitLabel: sc.def?.traitLabel || 'Sevecen',
        traitDesc: sc.def?.traitDesc || 'Sıcakkanlı dost',
        favoriteToy: sc.def?.favoriteToy || 'feather',
        mischievous: Boolean(sc.def?.mischievous),
      };
      const cx = Number.isFinite(sc.x) ? Phaser.Math.Clamp(sc.x, WALL_THICKNESS + 50, 840) : 450;
      const cy = Number.isFinite(sc.y)
        ? Phaser.Math.Clamp(sc.y, WALL_THICKNESS + 60, WORLD_HEIGHT - WALL_THICKNESS - 50)
        : 450;
      const spawned = this.spawnCatInHouse(house, def, cx, cy);
      spawned.hunger = Number.isFinite(sc.hunger) ? Phaser.Math.Clamp(sc.hunger, 20, 100) : 85;
      spawned.thirst = Number.isFinite(sc.thirst) ? Phaser.Math.Clamp(sc.thirst, 20, 100) : 85;
      spawned.happiness = Number.isFinite(sc.happiness) ? Phaser.Math.Clamp(sc.happiness, 25, 100) : 85;
      spawned.litterNeed = Number.isFinite(sc.litterNeed) ? Phaser.Math.Clamp(sc.litterNeed, 0, 90) : 20;
      spawned.energy = Number.isFinite(sc.energy) ? Phaser.Math.Clamp(sc.energy, 25, 100) : 80;
      if (Array.isArray(sc.happinessHistory) && sc.happinessHistory.length > 0) {
        spawned.happinessHistory = sc.happinessHistory.slice(-12);
      }
    }

    this.syncStationCountForHouse(house, false);
    if (Array.isArray(savedStations)) {
      for (const savedSt of savedStations) {
        const match = house.stations.find((s) => s.id === savedSt.id);
        if (match && Number.isFinite(savedSt.level)) {
          match.level = Phaser.Math.Clamp(savedSt.level, 0, 100);
        }
      }
    }

    const knockedSet = new Set(Array.isArray(knockedPlants) ? knockedPlants : []);
    for (const p of LAYOUT.plants) {
      house.plantKnocked[p.id] = knockedSet.has(p.id);
    }
  }

  private hydrateFromSave(save: SaveDataV1): void {
    this.ownerName = (save.ownerName || DEFAULT_OWNER_NAME).slice(0, 18);
    this.ownerNameText.setText(this.ownerName);
    this.difficulty = save.difficulty && DIFFICULTY_CONFIG[save.difficulty] ? save.difficulty : DEFAULT_DIFFICULTY;
    this.score = Number.isFinite(save.score) ? Math.max(0, save.score) : 0;
    this.dayNumber = Number.isFinite(save.dayNumber) && (save.dayNumber ?? 0) >= 1 ? save.dayNumber! : 1;
    this.dayTime = Number.isFinite(save.dayTime) ? Phaser.Math.Clamp(save.dayTime!, 0, 0.99) : 0.12;
    this.unlockedToys = Array.isArray(save.unlockedToys)
      ? save.unlockedToys.filter((t): t is ToyId => TOY_ORDER.includes(t))
      : [];
    this.selectedToy =
      save.selectedToy && save.selectedToy !== 'auto' && this.unlockedToys.includes(save.selectedToy)
        ? save.selectedToy
        : 'auto';
    this.quests =
      Array.isArray(save.quests) && save.quests.length > 0
        ? save.quests.map((q) => ({ ...q }))
        : createDailyQuests(this.dayNumber);

    this.doorCandidate = save.doorCandidate ? { ...save.doorCandidate } : null;
    this.doorSpawnTimer = Number.isFinite(save.doorSpawnTimer) ? Math.max(4, save.doorSpawnTimer) : 24;

    // Clear both houses cleanly before hydrating
    this.clearHouseEntities(this.houses[1]);
    this.clearHouseEntities(this.houses[2]);

    const hasMultiHouse = Array.isArray(save.houses) && save.houses.length > 0;
    if (hasMultiHouse && save.houses) {
      const savedH1 = save.houses.find((h) => h.id === 1);
      const savedH2 = save.houses.find((h) => h.id === 2);
      if (savedH1) {
        this.hydrateSingleHouse(
          this.houses[1],
          savedH1.hygiene,
          Array.isArray(savedH1.cats) ? savedH1.cats : [],
          Array.isArray(savedH1.stations) ? savedH1.stations : [],
          Array.isArray(savedH1.knockedPlants) ? savedH1.knockedPlants : [],
        );
      }
      this.secondHouseUnlocked = Boolean(save.secondHouseUnlocked || savedH2);
      if (this.secondHouseUnlocked) {
        this.hydrateSingleHouse(
          this.houses[2],
          savedH2?.hygiene ?? 100,
          Array.isArray(savedH2?.cats) ? savedH2.cats : [],
          Array.isArray(savedH2?.stations) ? savedH2.stations : [],
          Array.isArray(savedH2?.knockedPlants) ? savedH2.knockedPlants : [],
        );
      }
    } else {
      // Legacy V1 single-house save
      this.secondHouseUnlocked = false;
      this.hydrateSingleHouse(
        this.houses[1],
        save.hygiene,
        Array.isArray(save.cats) ? save.cats : [],
        Array.isArray(save.stations) ? save.stations : [],
        Array.isArray(save.knockedPlants) ? save.knockedPlants : [],
      );
    }

    this.activeHouseId = this.secondHouseUnlocked && save.activeHouseId === 2 ? 2 : 1;

    // Preserve saved adoption queue and top up with newly added pool cats if loading an older 15-cat save
    const ownedIds = new Set(this.allCats.map((c) => c.def.id));
    if (this.doorCandidate) ownedIds.add(this.doorCandidate.id);
    const baseRemaining = Array.isArray(save.remainingAdoptions)
      ? save.remainingAdoptions.filter((a) => !ownedIds.has(a.id)).map((a) => ({ ...a }))
      : [];
    const queuedIds = new Set(baseRemaining.map((a) => a.id));
    for (const poolCat of ADOPTION_POOL) {
      if (!ownedIds.has(poolCat.id) && !queuedIds.has(poolCat.id)) {
        baseRemaining.push({ ...poolCat });
      }
    }
    this.remainingAdoptions = baseRemaining;
  }

  getPublicState() {
    const h = this.activeHouse;
    const total = this.allCats.length;
    return {
      screen: this.screen,
      currentRoom: this.currentRoom,
      activeHouseId: this.activeHouseId,
      secondHouseUnlocked: this.secondHouseUnlocked,
      ownerName: this.ownerName,
      dayNumber: this.dayNumber,
      dayPhase: this.dayPhase,
      timeSpeed: this.timeSpeed,
      difficulty: this.difficulty,
      photoCount: this.photoCount,
      score: Math.floor(this.score),
      highScore: Math.floor(this.highScore),
      hygiene: Math.round(h.hygiene),
      catCount: total,
      totalCatCount: total,
      activeHouseCatCount: h.cats.length,
      houseCatCounts: {
        1: this.houses[1].cats.length,
        2: this.houses[2].cats.length,
      },
      houseHygiene: {
        1: Math.round(this.houses[1].hygiene),
        2: Math.round(this.houses[2].hygiene),
      },
      lives: this.screen === 'gameover' ? 0 : 1,
      paused: this.screen === 'paused',
      muted: gameAudio.isMuted(),
      restingOnCouch: this.isRestingOnCouch,
      zoom: this.userZoomMult,
      unlockedToys: [...this.unlockedToys],
      foodBowlCount: h.stations.filter((s) => s.type === 'food').length,
      waterBowlCount: h.stations.filter((s) => s.type === 'water').length,
      litterBoxCount: h.stations.filter((s) => s.type === 'litter').length,
      player: { x: Math.round(this.playerX), y: Math.round(this.playerY) },
    };
  }

  simStep(seconds: number): void {
    const dt = 1 / 60;
    const steps = Math.max(1, Math.round(seconds / dt));
    for (let i = 0; i < steps; i++) {
      this.stepSimulation(dt);
    }
    this.emitHudSnapshot();
  }

  // ---- Scene Construction ----

  private buildSharedFloorAndWalls(): void {
    // Seamless honey-oak hardwood floor (shared base)
    this.mainFloor = this.add
      .tileSprite(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, WORLD_WIDTH, WORLD_HEIGHT, 'home_floor')
      .setTileScale(0.35, 0.35)
      .setDepth(0);
    this.mainFloor.setInteractive();

    // Subtle floor perimeter ambient-occlusion shadow (gives walls cozy 3D depth)
    const ao = this.add.graphics().setDepth(1);
    ao.fillStyle(0x3a1e0e, 0.16);
    ao.fillRect(WALL_THICKNESS, WALL_THICKNESS, WORLD_WIDTH - WALL_THICKNESS * 2, 16);
    ao.fillStyle(0x3a1e0e, 0.08);
    ao.fillRect(WALL_THICKNESS, WALL_THICKNESS + 16, WORLD_WIDTH - WALL_THICKNESS * 2, 14);
    ao.fillRect(WALL_THICKNESS, WALL_THICKNESS, 14, WORLD_HEIGHT - WALL_THICKNESS * 2);
    ao.fillRect(WORLD_WIDTH - WALL_THICKNESS - 14, WALL_THICKNESS, 14, WORLD_HEIGHT - WALL_THICKNESS * 2);
    ao.fillRect(WALL_THICKNESS, WORLD_HEIGHT - WALL_THICKNESS - 12, WORLD_WIDTH - WALL_THICKNESS * 2, 12);

    // Cozy warm walls around perimeter with layered timber trim
    const walls = this.add.graphics().setDepth(5);
    walls.fillStyle(0x744529, 1);
    walls.fillRect(0, 0, WORLD_WIDTH, WALL_THICKNESS);
    walls.fillRect(0, WORLD_HEIGHT - WALL_THICKNESS, WORLD_WIDTH, WALL_THICKNESS);
    walls.fillRect(0, 0, WALL_THICKNESS, WORLD_HEIGHT);
    walls.fillRect(WORLD_WIDTH - WALL_THICKNESS, 0, WALL_THICKNESS, WORLD_HEIGHT);

    // Warm lighter wood highlight along outer wall face
    walls.fillStyle(0x8a5636, 0.72);
    walls.fillRect(8, 8, WORLD_WIDTH - 16, WALL_THICKNESS - 16);
    walls.fillRect(8, WORLD_HEIGHT - WALL_THICKNESS + 8, WORLD_WIDTH - 16, WALL_THICKNESS - 16);
    walls.fillRect(8, 8, WALL_THICKNESS - 16, WORLD_HEIGHT - 16);
    walls.fillRect(WORLD_WIDTH - WALL_THICKNESS + 8, 8, WALL_THICKNESS - 16, WORLD_HEIGHT - 16);

    // Subtle wainscot molding lines on top & bottom walls
    walls.lineStyle(2, 0x5c331c, 0.45);
    walls.lineBetween(WALL_THICKNESS, 10, WORLD_WIDTH - WALL_THICKNESS, 10);
    walls.lineBetween(WALL_THICKNESS, WORLD_HEIGHT - 10, WORLD_WIDTH - WALL_THICKNESS, WORLD_HEIGHT - 10);

    // Inner baseboard trim + crisp dark outline
    walls.lineStyle(6, 0x452414, 1);
    walls.strokeRect(
      WALL_THICKNESS,
      WALL_THICKNESS,
      WORLD_WIDTH - WALL_THICKNESS * 2,
      WORLD_HEIGHT - WALL_THICKNESS * 2,
    );
    walls.lineStyle(2, 0xa86f46, 0.55);
    walls.strokeRect(
      WALL_THICKNESS - 5,
      WALL_THICKNESS - 5,
      WORLD_WIDTH - (WALL_THICKNESS - 5) * 2,
      WORLD_HEIGHT - (WALL_THICKNESS - 5) * 2,
    );

    // Move-to-click marker
    this.moveMarker = this.add
      .circle(0, 0, 14, 0xf2c94c, 0.45)
      .setStrokeStyle(3, 0x6e4228)
      .setDepth(8)
      .setVisible(false);

    // Interactive highlight ring + floating prompt
    this.interactRing = this.add
      .circle(0, 0, 38, 0xffe484, 0.22)
      .setStrokeStyle(3, 0xe8a435)
      .setDepth(9)
      .setVisible(false);

    this.interactPrompt = this.add
      .text(0, 0, '', {
        fontFamily: '"Varela Round", sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#fffaf0',
        backgroundColor: '#5c331c',
        padding: { x: 10, y: 5 },
      })
      .setOrigin(0.5)
      .setDepth(960)
      .setVisible(false);
  }

  private buildMainRoom(): void {
    const g = this.add.graphics().setDepth(2);
    this.mainRoomObjs.push(g);

    // Dynamic window sky layer (updates smoothly with day/evening/night)
    this.windowSkyGraphics = this.add.graphics().setDepth(6);
    this.mainRoomObjs.push(this.windowSkyGraphics);

    // Two sunlit windows on top wall with cozy terracotta curtains & sills
    const wallDecor = this.add.graphics().setDepth(7);
    this.mainRoomObjs.push(wallDecor);
    const drawWindowFrame = (wx: number) => {
      // Window frame & mullions
      wallDecor.lineStyle(4, 0x4b2a17, 1);
      wallDecor.strokeRoundedRect(wx, 12, 180, 42, 8);
      wallDecor.lineBetween(wx + 90, 12, wx + 90, 54);
      wallDecor.lineStyle(2, 0x6b3e22, 0.85);
      wallDecor.lineBetween(wx + 4, 33, wx + 176, 33);
      // Wooden window sill
      wallDecor.fillStyle(0xb97a49, 1);
      wallDecor.fillRoundedRect(wx - 10, 52, 200, 9, 4);
      wallDecor.lineStyle(2, 0x4b2a17, 1);
      wallDecor.strokeRoundedRect(wx - 10, 52, 200, 9, 4);
      // Curtains with warm folds & golden tie-backs
      wallDecor.fillStyle(0xd96b43, 0.96);
      wallDecor.fillRoundedRect(wx - 14, 7, 28, 52, 6);
      wallDecor.fillRoundedRect(wx + 166, 7, 28, 52, 6);
      wallDecor.fillStyle(0xe8865e, 0.55);
      wallDecor.fillRect(wx - 8, 10, 6, 44);
      wallDecor.fillRect(wx + 174, 10, 6, 44);
      wallDecor.lineStyle(2, 0x6e321a, 1);
      wallDecor.strokeRoundedRect(wx - 14, 7, 28, 52, 6);
      wallDecor.strokeRoundedRect(wx + 166, 7, 28, 52, 6);
      // Golden curtain tie-backs
      wallDecor.fillStyle(0xf2c94c, 1);
      wallDecor.fillRoundedRect(wx - 14, 36, 28, 5, 2);
      wallDecor.fillRoundedRect(wx + 166, 36, 28, 5, 2);
    };
    drawWindowFrame(320);
    drawWindowFrame(560);
    this.updateWindowSkyVisuals();

    // Cute framed paw-print picture on top-left wall
    wallDecor.fillStyle(0xf6e6cb, 1);
    wallDecor.fillRoundedRect(140, 15, 48, 38, 5);
    wallDecor.lineStyle(3, 0x4b2a17, 1);
    wallDecor.strokeRoundedRect(140, 15, 48, 38, 5);
    // Tiny paw art inside frame
    wallDecor.fillStyle(0xc86a42, 0.9);
    wallDecor.fillCircle(164, 38, 7);
    wallDecor.fillCircle(155, 29, 3.2);
    wallDecor.fillCircle(164, 26, 3.2);
    wallDecor.fillCircle(173, 29, 3.2);

    // Second framed cat portrait on top wall (between window 2 and right side)
    wallDecor.fillStyle(0xfae8ca, 1);
    wallDecor.fillRoundedRect(835, 15, 50, 38, 5);
    wallDecor.lineStyle(3, 0x4b2a17, 1);
    wallDecor.strokeRoundedRect(835, 15, 50, 38, 5);
    wallDecor.fillStyle(0x6f9e73, 0.35);
    wallDecor.fillRect(839, 19, 42, 30);
    wallDecor.fillStyle(0x52311d, 0.9);
    wallDecor.fillCircle(860, 36, 8);
    wallDecor.fillTriangle(852, 32, 855, 23, 860, 30);
    wallDecor.fillTriangle(868, 32, 865, 23, 860, 30);

    // Cozy round wall clock on top wall (hands update dynamically with dayTime!)
    wallDecor.fillStyle(0xfff7e8, 1);
    wallDecor.fillCircle(940, 34, 18);
    wallDecor.lineStyle(3.5, 0x4b2a17, 1);
    wallDecor.strokeCircle(940, 34, 18);
    // Subtle hour tick marks
    wallDecor.fillStyle(0x8a5636, 0.85);
    wallDecor.fillCircle(940, 20, 1.5);
    wallDecor.fillCircle(954, 34, 1.5);
    wallDecor.fillCircle(940, 48, 1.5);
    wallDecor.fillCircle(926, 34, 1.5);
    this.wallClockHands = this.add.graphics().setDepth(7.5);
    this.mainRoomObjs.push(this.wallClockHands);
    this.updateWallClockHands();

    // Rich multi-layered warm sunbeams across living room (fade smoothly at dusk/night)
    this.sunbeamGraphics = this.add.graphics().setDepth(3);
    // Outer soft golden shaft
    this.sunbeamGraphics.fillStyle(0xffe9a8, 0.09);
    this.sunbeamGraphics.fillTriangle(315, WALL_THICKNESS, 505, WALL_THICKNESS, 595, 515);
    this.sunbeamGraphics.fillTriangle(315, WALL_THICKNESS, 245, 515, 595, 515);
    this.sunbeamGraphics.fillTriangle(555, WALL_THICKNESS, 745, WALL_THICKNESS, 815, 485);
    this.sunbeamGraphics.fillTriangle(555, WALL_THICKNESS, 495, 485, 815, 485);
    // Inner brighter sunlit core
    this.sunbeamGraphics.fillStyle(0xfff7cf, 0.13);
    this.sunbeamGraphics.fillTriangle(345, WALL_THICKNESS, 475, WALL_THICKNESS, 540, 460);
    this.sunbeamGraphics.fillTriangle(345, WALL_THICKNESS, 290, 460, 540, 460);
    this.sunbeamGraphics.fillTriangle(585, WALL_THICKNESS, 715, WALL_THICKNESS, 760, 435);
    this.sunbeamGraphics.fillTriangle(585, WALL_THICKNESS, 535, 435, 760, 435);
    this.mainRoomObjs.push(this.sunbeamGraphics);

    // Front Door (bottom-left wall)
    const dx = LAYOUT.door.x;
    const dy = WORLD_HEIGHT - WALL_THICKNESS;
    wallDecor.fillStyle(0xa85f34, 1);
    wallDecor.fillRoundedRect(dx - 54, dy - 6, 108, WALL_THICKNESS + 4, 8);
    wallDecor.lineStyle(4, 0x452616, 1);
    wallDecor.strokeRoundedRect(dx - 54, dy - 6, 108, WALL_THICKNESS + 4, 8);
    // Door inner panels
    wallDecor.lineStyle(2, 0x6e3b1e, 0.7);
    wallDecor.strokeRoundedRect(dx - 42, dy + 4, 36, 42, 4);
    wallDecor.strokeRoundedRect(dx + 6, dy + 4, 36, 42, 4);
    wallDecor.fillStyle(0xf2c94c, 1);
    wallDecor.fillCircle(dx + 36, dy + 25, 6);

    // Welcome mat inside door (with stitched border)
    g.fillStyle(0xc87444, 0.96);
    g.fillRoundedRect(dx - 64, dy - 56, 128, 48, 10);
    g.lineStyle(3, 0x5c3018, 0.9);
    g.strokeRoundedRect(dx - 64, dy - 56, 128, 48, 10);
    g.lineStyle(1.5, 0xffe2b5, 0.55);
    g.strokeRoundedRect(dx - 57, dy - 49, 114, 34, 6);

    const doorTxt = this.add
      .text(dx, dy - 32, 'GİRİŞ', {
        fontFamily: '"Lilita One", sans-serif',
        fontSize: '15px',
        color: '#fff5e0',
      })
      .setOrigin(0.5)
      .setDepth(4);
    this.mainRoomObjs.push(doorTxt);

    // Door visitor glow & badge
    this.doorGlow = this.add.circle(dx, dy - 26, 42, 0x7be082, 0.35).setDepth(6).setVisible(false);
    this.doorBadge = this.add
      .text(dx, dy - 78, '🐱 Kapıda Kedi!', {
        fontFamily: '"Lilita One", sans-serif',
        fontSize: '16px',
        color: '#fffaf0',
        backgroundColor: '#558b59',
        padding: { x: 10, y: 5 },
      })
      .setOrigin(0.5)
      .setDepth(950)
      .setVisible(false);
    this.mainRoomObjs.push(this.doorGlow, this.doorBadge);

    // Cozy house plaque on top wall (visible when 2nd house is unlocked)
    this.housePlaqueText = this.add
      .text(163, 34, '🏠 1. EV', {
        fontFamily: '"Lilita One", "Varela Round", sans-serif',
        fontSize: '15px',
        color: '#fff7e8',
        backgroundColor: '#8f5230',
        padding: { x: 8, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(8)
      .setVisible(false);
    this.mainRoomObjs.push(this.housePlaqueText);

    // ---- Helper for rich soft-radial grounded contact shadows ----
    const addShadow = (x: number, y: number, w: number, h: number, alpha = 0.42) => {
      const sh = this.add
        .image(x, y, 'soft_shadow')
        .setDisplaySize(w * 1.18, h * 1.25)
        .setAlpha(Math.min(0.68, alpha * 1.45))
        .setDepth(3.5);
      this.mainRoomObjs.push(sh);
      return sh;
    };

    // ---- Cozy Living Room Furniture ----
    addShadow(LAYOUT.rug.x, LAYOUT.rug.y + 6, 300, 215, 0.12);
    this.mainRug = this.add.image(LAYOUT.rug.x, LAYOUT.rug.y, 'rug').setScale(0.76).setDepth(3.8);
    this.mainRoomObjs.push(this.mainRug);

    // Cushions (walkable soft decor that sleepy cats can also nap on!)
    LAYOUT.cushions.forEach((c, idx) => {
      addShadow(c.x, c.y + 10, 56, 26, 0.2);
      const cushion = this.add.image(c.x, c.y, 'cushion').setScale(0.24).setDepth(4.2);
      this.mainRoomObjs.push(cushion);
      this.mainCushionSprites.push(cushion);
      this.catBeds.push({
        id: `cushion_${idx + 1}`,
        x: c.x,
        y: c.y,
        sprite: cushion,
        unlockAtCats: 0,
        isCushion: true,
      });
    });

    // Sofa (blocking obstacle)
    addShadow(LAYOUT.sofa.x, LAYOUT.sofa.y + 34, 198, 52, 0.26);
    const sofa = this.add.image(LAYOUT.sofa.x, LAYOUT.sofa.y, 'sofa').setScale(0.52).setDepth(LAYOUT.sofa.y);
    this.mainRoomObjs.push(sofa);
    this.mainFurnitureBounds.push(new Phaser.Geom.Rectangle(sofa.x - 86, sofa.y - 30, 172, 62));

    // Coffee table (small blocking obstacle)
    addShadow(LAYOUT.coffeeTable.x, LAYOUT.coffeeTable.y + 24, 86, 34, 0.25);
    const table = this.add
      .image(LAYOUT.coffeeTable.x, LAYOUT.coffeeTable.y, 'coffee_table')
      .setScale(0.32)
      .setDepth(LAYOUT.coffeeTable.y);
    this.mainRoomObjs.push(table);
    this.mainFurnitureBounds.push(new Phaser.Geom.Rectangle(table.x - 32, table.y - 18, 64, 38));

    // Armchair (blocking obstacle)
    addShadow(LAYOUT.armchair.x, LAYOUT.armchair.y + 30, 96, 44, 0.25);
    const chair = this.add
      .image(LAYOUT.armchair.x, LAYOUT.armchair.y, 'armchair')
      .setScale(0.42)
      .setDepth(LAYOUT.armchair.y);
    this.mainRoomObjs.push(chair);
    this.mainFurnitureBounds.push(new Phaser.Geom.Rectangle(chair.x - 38, chair.y - 24, 76, 52));

    // Bookshelf against top wall
    addShadow(LAYOUT.bookshelf.x, LAYOUT.bookshelf.y + 34, 78, 30, 0.26);
    const shelf = this.add
      .image(LAYOUT.bookshelf.x, LAYOUT.bookshelf.y, 'bookshelf')
      .setScale(0.32)
      .setDepth(LAYOUT.bookshelf.y);
    this.mainRoomObjs.push(shelf);
    this.mainFurnitureBounds.push(new Phaser.Geom.Rectangle(shelf.x - 28, shelf.y - 24, 56, 56));

    // Cat tree (blocking obstacle)
    addShadow(LAYOUT.catTree.x, LAYOUT.catTree.y + 46, 92, 36, 0.26);
    const tree = this.add
      .image(LAYOUT.catTree.x, LAYOUT.catTree.y, 'cat_tree')
      .setScale(0.38)
      .setDepth(LAYOUT.catTree.y + 20);
    this.mainRoomObjs.push(tree);
    this.mainFurnitureBounds.push(new Phaser.Geom.Rectangle(tree.x - 34, tree.y - 22, 68, 64));

    // Scratching post (blocking obstacle)
    addShadow(LAYOUT.scratchingPost.x, LAYOUT.scratchingPost.y + 28, 62, 26, 0.24);
    const post = this.add
      .image(LAYOUT.scratchingPost.x, LAYOUT.scratchingPost.y, 'scratching_post')
      .setScale(0.34)
      .setDepth(LAYOUT.scratchingPost.y);
    this.mainRoomObjs.push(post);
    this.mainFurnitureBounds.push(new Phaser.Geom.Rectangle(post.x - 24, post.y - 16, 48, 38));

    // Two cozy floor lamps beside the sofa & armchair (sources of evening/night warmth!)
    const drawCozyFloorLamp = (lx: number, ly: number) => {
      addShadow(lx, ly + 14, 34, 16, 0.24);
      const lampG = this.add.graphics().setDepth(ly + 6);
      // Wooden base & pole
      lampG.fillStyle(0x5c361e, 1);
      lampG.fillEllipse(lx, ly + 12, 24, 10);
      lampG.lineStyle(4, 0x6e4228, 1);
      lampG.lineBetween(lx, ly + 10, lx, ly - 24);
      // Warm cream lampshade
      lampG.fillStyle(0xfaecc8, 1);
      lampG.fillRoundedRect(lx - 15, ly - 44, 30, 22, 7);
      lampG.lineStyle(2.5, 0x8f5b38, 1);
      lampG.strokeRoundedRect(lx - 15, ly - 44, 30, 22, 7);
      // Inner warm glow dot (brightens at evening/night)
      const bulb = this.add
        .circle(lx, ly - 33, 11, 0xffdf80, 0.15)
        .setDepth(ly + 7)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.lampBulbGlows.push(bulb);
      this.mainRoomObjs.push(lampG, bulb);
    };
    drawCozyFloorLamp(318, 198);
    drawCozyFloorLamp(792, 282);

    // Cozy Cat Beds (4 base beds + 2 unlockable extra beds as the family grows!)
    for (const b of LAYOUT.catBeds) {
      addShadow(b.x, b.y + 12, 82, 34, 0.22);
      const bedImg = this.add.image(b.x, b.y, 'cat_bed').setScale(0.34).setDepth(b.y - 18);
      this.mainRoomObjs.push(bedImg);
      this.catBeds.push({
        id: b.id,
        x: b.x,
        y: b.y,
        sprite: bedImg,
        unlockAtCats: 0,
      });
    }
    for (const eb of LAYOUT.extraCatBeds) {
      const sh = addShadow(eb.x, eb.y + 12, 82, 34, 0.22);
      const bedImg = this.add.image(eb.x, eb.y, 'cat_bed').setScale(0.34).setDepth(eb.y - 18).setVisible(false);
      sh.setVisible(false);
      bedImg.setData('shadowObj', sh);
      this.mainRoomObjs.push(bedImg);
      this.catBeds.push({
        id: eb.id,
        x: eb.x,
        y: eb.y,
        sprite: bedImg,
        unlockAtCats: eb.unlockAtCats,
      });
    }

    // Knockable Potted Plants
    for (const p of LAYOUT.plants) {
      addShadow(p.x, p.y + 20, 52, 22, 0.24);
      const sp = this.add.sprite(p.x, p.y, 'vase_sheet', 0).setScale(0.21).setDepth(p.y);
      const warn = this.add
        .text(p.x, p.y - 52, '🧹 Devrildi!', {
          fontFamily: '"Varela Round", sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#ffffff',
          backgroundColor: '#c93e3e',
          padding: { x: 6, y: 3 },
        })
        .setOrigin(0.5)
        .setDepth(900)
        .setVisible(false);

      this.mainRoomObjs.push(sp, warn);
      this.plants.push({ id: p.id, x: p.x, y: p.y, knocked: false, sprite: sp, warnBadge: warn });
    }

    // ---- Two Clickable Room Door Cards on the Right Side ----
    this.foodRoomCardUI = this.buildRoomCard(
      'food_room',
      LAYOUT.foodRoomCard.x,
      LAYOUT.foodRoomCard.y,
      LAYOUT.foodRoomCard.w,
      LAYOUT.foodRoomCard.h,
      '🍽️ MAMA ODASI',
      0xf5e3c1,
      0x8f5b38,
      '#6b3c1e',
      true,
    );

    this.litterRoomCardUI = this.buildRoomCard(
      'litter_room',
      LAYOUT.litterRoomCard.x,
      LAYOUT.litterRoomCard.y,
      LAYOUT.litterRoomCard.w,
      LAYOUT.litterRoomCard.h,
      '🪣 KUM ODASI',
      0xd8ead3,
      0x4e7851,
      '#2e5432',
      false,
    );

    // Block walking *into* the room card interior so player stands at the doorway nicely
    this.mainFurnitureBounds.push(
      new Phaser.Geom.Rectangle(LAYOUT.foodRoomCard.x - 115, LAYOUT.foodRoomCard.y - 105, 255, 210),
    );
    this.mainFurnitureBounds.push(
      new Phaser.Geom.Rectangle(LAYOUT.litterRoomCard.x - 115, LAYOUT.litterRoomCard.y - 105, 255, 210),
    );
  }

  private buildRoomCard(
    room: 'food_room' | 'litter_room',
    cx: number,
    cy: number,
    w: number,
    h: number,
    title: string,
    fillColor: number,
    borderColor: number,
    titleColor: string,
    hasTwoBars: boolean,
  ): RoomCardUI {
    const left = cx - w / 2;
    const top = cy - h / 2;

    const cardG = this.add.graphics().setDepth(4);
    cardG.fillStyle(fillColor, 0.96);
    cardG.fillRoundedRect(left, top, w, h, 20);
    cardG.lineStyle(5, borderColor, 1);
    cardG.strokeRoundedRect(left, top, w, h, 20);

    // Cozy doorway arch on left edge of the room card
    cardG.fillStyle(0xa85f34, 1);
    cardG.fillRoundedRect(left - 14, cy - 38, 22, 76, 8);
    cardG.lineStyle(3, 0x4b2a17, 1);
    cardG.strokeRoundedRect(left - 14, cy - 38, 22, 76, 8);
    cardG.fillStyle(0xf2c94c, 1);
    cardG.fillCircle(left - 3, cy, 4);

    // Decorative mini icon inside card
    const previewSprite = this.add
      .sprite(cx + 88, top + 46, room === 'food_room' ? 'food_bowl_sheet' : 'litter_box_sheet', 0)
      .setScale(0.2)
      .setDepth(5);

    const titleTxt = this.add
      .text(left + 20, top + 18, title, {
        fontFamily: '"Lilita One", "Varela Round", sans-serif',
        fontSize: '21px',
        color: titleColor,
      })
      .setDepth(6);

    const countText = this.add
      .text(left + 20, top + 52, '', {
        fontFamily: '"Varela Round", sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#523420',
      })
      .setDepth(6);

    const statusText = this.add
      .text(left + 20, top + 82, '', {
        fontFamily: '"Varela Round", sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#3c2214',
      })
      .setDepth(6);

    const barW = w - 44;
    const barBg = this.add.rectangle(left + 22, top + 114, barW, 14, 0x3c2214).setOrigin(0, 0.5).setDepth(6);
    const barFill = this.add.rectangle(left + 24, top + 114, barW - 4, 10, 0x77b86f).setOrigin(0, 0.5).setDepth(7);

    let barFill2: Phaser.GameObjects.Rectangle | undefined;
    if (hasTwoBars) {
      const barBg2 = this.add.rectangle(left + 22, top + 136, barW, 14, 0x3c2214).setOrigin(0, 0.5).setDepth(6);
      barFill2 = this.add.rectangle(left + 24, top + 136, barW - 4, 10, 0x56b2e8).setOrigin(0, 0.5).setDepth(7);
      this.mainRoomObjs.push(barBg2, barFill2);
    }

    const enterBtn = this.add
      .text(cx, top + h - 32, '🚪 Odaya Gir (Tıkla)', {
        fontFamily: '"Lilita One", "Varela Round", sans-serif',
        fontSize: '16px',
        color: '#fffaf0',
        backgroundColor: room === 'food_room' ? '#c9623b' : '#4e7a52',
        padding: { x: 14, y: 6 },
      })
      .setOrigin(0.5)
      .setDepth(7);

    const warnBadge = this.add
      .text(cx, top - 10, '⚠️ Bakım Lazım!', {
        fontFamily: '"Varela Round", sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#fffaf0',
        backgroundColor: '#d94848',
        padding: { x: 10, y: 4 },
      })
      .setOrigin(0.5)
      .setDepth(920)
      .setVisible(false);

    // Direct interactive hit zone so desktop mouse click & hover cursor always work reliably
    const hitZone = this.add
      .zone(cx, cy, w + 24, h + 16)
      .setInteractive({ useHandCursor: true })
      .setDepth(12);
    hitZone.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.screen !== 'playing' || this.currentRoom !== 'main') return;
      if (pointer.rightButtonDown() || pointer.middleButtonDown()) return;
      this.enterRoom(room);
    });

    this.mainRoomObjs.push(cardG, previewSprite, titleTxt, countText, statusText, barBg, barFill, enterBtn, warnBadge, hitZone);

    return {
      room,
      x: cx,
      y: cy,
      w,
      h,
      countText,
      statusText,
      barFill,
      barFill2,
      warnBadge,
    };
  }

  private buildFoodRoom(): void {
    const g = this.add.graphics().setDepth(2);
    // Warm cream & honey checkered kitchen tile floor with subtle grout
    g.fillStyle(0xf6e6c9, 1);
    g.fillRect(WALL_THICKNESS, WALL_THICKNESS, WORLD_WIDTH - WALL_THICKNESS * 2, WORLD_HEIGHT - WALL_THICKNESS * 2);
    const tile = 54;
    for (let y = WALL_THICKNESS; y < WORLD_HEIGHT - WALL_THICKNESS; y += tile) {
      for (let x = WALL_THICKNESS; x < WORLD_WIDTH - WALL_THICKNESS; x += tile) {
        if ((Math.floor(x / tile) + Math.floor(y / tile)) % 2 === 0) {
          g.fillStyle(0xebd2ab, 0.52);
          g.fillRect(x, y, tile, tile);
        }
        g.lineStyle(1, 0xd4b68c, 0.28);
        g.strokeRect(x, y, tile, tile);
      }
    }

    // Soft woven kitchen mats under food and water bowl rows
    g.fillStyle(0xdca872, 0.34);
    g.fillRoundedRect(250, 262, 930, 108, 20);
    g.lineStyle(2.5, 0xb57d4a, 0.42);
    g.strokeRoundedRect(250, 262, 930, 108, 20);

    g.fillStyle(0x8ec5df, 0.28);
    g.fillRoundedRect(250, 526, 930, 108, 20);
    g.lineStyle(2.5, 0x5d9ab8, 0.42);
    g.strokeRoundedRect(250, 526, 930, 108, 20);

    // Cozy kitchen counter strip along top wall with wood grain & kibble canisters
    g.fillStyle(0x4a2a16, 0.22);
    g.fillRoundedRect(224, WALL_THICKNESS + 20, 840, 58, 12);
    g.fillStyle(0xb97d4b, 1);
    g.fillRoundedRect(220, WALL_THICKNESS + 14, 840, 56, 12);
    g.fillStyle(0xcf9460, 0.5);
    g.fillRoundedRect(228, WALL_THICKNESS + 18, 824, 14, 6);
    g.lineStyle(4, 0x5c361e, 1);
    g.strokeRoundedRect(220, WALL_THICKNESS + 14, 840, 56, 12);

    // Cute treat jars on counter edges
    g.fillStyle(0xe8a435, 1);
    g.fillRoundedRect(236, WALL_THICKNESS + 22, 26, 36, 6);
    g.fillStyle(0x6e4228, 1);
    g.fillRoundedRect(234, WALL_THICKNESS + 18, 30, 8, 3);
    g.fillStyle(0x7bc2e6, 1);
    g.fillRoundedRect(1018, WALL_THICKNESS + 22, 26, 36, 6);
    g.fillStyle(0x456d82, 1);
    g.fillRoundedRect(1016, WALL_THICKNESS + 18, 30, 8, 3);

    // Exit door back to Ana Oda on left wall
    this.drawSubRoomExitDoor(g, this.foodRoomObjs);

    this.foodRoomHeaderText = this.add
      .text(WORLD_WIDTH / 2, WALL_THICKNESS + 42, '🍽️ MAMA & SU ODASI — Kaplara tıkla veya [E] ile doldur', {
        fontFamily: '"Lilita One", "Varela Round", sans-serif',
        fontSize: '22px',
        color: '#fff7e8',
        stroke: '#4b2a17',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(6);

    const foodRowLabel = this.add
      .text(280, 210, '🍗 Mama Kapları', {
        fontFamily: '"Lilita One", sans-serif',
        fontSize: '20px',
        color: '#7a4522',
      })
      .setDepth(6);

    const waterRowLabel = this.add
      .text(280, 475, '💧 Su Kapları', {
        fontFamily: '"Lilita One", sans-serif',
        fontSize: '20px',
        color: '#2c688a',
      })
      .setDepth(6);

    this.foodRoomObjs.push(g, this.foodRoomHeaderText, foodRowLabel, waterRowLabel);
  }

  private buildLitterRoom(): void {
    const g = this.add.graphics().setDepth(2);
    // Fresh sage-tinted bathroom/utility tile floor with subtle grout
    g.fillStyle(0xddecd7, 1);
    g.fillRect(WALL_THICKNESS, WALL_THICKNESS, WORLD_WIDTH - WALL_THICKNESS * 2, WORLD_HEIGHT - WALL_THICKNESS * 2);
    const tile = 54;
    for (let y = WALL_THICKNESS; y < WORLD_HEIGHT - WALL_THICKNESS; y += tile) {
      for (let x = WALL_THICKNESS; x < WORLD_WIDTH - WALL_THICKNESS; x += tile) {
        if ((Math.floor(x / tile) + Math.floor(y / tile)) % 2 === 0) {
          g.fillStyle(0xc8dec0, 0.52);
          g.fillRect(x, y, tile, tile);
        }
        g.lineStyle(1, 0xa8c49e, 0.28);
        g.strokeRect(x, y, tile, tile);
      }
    }

    // Soft litter-trapping mat under the utility area
    g.fillStyle(0x9ab894, 0.26);
    g.fillRoundedRect(275, 250, 880, 415, 22);
    g.lineStyle(2.5, 0x6b8f67, 0.36);
    g.strokeRoundedRect(275, 250, 880, 415, 22);

    // Utility shelf along top wall
    g.fillStyle(0x28402a, 0.22);
    g.fillRoundedRect(244, WALL_THICKNESS + 20, 800, 58, 12);
    g.fillStyle(0x6d936f, 1);
    g.fillRoundedRect(240, WALL_THICKNESS + 14, 800, 56, 12);
    g.fillStyle(0x88b08a, 0.45);
    g.fillRoundedRect(248, WALL_THICKNESS + 18, 784, 14, 6);
    g.lineStyle(4, 0x375439, 1);
    g.strokeRoundedRect(240, WALL_THICKNESS + 14, 800, 56, 12);

    // Decorative cleaning bottles & folded towels on shelf edges
    g.fillStyle(0xfff4d9, 1);
    g.fillRoundedRect(256, WALL_THICKNESS + 24, 34, 16, 4);
    g.fillStyle(0xd9e8d2, 1);
    g.fillRoundedRect(258, WALL_THICKNESS + 40, 30, 14, 4);
    g.fillStyle(0x88c9e8, 1);
    g.fillRoundedRect(994, WALL_THICKNESS + 24, 24, 32, 6);

    this.drawSubRoomExitDoor(g, this.litterRoomObjs);

    this.litterRoomHeaderText = this.add
      .text(WORLD_WIDTH / 2, WALL_THICKNESS + 42, '🪣 KUM ODASI — Kirli kaplara tıkla veya [E] ile temizle', {
        fontFamily: '"Lilita One", "Varela Round", sans-serif',
        fontSize: '22px',
        color: '#fff7e8',
        stroke: '#2d4a2f',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(6);

    this.litterRoomObjs.push(g, this.litterRoomHeaderText);
  }

  private drawSubRoomExitDoor(g: Phaser.GameObjects.Graphics, roomList: Phaser.GameObjects.GameObject[]): void {
    const ex = LAYOUT.subRoomExit.x;
    const ey = LAYOUT.subRoomExit.y;
    g.fillStyle(0xa85f34, 1);
    g.fillRoundedRect(WALL_THICKNESS - 12, ey - 58, 36, 116, 10);
    g.lineStyle(4, 0x452616, 1);
    g.strokeRoundedRect(WALL_THICKNESS - 12, ey - 58, 36, 116, 10);

    // Mat
    g.fillStyle(0xc87444, 0.92);
    g.fillRoundedRect(WALL_THICKNESS + 26, ey - 48, 86, 96, 10);
    g.lineStyle(3, 0x5c3018, 0.9);
    g.strokeRoundedRect(WALL_THICKNESS + 26, ey - 48, 86, 96, 10);

    const txt = this.add
      .text(ex + 10, ey, '🏠\nANA\nODA', {
        fontFamily: '"Lilita One", sans-serif',
        fontSize: '15px',
        color: '#fff5e0',
        align: 'center',
      })
      .setOrigin(0.5)
      .setDepth(6);
    roomList.push(txt);
  }

  private ensureSoftLightTextures(): void {
    if (!this.textures.exists('soft_lamp_glow')) {
      const tex = this.textures.createCanvas('soft_lamp_glow', 256, 256);
      if (tex) {
        const ctx = tex.getContext();
        const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
        grad.addColorStop(0.0, 'rgba(255, 232, 166, 0.92)');
        grad.addColorStop(0.24, 'rgba(255, 204, 120, 0.56)');
        grad.addColorStop(0.54, 'rgba(255, 168, 84, 0.20)');
        grad.addColorStop(0.80, 'rgba(240, 138, 58, 0.05)');
        grad.addColorStop(1.0, 'rgba(240, 138, 58, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 256, 256);
        tex.refresh();
      }
    }
    if (!this.textures.exists('soft_moon_glow')) {
      const tex = this.textures.createCanvas('soft_moon_glow', 256, 256);
      if (tex) {
        const ctx = tex.getContext();
        const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
        grad.addColorStop(0.0, 'rgba(180, 210, 255, 0.45)');
        grad.addColorStop(0.45, 'rgba(130, 170, 240, 0.16)');
        grad.addColorStop(1.0, 'rgba(110, 150, 230, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 256, 256);
        tex.refresh();
      }
    }
  }

  private updateWindowSkyVisuals(): void {
    if (!this.windowSkyGraphics) return;
    const key = `${this.dayPhase}`;
    if (key === this.lastWindowSkyKey) return;
    this.lastWindowSkyKey = key;

    const g = this.windowSkyGraphics;
    g.clear();

    const windows = [320, 560];
    for (const wx of windows) {
      if (this.dayPhase === 'day') {
        g.fillStyle(0xb9e5ff, 1);
        g.fillRoundedRect(wx, 12, 180, 42, 8);
        // Soft sunlit clouds
        g.fillStyle(0xfffdf5, 0.85);
        g.fillEllipse(wx + 48, 28, 42, 14);
        g.fillEllipse(wx + 135, 32, 38, 12);
      } else if (this.dayPhase === 'evening') {
        g.fillStyle(0xf29f58, 1);
        g.fillRoundedRect(wx, 12, 180, 42, 8);
        g.fillStyle(0xffd27a, 0.72);
        g.fillEllipse(wx + 90, 44, 120, 24);
      } else if (this.dayPhase === 'night') {
        g.fillStyle(0x1b2550, 1);
        g.fillRoundedRect(wx, 12, 180, 42, 8);
        // Tiny cozy stars
        g.fillStyle(0xfff5c0, 0.9);
        g.fillCircle(wx + 28, 22, 1.8);
        g.fillCircle(wx + 66, 30, 1.4);
        g.fillCircle(wx + 114, 21, 1.6);
        g.fillCircle(wx + 154, 34, 1.8);
        // Crescent moon in right window
        if (wx === 560) {
          g.fillStyle(0xfff1a8, 0.96);
          g.fillCircle(wx + 138, 26, 7);
          g.fillStyle(0x1b2550, 1);
          g.fillCircle(wx + 141, 24, 6);
        }
      } else {
        // Dawn
        g.fillStyle(0xf2b591, 1);
        g.fillRoundedRect(wx, 12, 180, 42, 8);
        g.fillStyle(0xffe9b5, 0.7);
        g.fillEllipse(wx + 90, 40, 130, 22);
      }
    }
  }

  private updateWallClockHands(): void {
    if (!this.wallClockHands) return;
    const cx = 940;
    const cy = 34;
    const hours = (this.dayTime * 24 + 6) % 24;
    const mins = (hours % 1) * 60;
    const hourAngle = ((hours % 12) / 12) * Math.PI * 2 - Math.PI / 2;
    const minAngle = (mins / 60) * Math.PI * 2 - Math.PI / 2;

    this.wallClockHands.clear();
    this.wallClockHands.lineStyle(2.5, 0x4b2a17, 1);
    this.wallClockHands.lineBetween(cx, cy, cx + Math.cos(hourAngle) * 8.5, cy + Math.sin(hourAngle) * 8.5);
    this.wallClockHands.lineStyle(1.8, 0x6e4228, 1);
    this.wallClockHands.lineBetween(cx, cy, cx + Math.cos(minAngle) * 12, cy + Math.sin(minAngle) * 12);
    this.wallClockHands.fillStyle(0xd96b43, 1);
    this.wallClockHands.fillCircle(cx, cy, 2.5);
  }

  private buildDayNightAtmosphere(): void {
    this.ensureSoftLightTextures();

    // Full-world twilight/night tint overlay (smoothly interpolated RGB color)
    this.ambientOverlay = this.add
      .rectangle(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, WORLD_WIDTH, WORLD_HEIGHT, 0x161c3d, 0)
      .setDepth(925);

    // Smooth radial-gradient warm indoor light pools anchored to real lamps & cozy room zones
    const lampSpots: Array<{
      x: number;
      y: number;
      scale: number;
      baseAlpha: number;
      tex: string;
      room: RoomId | 'all';
    }> = [
      // Main room floor lamps & warm ceiling pendant over rug
      { x: 318, y: 185, scale: 2.15, baseAlpha: 0.42, tex: 'soft_lamp_glow', room: 'main' },
      { x: 792, y: 265, scale: 2.15, baseAlpha: 0.42, tex: 'soft_lamp_glow', room: 'main' },
      { x: 465, y: 445, scale: 2.8, baseAlpha: 0.30, tex: 'soft_lamp_glow', room: 'main' },
      { x: 580, y: 650, scale: 2.1, baseAlpha: 0.24, tex: 'soft_lamp_glow', room: 'main' },
      { x: 1030, y: 435, scale: 2.4, baseAlpha: 0.28, tex: 'soft_lamp_glow', room: 'main' },
      // Soft moonlight wash from top windows in main room
      { x: 410, y: 120, scale: 1.7, baseAlpha: 0.22, tex: 'soft_moon_glow', room: 'main' },
      { x: 650, y: 120, scale: 1.7, baseAlpha: 0.22, tex: 'soft_moon_glow', room: 'main' },
      // Soft warm overhead ceiling lights in Mama Odası & Kum Odası
      { x: 480, y: 410, scale: 2.9, baseAlpha: 0.34, tex: 'soft_lamp_glow', room: 'food_room' },
      { x: 920, y: 410, scale: 2.9, baseAlpha: 0.34, tex: 'soft_lamp_glow', room: 'food_room' },
      { x: 520, y: 430, scale: 2.8, baseAlpha: 0.32, tex: 'soft_lamp_glow', room: 'litter_room' },
      { x: 900, y: 430, scale: 2.8, baseAlpha: 0.32, tex: 'soft_lamp_glow', room: 'litter_room' },
    ];

    for (const s of lampSpots) {
      const glow = this.add
        .image(s.x, s.y, s.tex)
        .setScale(s.scale)
        .setAlpha(0)
        .setDepth(926)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.nightLights.push({ sprite: glow, baseAlpha: s.baseAlpha, room: s.room });
    }

    // Dedicated warm golden spotlight glow over the sofa when lounging with cats
    this.couchWarmGlow = this.add
      .image(LAYOUT.sofa.x + 6, LAYOUT.sofa.y - 4, 'soft_lamp_glow')
      .setScale(3.1)
      .setAlpha(0)
      .setDepth(926)
      .setBlendMode(Phaser.BlendModes.ADD);

    // Floating sunlit dust motes (and cozy golden lamp motes at night) in the living room
    this.dustMotes = [];
    for (let i = 0; i < 18; i++) {
      const nightLamp = i >= 12;
      const baseX = nightLamp
        ? i % 2 === 0
          ? Phaser.Math.Between(275, 365)
          : Phaser.Math.Between(745, 845)
        : Phaser.Math.Between(285, 760);
      const baseY = nightLamp
        ? i % 2 === 0
          ? Phaser.Math.Between(145, 250)
          : Phaser.Math.Between(225, 330)
        : Phaser.Math.Between(115, 470);
      const sp = this.add
        .image(baseX, baseY, 'p_circle')
        .setScale(Phaser.Math.FloatBetween(0.16, 0.34))
        .setTint(nightLamp ? 0xffdf88 : 0xfff5c8)
        .setAlpha(0)
        .setDepth(927)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.dustMotes.push({
        sprite: sp,
        baseX,
        baseY,
        phase: Phaser.Math.FloatBetween(0, Math.PI * 2),
        speedX: Phaser.Math.FloatBetween(0.35, 0.75),
        speedY: Phaser.Math.FloatBetween(0.28, 0.6),
        ampX: Phaser.Math.FloatBetween(12, 26),
        ampY: Phaser.Math.FloatBetween(8, 20),
        baseAlpha: nightLamp ? 0.55 : 0.42,
        nightLamp,
      });
    }

    // Subtle warm camera-fixed vignette for cozy storybook framing
    this.vignetteOverlay = this.add
      .image(this.scale.width / 2, this.scale.height / 2, 'soft_vignette')
      .setScrollFactor(0)
      .setDisplaySize(this.scale.width, this.scale.height)
      .setAlpha(0.55)
      .setDepth(928);
  }

  private syncStationCountForHouse(house: HouseState, announceGrowth: boolean): void {
    const needed = getRequiredStationCount(house.cats.length);
    let addedAny = false;

    const ensureType = (type: StationType, room: 'food_room' | 'litter_room', sheet: string, scale: number) => {
      const existing = house.stations.filter((s) => s.type === type);
      for (let i = existing.length; i < needed; i++) {
        this.createStationForHouse(house, `${type}_${i + 1}`, type, room, 500, 400, sheet, scale);
        addedAny = true;
      }
    };

    ensureType('food', 'food_room', 'food_bowl_sheet', 0.3);
    ensureType('water', 'food_room', 'water_bowl_sheet', 0.3);
    ensureType('litter', 'litter_room', 'litter_box_sheet', 0.38);

    this.layoutRoomStationsForHouse(house);

    if (addedAny && announceGrowth) {
      const houseTag = this.secondHouseUnlocked ? `${house.id}. Evde ` : '';
      gameEvents.emit(
        'toast',
        `🎉 ${houseTag}${house.cats.length} kediye ulaştın! Mama Odasına +1 mama & su kabı, Kum Odasına +1 kum kabı eklendi!`,
      );
    }
  }

  private layoutRoomStationsForHouse(house: HouseState): void {
    const foods = house.stations.filter((s) => s.type === 'food');
    const waters = house.stations.filter((s) => s.type === 'water');
    const litters = house.stations.filter((s) => s.type === 'litter');

    const placeRow = (arr: StationEntity[], y: number, minX = 320, maxX = 1120) => {
      const n = arr.length;
      arr.forEach((st, idx) => {
        const x = n === 1 ? (minX + maxX) / 2 : minX + (idx * (maxX - minX)) / (n - 1);
        this.moveStation(st, x, y);
      });
    };

    placeRow(foods, 315);
    placeRow(waters, 580);

    if (litters.length <= 3) {
      placeRow(litters, 440, 350, 1080);
    } else {
      const topRow = litters.slice(0, Math.ceil(litters.length / 2));
      const botRow = litters.slice(Math.ceil(litters.length / 2));
      placeRow(topRow, 320, 350, 1080);
      placeRow(botRow, 585, botRow.length === 2 ? 480 : 350, botRow.length === 2 ? 950 : 1080);
    }
  }

  private moveStation(st: StationEntity, x: number, y: number): void {
    st.x = x;
    st.y = y;
    st.shadow.setPosition(x, y + 22).setDepth(y - 2);
    st.sprite.setPosition(x, y).setDepth(y);
    st.barBg.setPosition(x, y + 46).setDepth(y + 2);
    st.barFill.setPosition(x - 32, y + 46).setDepth(y + 3);
    st.warnBadge.setPosition(x, y - 50);
  }

  private createStationForHouse(
    house: HouseState,
    id: string,
    type: StationType,
    room: 'food_room' | 'litter_room',
    x: number,
    y: number,
    sheetKey: string,
    scale: number,
  ): void {
    const shadowW = type === 'litter' ? 102 : 76;
    const shadowH = type === 'litter' ? 38 : 28;
    const shadow = this.add
      .image(x, y + 22, 'soft_shadow')
      .setDisplaySize(shadowW, shadowH)
      .setAlpha(0.54)
      .setDepth(y - 2)
      .setVisible(false);
    const sprite = this.add.sprite(x, y, sheetKey, 0).setScale(scale).setDepth(y).setVisible(false);
    const barBg = this.add.rectangle(x, y + 46, 68, 10, 0x3c2214).setDepth(y + 2).setVisible(false);
    const barFill = this.add.rectangle(x - 32, y + 46, 64, 6, 0x77b86f).setOrigin(0, 0.5).setDepth(y + 3).setVisible(false);
    const warnText = type === 'food' ? '🍗 Boş!' : type === 'water' ? '💧 Boş!' : '💩 Kirli!';
    const warnBadge = this.add
      .text(x, y - 50, warnText, {
        fontFamily: '"Varela Round", sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#fffaf0',
        backgroundColor: '#d94848',
        padding: { x: 7, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(910)
      .setVisible(false);

    house.stations.push({
      id,
      houseId: house.id,
      type,
      room,
      x,
      y,
      baseScale: scale,
      level: 100,
      shadow,
      sprite,
      barBg,
      barFill,
      warnBadge,
    });
  }

  private buildPlayer(): void {
    this.playerShadow = this.add
      .image(this.playerX, this.playerY + 4, 'soft_shadow')
      .setDisplaySize(54, 22)
      .setAlpha(0.62)
      .setDepth(7);

    const hasIdleAnim = this.anims.exists('player_idle');
    const texKey = hasIdleAnim ? 'player_idle__f000' : 'player_static';
    this.player = this.add.sprite(this.playerX, this.playerY, texKey).setDepth(this.playerY);
    this.applySpriteOriginAndAnim(this.player, hasIdleAnim ? 'player_idle' : null, true, 1);
    this.playerAnim = hasIdleAnim ? 'player_idle' : '';

    this.ownerNameText = this.add
      .text(this.playerX, this.playerY + 12, this.ownerName, {
        fontFamily: '"Lilita One", "Varela Round", sans-serif',
        fontSize: '14px',
        color: '#fff5cf',
        stroke: '#452616',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0)
      .setDepth(860);
  }

  private spawnInitialCats(): void {
    const spots = [
      { x: 350, y: 400 },
      { x: 525, y: 455 },
      { x: 640, y: 550 },
    ];
    INITIAL_CATS.forEach((def, idx) => {
      const s = spots[idx] ?? { x: 420 + idx * 70, y: 420 };
      this.spawnCatInHouse(this.houses[1], { ...def }, s.x, s.y);
    });
  }

  private spawnCatInHouse(house: HouseState, def: CatDefinition, x: number, y: number): CatEntity {
    const shadow = this.add
      .image(x, y + 3, 'soft_shadow')
      .setDisplaySize(58, 22)
      .setAlpha(0.58)
      .setDepth(7);
    const alertRing = this.add
      .circle(x, y - 6, 36, 0xff4d4d, 0.22)
      .setStrokeStyle(3.5, 0xff5252, 0.9)
      .setDepth(8.5)
      .setVisible(false);
    const bMeta = BREED_INFO[def.breed] ?? BREED_INFO.ginger;
    const idleKey = `cat_${bMeta.animBase}_idle`;
    const walkKey = `cat_${bMeta.animBase}_walk`;
    const fallbackTex = `cat_${bMeta.animBase}_static`;

    const startAnim = this.anims.exists(idleKey) ? idleKey : null;
    const texKey = startAnim ? `${startAnim}__f000` : fallbackTex;

    const sprite = this.add.sprite(x, y, texKey).setDepth(y);
    const nameText = this.add
      .text(x, y + 12, def.name, {
        fontFamily: '"Varela Round", sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#fffaf0',
        stroke: '#3c2214',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 0)
      .setDepth(850);

    const moodBubble = this.add
      .text(x, y - 62, '', {
        fontFamily: '"Varela Round", sans-serif',
        fontSize: '18px',
        backgroundColor: 'rgba(255,247,232,0.92)',
        padding: { x: 5, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(920)
      .setVisible(false);

    const initHappy = Phaser.Math.Between(82, 96);
    const cat: CatEntity = {
      def: {
        ...def,
        favoriteToy: def.favoriteToy ?? TOY_ORDER[Phaser.Math.Between(0, TOY_ORDER.length - 1)],
        mischievous: def.mischievous ?? (def.personality === 'playful' || def.personality === 'grumpy'),
      },
      houseId: house.id,
      sprite,
      shadow,
      alertRing,
      nameText,
      moodBubble,
      x,
      y,
      targetX: x + Phaser.Math.Between(-90, 90),
      targetY: y + Phaser.Math.Between(-70, 70),
      hunger: Phaser.Math.Between(78, 96),
      thirst: Phaser.Math.Between(78, 96),
      happiness: initHappy,
      litterNeed: Phaser.Math.Between(10, 35),
      energy: Phaser.Math.Between(65, 95),
      behavior: 'wander',
      stateTimer: Phaser.Math.FloatBetween(1.5, 4.0),
      petCooldown: 0,
      playCooldown: 0,
      freakoutCooldown: 0,
      heldStillTimer: 0,
      stuckTimer: 0,
      freakoutMessTimer: 0,
      curiousTimer: def.personality === 'curious' ? 14 : 28,
      sleepZTimer: 0,
      bedId: null,
      couchSpot: null,
      happinessHistory: [initHappy],
      currentAnim: '',
      facingLeft: false,
    };

    this.applyBreedVisuals(cat, false);
    house.cats.push(cat);
    return cat;
  }

  private applyBreedVisuals(cat: CatEntity, moving: boolean): void {
    const bMeta = BREED_INFO[cat.def.breed] ?? BREED_INFO.ginger;
    const idleKey = `cat_${bMeta.animBase}_idle`;
    const walkKey = `cat_${bMeta.animBase}_walk`;
    // When idle/sleeping, never fall back to the walking animation — use static idle sprite instead
    const desired = moving
      ? this.anims.exists(walkKey)
        ? walkKey
        : this.anims.exists(idleKey)
          ? idleKey
          : null
      : this.anims.exists(idleKey)
        ? idleKey
        : null;

    if (desired && desired !== cat.currentAnim) {
      cat.currentAnim = desired;
      this.applySpriteOriginAndAnim(cat.sprite, desired, true, bMeta.scale);
    } else if (!desired) {
      cat.sprite.anims?.stop();
      cat.currentAnim = '';
      cat.sprite.setTexture(`cat_${bMeta.animBase}_static`);
      cat.sprite.setOrigin(0.5, 0.92);
      cat.sprite.setScale(bMeta.scale);
    }

    if (cat.behavior === 'freakout') {
      cat.sprite.setTint(0xff9c7a);
    } else if (cat.behavior === 'night_mischief') {
      cat.sprite.setTint(0xc8a4ff);
    } else if (bMeta.tint) {
      cat.sprite.setTint(bMeta.tint);
    } else if (cat.def.tint) {
      cat.sprite.setTint(cat.def.tint);
    } else {
      cat.sprite.clearTint();
    }
  }

  private syncPlantVisualsForActiveHouse(): void {
    const house = this.activeHouse;
    for (const p of this.plants) {
      p.knocked = Boolean(house.plantKnocked[p.id]);
      p.sprite.setFrame(p.knocked ? 1 : 0);
      p.warnBadge.setVisible(p.knocked && this.currentRoom === 'main');
    }
  }

  private syncHouseDecor(): void {
    const isH2 = this.activeHouseId === 2;
    const tag = this.secondHouseUnlocked ? `${this.activeHouseId}. EV • ` : '';
    this.housePlaqueText.setText(isH2 ? '🏡 2. EV — Bahçeli Ek Ev' : '🏠 1. EV');
    this.housePlaqueText.setBackgroundColor(isH2 ? '#4f7a53' : '#8f5230');
    this.foodRoomHeaderText.setText(`🍽️ ${tag}MAMA & SU ODASI — Kaplara tıkla, [E] doldur veya [R] hepsini bak`);
    this.litterRoomHeaderText.setText(`🪣 ${tag}KUM ODASI — Kirli kaplara tıkla, [E] temizle veya [R] hepsini bak`);

    // Distinct warm sage garden-home palette for House 2
    if (isH2) {
      this.mainFloor?.setTint(0xe8f0e4);
      this.mainRug?.setTint(0xd7e8d2);
      this.mainCushionSprites.forEach((c) => c.setTint(0xeaf2dc));
    } else {
      this.mainFloor?.clearTint();
      this.mainRug?.clearTint();
      this.mainCushionSprites.forEach((c) => c.clearTint());
    }
  }

  private ensureSubRoomVisitorSlots(): void {
    if (this.subRoomVisitorSlots.length > 0) return;
    for (let i = 0; i < 2; i++) {
      const sprite = this.add
        .image(0, 0, 'cat_ginger_static')
        .setOrigin(0.5, 0.92)
        .setDepth(680)
        .setVisible(false);
      const label = this.add
        .text(0, 0, '', {
          fontFamily: '"Varela Round", sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#fffaf0',
          backgroundColor: 'rgba(69, 38, 22, 0.78)',
          padding: { x: 5, y: 2 },
        })
        .setOrigin(0.5)
        .setDepth(685)
        .setVisible(false);
      this.subRoomVisitorSlots.push({ sprite, label, baseY: 0, phase: i * 1.9 });
    }
  }

  private refreshSubRoomVisitors(): void {
    this.ensureSubRoomVisitorSlots();
    for (const slot of this.subRoomVisitorSlots) {
      slot.sprite.setVisible(false);
      slot.label.setVisible(false);
    }
    if (this.currentRoom === 'main') return;

    const house = this.activeHouse;
    const isFood = this.currentRoom === 'food_room';
    const candidates = isFood
      ? house.cats.filter(
          (c) => c.behavior === 'eat' || c.behavior === 'drink' || c.hunger < 65 || c.thirst < 65,
        )
      : house.cats.filter((c) => c.behavior === 'use_litter' || c.litterNeed > 65);

    const activeStations = house.stations.filter((s) => s.room === this.currentRoom && s.level > 15);
    if (candidates.length === 0 || activeStations.length === 0) return;

    const picked = candidates.slice(0, 2);
    picked.forEach((cat, idx) => {
      const st = activeStations[idx % activeStations.length];
      const slot = this.subRoomVisitorSlots[idx];
      const bMeta = BREED_INFO[cat.def.breed] ?? BREED_INFO.ginger;
      const tex = `cat_${bMeta.animBase}_static`;
      const vx = st.x + (idx % 2 === 0 ? -48 : 48);
      const vy = st.y + 18;
      slot.baseY = vy;
      slot.sprite.setTexture(tex).setPosition(vx, vy).setScale(bMeta.scale * 0.94);
      slot.sprite.setFlipX(idx % 2 === 1);
      if (bMeta.tint) slot.sprite.setTint(bMeta.tint);
      else if (cat.def.tint) slot.sprite.setTint(cat.def.tint);
      else slot.sprite.clearTint();
      slot.sprite.setDepth(st.y + 12).setVisible(true);
      const tag =
        st.type === 'food' ? '🍗' : st.type === 'water' ? '💧' : '🪣';
      slot.label.setText(`${tag} ${cat.def.name}`).setPosition(vx, vy - 56).setDepth(st.y + 14).setVisible(true);
    });
  }

  private applyRoomVisibility(): void {
    const isMain = this.currentRoom === 'main';
    const isFood = this.currentRoom === 'food_room';
    const isLitter = this.currentRoom === 'litter_room';

    const setVis = (list: Phaser.GameObjects.GameObject[], visible: boolean) => {
      for (const obj of list) {
        const vis = obj as unknown as { setVisible?: (v: boolean) => void };
        if (typeof vis.setVisible === 'function') {
          vis.setVisible(visible);
        }
      }
    };

    setVis(this.mainRoomObjs, isMain);
    setVis(this.foodRoomObjs, isFood);
    setVis(this.litterRoomObjs, isLitter);
    this.housePlaqueText.setVisible(isMain && this.secondHouseUnlocked);

    // Show cats and stations only for the active house & current room
    for (const house of [this.houses[1], this.houses[2]]) {
      const isHouseActive = house.id === this.activeHouseId;
      const showCats = isHouseActive && isMain;
      for (const c of house.cats) {
        c.sprite.setVisible(showCats);
        c.shadow.setVisible(showCats);
        c.nameText.setVisible(showCats);
        c.alertRing.setVisible(showCats && (c.behavior === 'freakout' || c.behavior === 'night_mischief'));
        if (!showCats) c.moodBubble.setVisible(false);
      }

      for (const st of house.stations) {
        const showSt = isHouseActive && st.room === this.currentRoom;
        st.shadow.setVisible(showSt);
        st.sprite.setVisible(showSt);
        st.barBg.setVisible(showSt);
        st.barFill.setVisible(showSt);
        st.warnBadge.setVisible(showSt && st.level <= 24);
      }
    }

    // Re-sync extra unlockable cat beds for active house population
    const catCount = this.activeHouse.cats.length;
    for (const b of this.catBeds) {
      if (b.unlockAtCats > 0) {
        const unlocked = isMain && catCount >= b.unlockAtCats;
        b.sprite.setVisible(unlocked);
        const sh = b.sprite.getData('shadowObj') as Phaser.GameObjects.Image | undefined;
        if (sh) sh.setVisible(unlocked);
      }
    }

    // Re-sync conditional badges
    for (const p of this.plants) {
      p.warnBadge.setVisible(isMain && p.knocked);
    }
    if (this.hiddenToy) {
      const showToy = isMain && this.hiddenToy.houseId === this.activeHouseId;
      this.hiddenToy.sprite.setVisible(showToy);
      this.hiddenToy.ring.setVisible(showToy);
    }
    this.doorGlow.setVisible(isMain && this.doorCandidate !== null);
    this.doorBadge.setVisible(isMain && this.doorCandidate !== null);
    this.refreshSubRoomVisitors();
  }

  private getAnimMeta(animKey: string): AnimMeta | null {
    const data = this.cache.json.get(`${animKey}__anims`) as AnimMeta | undefined;
    return data ?? null;
  }

  private applySpriteOriginAndAnim(
    sprite: Phaser.GameObjects.Sprite,
    animKey: string | null,
    playNow: boolean,
    scale = 1,
  ): void {
    if (animKey && this.anims.exists(animKey)) {
      const meta = this.getAnimMeta(animKey);
      const origin = meta?.origin ?? [0.5, 0.92];
      sprite.setOrigin(origin[0], origin[1]);
      sprite.setScale(scale);
      if (playNow) {
        sprite.play(animKey, true);
      }
    } else {
      sprite.setOrigin(0.5, 0.92);
      sprite.setScale(scale);
    }
  }

  private isTypingInInput(): boolean {
    const el = document.activeElement;
    return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'));
  }

  private setupInput(): void {
    const kb = this.input.keyboard!;
    this.cursors = kb.createCursorKeys();
    this.keys = {
      w: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      s: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      d: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      e: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      p: kb.addKey(Phaser.Input.Keyboard.KeyCodes.P),
      esc: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ESC),
    };

    kb.on('keydown-E', () => {
      if (this.isTypingInInput()) return;
      if (this.screen === 'playing' && this.timeSpeed > 0) {
        if (this.isRestingOnCouch) this.standUpFromCouch();
        else this.tryInteractNearest();
      }
    });
    kb.on('keydown-SPACE', () => {
      if (this.isTypingInInput()) return;
      if (this.screen === 'title') gameEvents.emit('request-start-from-title');
      else if (this.screen === 'playing' && this.timeSpeed > 0) {
        if (this.isRestingOnCouch) this.standUpFromCouch();
        else this.tryInteractNearest();
      }
    });
    kb.on('keydown-ENTER', () => {
      if (this.isTypingInInput()) return;
      if (this.screen === 'title') gameEvents.emit('request-start-from-title');
    });
    kb.on('keydown-R', () => {
      if (this.isTypingInInput()) return;
      if (this.screen === 'playing' && this.currentRoom !== 'main') {
        this.startAutoServiceRoom();
      }
    });
    kb.on('keydown-P', () => {
      if (this.isTypingInInput()) return;
      if (this.screen === 'playing' || this.screen === 'paused') this.togglePause();
    });
    kb.on('keydown-H', () => {
      if (this.isTypingInInput()) return;
      if (this.screen === 'help') this.closeHelpModal();
      else if (this.screen === 'playing' || this.screen === 'paused') this.openHelpModal();
    });
    kb.on('keydown-M', () => {
      if (this.isTypingInInput()) return;
      gameEvents.emit('toggle-mute');
    });
    kb.on('keydown-C', () => {
      if (this.isTypingInInput()) return;
      if (this.screen === 'playing' || this.screen === 'paused') {
        gameEvents.emit('request-photo');
      }
    });
    kb.on('keydown-ONE', () => {
      if (this.isTypingInInput()) return;
      if (this.secondHouseUnlocked && (this.screen === 'playing' || this.screen === 'paused')) {
        this.switchHouse(1);
      }
    });
    kb.on('keydown-TWO', () => {
      if (this.isTypingInInput()) return;
      if (this.secondHouseUnlocked && (this.screen === 'playing' || this.screen === 'paused')) {
        this.switchHouse(2);
      }
    });
    kb.on('keydown-ESC', () => {
      if (this.isTypingInInput()) return;
      if (this.screen === 'customize') {
        this.closeCustomizeModal();
      } else if (this.screen === 'journal') {
        this.closeJournalModal();
      } else if (this.screen === 'album') {
        this.closeAlbumModal();
      } else if (this.screen === 'help') {
        this.closeHelpModal();
      } else if (this.screen === 'saveload') {
        this.closeSaveLoadModal();
      } else if (this.screen === 'exit_confirm') {
        this.closeExitConfirmModal();
      } else if (this.screen === 'about') {
        this.closeAboutModal();
      } else if (this.screen === 'playing' && this.isRestingOnCouch) {
        this.standUpFromCouch();
      } else if (this.screen === 'playing' && this.currentRoom !== 'main') {
        this.enterRoom('main');
      } else if (this.screen === 'playing' || this.screen === 'paused') {
        this.togglePause();
      }
    });

    // Keyboard zoom shortcuts (+, -, 0) — work both when playing and when time-paused
    kb.on('keydown-PLUS', () => {
      if (!this.isTypingInInput() && this.screen === 'playing') this.zoomIn();
    });
    kb.on('keydown-MINUS', () => {
      if (!this.isTypingInInput() && this.screen === 'playing') this.zoomOut();
    });
    kb.on('keydown-ZERO', () => {
      if (!this.isTypingInInput() && this.screen === 'playing') this.resetZoom();
    });
    kb.on('keydown-NUMPAD_ADD', () => {
      if (!this.isTypingInInput() && this.screen === 'playing') this.zoomIn();
    });
    kb.on('keydown-NUMPAD_SUBTRACT', () => {
      if (!this.isTypingInInput() && this.screen === 'playing') this.zoomOut();
    });

    // Enable second touch pointer for mobile pinch-to-zoom
    this.input.addPointer(1);

    // Mouse wheel smooth camera zoom in/out
    this.input.on(
      'wheel',
      (
        _pointer: Phaser.Input.Pointer,
        _gameObjects: Phaser.GameObjects.GameObject[],
        _deltaX: number,
        deltaY: number,
      ) => {
        if (this.screen !== 'playing') return;
        const step = deltaY < 0 ? 0.14 : -0.14;
        this.setZoomMult(this.userZoomMult + step);
      },
    );

    // Drag-to-pan (when paused or middle/right mouse button) + two-finger pinch-to-zoom
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.screen !== 'playing') return;

      const p1 = this.input.pointer1;
      const p2 = this.input.pointer2;
      if (p1.isDown && p2.isDown) {
        const dist = Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y);
        if (this.pinchStartDist <= 0) {
          this.pinchStartDist = Math.max(10, dist);
          this.pinchStartZoom = this.userZoomMult;
        } else {
          const ratio = dist / this.pinchStartDist;
          this.setZoomMult(this.pinchStartZoom * ratio);
        }
        return;
      }

      if (this.isPanDragging && pointer.isDown) {
        const cam = this.cameras.main;
        const dx = (this.panDragStartX - pointer.x) / Math.max(0.25, cam.zoom);
        const dy = (this.panDragStartY - pointer.y) / Math.max(0.25, cam.zoom);
        this.panCameraTo(this.panCamStartX + dx, this.panCamStartY + dy);
      }
    });

    this.input.on('pointerup', () => {
      this.isPanDragging = false;
      this.pinchStartDist = 0;
    });

    // Click / Tap to enter rooms, move, or interact (or start drag-pan when paused)
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.screen !== 'playing') return;
      gameAudio.unlockAndStartBgm();

      // Accurate screen-to-world conversion at any camera zoom & scroll position
      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const wx = wp.x;
      const wy = wp.y;

      // Direct left-click on Room Cards / Exit Door always works (even while time is paused!)
      if (!pointer.rightButtonDown() && !pointer.middleButtonDown()) {
        if (this.currentRoom === 'main') {
          if (this.pointInRoomCard(wx, wy, LAYOUT.foodRoomCard)) {
            this.enterRoom('food_room');
            return;
          }
          if (this.pointInRoomCard(wx, wy, LAYOUT.litterRoomCard)) {
            this.enterRoom('litter_room');
            return;
          }
        } else if (Phaser.Math.Distance.Between(wx, wy, LAYOUT.subRoomExit.x, LAYOUT.subRoomExit.y) < 75) {
          this.enterRoom('main');
          return;
        }
      }

      // When time is paused (0x) or right/middle-click, drag pans the camera freely!
      if (this.timeSpeed === 0 || pointer.rightButtonDown() || pointer.middleButtonDown()) {
        const cam = this.cameras.main;
        this.isPanDragging = true;
        this.manualCamPan = true;
        if (this.cameraFollowing) {
          cam.stopFollow();
          this.cameraFollowing = false;
        }
        this.panDragStartX = pointer.x;
        this.panDragStartY = pointer.y;
        this.panCamStartX = cam.scrollX;
        this.panCamStartY = cam.scrollY;
        return;
      }

      // If currently resting on the couch, clicking the sofa stands up; clicking elsewhere stands up & proceeds
      if (this.isRestingOnCouch) {
        const clickedSofa =
          Math.abs(wx - LAYOUT.sofa.x) <= 96 && Math.abs(wy - LAYOUT.sofa.y) <= 46;
        this.standUpFromCouch();
        if (clickedSofa) {
          return;
        }
      }

      // Click on an interactable in the current room (generous touch radius for phones)
      const clicked = this.findInteractableNearPoint(wx, wy, 98);
      if (clicked) {
        let instantRange = INTERACT_RADIUS + 24;
        // If player clicks a freaking-out or mischievous cat, pause it immediately & allow generous calm reach!
        if (clicked.kind === 'cat') {
          const clickedCat = clicked.ref as CatEntity;
          if (clickedCat.behavior === 'freakout' || clickedCat.behavior === 'night_mischief') {
            clickedCat.heldStillTimer = Math.max(clickedCat.heldStillTimer, 6.0);
            instantRange = INTERACT_RADIUS + 56;
          }
        }
        const dist = Phaser.Math.Distance.Between(this.playerX, this.playerY, clicked.x, clicked.y);
        if (dist <= instantRange) {
          this.performInteraction(clicked);
          this.moveGoal = null;
          this.moveMarker.setVisible(false);
        } else {
          this.moveGoal = { x: clicked.x, y: clicked.y, autoInteract: clicked };
          this.moveMarker.setPosition(clicked.x, clicked.y).setVisible(true);
        }
        return;
      }

      // Walk to tapped floor point (cancel any auto-service queue)
      this.autoServiceQueue = [];
      const clampedX = Phaser.Math.Clamp(wx, WALL_THICKNESS + 24, WORLD_WIDTH - WALL_THICKNESS - 24);
      const clampedY = Phaser.Math.Clamp(wy, WALL_THICKNESS + 28, WORLD_HEIGHT - WALL_THICKNESS - 20);
      this.moveGoal = { x: clampedX, y: clampedY };
      this.moveMarker.setPosition(clampedX, clampedY).setVisible(true);
    });
  }

  private panCameraTo(scrollX: number, scrollY: number): void {
    const cam = this.cameras.main;
    const w = this.scale.width;
    const h = this.scale.height;
    const fitsX = this.currentZoom * WORLD_WIDTH <= w + 4;
    const fitsY = this.currentZoom * WORLD_HEIGHT <= h + 4;
    if (fitsX && fitsY) {
      cam.centerOn(WORLD_WIDTH / 2, WORLD_HEIGHT / 2);
      return;
    }
    cam.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    cam.setScroll(scrollX, scrollY);
  }

  private pointInRoomCard(
    px: number,
    py: number,
    card: { x: number; y: number; w: number; h: number },
  ): boolean {
    return (
      px >= card.x - card.w / 2 - 14 &&
      px <= card.x + card.w / 2 &&
      py >= card.y - card.h / 2 &&
      py <= card.y + card.h / 2
    );
  }

  private computeBaseFitZoom(w: number, h: number): number {
    const fitZoom = Math.min(w / WORLD_WIDTH, h / WORLD_HEIGHT);
    const coverZoom = Math.max(w / WORLD_WIDTH, h / WORLD_HEIGHT);
    const isCompact = w <= 900 || h <= 540;
    if (isCompact) {
      return Phaser.Math.Clamp(coverZoom, 0.62, 1.35);
    }
    return Phaser.Math.Clamp(Math.max(fitZoom, Math.min(coverZoom, fitZoom * 1.15)), 0.6, 1.35);
  }

  private computeCouchCloseupZoom(): number {
    const w = Math.max(320, this.scale.width);
    const h = Math.max(240, this.scale.height);
    // Frame roughly a 500x310 world region around the sofa & surrounding rug for a detailed cozy view
    const desired = Math.min(w / 500, h / 310);
    return Phaser.Math.Clamp(desired, this.baseFitZoom * 1.65, this.baseFitZoom * 2.55);
  }

  private applyCameraZoomImmediate(): void {
    const cam = this.cameras.main;
    const w = this.scale.width;
    const h = this.scale.height;
    cam.setSize(w, h);
    cam.setZoom(this.currentZoom);
    if (this.vignetteOverlay) {
      const safeZoom = Math.max(0.35, this.currentZoom);
      this.vignetteOverlay
        .setPosition(w / 2, h / 2)
        .setDisplaySize(Math.ceil(w / safeZoom) + 16, Math.ceil(h / safeZoom) + 16);
    }
    if (this.isRestingOnCouch && this.currentRoom === 'main') {
      if (this.cameraFollowing) {
        cam.stopFollow();
        this.cameraFollowing = false;
      }
      cam.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      return;
    }
    const fitsWholeWorld = this.currentZoom * WORLD_WIDTH <= w + 4 && this.currentZoom * WORLD_HEIGHT <= h + 4;
    if (fitsWholeWorld) {
      if (this.cameraFollowing) {
        cam.stopFollow();
        cam.removeBounds();
        this.cameraFollowing = false;
      }
      this.manualCamPan = false;
      cam.centerOn(WORLD_WIDTH / 2, WORLD_HEIGHT / 2);
    } else if (!this.cameraFollowing && !this.manualCamPan) {
      cam.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      cam.startFollow(this.player, true, 0.14, 0.14);
      this.cameraFollowing = true;
    } else if (this.manualCamPan) {
      cam.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    }
  }

  private updateCameraZoom(dt: number): void {
    const cam = this.cameras.main;
    const w = this.scale.width;
    const h = this.scale.height;

    // Smooth warm golden glow & subtle cozy vignette boost when lounging on the couch
    const showCouchGlow = this.isRestingOnCouch && this.currentRoom === 'main';
    const targetGlow = showCouchGlow ? 0.28 + Math.sin(this.simTimeAccum * 1.9) * 0.04 : 0;
    this.couchGlowAlpha += (targetGlow - this.couchGlowAlpha) * Math.min(1, dt * 4.5);
    if (this.couchWarmGlow) {
      this.couchWarmGlow.setVisible(this.couchGlowAlpha > 0.005 && this.currentRoom === 'main');
      this.couchWarmGlow.setAlpha(this.couchGlowAlpha);
    }
    if (this.vignetteOverlay) {
      const targetVigAlpha = showCouchGlow ? 0.92 : 0.72;
      this.vignetteOverlay.setAlpha(
        this.vignetteOverlay.alpha + (targetVigAlpha - this.vignetteOverlay.alpha) * Math.min(1, dt * 4.0),
      );
    }

    if (showCouchGlow) {
      if (this.cameraFollowing) {
        cam.stopFollow();
        this.cameraFollowing = false;
      }
      const targetZoom = this.computeCouchCloseupZoom();
      const lerpFactor = Math.min(1, dt * 3.8);
      this.currentZoom += (targetZoom - this.currentZoom) * lerpFactor;
      cam.setSize(w, h);
      cam.setZoom(this.currentZoom);
      cam.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

      if (this.vignetteOverlay) {
        const safeZoom = Math.max(0.35, this.currentZoom);
        this.vignetteOverlay
          .setPosition(w / 2, h / 2)
          .setDisplaySize(Math.ceil(w / safeZoom) + 16, Math.ceil(h / safeZoom) + 16);
      }

      if (!this.manualCamPan) {
        const focusX = LAYOUT.sofa.x + 10;
        const focusY = LAYOUT.sofa.y + 12;
        const desiredScrollX = focusX - w / 2;
        const desiredScrollY = focusY - h / 2;
        cam.scrollX += (desiredScrollX - cam.scrollX) * Math.min(1, dt * 4.2);
        cam.scrollY += (desiredScrollY - cam.scrollY) * Math.min(1, dt * 4.2);
      }
      return;
    }

    const target = this.baseFitZoom * this.userZoomMult;
    const diff = target - this.currentZoom;

    if (this.couchCamTransitioningOut) {
      const lerpOut = Math.min(1, dt * 4.6);
      this.currentZoom += diff * lerpOut;
      cam.setSize(w, h);
      cam.setZoom(this.currentZoom);
      if (this.vignetteOverlay) {
        const safeZoom = Math.max(0.35, this.currentZoom);
        this.vignetteOverlay
          .setPosition(w / 2, h / 2)
          .setDisplaySize(Math.ceil(w / safeZoom) + 16, Math.ceil(h / safeZoom) + 16);
      }

      const fitsWholeWorld = target * WORLD_WIDTH <= w + 4 && target * WORLD_HEIGHT <= h + 4;
      const destX = (fitsWholeWorld ? WORLD_WIDTH / 2 : this.playerX) - w / 2;
      const destY = (fitsWholeWorld ? WORLD_HEIGHT / 2 : this.playerY) - h / 2;
      cam.scrollX += (destX - cam.scrollX) * lerpOut;
      cam.scrollY += (destY - cam.scrollY) * lerpOut;

      if (Math.abs(diff) < 0.008 && Math.hypot(destX - cam.scrollX, destY - cam.scrollY) < 4) {
        this.currentZoom = target;
        this.couchCamTransitioningOut = false;
        this.applyCameraZoomImmediate();
      }
      return;
    }

    if (Math.abs(diff) > 0.001) {
      this.currentZoom += diff * Math.min(1, dt * 10);
      this.applyCameraZoomImmediate();
    }
  }

  private setupCameraAndLayout(): void {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    cam.setBackgroundColor('#5c3924');
    this.cameraFollowing = false;

    const applyLayout = (w: number, h: number) => {
      this.baseFitZoom = this.computeBaseFitZoom(w, h);
      this.currentZoom = this.baseFitZoom * this.userZoomMult;
      this.applyCameraZoomImmediate();
    };

    applyLayout(this.scale.width, this.scale.height);
    this.boundOnResize = (size: Phaser.Structs.Size) => {
      applyLayout(size.width, size.height);
    };
    this.scale.on('resize', this.boundOnResize);
  }

  // ---- Main Loop ----

  update(_time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05);
    this.updateCameraZoom(dt);

    if (this.screen === 'title') {
      this.simTimeAccum += dt;
      this.updateCatsAmbient(dt);
      this.updateDustMotes(1, 0);
      return;
    }

    if (this.screen !== 'playing') {
      return;
    }

    // When time-bar is paused (0x), freeze simulation/cats/timers while allowing smooth camera pan & zoom!
    if (this.timeSpeed === 0) {
      if (!this.isTypingInInput()) {
        let panX = 0;
        let panY = 0;
        if (this.cursors.left.isDown || this.keys.a.isDown) panX -= 1;
        if (this.cursors.right.isDown || this.keys.d.isDown) panX += 1;
        if (this.cursors.up.isDown || this.keys.w.isDown) panY -= 1;
        if (this.cursors.down.isDown || this.keys.s.isDown) panY += 1;
        if (panX !== 0 || panY !== 0) {
          const cam = this.cameras.main;
          this.manualCamPan = true;
          if (this.cameraFollowing) {
            cam.stopFollow();
            this.cameraFollowing = false;
          }
          const panSpeed = 420 / Math.max(0.4, cam.zoom);
          this.panCameraTo(cam.scrollX + panX * panSpeed * dt, cam.scrollY + panY * panSpeed * dt);
        }
      }
      return;
    }

    // Substep scaled simulation time so 2x/3x remain rock-solid for collisions & cat AI
    const scaledDt = dt * this.timeSpeed;
    const maxStep = 0.033;
    const substeps = Math.max(1, Math.ceil(scaledDt / maxStep));
    const stepDt = scaledDt / substeps;
    for (let i = 0; i < substeps; i++) {
      this.stepSimulation(stepDt);
      if (this.screen !== 'playing') break;
    }
  }

  private stepSimulation(dt: number): void {
    this.simTimeAccum += dt;
    this.couchRestCooldown = Math.max(0, this.couchRestCooldown - dt);
    this.updateDayNightCycle(dt);
    this.updatePlayerMovement(dt);
    this.updateStations(dt);
    this.updateRoomCards();
    this.updateCats(dt);
    if (this.currentRoom !== 'main') {
      for (const slot of this.subRoomVisitorSlots) {
        if (slot.sprite.visible) {
          const bob = Math.sin(this.simTimeAccum * 5.2 + slot.phase) * 2.2;
          slot.sprite.y = slot.baseY + bob;
        }
      }
    }
    this.updateDoorVisitor(dt);
    this.updateHiddenToy(dt);
    this.updateHygieneAndScore(dt);
    this.updateDailyQuests(dt);
    this.updateNearestHighlight();

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.14) {
      this.hudEmitTimer = 0;
      this.emitHudSnapshot();
    }
  }

  private updateDustMotes(sunAlpha: number, lightIntensity: number): void {
    const isMain = this.currentRoom === 'main';
    const t = this.simTimeAccum;
    for (const m of this.dustMotes) {
      if (!isMain) {
        m.sprite.setVisible(false);
        continue;
      }
      const envAlpha = m.nightLamp ? lightIntensity : sunAlpha;
      const visible = envAlpha > 0.05;
      m.sprite.setVisible(visible);
      if (!visible) continue;
      const nx = m.baseX + Math.sin(t * m.speedX + m.phase) * m.ampX;
      const ny = m.baseY + Math.cos(t * m.speedY + m.phase * 1.3) * m.ampY;
      const twinkle = 0.55 + 0.45 * Math.sin(t * 1.4 + m.phase * 2.1);
      m.sprite.setPosition(nx, ny);
      m.sprite.setAlpha(m.baseAlpha * envAlpha * twinkle);
    }
  }

  private updateDayNightCycle(dt: number): void {
    const prevPhase = this.dayPhase;
    this.dayTime += dt / DAY_CYCLE_SECONDS;

    if (this.dayTime >= 1.0) {
      this.dayTime -= 1.0;
      this.onNewMorning();
    }

    this.dayPhase = getDayPhaseFromDayTime(this.dayTime);

    if (prevPhase !== 'night' && this.dayPhase === 'night') {
      gameEvents.emit('toast', '🌙 Gece oldu! Ev ışıkları yandı, kediler yataklarına gidiyor...');
      this.nightMischiefCooldown = 7;
    } else if (prevPhase !== 'evening' && this.dayPhase === 'evening') {
      gameEvents.emit('toast', '🌅 Akşamüstü çöktü, ev sıcacık bir ışığa büründü.');
    }

    this.updateWindowSkyVisuals();
    this.updateWallClockHands();

    // Smoothly interpolated ambient tint & soft radial indoor lamp lighting (shared pure helper)
    const { overlayColor, overlayAlpha, lightIntensity, sunAlpha } = computeDayNightLighting(
      this.dayPhase,
      this.dayTime,
    );

    this.ambientOverlay.setFillStyle(overlayColor, overlayAlpha);
    const beamBreath = 0.92 + Math.sin(this.simTimeAccum * 1.2) * 0.08;
    this.sunbeamGraphics.setAlpha(this.currentRoom === 'main' ? sunAlpha * beamBreath : 0);
    if (this.vignetteOverlay) {
      this.vignetteOverlay.setAlpha(0.48 + lightIntensity * 0.26);
    }
    this.updateDustMotes(sunAlpha, lightIntensity);

    // Subtle warm breathing shimmer on soft radial lamp pools
    const shimmer = 0.94 + Math.sin(this.simTimeAccum * 2.2) * 0.06;
    for (const pool of this.nightLights) {
      const showInRoom = pool.room === 'all' || pool.room === this.currentRoom;
      pool.sprite.setVisible(showInRoom && lightIntensity > 0.01);
      pool.sprite.setAlpha(pool.baseAlpha * lightIntensity * shimmer);
    }
    for (const bulb of this.lampBulbGlows) {
      bulb.setAlpha(0.12 + 0.72 * lightIntensity * shimmer);
    }

    // Sample happiness history periodically for Kedi Günlüğü (across all houses)
    this.journalSampleTimer += dt;
    if (this.journalSampleTimer >= 8) {
      this.journalSampleTimer = 0;
      for (const c of this.allCats) {
        c.happinessHistory.push(Math.round(c.happiness));
        if (c.happinessHistory.length > 12) c.happinessHistory.shift();
      }
    }

    // Trigger night mischief from mischievous cats during night (suppressed while calmly resting on the couch)
    if (this.dayPhase === 'night' && !this.isRestingOnCouch) {
      this.nightMischiefCooldown -= dt;
      if (this.nightMischiefCooldown <= 0) {
        this.nightMischiefCooldown = 14;
        const candidates = this.activeHouse.cats.filter(
          (c) =>
            c.def.mischievous &&
            c.behavior !== 'freakout' &&
            c.behavior !== 'night_mischief',
        );
        if (candidates.length > 0 && Math.random() < 0.72) {
          const troublemaker = candidates[Phaser.Math.Between(0, candidates.length - 1)];
          this.triggerNightMischief(this.activeHouse, troublemaker);
        }
      }
    } else if (this.dayPhase !== 'night') {
      // Calm any lingering night mischief when morning arrives
      for (const c of this.allCats) {
        if (c.behavior === 'night_mischief') {
          c.behavior = 'wander';
          this.applyBreedVisuals(c, false);
        }
      }
    }
  }

  private onNewMorning(): void {
    // Reward "no_accidents_day" quest if still intact!
    const noAcc = this.quests.find((q) => q.type === 'no_accidents_day');
    if (noAcc && !noAcc.completed && !noAcc.failed) {
      noAcc.progress = 1;
      this.completeQuest(noAcc);
    }

    this.dayNumber += 1;
    this.quests = createDailyQuests(this.dayNumber);
    for (const c of this.allCats) {
      c.happinessHistory = [Math.round(c.happiness)];
    }
    gameAudio.play('door_chime', 0.55);
    gameEvents.emit('toast', `☀️ Günaydın! Gün ${this.dayNumber} başladı, yeni sürpriz görevler geldi!`);
    gameEvents.emit('autosave');
  }

  private triggerNightMischief(house: HouseState, cat: CatEntity): void {
    this.releaseCatBed(house, cat);
    cat.behavior = 'night_mischief';
    cat.stateTimer = 11;
    cat.freakoutMessTimer = 2.4;
    this.pickRandomCatTarget(cat);
    this.applyBreedVisuals(cat, true);
    gameAudio.play('zoomie', 0.75);
    gameAudio.play('meow_angry', 0.55);
    const houseTag = this.secondHouseUnlocked ? `[${house.id}. Ev] ` : '';
    gameEvents.emit('toast', `🌙 ${houseTag}Gece Yaramazlığı! ${cat.def.name} uyandı ve evi karıştırıyor!`);
  }

  private updateCatsAmbient(dt: number): void {
    for (const cat of this.activeHouse.cats) {
      cat.stateTimer -= dt;
      if (cat.stateTimer <= 0) {
        cat.stateTimer = Phaser.Math.FloatBetween(2.0, 4.5);
        this.pickRandomCatTarget(cat);
      }
      this.moveCatToward(cat, cat.targetX, cat.targetY, 62, dt);
    }
  }

  private updatePlayerMovement(dt: number): void {
    let dx = 0;
    let dy = 0;

    if (!this.isTypingInInput()) {
      if (this.cursors.left.isDown || this.keys.a.isDown) dx -= 1;
      if (this.cursors.right.isDown || this.keys.d.isDown) dx += 1;
      if (this.cursors.up.isDown || this.keys.w.isDown) dy -= 1;
      if (this.cursors.down.isDown || this.keys.s.isDown) dy += 1;
    }

    // Hardware gamepad support
    const pads = navigator.getGamepads?.();
    const pad = pads?.[0];
    if (pad) {
      if (Math.abs(pad.axes[0] ?? 0) > 0.22) dx += pad.axes[0];
      if (Math.abs(pad.axes[1] ?? 0) > 0.22) dy += pad.axes[1];
      const aPressed = Boolean(pad.buttons[0]?.pressed);
      if (aPressed && !this.gamepadInteractLatch) {
        if (this.isRestingOnCouch) this.standUpFromCouch();
        else this.tryInteractNearest();
      }
      this.gamepadInteractLatch = aPressed;
    }

    if (this.isRestingOnCouch) {
      if (dx !== 0 || dy !== 0) {
        this.standUpFromCouch();
        return;
      }
      this.couchRestElapsed += dt;
      const breath = 1 + Math.sin(this.simTimeAccum * 2.1) * 0.022;
      const sway = Math.sin(this.simTimeAccum * 1.15) * 0.9;
      if (this.couchRestElapsed > 0.38) {
        this.player.setScale(this.couchLoungeBaseScale, this.couchLoungeBaseScale * breath);
        this.player.setPosition(this.playerX, this.playerY);
      }
      if (this.playerAnim === 'player_lounge' || this.playerAnim === 'player_lounge_static') {
        this.player.setAngle(-12 + sway);
      }
      this.player.setDepth(LAYOUT.sofa.y + 12);
      this.ownerNameText.setPosition(LAYOUT.sofa.x - 36, LAYOUT.sofa.y - 72);

      // Gentle rising steam wisps from the warm teacup
      this.couchSteamTimer -= dt;
      if (this.couchSteamTimer <= 0 && this.currentRoom === 'main') {
        this.couchSteamTimer = Phaser.Math.FloatBetween(0.75, 1.25);
        const wisp = this.add
          .image(LAYOUT.sofa.x - 24 + Phaser.Math.Between(-3, 3), LAYOUT.sofa.y - 16, 'p_puff')
          .setScale(0.22)
          .setAlpha(0.42)
          .setTint(0xfff9ee)
          .setDepth(LAYOUT.sofa.y + 42);
        this.tweens.add({
          targets: wisp,
          x: wisp.x + Phaser.Math.Between(-6, 8),
          y: wisp.y - Phaser.Math.Between(22, 34),
          scale: 0.48,
          alpha: 0,
          duration: 1450,
          ease: 'Sine.easeOut',
          onComplete: () => wisp.destroy(),
        });
      }

      // Cozy floating hearts, purr music notes, and warm happiness sparkles
      this.restParticleTimer -= dt;
      if (this.restParticleTimer <= 0 && this.currentRoom === 'main') {
        this.restParticleTimer = Phaser.Math.FloatBetween(1.5, 2.2);
        const rx = LAYOUT.sofa.x + Phaser.Math.Between(-56, 64);
        const ry = LAYOUT.sofa.y - Phaser.Math.Between(8, 28);
        const roll = Math.random();
        if (roll < 0.45) {
          this.spawnParticles(rx, ry, 'p_heart', 2, 0xff8fab);
        } else if (roll < 0.78) {
          this.spawnParticles(rx, ry, 'p_note', 2, 0xffe082);
        } else {
          this.spawnParticles(rx, ry, 'p_sparkle', 2, 0xfff0a8);
        }
      }

      // Soft periodic purring ambiance while enjoying the couch with cats
      this.couchPurrTimer -= dt;
      if (this.couchPurrTimer <= 0 && this.currentRoom === 'main') {
        this.couchPurrTimer = Phaser.Math.FloatBetween(5.2, 7.4);
        const anyCuddling = this.activeHouse.cats.some((c) => c.behavior === 'couch_cuddle');
        if (anyCuddling) {
          gameAudio.play('purr', 0.36, 0.08, 400);
        }
      }
      return;
    }

    if (dx !== 0 || dy !== 0) {
      this.moveGoal = null;
      this.autoServiceQueue = [];
      this.moveMarker.setVisible(false);
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;
    } else if (this.moveGoal) {
      let isUrgentCatTarget = false;
      // Dynamically track moving cats so click-to-calm/pet never walks to stale coordinates
      if (this.moveGoal.autoInteract?.kind === 'cat') {
        const targetCat = this.moveGoal.autoInteract.ref as CatEntity;
        if (targetCat && targetCat.houseId === this.activeHouseId && this.currentRoom === 'main') {
          this.moveGoal.x = targetCat.x;
          this.moveGoal.y = targetCat.y;
          this.moveGoal.autoInteract.x = targetCat.x;
          this.moveGoal.autoInteract.y = targetCat.y;
          this.moveMarker.setPosition(targetCat.x, targetCat.y);
          if (targetCat.behavior === 'freakout' || targetCat.behavior === 'night_mischief') {
            isUrgentCatTarget = true;
            targetCat.heldStillTimer = Math.max(targetCat.heldStillTimer, 1.5);
          }
        }
      }
      const gx = this.moveGoal.x - this.playerX;
      const gy = this.moveGoal.y - this.playerY;
      const dist = Math.hypot(gx, gy);
      const stopDist = isUrgentCatTarget
        ? INTERACT_RADIUS + 42
        : this.moveGoal.autoInteract
          ? INTERACT_RADIUS * 0.85
          : 12;
      if (dist <= stopDist) {
        const auto = this.moveGoal.autoInteract;
        this.moveGoal = null;
        this.moveMarker.setVisible(false);
        if (auto) {
          this.performInteraction(auto);
        }
      } else {
        dx = gx / dist;
        dy = gy / dist;
      }
    }

    const moving = dx !== 0 || dy !== 0;
    if (moving) {
      // Cancel any in-progress one-shot action animation immediately when the player moves
      if (this.playerActionAnim) {
        this.playerActionAnim = null;
        this.playerActionTimer = 0;
      }
      const prevX = this.playerX;
      const prevY = this.playerY;
      const nextX = Phaser.Math.Clamp(
        this.playerX + dx * PLAYER_SPEED * dt,
        WALL_THICKNESS + 24,
        WORLD_WIDTH - WALL_THICKNESS - 24,
      );
      const nextY = Phaser.Math.Clamp(
        this.playerY + dy * PLAYER_SPEED * dt,
        WALL_THICKNESS + 30,
        WORLD_HEIGHT - WALL_THICKNESS - 18,
      );

      if (!this.hitsFurniture(nextX, this.playerY)) this.playerX = nextX;
      if (!this.hitsFurniture(this.playerX, nextY)) this.playerY = nextY;

      // Gently slide perpendicular around furniture when walking to a clicked target so player never gets stuck
      if (this.moveGoal && Math.hypot(this.playerX - prevX, this.playerY - prevY) < PLAYER_SPEED * dt * 0.25) {
        const slideDist = PLAYER_SPEED * 0.9 * dt;
        const c1x = Phaser.Math.Clamp(
          this.playerX - dy * slideDist,
          WALL_THICKNESS + 24,
          WORLD_WIDTH - WALL_THICKNESS - 24,
        );
        const c1y = Phaser.Math.Clamp(
          this.playerY + dx * slideDist,
          WALL_THICKNESS + 30,
          WORLD_HEIGHT - WALL_THICKNESS - 18,
        );
        const c2x = Phaser.Math.Clamp(
          this.playerX + dy * slideDist,
          WALL_THICKNESS + 24,
          WORLD_WIDTH - WALL_THICKNESS - 24,
        );
        const c2y = Phaser.Math.Clamp(
          this.playerY - dx * slideDist,
          WALL_THICKNESS + 30,
          WORLD_HEIGHT - WALL_THICKNESS - 18,
        );
        if (!this.hitsFurniture(c1x, c1y)) {
          this.playerX = c1x;
          this.playerY = c1y;
        } else if (!this.hitsFurniture(c2x, c2y)) {
          this.playerX = c2x;
          this.playerY = c2y;
        }
      }

      if (Math.abs(dx) > 0.1) {
        this.playerFacingLeft = dx < 0;
      }
    }

    // Tick active one-shot interaction animation (pour food/water, clean litter, pet cat)
    if (!moving && this.playerActionAnim) {
      this.playerActionTimer -= dt;
      if (this.playerActionTimer <= 0) {
        this.playerActionAnim = null;
        this.playerActionTimer = 0;
      }
    }

    this.player.setPosition(this.playerX, this.playerY);
    this.player.setFlipX(this.playerFacingLeft);
    this.player.setDepth(this.playerY);
    this.playerShadow.setPosition(this.playerX, this.playerY + 4);
    this.ownerNameText.setPosition(this.playerX, this.playerY + 12);

    const targetAnim = moving
      ? this.anims.exists('player_walk')
        ? 'player_walk'
        : null
      : this.playerActionAnim && this.anims.exists(this.playerActionAnim)
        ? this.playerActionAnim
        : this.anims.exists('player_idle')
          ? 'player_idle'
          : null;

    if (targetAnim && targetAnim !== this.playerAnim) {
      this.playerAnim = targetAnim;
      this.applySpriteOriginAndAnim(this.player, targetAnim, true, 1);
    }

    const speedMult = this.timeSpeed > 0 ? this.timeSpeed : 1;
    if (moving && this.playerAnim === 'player_walk') {
      const meta = this.getAnimMeta('player_walk');
      const cycle = meta?.cycleSeconds ?? 1.2;
      const stride = meta?.strideHeights ?? 0.9;
      const rate = Phaser.Math.Clamp((PLAYER_SPEED * cycle) / (stride * 106), 0.7, 1.85);
      this.player.anims.timeScale = rate * speedMult;
    } else if (this.player.anims) {
      this.player.anims.timeScale = speedMult;
    }
  }

  private triggerPlayerAction(
    animKey: string,
    targetX: number,
    targetY: number,
    durationSec = 0.9,
    standOffsetX = 52,
    standOffsetY = 14,
  ): void {
    if (this.isRestingOnCouch) return;

    // Choose the side of the target closest to the owner so she never teleports across it
    const standLeft = this.playerX <= targetX;
    const idealX = Phaser.Math.Clamp(
      targetX + (standLeft ? -standOffsetX : standOffsetX),
      WALL_THICKNESS + 28,
      WORLD_WIDTH - WALL_THICKNESS - 28,
    );
    const idealY = Phaser.Math.Clamp(
      targetY + standOffsetY,
      WALL_THICKNESS + 36,
      WORLD_HEIGHT - WALL_THICKNESS - 20,
    );

    // Gently nudge owner into a clean standing position beside the bowl/litter/cat if not blocked
    if (!this.hitsFurniture(idealX, idealY) && Phaser.Math.Distance.Between(this.playerX, this.playerY, idealX, idealY) <= 130) {
      this.playerX = idealX;
      this.playerY = idealY;
    }

    // Face directly toward the target object/cat
    this.playerFacingLeft = targetX < this.playerX;
    this.player.setPosition(this.playerX, this.playerY);
    this.player.setFlipX(this.playerFacingLeft);
    this.player.setDepth(this.playerY);
    this.playerShadow.setPosition(this.playerX, this.playerY + 4);
    this.ownerNameText.setPosition(this.playerX, this.playerY + 12);

    if (this.anims.exists(animKey)) {
      this.playerActionAnim = animKey;
      this.playerActionTimer = durationSec;
      this.playerAnim = animKey;
      this.applySpriteOriginAndAnim(this.player, animKey, false, 1);
      this.player.play(animKey, false);
      if (this.player.anims) {
        this.player.anims.timeScale = this.timeSpeed > 0 ? this.timeSpeed : 1;
      }
    }
  }

  private hitsFurniture(x: number, y: number): boolean {
    if (this.currentRoom !== 'main') {
      // Only block top counter strip in sub-rooms
      return y < WALL_THICKNESS + 76;
    }
    for (const r of this.mainFurnitureBounds) {
      if (r.contains(x, y)) return true;
    }
    return false;
  }

  private updateStations(dt: number): void {
    const restMult = this.isRestingOnCouch ? COUCH_REST_DRAIN_MULT : 1.0;
    const diffCfg = DIFFICULTY_CONFIG[this.difficulty];
    for (const house of this.unlockedHouses) {
      const isActive = house.id === this.activeHouseId;
      const drainMult = (isActive ? 1.0 : 0.6) * restMult;
      for (const st of house.stations) {
        if (st.type === 'water') {
          st.level = Math.max(0, st.level - 0.5 * diffCfg.waterEvapMult * drainMult * dt);
        }

        const frame = st.level > 60 ? 0 : st.level > 22 ? 1 : 2;
        if (st.sprite.frame.name !== String(frame)) {
          st.sprite.setFrame(frame);
        }

        st.barFill.width = Math.max(0, (st.level / 100) * 64);
        const color = st.level > 55 ? 0x77b86f : st.level > 25 ? 0xe8a435 : 0xd94848;
        st.barFill.setFillStyle(color);

        const inRoom = isActive && st.room === this.currentRoom;
        const critical = st.level <= 24;
        st.warnBadge.setVisible(inRoom && critical);
        if (inRoom && critical) {
          st.warnBadge.y = st.y - 50 + Math.sin(this.time.now * 0.008) * 3;
        }
      }
    }
  }

  private updateRoomCards(): void {
    const stations = this.activeHouse.stations;
    const foods = stations.filter((s) => s.type === 'food');
    const waters = stations.filter((s) => s.type === 'water');
    const litters = stations.filter((s) => s.type === 'litter');

    const avg = (arr: StationEntity[]) =>
      arr.length ? arr.reduce((sum, s) => sum + s.level, 0) / arr.length : 100;

    const fAvg = avg(foods);
    const wAvg = avg(waters);
    const lAvg = avg(litters);
    const maxBarW = LAYOUT.foodRoomCard.w - 48;

    // Food room card
    this.foodRoomCardUI.countText.setText(`🍗 ${foods.length} Mama  •  💧 ${waters.length} Su`);
    this.foodRoomCardUI.statusText.setText(`Mama: %${Math.round(fAvg)}   |   Su: %${Math.round(wAvg)}`);
    this.foodRoomCardUI.barFill.width = Math.max(0, (fAvg / 100) * maxBarW);
    this.foodRoomCardUI.barFill.setFillStyle(fAvg > 55 ? 0x77b86f : fAvg > 25 ? 0xe8a435 : 0xd94848);
    if (this.foodRoomCardUI.barFill2) {
      this.foodRoomCardUI.barFill2.width = Math.max(0, (wAvg / 100) * maxBarW);
      this.foodRoomCardUI.barFill2.setFillStyle(wAvg > 55 ? 0x56b2e8 : wAvg > 25 ? 0xe8a435 : 0xd94848);
    }
    const foodWarn = foods.some((s) => s.level <= 24) || waters.some((s) => s.level <= 24);
    this.foodRoomCardUI.warnBadge.setVisible(this.currentRoom === 'main' && foodWarn);
    if (foodWarn) {
      this.foodRoomCardUI.warnBadge.setText(fAvg < wAvg ? '🍗 Mama Azaldı!' : '💧 Su Azaldı!');
    }

    // Litter room card
    this.litterRoomCardUI.countText.setText(`🪣 ${litters.length} Kum Kabı`);
    this.litterRoomCardUI.statusText.setText(`Temizlik Durumu: %${Math.round(lAvg)}`);
    this.litterRoomCardUI.barFill.width = Math.max(0, (lAvg / 100) * maxBarW);
    this.litterRoomCardUI.barFill.setFillStyle(lAvg > 55 ? 0x6ba870 : lAvg > 25 ? 0xe8a435 : 0xd94848);
    const litterWarn = litters.some((s) => s.level <= 24);
    this.litterRoomCardUI.warnBadge.setVisible(this.currentRoom === 'main' && litterWarn);
    if (litterWarn) {
      this.litterRoomCardUI.warnBadge.setText('💩 Kum Kirli!');
    }
  }

  private releaseCatBed(house: HouseState, cat: CatEntity): void {
    if (!cat.bedId) return;
    if (house.bedOccupants[cat.bedId] === cat.def.id) {
      house.bedOccupants[cat.bedId] = null;
    }
    cat.bedId = null;
  }

  private findFreeCatBed(house: HouseState, cat: CatEntity): CatBedEntity | null {
    let best: CatBedEntity | null = null;
    let bestDist = Infinity;
    for (const b of this.catBeds) {
      if (b.unlockAtCats > 0 && house.cats.length < b.unlockAtCats) continue;
      const occ = house.bedOccupants[b.id];
      if (occ !== null && occ !== cat.def.id) continue;
      const d = Phaser.Math.Distance.Between(cat.x, cat.y, b.x, b.y);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }

  private updateCats(dt: number): void {
    for (const house of this.unlockedHouses) {
      this.updateCatsForHouse(house, dt);
    }
  }

  private updateCatsForHouse(house: HouseState, dt: number): void {
    const isActive = house.id === this.activeHouseId;
    const isVisibleMain = isActive && this.currentRoom === 'main';
    // Background house simulates at a slightly gentler rate so player has time to switch
    const drainMult = isActive ? 1.0 : 0.6;
    const restDrainMult = this.isRestingOnCouch ? COUCH_REST_DRAIN_MULT : 1.0;
    const diffCfg = DIFFICULTY_CONFIG[this.difficulty];

    let decayMult = 1.0;
    for (const toyId of this.unlockedToys) {
      decayMult = Math.min(decayMult, TOY_INFO[toyId].decayMult);
    }

    const isNight = this.dayPhase === 'night' || this.dayPhase === 'evening';

    for (const cat of house.cats) {
      cat.petCooldown = Math.max(0, cat.petCooldown - dt);
      cat.playCooldown = Math.max(0, cat.playCooldown - dt);
      cat.freakoutCooldown = Math.max(0, cat.freakoutCooldown - dt);
      cat.heldStillTimer = Math.max(0, cat.heldStillTimer - dt);

      const grumpyFactor = cat.def.personality === 'grumpy' ? 1.25 : 1.0;
      const sleepDrain = cat.behavior === 'sleep' || cat.behavior === 'couch_cuddle' ? 0.35 : 1.0;
      const effectiveDrain = this.isRestingOnCouch ? restDrainMult : sleepDrain * drainMult;

      cat.hunger = Math.max(0, cat.hunger - 1.45 * diffCfg.needRateMult * grumpyFactor * effectiveDrain * dt);
      cat.thirst = Math.max(0, cat.thirst - 1.65 * diffCfg.needRateMult * grumpyFactor * effectiveDrain * dt);
      if (this.isRestingOnCouch) {
        const cuddleBonus =
          cat.behavior === 'couch_cuddle'
            ? 4.2 + (cat.def.personality === 'affectionate' ? 1.0 : 0)
            : cat.behavior === 'go_couch'
              ? 1.8
              : 1.5;
        cat.happiness = Math.min(100, cat.happiness + cuddleBonus * dt);
      } else {
        cat.happiness = Math.max(0, cat.happiness - 1.25 * decayMult * grumpyFactor * sleepDrain * drainMult * dt);
      }
      cat.litterNeed = Math.min(100, cat.litterNeed + 1.3 * diffCfg.needRateMult * effectiveDrain * dt);

      // Energy drains faster at night or for sleepy cats
      if (cat.behavior === 'sleep' || cat.behavior === 'couch_cuddle') {
        cat.energy = Math.min(100, cat.energy + 9.5 * dt);
      } else {
        const energyRate = (isNight ? 3.8 : 1.4) * (cat.def.personality === 'sleepy' ? 1.5 : 1.0);
        cat.energy = Math.max(0, cat.energy - energyRate * restDrainMult * dt);
      }

      // Curious cats in the active house reveal hidden toys!
      if (
        isActive &&
        !this.isRestingOnCouch &&
        this.unlockedToys.length < TOY_ORDER.length &&
        !this.hiddenToy &&
        cat.behavior !== 'freakout' &&
        cat.behavior !== 'sleep'
      ) {
        cat.curiousTimer -= dt;
        if (cat.curiousTimer <= 0 && this.hiddenToyCooldown <= 0) {
          cat.curiousTimer = cat.def.personality === 'curious' ? 22 : 42;
          this.spawnHiddenToyNear(cat);
        }
      }

      // Check for Freakout ("Tırlama") trigger (suppressed while calmly resting on the couch!)
      const neglected =
        cat.hunger <= 8 ||
        cat.thirst <= 8 ||
        cat.happiness <= 10 ||
        (cat.litterNeed >= 95 && this.getBestStationForHouse(house, 'litter') === null);

      if (!this.isRestingOnCouch && neglected && cat.behavior !== 'freakout' && cat.freakoutCooldown <= 0) {
        this.triggerCatFreakout(house, cat);
      }

      // Update urgent alert ring visual
      const showAlertRing = isVisibleMain && (cat.behavior === 'freakout' || cat.behavior === 'night_mischief');
      cat.alertRing.setVisible(showAlertRing);
      if (showAlertRing) {
        const isMischief = cat.behavior === 'night_mischief';
        const readyToCalm =
          cat.heldStillTimer > 0 ||
          Phaser.Math.Distance.Between(this.playerX, this.playerY, cat.x, cat.y) <= INTERACT_RADIUS + 62;
        const pulse = 1 + Math.sin(this.time.now * 0.01) * 0.18;
        cat.alertRing.setPosition(cat.x, cat.y - 6);
        cat.alertRing.setScale(pulse);
        if (readyToCalm) {
          cat.alertRing.setFillStyle(0xffd166, 0.28);
          cat.alertRing.setStrokeStyle(4, 0xffe699, 0.96);
        } else {
          cat.alertRing.setFillStyle(isMischief ? 0xa374ff : 0xff4d4d, 0.22);
          cat.alertRing.setStrokeStyle(3.5, isMischief ? 0xc8a4ff : 0xff5252, 0.92);
        }
      }

      // Behavior state machine
      if (cat.behavior === 'go_couch') {
        if (!this.isRestingOnCouch || !cat.couchSpot) {
          cat.couchSpot = null;
          cat.behavior = 'wander';
          this.pickRandomCatTarget(cat);
        } else {
          const arrived = this.moveCatTowardCouch(cat, cat.couchSpot, 132, dt);
          if (arrived) {
            cat.behavior = 'couch_cuddle';
            cat.x = cat.couchSpot.x;
            cat.y = cat.couchSpot.y;
            cat.sleepZTimer = Phaser.Math.FloatBetween(0.7, 2.0);
            const bMeta = BREED_INFO[cat.def.breed] ?? BREED_INFO.ginger;
            const cuddleTex = `cat_cuddle_${bMeta.animBase}`;
            if (this.textures.exists(cuddleTex)) {
              cat.sprite.anims?.stop();
              cat.currentAnim = 'couch_cuddle';
              cat.sprite.setTexture(cuddleTex);
              cat.sprite.setOrigin(0.5, 0.82);
              cat.sprite.setFlipX(cat.x > LAYOUT.sofa.x + 28);
              if (bMeta.tint) cat.sprite.setTint(bMeta.tint);
              else if (cat.def.tint) cat.sprite.setTint(cat.def.tint);
              else cat.sprite.clearTint();
            } else {
              this.syncCatVisual(cat, false, 0);
            }
            if (cat.couchSpot.onCouch) {
              cat.sprite.setDepth(LAYOUT.sofa.y + cat.couchSpot.depthOffset);
              cat.shadow.setVisible(false);
            }
            if (isVisibleMain) {
              this.spawnParticles(cat.x, cat.y - 18, 'p_heart', 5, 0xff8fab);
              this.spawnParticles(cat.x, cat.y - 22, 'p_sparkle', 3, 0xffe49c);
              this.spawnFloatingText(cat.x, cat.y - 34, 'Mırr~ ❤️', '#fff8d6', '#6e4228');
            }
          }
        }
      } else if (cat.behavior === 'couch_cuddle') {
        if (!this.isRestingOnCouch || !cat.couchSpot) {
          cat.couchSpot = null;
          cat.sprite.setAngle(0);
          cat.currentAnim = '';
          cat.behavior = 'wander';
          this.pickRandomCatTarget(cat);
        } else {
          cat.x = cat.couchSpot.x;
          cat.y = cat.couchSpot.y;
          const bMeta = BREED_INFO[cat.def.breed] ?? BREED_INFO.ginger;
          const phase = cat.x * 0.07 + cat.y * 0.05;
          const breath = 1 + Math.sin(this.simTimeAccum * 2.5 + phase) * 0.042;
          // Periodic gentle happy knead / purr wiggle wave
          const kneadWave = Math.max(0, Math.sin(this.simTimeAccum * 0.85 + phase));
          const kneadAngle = kneadWave > 0.65 ? Math.sin(this.simTimeAccum * 7.5 + phase) * 2.6 : 0;

          const usingCuddleSprite = cat.currentAnim === 'couch_cuddle';
          const baseScale = usingCuddleSprite ? 0.24 * bMeta.scale : bMeta.scale * 0.92;
          cat.sprite.setPosition(cat.x, cat.y);
          cat.sprite.setScale(baseScale * (2 - breath * 0.5 - 0.5), baseScale * breath);
          cat.sprite.setAngle(kneadAngle);
          cat.sprite.setDepth(
            cat.couchSpot.onCouch ? LAYOUT.sofa.y + cat.couchSpot.depthOffset : cat.y,
          );
          cat.shadow.setVisible(isVisibleMain && !cat.couchSpot.onCouch);
          if (!cat.couchSpot.onCouch) {
            cat.shadow.setPosition(cat.x, cat.y + 3);
            cat.shadow.setDisplaySize(54, 20);
          }
          cat.nameText.setPosition(cat.x, cat.y + 8);
          cat.moodBubble.setPosition(cat.x, cat.y - 44);

          cat.sleepZTimer -= dt;
          if (cat.sleepZTimer <= 0 && isVisibleMain) {
            cat.sleepZTimer = Phaser.Math.FloatBetween(2.0, 3.4);
            const roll = Math.random();
            if (roll < 0.34) {
              this.spawnParticles(cat.x, cat.y - 22, 'p_heart', 2, 0xff8fab);
              this.spawnFloatingText(cat.x + 6, cat.y - 30, '❤️', '#fff8d6', '#6e4228');
            } else if (roll < 0.62) {
              this.spawnParticles(cat.x, cat.y - 22, 'p_note', 2, 0xffe082);
              this.spawnFloatingText(cat.x + 8, cat.y - 30, 'Mırr~ ♪', '#fff5cf', '#6e4228');
            } else if (roll < 0.84) {
              this.spawnParticles(cat.x, cat.y - 20, 'p_sparkle', 2, 0xfff0a8);
              this.spawnFloatingText(cat.x + 6, cat.y - 30, '+Mutluluk ✨', '#ffe89e', '#5c3318');
            } else {
              this.spawnFloatingText(cat.x + 8, cat.y - 30, 'Zzz', '#fff8d6', '#6e4228');
            }
          }
        }
      } else if (cat.behavior === 'freakout') {
        this.updateCatFreakout(house, cat, dt);
      } else if (cat.behavior === 'night_mischief') {
        this.updateCatNightMischief(house, cat, dt);
      } else if (cat.behavior === 'happy') {
        cat.stateTimer -= dt;
        this.syncCatVisual(cat, false, 0);
        if (cat.stateTimer <= 0) {
          cat.behavior = 'wander';
          cat.stateTimer = Phaser.Math.FloatBetween(1.8, 3.6);
          this.pickRandomCatTarget(cat);
        }
      } else if (cat.behavior === 'eat' || cat.behavior === 'drink' || cat.behavior === 'use_litter') {
        cat.stateTimer -= dt;
        if (cat.stateTimer <= 0) {
          cat.behavior = 'wander';
          cat.stateTimer = Phaser.Math.FloatBetween(1.8, 3.8);
          this.pickRandomCatTarget(cat);
        }
      } else if (cat.behavior === 'go_sleep') {
        const bed = this.catBeds.find((b) => b.id === cat.bedId);
        if (!bed) {
          cat.behavior = 'wander';
          this.pickRandomCatTarget(cat);
        } else {
          const arrived = this.moveCatToward(cat, bed.x, bed.y + 4, 84, dt);
          if (arrived) {
            cat.behavior = 'sleep';
            cat.stateTimer = isNight ? Phaser.Math.FloatBetween(10, 16) : Phaser.Math.FloatBetween(5.5, 9.0);
            cat.sleepZTimer = 0.6;
            cat.x = bed.x;
            cat.y = bed.y + 4;
            this.syncCatVisual(cat, false, 0);
          }
        }
      } else if (cat.behavior === 'sleep') {
        cat.stateTimer -= dt;
        cat.happiness = Math.min(100, cat.happiness + (cat.def.personality === 'sleepy' ? 1.4 : 0.9) * dt);

        // Gentle curled-up breathing animation + floating Zzz
        const bMeta = BREED_INFO[cat.def.breed] ?? BREED_INFO.ginger;
        const breath = 1 + Math.sin(this.time.now * 0.004 + cat.x) * 0.035;
        cat.sprite.setScale(bMeta.scale * 0.96, bMeta.scale * 0.88 * breath);
        cat.sleepZTimer -= dt;
        if (cat.sleepZTimer <= 0 && isVisibleMain) {
          cat.sleepZTimer = 1.9;
          this.spawnFloatingText(cat.x + 12, cat.y - 36, 'Zzz', '#fff8d6', '#4a3269');
        }

        const urgentNeed = !this.isRestingOnCouch && (cat.hunger < 38 || cat.thirst < 38 || cat.litterNeed > 82);
        if (
          !this.isRestingOnCouch &&
          (urgentNeed || (cat.stateTimer <= 0 && !isNight) || (cat.energy >= 98 && !isNight))
        ) {
          this.releaseCatBed(house, cat);
          cat.sprite.setScale(bMeta.scale);
          cat.behavior = 'wander';
          this.pickRandomCatTarget(cat);
        }
      } else {
        // While player is resting on the couch, any remaining cats calmly curl up & rest in place
        if (this.isRestingOnCouch) {
          cat.behavior = 'sleep';
          cat.stateTimer = 999;
          cat.sleepZTimer = Phaser.Math.FloatBetween(1.0, 2.6);
          this.syncCatVisual(cat, false, 0);
          this.updateCatMoodBubble(cat);
          continue;
        }
        // Decide next goal based on needs
        cat.stateTimer -= dt;

        // 1. Hungry -> walk to Mama Odası doorway & eat from best food bowl
        if (cat.hunger < 55) {
          const bowl = this.getBestStationForHouse(house, 'food');
          if (bowl) {
            const doorX = LAYOUT.foodRoomCard.x - LAYOUT.foodRoomCard.w / 2 - 26;
            const doorY = LAYOUT.foodRoomCard.y;
            const arrived = this.moveCatToward(cat, doorX, doorY, 96, dt);
            if (arrived) {
              bowl.level = Math.max(0, bowl.level - 26 * diffCfg.stationUseMult);
              cat.hunger = Math.min(100, cat.hunger + 48);
              cat.behavior = 'eat';
              cat.stateTimer = 2.0;
              if (isVisibleMain) {
                this.spawnParticles(doorX + 10, doorY - 12, 'p_circle', 5, 0xb87333);
              }
            }
            this.updateCatMoodBubble(cat);
            continue;
          }
        }

        // 2. Thirsty -> walk to Mama Odası doorway & drink from best water bowl
        if (cat.thirst < 55) {
          const bowl = this.getBestStationForHouse(house, 'water');
          if (bowl) {
            const doorX = LAYOUT.foodRoomCard.x - LAYOUT.foodRoomCard.w / 2 - 26;
            const doorY = LAYOUT.foodRoomCard.y + 22;
            const arrived = this.moveCatToward(cat, doorX, doorY, 96, dt);
            if (arrived) {
              bowl.level = Math.max(0, bowl.level - 24 * diffCfg.stationUseMult);
              cat.thirst = Math.min(100, cat.thirst + 50);
              cat.behavior = 'drink';
              cat.stateTimer = 1.8;
              if (isVisibleMain) {
                this.spawnParticles(doorX + 10, doorY - 12, 'p_circle', 5, 0x66c2ff);
              }
            }
            this.updateCatMoodBubble(cat);
            continue;
          }
        }

        // 3. Litter need -> walk to Kum Odası doorway & use cleanest litter box
        if (cat.litterNeed > 72) {
          const box = this.getBestStationForHouse(house, 'litter');
          if (box) {
            const doorX = LAYOUT.litterRoomCard.x - LAYOUT.litterRoomCard.w / 2 - 26;
            const doorY = LAYOUT.litterRoomCard.y;
            const arrived = this.moveCatToward(cat, doorX, doorY, 98, dt);
            if (arrived) {
              box.level = Math.max(0, box.level - 32 * diffCfg.stationUseMult);
              cat.litterNeed = 0;
              cat.behavior = 'use_litter';
              cat.stateTimer = 2.0;
              if (isVisibleMain) {
                this.spawnParticles(doorX + 10, doorY - 8, 'p_circle', 6, 0xd8c39e);
              }
            }
            this.updateCatMoodBubble(cat);
            continue;
          }
        }

        // 4. Sleepy or nighttime -> head to an available Cat Bed!
        const wantsBed =
          cat.energy < 36 ||
          (isNight && !cat.def.mischievous && cat.energy < 78) ||
          (isNight && cat.energy < 55);
        if (wantsBed && cat.hunger > 45 && cat.thirst > 45) {
          const bed = this.findFreeCatBed(house, cat);
          if (bed) {
            house.bedOccupants[bed.id] = cat.def.id;
            cat.bedId = bed.id;
            cat.behavior = 'go_sleep';
            this.updateCatMoodBubble(cat);
            continue;
          }
        }

        // 5. Normal wandering
        const arrived = this.moveCatToward(cat, cat.targetX, cat.targetY, 74, dt);
        if (arrived || cat.stateTimer <= 0) {
          if (Math.random() < 0.3 && cat.hunger > 55 && cat.thirst > 55) {
            const bed = this.findFreeCatBed(house, cat);
            if (bed) {
              house.bedOccupants[bed.id] = cat.def.id;
              cat.bedId = bed.id;
              cat.behavior = 'go_sleep';
            } else {
              cat.behavior = 'sleep';
              cat.stateTimer = Phaser.Math.FloatBetween(3.5, 5.5);
            }
          } else {
            cat.behavior = 'wander';
            cat.stateTimer = Phaser.Math.FloatBetween(2.2, 4.5);
            this.pickRandomCatTarget(cat);
          }
        }
      }

      this.updateCatMoodBubble(cat);
    }
  }

  private calmCat(house: HouseState, cat: CatEntity): void {
    if (cat.behavior !== 'freakout' && cat.behavior !== 'night_mischief') return;
    const wasNight = cat.behavior === 'night_mischief';
    this.incrementPetQuest();
    this.incrementQuest('calm_cat');

    cat.behavior = 'happy';
    cat.stateTimer = 2.4;
    cat.freakoutCooldown = 28;
    cat.heldStillTimer = 0;
    cat.happiness = Math.min(100, cat.happiness + 50);
    // Generous relief buffer so a calmed cat never re-freaks while player refills bowls/litter
    cat.hunger = Math.max(cat.hunger, 38);
    cat.thirst = Math.max(cat.thirst, 38);
    cat.litterNeed = Math.min(cat.litterNeed, 55);
    cat.alertRing.setVisible(false);
    house.hygiene = Math.min(100, house.hygiene + 8);
    this.applyBreedVisuals(cat, false);

    if (this.moveGoal?.autoInteract?.ref === cat) {
      this.moveGoal = null;
      this.moveMarker.setVisible(false);
    }

    gameAudio.play('purr', 0.85);
    this.spawnParticles(cat.x, cat.y - 24, 'p_heart', 10, 0xff6b8b);
    this.addScore(
      wasNight ? 40 : 30,
      cat.x,
      cat.y - 45,
      wasNight ? `+40 🌙 ${cat.def.name} Yatıştı!` : `+30 ${cat.def.name} Sakinleşti!`,
    );
    this.emitHudSnapshot();
  }

  private triggerCatFreakout(house: HouseState, cat: CatEntity): void {
    this.releaseCatBed(house, cat);
    cat.behavior = 'freakout';
    cat.stateTimer = 14.0;
    cat.freakoutMessTimer = 3.8;
    cat.heldStillTimer = 0;
    this.pickRandomCatTarget(cat);
    this.applyBreedVisuals(cat, true);
    this.markAccidentFailed();

    const isVisibleMain = house.id === this.activeHouseId && this.currentRoom === 'main';
    gameAudio.play('meow_angry', isVisibleMain ? 0.8 : 0.45);
    gameAudio.play('zoomie', isVisibleMain ? 0.75 : 0.4);
    if (isVisibleMain) {
      this.deductScore(15, cat.x, cat.y - 48, `-15 ${cat.def.name} Tırladı!`);
    } else {
      this.score = Math.max(0, this.score - 15);
    }
    // Forgiving hygiene impact so a single freakout never instantly ends the run
    house.hygiene = Math.max(0, house.hygiene - 2);
    const houseTag = this.secondHouseUnlocked ? `[${house.id}. Ev] ` : '';
    gameEvents.emit('toast', `⚠️ ${houseTag}${cat.def.name} tırladı! Yanına yaklaş, tıkla veya bildirime dokun!`);
    this.emitHudSnapshot();
  }

  private updateCatFreakout(house: HouseState, cat: CatEntity, dt: number): void {
    const isVisibleMain = house.id === this.activeHouseId && this.currentRoom === 'main';
    cat.stateTimer -= dt;
    cat.freakoutMessTimer -= dt;

    const distToPlayer = isVisibleMain
      ? Phaser.Math.Distance.Between(this.playerX, this.playerY, cat.x, cat.y)
      : Infinity;

    // Auto-calm on close contact (chasing down & hugging the cat works naturally!)
    if (isVisibleMain && distToPlayer <= 66) {
      this.calmCat(house, cat);
      return;
    }

    // Stop running away as soon as the player approaches or clicks/teleports to the cat!
    const playerClose = isVisibleMain && distToPlayer <= INTERACT_RADIUS + 62;

    if (playerClose || cat.heldStillTimer > 0) {
      cat.facingLeft = this.playerX < cat.x;
      this.syncCatVisual(cat, false, 0);
    } else {
      const arrived = this.moveCatToward(cat, cat.targetX, cat.targetY, 128, dt);
      if (arrived || Math.random() < 0.008) {
        this.pickRandomCatTarget(cat);
        if (isVisibleMain) {
          this.spawnParticles(cat.x, cat.y, 'p_circle', 3, 0xe8d9c0);
        }
      }
      this.checkCatKnockPlants(house, cat);
    }

    if (cat.freakoutMessTimer <= 0) {
      cat.freakoutMessTimer = 4.5;
      if (!playerClose && cat.heldStillTimer <= 0) {
        house.hygiene = Math.max(0, house.hygiene - (house.id === this.activeHouseId ? 1.2 : 0.6));
        if (isVisibleMain) {
          this.spawnParticles(cat.x, cat.y, 'p_circle', 5, 0xd8c39e);
        }
      }
    }

    if (cat.stateTimer <= 0) {
      cat.behavior = 'wander';
      cat.freakoutCooldown = 22;
      cat.happiness = Math.max(cat.happiness, 36);
      cat.alertRing.setVisible(false);
      this.applyBreedVisuals(cat, false);
    }
  }

  private updateCatNightMischief(house: HouseState, cat: CatEntity, dt: number): void {
    const isVisibleMain = house.id === this.activeHouseId && this.currentRoom === 'main';
    cat.stateTimer -= dt;
    cat.freakoutMessTimer -= dt;

    const distToPlayer = isVisibleMain
      ? Phaser.Math.Distance.Between(this.playerX, this.playerY, cat.x, cat.y)
      : Infinity;

    // Auto-calm on close contact
    if (isVisibleMain && distToPlayer <= 66) {
      this.calmCat(house, cat);
      return;
    }

    const playerClose = isVisibleMain && distToPlayer <= INTERACT_RADIUS + 62;

    if (playerClose || cat.heldStillTimer > 0) {
      cat.facingLeft = this.playerX < cat.x;
      this.syncCatVisual(cat, false, 0);
    } else {
      const arrived = this.moveCatToward(cat, cat.targetX, cat.targetY, 120, dt);
      if (arrived || Math.random() < 0.008) {
        this.pickRandomCatTarget(cat);
        if (isVisibleMain) {
          this.spawnParticles(cat.x, cat.y, 'p_star', 3, 0xc8a4ff);
        }
      }
      this.checkCatKnockPlants(house, cat);
    }

    if (cat.freakoutMessTimer <= 0) {
      cat.freakoutMessTimer = 4.6;
      if (!playerClose && cat.heldStillTimer <= 0) {
        house.hygiene = Math.max(0, house.hygiene - 0.9);
      }
    }

    if (cat.stateTimer <= 0) {
      cat.behavior = 'wander';
      cat.alertRing.setVisible(false);
      this.applyBreedVisuals(cat, false);
    }
  }

  private checkCatKnockPlants(house: HouseState, cat: CatEntity): void {
    const isActive = house.id === this.activeHouseId;
    for (const p of this.plants) {
      if (!house.plantKnocked[p.id] && Phaser.Math.Distance.Between(cat.x, cat.y, p.x, p.y) < 54) {
        house.plantKnocked[p.id] = true;
        if (isActive) {
          p.knocked = true;
          p.sprite.setFrame(1);
          p.warnBadge.setVisible(this.currentRoom === 'main');
        }
        this.markAccidentFailed();
        gameAudio.play('crash', isActive ? 0.85 : 0.45);
        house.hygiene = Math.max(0, house.hygiene - 6);
        if (isActive && this.currentRoom === 'main') {
          this.deductScore(15, p.x, p.y - 40, '-15 Saksı Devrildi!');
          this.spawnParticles(p.x, p.y, 'p_circle', 10, 0x6e472b);
          this.cameras.main.shake(160, 0.004);
        } else {
          this.score = Math.max(0, this.score - 15);
          const houseTag = this.secondHouseUnlocked ? `[${house.id}. Ev] ` : '';
          gameEvents.emit('toast', `💥 ${houseTag}${cat.def.name} Ana Odada bir saksı devirdi!`);
        }
      }
    }
  }

  private markAccidentFailed(): void {
    const q = this.quests.find((item) => item.type === 'no_accidents_day');
    if (q && !q.completed) {
      q.failed = true;
    }
  }

  private moveCatToward(cat: CatEntity, tx: number, ty: number, speed: number, dt: number): boolean {
    const dx = tx - cat.x;
    const dy = ty - cat.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 10) {
      cat.stuckTimer = 0;
      this.syncCatVisual(cat, false, 0);
      return true;
    }

    const prevX = cat.x;
    const prevY = cat.y;
    const vx = (dx / dist) * speed;
    const vy = (dy / dist) * speed;
    const nx = Phaser.Math.Clamp(cat.x + vx * dt, WALL_THICKNESS + 36, 865);
    const ny = Phaser.Math.Clamp(cat.y + vy * dt, WALL_THICKNESS + 44, WORLD_HEIGHT - WALL_THICKNESS - 30);

    // Check against main-room furniture only
    const hitsMain = (cx: number, cy: number) => this.mainFurnitureBounds.some((r) => r.contains(cx, cy));
    if (!hitsMain(nx, cat.y)) cat.x = nx;
    if (!hitsMain(cat.x, ny)) cat.y = ny;

    // Detect if blocked by furniture and gently slide perpendicular so cats never get stuck
    const moved = Math.hypot(cat.x - prevX, cat.y - prevY);
    if (moved < speed * dt * 0.2) {
      cat.stuckTimer += dt;
      const perpX = (-dy / dist) * speed * 0.85 * dt;
      const perpY = (dx / dist) * speed * 0.85 * dt;
      const sx = Phaser.Math.Clamp(cat.x + perpX, WALL_THICKNESS + 36, 865);
      const sy = Phaser.Math.Clamp(cat.y + perpY, WALL_THICKNESS + 44, WORLD_HEIGHT - WALL_THICKNESS - 30);
      if (!hitsMain(sx, cat.y)) cat.x = sx;
      if (!hitsMain(cat.x, sy)) cat.y = sy;
      if (cat.stuckTimer > 0.7 && (cat.behavior === 'wander' || cat.behavior === 'freakout' || cat.behavior === 'night_mischief')) {
        cat.stuckTimer = 0;
        this.pickRandomCatTarget(cat);
      }
    } else {
      cat.stuckTimer = 0;
    }

    if (Math.abs(vx) > 4) {
      cat.facingLeft = vx < 0;
    }
    this.syncCatVisual(cat, true, speed);
    return false;
  }

  private moveCatTowardCouch(cat: CatEntity, spot: CouchSpot, speed: number, dt: number): boolean {
    const dx = spot.x - cat.x;
    const dy = spot.y - cat.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 10) {
      cat.x = spot.x;
      cat.y = spot.y;
      this.syncCatVisual(cat, false, 0);
      return true;
    }

    const prevX = cat.x;
    const prevY = cat.y;
    const vx = (dx / dist) * speed;
    const vy = (dy / dist) * speed;
    const nx = Phaser.Math.Clamp(cat.x + vx * dt, WALL_THICKNESS + 36, 865);
    const ny = Phaser.Math.Clamp(cat.y + vy * dt, WALL_THICKNESS + 44, WORLD_HEIGHT - WALL_THICKNESS - 30);

    // Ignore the sofa (0) and low coffee table (1) so cats can hop straight over onto the couch!
    const hitsOtherFurniture = (cx: number, cy: number) =>
      this.mainFurnitureBounds.some((r, idx) => idx > 1 && r.contains(cx, cy));

    if (!hitsOtherFurniture(nx, cat.y)) cat.x = nx;
    if (!hitsOtherFurniture(cat.x, ny)) cat.y = ny;

    // Slide smoothly around coffee table or other furniture on the way to the couch
    if (Math.hypot(cat.x - prevX, cat.y - prevY) < speed * dt * 0.25) {
      const side = cat.x <= spot.x ? -1 : 1;
      const slideX = Phaser.Math.Clamp(cat.x + side * speed * 0.95 * dt, WALL_THICKNESS + 36, 865);
      const slideY = Phaser.Math.Clamp(cat.y - speed * 0.45 * dt, WALL_THICKNESS + 44, WORLD_HEIGHT - WALL_THICKNESS - 30);
      if (!hitsOtherFurniture(slideX, cat.y)) cat.x = slideX;
      if (!hitsOtherFurniture(cat.x, slideY)) cat.y = slideY;
    }

    if (Math.abs(vx) > 4) {
      cat.facingLeft = vx < 0;
    }
    this.syncCatVisual(cat, true, speed);
    if (spot.onCouch && dist < 80) {
      cat.sprite.setDepth(LAYOUT.sofa.y + spot.depthOffset);
    }
    return false;
  }

  private syncCatVisual(cat: CatEntity, moving: boolean, speed: number): void {
    cat.sprite.setPosition(cat.x, cat.y);
    cat.sprite.setFlipX(cat.facingLeft);
    cat.sprite.setDepth(cat.y);
    cat.shadow.setPosition(cat.x, cat.y + 3);
    const shPulse = moving ? 1.0 + Math.sin(this.simTimeAccum * 14) * 0.06 : 1.0;
    cat.shadow.setDisplaySize(58 * shPulse, 22);
    cat.nameText.setPosition(cat.x, cat.y + 10);
    cat.moodBubble.setPosition(cat.x, cat.y - 62);

    this.applyBreedVisuals(cat, moving);

    const bMeta = BREED_INFO[cat.def.breed] ?? BREED_INFO.ginger;
    if (!moving && cat.behavior !== 'sleep') {
      const breath = 1 + Math.sin(this.simTimeAccum * 3.1 + cat.x * 0.05) * 0.025;
      cat.sprite.setScale(bMeta.scale * (2 - breath), bMeta.scale * breath);
    } else if (moving) {
      cat.sprite.setScale(bMeta.scale);
    }

    const speedMult = this.timeSpeed > 0 ? this.timeSpeed : 1;
    const walkKey = `cat_${bMeta.animBase}_walk`;
    if (moving && cat.currentAnim === walkKey && cat.sprite.anims) {
      const meta = this.getAnimMeta(walkKey);
      const cycle = meta?.cycleSeconds ?? 0.65;
      const stride = meta?.strideHeights ?? 0.95;
      const rate = Phaser.Math.Clamp((speed * cycle) / (stride * 58), 0.65, 2.0);
      cat.sprite.anims.timeScale = rate * speedMult;
    } else if (cat.sprite.anims) {
      cat.sprite.anims.timeScale = (moving ? 1.15 : 0.75) * speedMult;
    }
  }

  private updateCatMoodBubble(cat: CatEntity): void {
    if (cat.houseId !== this.activeHouseId || this.currentRoom !== 'main') {
      cat.moodBubble.setVisible(false);
      return;
    }
    let icon = '';
    if (cat.behavior === 'freakout') icon = '💢⚡';
    else if (cat.behavior === 'night_mischief') icon = '🌙😜';
    else if (cat.behavior === 'couch_cuddle') icon = '❤️💤';
    else if (cat.behavior === 'go_couch') icon = '❤️';
    else if (cat.behavior === 'happy') icon = '❤️✨';
    else if (cat.hunger < 32) icon = '🍗';
    else if (cat.thirst < 32) icon = '💧';
    else if (cat.litterNeed > 78) icon = '💩';
    else if (cat.happiness < 42) icon = '🧶';
    else if (cat.behavior === 'sleep') icon = '💤';
    else if (cat.behavior === 'go_sleep') icon = '🛏️';
    else if (cat.happiness > 86 && cat.petCooldown > 2) icon = '❤️';

    cat.moodBubble.setVisible(icon.length > 0);
    if (icon) {
      cat.moodBubble.setText(icon);
    }
  }

  private pickRandomCatTarget(cat: CatEntity): void {
    for (let attempt = 0; attempt < 12; attempt++) {
      const rx = Phaser.Math.Between(WALL_THICKNESS + 70, 845);
      const ry = Phaser.Math.Between(WALL_THICKNESS + 105, WORLD_HEIGHT - WALL_THICKNESS - 65);
      const insideFurniture = this.mainFurnitureBounds.some((r) => r.contains(rx, ry));
      if (!insideFurniture) {
        cat.targetX = rx;
        cat.targetY = ry;
        return;
      }
    }
    cat.targetX = 460;
    cat.targetY = 470;
  }

  private getBestStationForHouse(house: HouseState, type: StationType): StationEntity | null {
    let best: StationEntity | null = null;
    for (const st of house.stations) {
      if (st.type !== type) continue;
      if (st.level >= 16 && (!best || st.level > best.level)) {
        best = st;
      }
    }
    return best;
  }

  private updateDoorVisitor(dt: number): void {
    const canAdoptMore = this.allCats.length < MAX_CATS_PER_HOUSE * MAX_HOUSES;
    if (!this.doorCandidate && canAdoptMore && this.remainingAdoptions.length > 0) {
      this.doorSpawnTimer -= dt;
      if (this.doorSpawnTimer <= 0) {
        this.doorCandidate = this.remainingAdoptions.shift() ?? null;
        if (this.doorCandidate) {
          gameAudio.play('door_chime', 0.85);
          gameAudio.play('meow_happy', 0.7);
          const bMeta = BREED_INFO[this.doorCandidate.breed] ?? BREED_INFO.ginger;
          gameEvents.emit(
            'toast',
            `🚪 Kapıda yeni bir ${bMeta.name} (${this.doorCandidate.name}) miyavlıyor!`,
          );
        }
      }
    }

    const showDoor = this.currentRoom === 'main' && this.doorCandidate !== null;
    this.doorGlow.setVisible(showDoor);
    this.doorBadge.setVisible(showDoor);
    if (showDoor) {
      const pulse = 1 + Math.sin(this.time.now * 0.006) * 0.12;
      this.doorGlow.setScale(pulse);
      this.doorBadge.y = WORLD_HEIGHT - WALL_THICKNESS - 78 + Math.sin(this.time.now * 0.006) * 4;
    }
  }

  private spawnHiddenToyNear(cat: CatEntity): void {
    const nextToy = TOY_ORDER.find((id) => !this.unlockedToys.includes(id));
    if (!nextToy) return;

    const tx = Phaser.Math.Clamp(cat.x + Phaser.Math.Between(-50, 50), WALL_THICKNESS + 70, 830);
    const ty = Phaser.Math.Clamp(cat.y + Phaser.Math.Between(-35, 35), WALL_THICKNESS + 100, WORLD_HEIGHT - WALL_THICKNESS - 70);

    const showNow = this.currentRoom === 'main' && cat.houseId === this.activeHouseId;
    const ring = this.add.circle(tx, ty, 32, 0xffe169, 0.32).setStrokeStyle(3, 0xe8a435).setDepth(ty - 2);
    const sprite = this.add.image(tx, ty, 'hidden_toy').setScale(0.24).setDepth(ty);
    ring.setVisible(showNow);
    sprite.setVisible(showNow);

    this.hiddenToy = { houseId: cat.houseId, x: tx, y: ty, toyId: nextToy, sprite, ring };
    this.hiddenToyCooldown = 24;

    gameAudio.play('pickup', 0.65);
    if (showNow) {
      this.spawnParticles(tx, ty, 'p_star', 10, 0xffe169);
    }
    gameEvents.emit('toast', `🎁 ${cat.def.name} gizli bir oyuncak buldu! Hemen al!`);
  }

  private updateHiddenToy(dt: number): void {
    this.hiddenToyCooldown = Math.max(0, this.hiddenToyCooldown - dt);
    if (!this.hiddenToy) return;
    if (this.currentRoom !== 'main' || this.hiddenToy.houseId !== this.activeHouseId) return;

    const bob = Math.sin(this.time.now * 0.007) * 4;
    this.hiddenToy.sprite.y = this.hiddenToy.y + bob;
    this.hiddenToy.ring.setScale(1 + Math.sin(this.time.now * 0.006) * 0.14);

    if (Phaser.Math.Distance.Between(this.playerX, this.playerY, this.hiddenToy.x, this.hiddenToy.y) < 52) {
      this.collectHiddenToy();
    }
  }

  private collectHiddenToy(): void {
    if (!this.hiddenToy) return;
    const toy = this.hiddenToy;
    this.hiddenToy = null;
    toy.sprite.destroy();
    toy.ring.destroy();

    if (!this.unlockedToys.includes(toy.toyId)) {
      this.unlockedToys.push(toy.toyId);
    }
    const info = TOY_INFO[toy.toyId];
    gameAudio.play('pickup', 0.9);
    this.spawnParticles(toy.x, toy.y, 'p_star', 14, 0xffe169);
    this.addScore(60, toy.x, toy.y - 35, `+60 ${info.emoji} ${info.name}!`);
    gameEvents.emit('toast', `🎉 Özel Oyuncak Açıldı: ${info.emoji} ${info.name}!`);
    gameEvents.emit('autosave');
    this.emitHudSnapshot();
  }

  private updateDailyQuests(_dt: number): void {
    const activeStations = this.activeHouse.stations;
    for (const q of this.quests) {
      if (q.completed || q.failed) continue;
      if (q.type === 'happy_cats') {
        const happyCount = this.allCats.filter((c) => c.happiness >= 80 && c.behavior !== 'freakout').length;
        q.progress = Math.min(q.target, happyCount);
        if (happyCount >= q.target) {
          this.completeQuest(q);
        }
      } else if (q.type === 'all_stations_full') {
        const allFull = activeStations.length > 0 && activeStations.every((s) => s.level >= 95);
        if (allFull) {
          q.progress = 1;
          this.completeQuest(q);
        }
      }
    }
  }

  private incrementQuest(type: QuestType, delta = 1): void {
    for (const q of this.quests) {
      if (q.type !== type || q.completed || q.failed) continue;
      q.progress = Math.min(q.target, q.progress + delta);
      if (q.progress >= q.target) {
        this.completeQuest(q);
      }
    }
  }

  private incrementPetQuest(): void {
    this.incrementQuest('pet_count');
  }

  private completeQuest(q: DailyQuest): void {
    if (q.completed) return;
    q.completed = true;
    gameAudio.play('pickup', 0.9);
    this.addScore(q.reward, this.playerX, this.playerY - 56, `+${q.reward} 🎯 Görev!`);
    gameEvents.emit('toast', `🎯 Görev Tamamlandı: "${q.title}" (+${q.reward} Puan!)`);
  }

  private hasHouseWarning(house: HouseState): boolean {
    return (
      house.hygiene < 45 ||
      house.stations.some((s) => s.level <= 24) ||
      house.cats.some((c) => c.behavior === 'freakout' || c.behavior === 'night_mischief')
    );
  }

  private updateHygieneAndScore(dt: number): void {
    let triggerGameOver = false;

    for (const house of this.unlockedHouses) {
      const isActive = house.id === this.activeHouseId;
      // Forgiving hygiene balance: steady natural recovery when tidy, gentler decay when dirty
      let hygieneDelta = 1.1;
      for (const st of house.stations) {
        if (st.type === 'litter' && st.level < 35) {
          hygieneDelta -= st.level < 12 ? 1.35 : 0.65;
        }
      }
      for (const knocked of Object.values(house.plantKnocked)) {
        if (knocked) hygieneDelta -= 0.85;
      }

      if (!isActive && hygieneDelta < 0) {
        hygieneDelta *= 0.45;
      }
      if (this.isRestingOnCouch && hygieneDelta < 0) {
        hygieneDelta *= COUCH_REST_DRAIN_MULT;
      }

      house.hygiene = Phaser.Math.Clamp(house.hygiene + hygieneDelta * dt, 0, 100);

      // Clear grace period before Game Over so a low-hygiene spike gives plenty of time to recover
      if (house.hygiene <= 0) {
        const wasFullGrace = house.hygieneGraceTimer >= HYGIENE_GRACE_SECONDS - 0.05;
        house.hygieneGraceTimer = Math.max(0, house.hygieneGraceTimer - dt);
        if (wasFullGrace) {
          const hTag = this.secondHouseUnlocked ? `${house.id}. Evde ` : '';
          gameEvents.emit(
            'toast',
            `🚨 ${hTag}Ev hijyeni kritik! Kumları temizle veya saksıları topla (${HYGIENE_GRACE_SECONDS} sn)!`,
          );
          gameAudio.play('warning', 0.7);
        }
        if (house.hygieneGraceTimer <= 0) {
          triggerGameOver = true;
        }
      } else if (house.hygiene >= 5) {
        house.hygieneGraceTimer = HYGIENE_GRACE_SECONDS;
      }
    }

    this.scorePassiveTimer += dt;
    if (this.scorePassiveTimer >= 2.0) {
      this.scorePassiveTimer = 0;
      let happyCats = 0;
      let unhappyCats = 0;
      let anyLowHygiene = false;

      for (const house of this.unlockedHouses) {
        if (house.hygiene < 30) anyLowHygiene = true;
        for (const c of house.cats) {
          if (house.hygiene > 45 && c.behavior !== 'freakout' && c.happiness > 55 && c.hunger > 35 && c.thirst > 35) {
            happyCats++;
          } else if (c.hunger < 20 || c.thirst < 20 || c.behavior === 'freakout') {
            unhappyCats++;
          }
        }
      }
      if (happyCats > 0) {
        this.score += happyCats * (this.isRestingOnCouch ? 1 : 4);
      }
      if (unhappyCats > 0 || anyLowHygiene) {
        this.score = Math.max(0, this.score - (unhappyCats * 3 + (anyLowHygiene ? 4 : 0)));
      }
      if (this.score > this.highScore) {
        this.highScore = this.score;
        gameEvents.emit('high-score', Math.floor(this.highScore));
      }
    }

    this.warningChimeTimer -= dt;
    const anyCritical = this.unlockedHouses.some(
      (h) =>
        h.hygiene < 35 ||
        h.stations.some((s) => s.level <= 20) ||
        h.cats.some((c) => c.behavior === 'freakout' || c.behavior === 'night_mischief'),
    );

    if (anyCritical && this.warningChimeTimer <= 0) {
      this.warningChimeTimer = 6.5;
      gameAudio.play('warning', 0.45);
    }

    if (triggerGameOver) {
      this.screen = 'gameover';
      gameAudio.play('meow_angry', 0.9);
      if (this.score > this.highScore) {
        this.highScore = this.score;
        gameEvents.emit('high-score', Math.floor(this.highScore));
      }
      gameEvents.emit('clear-save');
      this.emitHudSnapshot();
    }
  }

  // ---- Interactions ----

  private findInteractableNearPoint(px: number, py: number, maxRadius: number): InteractTarget | null {
    let best: InteractTarget | null = null;
    let bestDist = maxRadius;
    const house = this.activeHouse;

    if (this.currentRoom === 'main') {
      // 0. Prioritize freaking-out or night-mischief cats with generous body-centered pickup radius
      for (const cat of house.cats) {
        if (cat.behavior !== 'freakout' && cat.behavior !== 'night_mischief') continue;
        const dFeet = Phaser.Math.Distance.Between(px, py, cat.x, cat.y);
        const dBody = Phaser.Math.Distance.Between(px, py, cat.x, cat.y - 28);
        const d = Math.min(dFeet, dBody);
        if (d < maxRadius + 52 && (!best || d < bestDist)) {
          bestDist = d;
          const label =
            cat.behavior === 'freakout'
              ? `❤️ ${cat.def.name} Sakinleştir!`
              : `🌙 ${cat.def.name} Yatıştır!`;
          best = { kind: 'cat', x: cat.x, y: cat.y, label, ref: cat };
        }
      }
      if (best) return best;

      // 1. Hidden toy (house-scoped)
      if (this.hiddenToy && this.hiddenToy.houseId === this.activeHouseId) {
        const d = Phaser.Math.Distance.Between(px, py, this.hiddenToy.x, this.hiddenToy.y);
        if (d < bestDist) {
          bestDist = d;
          best = {
            kind: 'toy',
            x: this.hiddenToy.x,
            y: this.hiddenToy.y,
            label: '🎁 Gizli Oyuncağı Al',
            ref: this.hiddenToy,
          };
        }
      }

      // 2. Door visitor
      if (this.doorCandidate) {
        const d = Phaser.Math.Distance.Between(px, py, LAYOUT.door.x, LAYOUT.door.y - 24);
        if (d < bestDist + 24) {
          bestDist = d;
          best = {
            kind: 'door',
            x: LAYOUT.door.x,
            y: LAYOUT.door.y - 24,
            label: `🚪 ${this.doorCandidate.name} ile Tanış`,
            ref: null,
          };
        }
      }

      // 3. Room entrance doors (Mama Odası & Kum Odası)
      const foodDoorX = LAYOUT.foodRoomCard.x - LAYOUT.foodRoomCard.w / 2 - 10;
      const dFood = Phaser.Math.Distance.Between(px, py, foodDoorX, LAYOUT.foodRoomCard.y);
      if (dFood < bestDist + 24) {
        bestDist = dFood;
        best = {
          kind: 'room_enter',
          x: foodDoorX,
          y: LAYOUT.foodRoomCard.y,
          label: '🍽️ Mama Odasına Gir',
          ref: 'food_room',
        };
      }

      const litterDoorX = LAYOUT.litterRoomCard.x - LAYOUT.litterRoomCard.w / 2 - 10;
      const dLitter = Phaser.Math.Distance.Between(px, py, litterDoorX, LAYOUT.litterRoomCard.y);
      if (dLitter < bestDist + 24) {
        bestDist = dLitter;
        best = {
          kind: 'room_enter',
          x: litterDoorX,
          y: LAYOUT.litterRoomCard.y,
          label: '🪣 Kum Odasına Gir',
          ref: 'litter_room',
        };
      }

      // 4. Knocked plants
      for (const p of this.plants) {
        if (!p.knocked) continue;
        const d = Phaser.Math.Distance.Between(px, py, p.x, p.y);
        if (d < bestDist) {
          bestDist = d;
          best = { kind: 'plant', x: p.x, y: p.y, label: '🧹 Saksıyı Topla', ref: p };
        }
      }

      // 4b. Main living room sofa ("Koltuğa Uzan")
      if (!this.isRestingOnCouch) {
        const clampedSofaX = Phaser.Math.Clamp(px, LAYOUT.sofa.x - 84, LAYOUT.sofa.x + 84);
        const clampedSofaY = Phaser.Math.Clamp(py, LAYOUT.sofa.y - 26, LAYOUT.sofa.y + 30);
        const dSofa = Phaser.Math.Distance.Between(px, py, clampedSofaX, clampedSofaY);
        if (dSofa < bestDist + 16) {
          bestDist = dSofa;
          best = {
            kind: 'sofa',
            x: LAYOUT.sofa.x,
            y: LAYOUT.sofa.y + 42,
            label: '🛋️ Uzan',
            ref: null,
          };
        }
      }

      // 5. Normal cats in active house
      for (const cat of house.cats) {
        const dFeet = Phaser.Math.Distance.Between(px, py, cat.x, cat.y);
        const dBody = Phaser.Math.Distance.Between(px, py, cat.x, cat.y - 24);
        const d = Math.min(dFeet, dBody);
        if (d < bestDist) {
          bestDist = d;
          const label =
            this.unlockedToys.length > 0 && cat.playCooldown <= 0
              ? `🧶 ${cat.def.name} ile Oyna`
              : `🐾 ${cat.def.name} Sev`;
          best = { kind: 'cat', x: cat.x, y: cat.y, label, ref: cat };
        }
      }
    } else {
      // Sub-rooms: stations in active house's current room + exit door
      const dExit = Phaser.Math.Distance.Between(px, py, LAYOUT.subRoomExit.x, LAYOUT.subRoomExit.y);
      if (dExit < bestDist + 20) {
        bestDist = dExit;
        best = {
          kind: 'room_exit',
          x: LAYOUT.subRoomExit.x,
          y: LAYOUT.subRoomExit.y,
          label: '🏠 Ana Odaya Dön',
          ref: 'main',
        };
      }

      for (const st of house.stations) {
        if (st.room !== this.currentRoom) continue;
        if (st.level >= 98) continue;
        const d = Phaser.Math.Distance.Between(px, py, st.x, st.y);
        if (d < bestDist + 16) {
          bestDist = d;
          const label =
            st.type === 'food'
              ? '🍗 Mama Doldur'
              : st.type === 'water'
                ? '💧 Su Tazele'
                : '🪣 Kumu Temizle';
          best = { kind: 'station', x: st.x, y: st.y, label, ref: st };
        }
      }
    }

    return best;
  }

  private updateNearestHighlight(): void {
    if (this.isRestingOnCouch) {
      this.nearestTarget = null;
      this.interactRing.setVisible(false);
      this.interactPrompt
        .setPosition(LAYOUT.sofa.x + 12, LAYOUT.sofa.y - 92)
        .setText('[E / WASD] 🚶 Kalk')
        .setVisible(this.currentRoom === 'main');
      return;
    }

    const target = this.findInteractableNearPoint(this.playerX, this.playerY, INTERACT_RADIUS);
    this.nearestTarget = target;
    if (target) {
      this.interactRing.setPosition(target.x, target.y).setVisible(true);
      this.interactPrompt
        .setPosition(target.x, target.y - 68)
        .setText(`[E] ${target.label}`)
        .setVisible(true);
    } else {
      this.interactRing.setVisible(false);
      this.interactPrompt.setVisible(false);
    }
  }

  private tryInteractNearest(): void {
    const target = this.nearestTarget ?? this.findInteractableNearPoint(this.playerX, this.playerY, INTERACT_RADIUS);
    if (target) {
      this.performInteraction(target);
    }
  }

  private performInteraction(target: InteractTarget): void {
    const house = this.activeHouse;

    if (target.kind === 'sofa') {
      this.startCouchRest();
      return;
    }

    if (target.kind === 'room_enter' || target.kind === 'room_exit') {
      const room = target.ref as RoomId;
      this.enterRoom(room);
      return;
    }

    if (target.kind === 'toy') {
      this.collectHiddenToy();
      return;
    }

    if (target.kind === 'door') {
      this.openDoorModal();
      return;
    }

    if (target.kind === 'plant') {
      const p = target.ref as PlantEntity;
      if (!p.knocked) return;
      p.knocked = false;
      house.plantKnocked[p.id] = false;
      p.sprite.setFrame(0);
      p.warnBadge.setVisible(false);
      house.hygiene = Math.min(100, house.hygiene + 16);
      this.triggerPlayerAction('player_clean_litter', p.x, p.y, 0.85, 52, 14);
      gameAudio.play('scoop', 0.8);
      this.spawnParticles(p.x, p.y - 10, 'p_star', 8, 0x8be08e);
      this.addScore(20, p.x, p.y - 36, '+20 Temizlendi!');
      return;
    }

    if (target.kind === 'station') {
      const st = target.ref as StationEntity;
      st.level = 100;
      st.sprite.setFrame(0);
      st.warnBadge.setVisible(false);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(14);
      }

      if (st.type === 'food') {
        this.triggerPlayerAction('player_pour_food', st.x, st.y, 0.92, 54, 16);
        gameAudio.playFoodPour();
        playFoodPourVfx(this, st);
        this.addScore(20, st.x, st.y - 36, '+20 Mama Doldu!');
      } else if (st.type === 'water') {
        this.triggerPlayerAction('player_pour_water', st.x, st.y, 0.92, 54, 16);
        gameAudio.playWaterPour();
        playWaterPourVfx(this, st);
        this.addScore(20, st.x, st.y - 36, '+20 Taze Su!');
      } else {
        this.triggerPlayerAction('player_clean_litter', st.x, st.y, 0.96, 58, 18);
        gameAudio.playLitterClean();
        house.hygiene = Math.min(100, house.hygiene + 22);
        playLitterCleanVfx(this, st);
        this.addScore(30, st.x, st.y - 38, '+30 Kum Tertemiz!');
      }
      this.incrementQuest('refill_stations');
      this.updateRoomCards();
      if (this.autoServiceQueue.length > 0) {
        this.autoServiceQueue.shift();
        this.advanceAutoServiceQueue();
      }
      return;
    }

    if (target.kind === 'cat') {
      const cat = target.ref as CatEntity;
      this.triggerPlayerAction('player_pet', cat.x, cat.y, 0.84, 48, 12);
      if (cat.behavior === 'freakout' || cat.behavior === 'night_mischief') {
        this.calmCat(house, cat);
        return;
      }

      this.incrementPetQuest();

      if (this.unlockedToys.length > 0 && cat.playCooldown <= 0) {
        // Respect player-pinned toy; in 'auto' mode prioritize the cat's favorite unlocked toy!
        const bestToyId: ToyId =
          this.selectedToy !== 'auto' && this.unlockedToys.includes(this.selectedToy)
            ? this.selectedToy
            : cat.def.favoriteToy && this.unlockedToys.includes(cat.def.favoriteToy)
              ? cat.def.favoriteToy
              : this.unlockedToys[this.unlockedToys.length - 1];
        const info = TOY_INFO[bestToyId];
        cat.playCooldown = 5.0;
        const favBonus = cat.def.favoriteToy === bestToyId ? 15 : 0;
        cat.happiness = Math.min(100, cat.happiness + info.happinessBonus + favBonus);
        const pts = (cat.def.personality === 'playful' ? 45 : 35) + favBonus;
        gameAudio.play('toy_squeak', 0.85);
        gameAudio.play('meow_happy', 0.7);
        this.spawnParticles(cat.x, cat.y - 24, 'p_star', 8, 0xffe169);
        this.spawnParticles(cat.x, cat.y - 20, 'p_paw', 4, 0xffc88a);
        this.addScore(pts, cat.x, cat.y - 46, `+${pts} ${info.emoji} Oyun!`);
        return;
      }

      if (cat.petCooldown <= 0) {
        cat.petCooldown = 3.5;
        cat.happiness = Math.min(100, cat.happiness + 26);
        const pts = cat.def.personality === 'affectionate' ? 35 : 25;
        gameAudio.play('purr', 0.85);
        this.spawnParticles(cat.x, cat.y - 24, 'p_heart', 7, 0xff6b8b);
        this.spawnParticles(cat.x, cat.y - 20, 'p_paw', 4, 0xffe1a8);
        this.addScore(pts, cat.x, cat.y - 46, `+${pts} ❤️ Mır Mır!`);
      } else {
        gameAudio.play('meow_happy', 0.55);
        this.spawnParticles(cat.x, cat.y - 24, 'p_heart', 3, 0xff9eb5);
        this.spawnParticles(cat.x, cat.y - 20, 'p_paw', 2, 0xffdfad);
      }
    }
  }

  // ---- VFX & Scoring ----

  private addScore(amount: number, x: number, y: number, label: string): void {
    this.score += amount;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      gameEvents.emit('high-score', Math.floor(this.highScore));
    }
    this.spawnFloatingText(x, y, label, '#fff7cc', '#3b7a3e');
  }

  private deductScore(amount: number, x: number, y: number, label: string): void {
    this.score = Math.max(0, this.score - amount);
    this.spawnFloatingText(x, y, label, '#ffe5e5', '#b82c2c');
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, stroke: string): void {
    const t = this.add
      .text(x, y, text, {
        fontFamily: '"Lilita One", "Varela Round", sans-serif',
        fontSize: '18px',
        color,
        stroke,
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(980);

    this.tweens.add({
      targets: t,
      y: y - 44,
      alpha: 0,
      duration: 1100,
      ease: 'Cubic.easeOut',
      onComplete: () => t.destroy(),
    });
  }

  private spawnParticles(x: number, y: number, textureKey: string, count: number, tint: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.add
        .image(x, y, textureKey)
        .setTint(tint)
        .setDepth(940)
        .setScale(Phaser.Math.FloatBetween(0.55, 1.0));
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.FloatBetween(18, 48);
      this.tweens.add({
        targets: p,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist - 18,
        alpha: 0,
        scale: 0.2,
        duration: Phaser.Math.Between(480, 820),
        ease: 'Quad.easeOut',
        onComplete: () => p.destroy(),
      });
    }
  }

  private toCatSnapshot(c: CatEntity): CatSnapshot {
    return {
      id: c.def.id,
      houseId: c.houseId,
      name: c.def.name,
      breed: c.def.breed,
      breedName: BREED_INFO[c.def.breed]?.name ?? c.def.breed,
      personality: c.def.personality,
      traitLabel: c.def.traitLabel,
      favoriteToy: c.def.favoriteToy ?? 'feather',
      mischievous: Boolean(c.def.mischievous),
      hunger: c.hunger,
      thirst: c.thirst,
      happiness: c.happiness,
      energy: c.energy,
      behavior: c.behavior,
      sleepingInBed: c.behavior === 'sleep' && c.bedId !== null,
      happinessHistory: [...c.happinessHistory],
    };
  }

  getCurrentHudSnapshot(): HudSnapshot {
    const house = this.activeHouse;
    const foods = house.stations.filter((s) => s.type === 'food');
    const waters = house.stations.filter((s) => s.type === 'water');
    const litters = house.stations.filter((s) => s.type === 'litter');

    const avg = (arr: StationEntity[]) =>
      arr.length ? arr.reduce((sum, s) => sum + s.level, 0) / arr.length : 100;

    const foodAvg = avg(foods);
    const waterAvg = avg(waters);
    const litterCleanAvg = avg(litters);
    const foodLow = foods.some((s) => s.level <= 24);
    const waterLow = waters.some((s) => s.level <= 24);
    const litterDirty = litters.some((s) => s.level <= 24);

    const houseSummaries: HouseHudSummary[] = this.unlockedHouses.map((h) => ({
      id: h.id,
      label: `${h.id}. Ev`,
      catCount: h.cats.length,
      maxCats: MAX_CATS_PER_HOUSE,
      hygiene: h.hygiene,
      hasWarning: this.hasHouseWarning(h),
    }));

    const otherHouse = this.secondHouseUnlocked
      ? this.houses[this.activeHouseId === 1 ? 2 : 1]
      : null;
    const otherHouseAttention: HouseId | null =
      otherHouse && this.hasHouseWarning(otherHouse) ? otherHouse.id : null;

    // Collect all freaking-out & night-mischief cats across all unlocked houses for clickable top alerts
    const freakoutCats: FreakoutAlertInfo[] = [];
    for (const h of this.unlockedHouses) {
      for (const c of h.cats) {
        if (c.behavior === 'freakout' || c.behavior === 'night_mischief') {
          freakoutCats.push({
            id: c.def.id,
            name: c.def.name,
            houseId: h.id,
            kind: c.behavior,
          });
        }
      }
    }

    // Active hygiene grace countdown (if any unlocked house hit 0 hygiene)
    let hygieneGraceSeconds: number | null = null;
    let hygieneGraceHouseId: HouseId | null = null;
    for (const h of this.unlockedHouses) {
      if (h.hygiene <= 0 && (hygieneGraceSeconds === null || h.hygieneGraceTimer < hygieneGraceSeconds)) {
        hygieneGraceSeconds = h.hygieneGraceTimer;
        hygieneGraceHouseId = h.id;
      }
    }

    return {
      screen: this.screen,
      currentRoom: this.currentRoom,
      activeHouseId: this.activeHouseId,
      secondHouseUnlocked: this.secondHouseUnlocked,
      houses: houseSummaries,
      ownerName: this.ownerName,
      dayNumber: this.dayNumber,
      dayPhase: this.dayPhase,
      dayTime: this.dayTime,
      clockText: this.formatClockText(),
      timeSpeed: this.timeSpeed,
      difficulty: this.difficulty,
      photoCount: this.photoCount,
      score: this.score,
      highScore: this.highScore,
      hygiene: house.hygiene,
      catCount: house.cats.length,
      totalCatCount: this.allCats.length,
      maxCatsPerHouse: MAX_CATS_PER_HOUSE,
      maxCats: MAX_CATS_PER_HOUSE * MAX_HOUSES,
      paused: this.screen === 'paused',
      muted: gameAudio.isMuted(),
      restingOnCouch: this.isRestingOnCouch,
      zoom: this.userZoomMult,
      unlockedToys: [...this.unlockedToys],
      selectedToy: this.selectedToy,
      nearestInteractLabel: this.isRestingOnCouch ? '🚶 Koltuktan Kalk' : this.nearestTarget?.label ?? null,
      quests: this.quests.map((q) => ({ ...q })),
      warnings: {
        hygieneLow: house.hygiene < 45,
        hygieneGraceSeconds,
        hygieneGraceHouseId,
        foodLow,
        waterLow,
        litterDirty,
        freakoutCount: freakoutCats.filter((c) => c.kind === 'freakout').length,
        freakoutCats,
        nightMischiefNames: house.cats.filter((c) => c.behavior === 'night_mischief').map((c) => c.def.name),
        doorVisitor: this.doorCandidate !== null,
        otherHouseAttention,
      },
      stationSummary: {
        foodAvg,
        waterAvg,
        litterCleanAvg,
      },
      roomSummary: {
        foodCount: foods.length,
        waterCount: waters.length,
        foodAvg,
        waterAvg,
        foodLow,
        waterLow,
        litterCount: litters.length,
        litterCleanAvg,
        litterDirty,
      },
      cats: house.cats.map((c) => this.toCatSnapshot(c)),
      allCats: this.allCats.map((c) => this.toCatSnapshot(c)),
      doorCandidate: this.doorCandidate,
    };
  }

  private emitHudSnapshot(): void {
    gameEvents.emit('hud', this.getCurrentHudSnapshot());
  }
}
