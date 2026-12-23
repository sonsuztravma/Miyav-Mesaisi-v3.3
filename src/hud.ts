import {
  BREED_INFO,
  BREED_ORDER,
  DEFAULT_DIFFICULTY,
  DEFAULT_OWNER_NAME,
  DIFFICULTY_CONFIG,
  DIFFICULTY_ORDER,
  TOY_INFO,
  TOY_ORDER,
} from './config';
import type {
  CatBreed,
  CatSnapshot,
  DailyQuest,
  DayPhase,
  DifficultyLevel,
  HouseId,
  HudSnapshot,
  PhotoEntry,
  RoomId,
  SaveDataV1,
  SaveSlotMeta,
  TimeSpeed,
  ToyId,
} from './types';

export interface HudCallbacks {
  onStartNew: (ownerName: string, difficulty: DifficultyLevel) => void;
  onContinueSave: () => void;
  onSetDifficulty: (level: DifficultyLevel) => void;
  onTogglePause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onAdoptYes: () => void;
  onAdoptNo: () => void;
  onClickDoorAlert: () => void;
  onJumpToCat: (catId: string) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  onSetTimeSpeed: (speed: TimeSpeed) => void;
  onTakePhoto: () => void;
  onOpenAlbum: () => void;
  onCloseAlbum: () => void;
  onDeletePhoto: (id: string) => void;
  onDownloadPhoto: (id: string) => void;
  onEnterRoom: (room: RoomId) => void;
  onAutoServiceRoom: () => void;
  onSelectToy: (toy: ToyId) => void;
  onInteractNearest: () => void;
  onCycleTimeSpeed: () => void;
  onSwitchHouse: (houseId: HouseId) => void;
  onOpenSaveLoad: (mode: 'save' | 'load') => void;
  onCloseSaveLoad: () => void;
  onSaveGameSlot: (opts: { slotName: string; note: string; forceOverwrite?: boolean }) => void;
  onLoadGameSlot: (slotId: string) => void;
  onDeleteGameSlot: (slotId: string) => void;
  onOpenCustomize: (catId?: string) => void;
  onCloseCustomize: () => void;
  onOpenJournal: () => void;
  onCloseJournal: () => void;
  onOpenHelp: () => void;
  onCloseHelp: () => void;
  onRequestExit: () => void;
  onCancelExit: () => void;
  onExitWithSave: () => void;
  onExitWithoutSave: () => void;
  onReturnToTitleDirect: () => void;
  onOpenAbout: () => void;
  onCloseAbout: () => void;
  onStandUpFromCouch: () => void;
  onUpdateOwnerName: (name: string) => void;
  onUpdateCat: (catId: string, name: string, breed: CatBreed) => void;
}

export class HudController {
  private hudHeader = document.getElementById('hud-header')!;
  private hudFooter = document.getElementById('hud-footer')!;
  private sidePanel = document.getElementById('side-panel')!;
  private sidePanelBackdrop = document.getElementById('side-panel-backdrop')!;
  private btnSideToggle = document.getElementById('btn-side-toggle') as HTMLButtonElement;
  private btnSideToggleTop = document.getElementById('btn-side-toggle-top') as HTMLButtonElement;
  private mobileBottomDock = document.getElementById('mobile-bottom-dock')!;
  private mobileToastSlot = document.getElementById('mobile-toast-slot')!;
  private mobToastBanner = document.getElementById('mob-toast-banner')!;
  private mobCouchBanner = document.getElementById('mob-couch-banner')!;
  private btnMobStandUp = document.getElementById('btn-mob-stand-up') as HTMLButtonElement;
  private btnMobileInteract = document.getElementById('btn-mobile-interact') as HTMLButtonElement;
  private btnMobFood = document.getElementById('btn-mob-food') as HTMLButtonElement;
  private btnMobLitter = document.getElementById('btn-mob-litter') as HTMLButtonElement;
  private btnMobHouse = document.getElementById('btn-mob-house') as HTMLButtonElement;
  private btnMobMain = document.getElementById('btn-mob-main') as HTMLButtonElement;
  private btnMobAuto = document.getElementById('btn-mob-auto') as HTMLButtonElement;
  private mobFoodDot = document.getElementById('mob-food-dot')!;
  private mobLitterDot = document.getElementById('mob-litter-dot')!;
  private btnMobZoomOut = document.getElementById('btn-mob-zoom-out') as HTMLButtonElement;
  private btnMobZoomIn = document.getElementById('btn-mob-zoom-in') as HTMLButtonElement;
  private btnAlbumPause = document.getElementById('btn-album-pause') as HTMLButtonElement;
  private btnJournalPause = document.getElementById('btn-journal-pause') as HTMLButtonElement;
  private btnHelpPause = document.getElementById('btn-help-pause') as HTMLButtonElement;
  private btnMutePause = document.getElementById('btn-mute-pause') as HTMLButtonElement;
  private btnFullscreen = document.getElementById('btn-fullscreen') as HTMLButtonElement;
  private btnFullscreenPause = document.getElementById('btn-fullscreen-pause') as HTMLButtonElement;
  private sideAlertBadge = document.getElementById('side-alert-badge')!;
  private topAlertBadge = document.getElementById('top-alert-badge')!;
  private alertsEmptyEl = document.getElementById('alerts-empty')!;
  private notifLogEl = document.getElementById('notif-log')!;

  private timeBarFillEl = document.getElementById('time-bar-fill')!;
  private timeBarKnobEl = document.getElementById('time-bar-knob')!;
  private pausedTimeBadgeEl = document.getElementById('paused-time-badge')!;
  private couchRestBannerEl = document.getElementById('couch-rest-banner')!;
  private btnStandUp = document.getElementById('btn-stand-up') as HTMLButtonElement;
  private speedButtons: HTMLButtonElement[] = [];

  private btnDiffQuick = document.getElementById('btn-diff-quick') as HTMLButtonElement;
  private diffOptButtons: HTMLButtonElement[] = [];
  private titleDiffDescEl = document.getElementById('title-diff-desc')!;
  private pauseDiffDescEl = document.getElementById('pause-diff-desc')!;

  private zoomControlsEl = document.getElementById('zoom-controls')!;
  private btnZoomIn = document.getElementById('btn-zoom-in') as HTMLButtonElement;
  private btnZoomOut = document.getElementById('btn-zoom-out') as HTMLButtonElement;
  private btnZoomReset = document.getElementById('btn-zoom-reset') as HTMLButtonElement;
  private ownerPillEl = document.getElementById('hud-owner-pill') as HTMLButtonElement;
  private dayPillEl = document.getElementById('hud-day-pill')!;
  private scoreEl = document.getElementById('hud-score')!;
  private catsEl = document.getElementById('hud-cats')!;
  private hygieneLabelEl = document.getElementById('hud-hygiene-label')!;
  private hygienePctEl = document.getElementById('hud-hygiene-pct')!;
  private hygieneFillEl = document.getElementById('hud-hygiene-fill')!;
  private alertsEl = document.getElementById('hud-alerts')!;
  private toastEl = document.getElementById('toast-banner')!;
  private shutterFlashEl = document.getElementById('shutter-flash')!;

  private houseSwitcherEl = document.getElementById('house-switcher')!;
  private btnHouse1 = document.getElementById('btn-house-1') as HTMLButtonElement;
  private btnHouse2 = document.getElementById('btn-house-2') as HTMLButtonElement;
  private house1CountEl = document.getElementById('house-1-count')!;
  private house2CountEl = document.getElementById('house-2-count')!;
  private house1WarnEl = document.getElementById('house-1-warn')!;
  private house2WarnEl = document.getElementById('house-2-warn')!;

  private questWidget = document.getElementById('quest-widget')!;
  private questHeader = document.getElementById('quest-header')!;
  private questToggleIcon = document.getElementById('quest-toggle-icon')!;
  private questListEl = document.getElementById('quest-list')!;
  private questsCollapsed = false;
  private sidePanelCollapsed = false;
  private lastQuestsKey = '';
  private recentNotifs: string[] = [];

  private btnStart = document.getElementById('btn-start') as HTMLButtonElement;
  private btnContinue = document.getElementById('btn-continue') as HTMLButtonElement;
  private btnOpenSavesTitle = document.getElementById('btn-open-saves-title') as HTMLButtonElement;
  private btnOpenAboutTitle = document.getElementById('btn-open-about-title') as HTMLButtonElement;
  private btnBackMain = document.getElementById('btn-back-main') as HTMLButtonElement;
  private btnAutoService = document.getElementById('btn-auto-service') as HTMLButtonElement;
  private btnPhoto = document.getElementById('btn-photo') as HTMLButtonElement;
  private btnAlbum = document.getElementById('btn-album') as HTMLButtonElement;
  private albumCountBadgeEl = document.getElementById('album-count-badge')!;
  private btnJournal = document.getElementById('btn-journal') as HTMLButtonElement;
  private btnCatsPanel = document.getElementById('btn-cats-panel') as HTMLButtonElement;
  private btnSave = document.getElementById('btn-save') as HTMLButtonElement;
  private btnPause = document.getElementById('btn-pause') as HTMLButtonElement;
  private btnHelp = document.getElementById('btn-help') as HTMLButtonElement;
  private btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
  private btnExit = document.getElementById('btn-exit') as HTMLButtonElement;
  private btnResume = document.getElementById('btn-resume') as HTMLButtonElement;
  private btnSavePause = document.getElementById('btn-save-pause') as HTMLButtonElement;
  private btnLoadPause = document.getElementById('btn-load-pause') as HTMLButtonElement;
  private btnCustFromPause = document.getElementById('btn-cust-from-pause') as HTMLButtonElement;
  private btnAboutPause = document.getElementById('btn-about-pause') as HTMLButtonElement;
  private btnRestartPause = document.getElementById('btn-restart-pause') as HTMLButtonElement;
  private btnExitPause = document.getElementById('btn-exit-pause') as HTMLButtonElement;
  private btnAdoptYes = document.getElementById('btn-adopt-yes') as HTMLButtonElement;
  private btnAdoptNo = document.getElementById('btn-adopt-no') as HTMLButtonElement;
  private btnRestartGo = document.getElementById('btn-restart-go') as HTMLButtonElement;
  private btnExitGo = document.getElementById('btn-exit-go') as HTMLButtonElement;

  private saveloadOverlay = document.getElementById('saveload-overlay')!;
  private saveloadTabs = document.getElementById('saveload-tabs')!;
  private tabSave = document.getElementById('tab-save') as HTMLButtonElement;
  private tabLoad = document.getElementById('tab-load') as HTMLButtonElement;
  private savesCountBadge = document.getElementById('saves-count-badge')!;
  private saveloadSavePane = document.getElementById('saveload-save-pane')!;
  private saveloadLoadPane = document.getElementById('saveload-load-pane')!;
  private saveSessionSummary = document.getElementById('save-session-summary')!;
  private saveActiveBanner = document.getElementById('save-active-banner')!;
  private saveSlotNameInput = document.getElementById('save-slot-name-input') as HTMLInputElement;
  private saveSlotNoteInput = document.getElementById('save-slot-note-input') as HTMLTextAreaElement;
  private btnConfirmSave = document.getElementById('btn-confirm-save') as HTMLButtonElement;
  private btnOverwriteSave = document.getElementById('btn-overwrite-save') as HTMLButtonElement;
  private btnSaveLoadCloseSave = document.getElementById('btn-saveload-close-save') as HTMLButtonElement;
  private btnSaveLoadCloseLoad = document.getElementById('btn-saveload-close-load') as HTMLButtonElement;
  private savesEmpty = document.getElementById('saves-empty')!;
  private savesList = document.getElementById('saves-list')!;

  private titleOverlay = document.getElementById('title-overlay')!;
  private titleBestBadge = document.getElementById('title-best-badge')!;
  private titleSaveInfo = document.getElementById('title-save-info')!;
  private titleOwnerInput = document.getElementById('title-owner-input') as HTMLInputElement;

  private pauseOverlay = document.getElementById('pause-overlay')!;
  private btnPauseCloseX = document.getElementById('btn-pause-close-x') as HTMLButtonElement;
  private pauseStationSummary = document.getElementById('pause-station-summary')!;
  private pauseCatList = document.getElementById('pause-cat-list')!;

  private customizeOverlay = document.getElementById('customize-overlay')!;
  private custOwnerInput = document.getElementById('cust-owner-input') as HTMLInputElement;
  private btnCustOwnerSave = document.getElementById('btn-cust-owner-save') as HTMLButtonElement;
  private custCatList = document.getElementById('cust-cat-list')!;
  private custCatEditor = document.getElementById('cust-cat-editor')!;
  private custCatNameInput = document.getElementById('cust-cat-name-input') as HTMLInputElement;
  private custBreedGrid = document.getElementById('cust-breed-grid')!;
  private btnCustCatApply = document.getElementById('btn-cust-cat-apply') as HTMLButtonElement;
  private btnCustCatCancel = document.getElementById('btn-cust-cat-cancel') as HTMLButtonElement;
  private btnCustClose = document.getElementById('btn-cust-close') as HTMLButtonElement;

  private journalOverlay = document.getElementById('journal-overlay')!;
  private journalSub = document.getElementById('journal-sub')!;
  private journalList = document.getElementById('journal-list')!;
  private btnJournalClose = document.getElementById('btn-journal-close') as HTMLButtonElement;

  private albumOverlay = document.getElementById('album-overlay')!;
  private albumSub = document.getElementById('album-sub')!;
  private albumEmpty = document.getElementById('album-empty')!;
  private albumGrid = document.getElementById('album-grid')!;
  private albumLightbox = document.getElementById('album-lightbox')!;
  private lightboxImg = document.getElementById('lightbox-img') as HTMLImageElement;
  private lightboxCaption = document.getElementById('lightbox-caption')!;
  private lightboxMeta = document.getElementById('lightbox-meta')!;
  private btnLightboxBack = document.getElementById('btn-lightbox-back') as HTMLButtonElement;
  private btnLightboxDownload = document.getElementById('btn-lightbox-download') as HTMLButtonElement;
  private btnLightboxDelete = document.getElementById('btn-lightbox-delete') as HTMLButtonElement;
  private btnAlbumSnap = document.getElementById('btn-album-snap') as HTMLButtonElement;
  private btnAlbumClose = document.getElementById('btn-album-close') as HTMLButtonElement;
  private activePhotoId: string | null = null;
  private albumPhotos: PhotoEntry[] = [];

  private helpOverlay = document.getElementById('help-overlay')!;
  private btnHelpClose = document.getElementById('btn-help-close') as HTMLButtonElement;

  private exitConfirmOverlay = document.getElementById('exit-confirm-overlay')!;
  private exitSessionSummary = document.getElementById('exit-session-summary')!;
  private exitSaveHint = document.getElementById('exit-save-hint')!;
  private btnExitSave = document.getElementById('btn-exit-save') as HTMLButtonElement;
  private btnExitNoSave = document.getElementById('btn-exit-nosave') as HTMLButtonElement;
  private btnExitCancel = document.getElementById('btn-exit-cancel') as HTMLButtonElement;

  private aboutOverlay = document.getElementById('about-overlay')!;
  private btnAboutClose = document.getElementById('btn-about-close') as HTMLButtonElement;

  private doorOverlay = document.getElementById('door-overlay')!;
  private doorCatName = document.getElementById('door-cat-name')!;
  private doorCatBreed = document.getElementById('door-cat-breed')!;
  private doorCatTrait = document.getElementById('door-cat-trait')!;
  private doorCatDesc = document.getElementById('door-cat-desc')!;

  private goOverlay = document.getElementById('gameover-overlay')!;
  private goScore = document.getElementById('go-score')!;
  private goBest = document.getElementById('go-best')!;
  private goCats = document.getElementById('go-cats')!;
  private goToys = document.getElementById('go-toys')!;

  private toastTimer: number | null = null;
  private lastAlertsKey = '';
  private lastScreen = '';
  private openedFromTitle = true;
  private selectedDifficulty: DifficultyLevel = DEFAULT_DIFFICULTY;
  private editingCatId: string | null = null;
  private selectedBreed: CatBreed = 'ginger';
  private latestCats: CatSnapshot[] = [];
  private saveSlots: SaveSlotMeta[] = [];
  private activeSaveSlotId: string | null = null;
  private activeSaveMeta: SaveSlotMeta | null = null;
  private hasSave = false;
  private isReady = false;
  private callbacks: HudCallbacks;

  constructor(callbacks: HudCallbacks) {
    this.callbacks = callbacks;

    this.speedButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.speed-btn'));
    for (const btn of this.speedButtons) {
      btn.addEventListener('click', () => {
        const raw = Number(btn.dataset.speed);
        if (raw === 0 || raw === 0.5 || raw === 1 || raw === 2 || raw === 3) {
          this.callbacks.onSetTimeSpeed(raw);
        }
      });
    }

    // Difficulty buttons (Title & Pause overlays)
    this.diffOptButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.diff-opt-btn'));
    for (const btn of this.diffOptButtons) {
      btn.addEventListener('click', () => {
        const diff = btn.dataset.difficulty as DifficultyLevel | undefined;
        if (!diff || !DIFFICULTY_CONFIG[diff]) return;
        this.selectedDifficulty = diff;
        this.syncDifficultyUI(diff);
        if (btn.dataset.scope === 'pause') {
          this.callbacks.onSetDifficulty(diff);
        }
      });
    }

    this.btnDiffQuick.addEventListener('click', () => {
      const idx = DIFFICULTY_ORDER.indexOf(this.selectedDifficulty);
      const next = DIFFICULTY_ORDER[(idx + 1) % DIFFICULTY_ORDER.length];
      this.selectedDifficulty = next;
      this.syncDifficultyUI(next);
      this.callbacks.onSetDifficulty(next);
    });

    this.syncDifficultyUI(this.selectedDifficulty);

    // Side notifications panel toggle (collapsible / açılır kapanır)
    const toggleSidePanel = () => {
      this.sidePanelCollapsed = !this.sidePanelCollapsed;
      this.applySidePanelState();
    };
    this.btnSideToggle.addEventListener('click', toggleSidePanel);
    this.btnSideToggleTop.addEventListener('click', toggleSidePanel);
    this.sidePanelBackdrop.addEventListener('click', () => {
      this.sidePanelCollapsed = true;
      this.applySidePanelState();
    });

    // Mobile quick-control dock bindings
    this.btnMobileInteract.addEventListener('click', () => this.callbacks.onInteractNearest());
    this.btnMobFood.addEventListener('click', () => this.callbacks.onEnterRoom('food_room'));
    this.btnMobLitter.addEventListener('click', () => this.callbacks.onEnterRoom('litter_room'));
    this.btnMobMain.addEventListener('click', () => this.callbacks.onEnterRoom('main'));
    this.btnMobAuto.addEventListener('click', () => this.callbacks.onAutoServiceRoom());
    this.btnMobHouse.addEventListener('click', () => {
      const next: HouseId = this.lastActiveHouseId === 1 ? 2 : 1;
      this.callbacks.onSwitchHouse(next);
    });
    this.btnMobZoomOut.addEventListener('click', () => this.callbacks.onZoomOut());
    this.btnMobZoomIn.addEventListener('click', () => this.callbacks.onZoomIn());
    this.btnMobStandUp.addEventListener('click', () => this.callbacks.onStandUpFromCouch());
    this.btnAlbumPause.addEventListener('click', () => this.callbacks.onOpenAlbum());
    this.btnJournalPause.addEventListener('click', () => this.callbacks.onOpenJournal());
    this.btnHelpPause.addEventListener('click', () => this.callbacks.onOpenHelp());
    this.btnMutePause.addEventListener('click', () => this.callbacks.onToggleMute());
    this.btnFullscreen.addEventListener('click', () => this.toggleFullscreen());
    this.btnFullscreenPause.addEventListener('click', () => this.toggleFullscreen());
    document.addEventListener('fullscreenchange', () => this.syncFullscreenButtons());
    document.addEventListener('webkitfullscreenchange', () => this.syncFullscreenButtons());
    this.syncFullscreenButtons();

    // Device-aware control copy & default panel collapse on narrow/laptop screens
    const isCoarse = window.matchMedia?.('(pointer: coarse)').matches;
    if (isCoarse || window.innerHeight < 540 || window.innerWidth < 1180) {
      if (isCoarse) {
        const ctrl = document.getElementById('controls-hint');
        const inter = document.getElementById('interact-hint');
        if (ctrl) ctrl.innerHTML = '<strong>Hareket:</strong> Yere dokunarak yürü';
        if (inter) inter.innerHTML = '<strong>Etkileşim:</strong> Kediye, odaya veya kaba dokun';
      }
      this.sidePanelCollapsed = true;
    }
    this.applySidePanelState();

    this.buildBreedGrid();

    this.questHeader.addEventListener('click', () => {
      this.questsCollapsed = !this.questsCollapsed;
      this.questListEl.classList.toggle('collapsed', this.questsCollapsed);
      this.questToggleIcon.textContent = this.questsCollapsed ? '▸' : '▾';
    });

    this.btnStart.addEventListener('click', () => {
      const owner = this.titleOwnerInput.value.trim() || DEFAULT_OWNER_NAME;
      this.callbacks.onStartNew(owner, this.selectedDifficulty);
    });
    this.btnContinue.addEventListener('click', () => this.callbacks.onContinueSave());
    this.btnOpenSavesTitle.addEventListener('click', () => this.callbacks.onOpenSaveLoad('load'));
    this.btnOpenAboutTitle.addEventListener('click', () => this.callbacks.onOpenAbout());
    this.btnBackMain.addEventListener('click', () => this.callbacks.onEnterRoom('main'));
    this.btnAutoService.addEventListener('click', () => this.callbacks.onAutoServiceRoom());
    for (const id of TOY_ORDER) {
      const chip = document.getElementById(`toy-${id}`);
      if (!chip) continue;
      const select = () => {
        if (chip.classList.contains('unlocked')) {
          this.callbacks.onSelectToy(id);
        }
      };
      chip.addEventListener('click', select);
      chip.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          select();
        }
      });
    }
    this.btnHouse1.addEventListener('click', () => this.callbacks.onSwitchHouse(1));
    this.btnHouse2.addEventListener('click', () => this.callbacks.onSwitchHouse(2));
    this.ownerPillEl.addEventListener('click', () => this.callbacks.onOpenCustomize());
    this.btnPhoto.addEventListener('click', () => this.callbacks.onTakePhoto());
    this.btnAlbum.addEventListener('click', () => this.callbacks.onOpenAlbum());
    this.btnAlbumClose.addEventListener('click', () => {
      this.closeLightbox();
      this.callbacks.onCloseAlbum();
    });
    this.btnAlbumSnap.addEventListener('click', () => {
      this.closeLightbox();
      this.callbacks.onTakePhoto();
    });
    this.btnLightboxBack.addEventListener('click', () => this.closeLightbox());
    this.btnLightboxDownload.addEventListener('click', () => {
      if (this.activePhotoId) this.callbacks.onDownloadPhoto(this.activePhotoId);
    });
    this.btnLightboxDelete.addEventListener('click', () => {
      if (!this.activePhotoId) return;
      const targetId = this.activePhotoId;
      this.closeLightbox();
      this.callbacks.onDeletePhoto(targetId);
    });
    this.btnJournal.addEventListener('click', () => this.callbacks.onOpenJournal());
    this.btnJournalClose.addEventListener('click', () => this.callbacks.onCloseJournal());
    this.btnCatsPanel.addEventListener('click', () => this.callbacks.onOpenCustomize());
    this.btnSave.addEventListener('click', () => this.callbacks.onOpenSaveLoad('save'));
    this.btnPause.addEventListener('click', () => this.callbacks.onTogglePause());
    this.btnHelp.addEventListener('click', () => this.callbacks.onOpenHelp());
    this.btnHelpClose.addEventListener('click', () => this.callbacks.onCloseHelp());
    this.helpOverlay.addEventListener('click', (e) => {
      if (e.target === this.helpOverlay) this.callbacks.onCloseHelp();
    });
    this.btnStandUp.addEventListener('click', () => this.callbacks.onStandUpFromCouch());
    this.btnMute.addEventListener('click', () => this.callbacks.onToggleMute());
    this.btnExit.addEventListener('click', () => this.callbacks.onRequestExit());
    this.btnResume.addEventListener('click', () => this.callbacks.onResume());
    this.btnPauseCloseX.addEventListener('click', () => this.callbacks.onResume());
    this.pauseOverlay.addEventListener('click', (e) => {
      if (e.target === this.pauseOverlay) this.callbacks.onResume();
    });
    this.btnSavePause.addEventListener('click', () => this.callbacks.onOpenSaveLoad('save'));
    this.btnLoadPause.addEventListener('click', () => this.callbacks.onOpenSaveLoad('load'));
    this.btnCustFromPause.addEventListener('click', () => this.callbacks.onOpenCustomize());
    this.btnAboutPause.addEventListener('click', () => this.callbacks.onOpenAbout());
    this.btnRestartPause.addEventListener('click', () => this.callbacks.onRestart());
    this.btnExitPause.addEventListener('click', () => this.callbacks.onRequestExit());
    this.btnAdoptYes.addEventListener('click', () => this.callbacks.onAdoptYes());
    this.btnAdoptNo.addEventListener('click', () => this.callbacks.onAdoptNo());
    this.btnRestartGo.addEventListener('click', () => this.callbacks.onRestart());
    this.btnExitGo.addEventListener('click', () => this.callbacks.onReturnToTitleDirect());
    this.btnExitSave.addEventListener('click', () => this.callbacks.onExitWithSave());
    this.btnExitNoSave.addEventListener('click', () => this.callbacks.onExitWithoutSave());
    this.btnExitCancel.addEventListener('click', () => this.callbacks.onCancelExit());
    this.exitConfirmOverlay.addEventListener('click', (e) => {
      if (e.target === this.exitConfirmOverlay) this.callbacks.onCancelExit();
    });
    this.btnAboutClose.addEventListener('click', () => this.callbacks.onCloseAbout());
    this.aboutOverlay.addEventListener('click', (e) => {
      if (e.target === this.aboutOverlay) this.callbacks.onCloseAbout();
    });
    this.btnZoomIn.addEventListener('click', () => this.callbacks.onZoomIn());
    this.btnZoomOut.addEventListener('click', () => this.callbacks.onZoomOut());
    this.btnZoomReset.addEventListener('click', () => this.callbacks.onZoomReset());

    // Save & Load modal events
    this.tabSave.addEventListener('click', () => this.switchSaveLoadTab('save'));
    this.tabLoad.addEventListener('click', () => this.switchSaveLoadTab('load'));
    this.saveSlotNameInput.addEventListener('input', () => this.syncSaveActionButtons());
    this.saveSlotNoteInput.addEventListener('input', () => this.syncSaveActionButtons());
    this.btnConfirmSave.addEventListener('click', () => {
      this.callbacks.onSaveGameSlot({
        slotName: this.saveSlotNameInput.value,
        note: this.saveSlotNoteInput.value,
        forceOverwrite: false,
      });
    });
    this.btnOverwriteSave.addEventListener('click', () => {
      this.callbacks.onSaveGameSlot({
        slotName: this.saveSlotNameInput.value,
        note: this.saveSlotNoteInput.value,
        forceOverwrite: true,
      });
    });
    const closeSaveLoad = () => this.callbacks.onCloseSaveLoad();
    this.btnSaveLoadCloseSave.addEventListener('click', closeSaveLoad);
    this.btnSaveLoadCloseLoad.addEventListener('click', closeSaveLoad);
    this.saveloadOverlay.addEventListener('click', (e) => {
      if (e.target === this.saveloadOverlay) closeSaveLoad();
    });

    this.btnCustOwnerSave.addEventListener('click', () => {
      const name = this.custOwnerInput.value.trim() || DEFAULT_OWNER_NAME;
      this.callbacks.onUpdateOwnerName(name);
    });
    this.btnCustCatApply.addEventListener('click', () => {
      if (!this.editingCatId) return;
      const newName = this.custCatNameInput.value.trim();
      if (!newName) return;
      this.callbacks.onUpdateCat(this.editingCatId, newName, this.selectedBreed);
      this.editingCatId = null;
      this.custCatEditor.style.display = 'none';
    });
    this.btnCustCatCancel.addEventListener('click', () => {
      this.editingCatId = null;
      this.custCatEditor.style.display = 'none';
    });
    this.btnCustClose.addEventListener('click', () => {
      this.editingCatId = null;
      this.custCatEditor.style.display = 'none';
      this.callbacks.onCloseCustomize();
    });
  }

  private getFullscreenElement(): Element | null {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
  }

  private toggleFullscreen(): void {
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      if (this.getFullscreenElement()) {
        const exit = doc.exitFullscreen?.bind(doc) ?? doc.webkitExitFullscreen?.bind(doc);
        if (exit) {
          void Promise.resolve(exit()).catch(() => undefined);
        }
      } else {
        const req = root.requestFullscreen?.bind(root) ?? root.webkitRequestFullscreen?.bind(root);
        if (!req) {
          this.showToast('📱 Bu tarayıcı tam ekranı kısıtlıyor — Paylaş → Ana Ekrana Ekle ile tam ekran oynayabilirsin.');
          return;
        }
        void Promise.resolve(req()).catch(() => {
          this.showToast('📱 Tam ekran açılamadı — tarayıcı ayarlarını kontrol et veya Ana Ekrana Ekle.');
        });
      }
    } catch {
      this.showToast('📱 Bu tarayıcı tam ekranı kısıtlıyor — Paylaş → Ana Ekrana Ekle ile tam ekran oynayabilirsin.');
    }
  }

  private syncFullscreenButtons(): void {
    const isFs = Boolean(this.getFullscreenElement());
    const icon = isFs ? '🗗' : '⛶';
    const label = isFs ? 'Tam Ekrandan Çık' : 'Tam Ekran';
    this.btnFullscreen.setAttribute('aria-pressed', isFs ? 'true' : 'false');
    this.btnFullscreen.title = label;
    this.btnFullscreen.innerHTML = `${icon}<span class="btn-lbl"> ${label}</span>`;
    this.btnFullscreenPause.setAttribute('aria-pressed', isFs ? 'true' : 'false');
    this.btnFullscreenPause.textContent = `${icon} ${label}`;
  }

  private lastActiveHouseId: HouseId = 1;

  private applySidePanelState(): void {
    this.sidePanel.classList.toggle('collapsed', this.sidePanelCollapsed);
    this.btnSideToggle.textContent = this.sidePanelCollapsed ? '◂' : '▸';
    this.btnSideToggle.title = this.sidePanelCollapsed ? 'Bildirim Panelini Aç' : 'Bildirim Panelini Kapat';
    this.btnSideToggleTop.setAttribute('aria-expanded', this.sidePanelCollapsed ? 'false' : 'true');
    const isMobileViewport = window.innerWidth <= 900 || window.innerHeight <= 540;
    this.sidePanelBackdrop.classList.toggle('open', isMobileViewport && !this.sidePanelCollapsed && this.sidePanel.classList.contains('visible'));
  }

  private syncDifficultyUI(level: DifficultyLevel): void {
    const cfg = DIFFICULTY_CONFIG[level] ?? DIFFICULTY_CONFIG[DEFAULT_DIFFICULTY];
    this.btnDiffQuick.textContent = `${cfg.emoji} ${cfg.label}`;
    this.btnDiffQuick.className = `hud-btn diff-quick-btn diff-${cfg.id} desktop-only`;
    this.titleDiffDescEl.textContent = cfg.desc;
    this.pauseDiffDescEl.textContent = cfg.desc;
    for (const btn of this.diffOptButtons) {
      const selected = btn.dataset.difficulty === cfg.id;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-checked', selected ? 'true' : 'false');
    }
  }

  private buildBreedGrid(): void {
    this.custBreedGrid.innerHTML = '';
    for (const breedId of BREED_ORDER) {
      const meta = BREED_INFO[breedId];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'breed-btn';
      btn.dataset.breed = breedId;
      btn.innerHTML = `<span class="breed-dot" style="background:${meta.swatch};"></span><span>${meta.name}</span>`;
      btn.addEventListener('click', () => {
        this.selectedBreed = breedId;
        this.refreshBreedSelectionUI();
      });
      this.custBreedGrid.appendChild(btn);
    }
  }

  private refreshBreedSelectionUI(): void {
    const buttons = this.custBreedGrid.querySelectorAll<HTMLButtonElement>('.breed-btn');
    buttons.forEach((b) => {
      b.classList.toggle('selected', b.dataset.breed === this.selectedBreed);
    });
  }

  setLoadingProgress(progress01: number): void {
    if (this.isReady) return;
    const pct = Math.max(1, Math.min(99, Math.round(progress01 * 100)));
    this.btnStart.textContent = `Yükleniyor... %${pct}`;
  }

  setReady(highScore: number, savedData: SaveDataV1 | null, saveSlotsCount = 0): void {
    this.isReady = true;
    const savedTotalCats =
      savedData && Array.isArray(savedData.houses) && savedData.houses.length > 0
        ? savedData.houses.reduce((sum, h) => sum + (Array.isArray(h.cats) ? h.cats.length : 0), 0)
        : savedData && Array.isArray(savedData.cats)
          ? savedData.cats.length
          : 0;
    this.hasSave = savedTotalCats > 0 || saveSlotsCount > 0;
    this.btnStart.disabled = false;

    if (saveSlotsCount > 0) {
      this.btnOpenSavesTitle.style.display = 'inline-flex';
      this.btnOpenSavesTitle.textContent = `📂 Kayıtlı Oyunlar (${saveSlotsCount})`;
    } else {
      this.btnOpenSavesTitle.style.display = 'none';
    }

    if (savedTotalCats > 0 && savedData) {
      this.btnContinue.style.display = 'inline-flex';
      this.btnStart.textContent = '🐾 Yeni Oyun';
      this.titleSaveInfo.style.display = 'inline-block';
      const houseInfo = savedData.secondHouseUnlocked ? ' • 2 Ev' : '';
      const diffCfg = savedData.difficulty ? DIFFICULTY_CONFIG[savedData.difficulty] : null;
      const diffInfo = diffCfg ? ` • ${diffCfg.emoji} ${diffCfg.label}` : '';
      this.titleSaveInfo.textContent = `💾 Son Kayıt: ${savedData.ownerName || DEFAULT_OWNER_NAME} • Gün ${savedData.dayNumber ?? 1} • ${savedTotalCats} Kedi${houseInfo}${diffInfo} • ${Math.floor(savedData.score)} Puan`;
      if (savedData.ownerName) {
        this.titleOwnerInput.value = savedData.ownerName;
      }
      if (savedData.difficulty && DIFFICULTY_CONFIG[savedData.difficulty]) {
        this.selectedDifficulty = savedData.difficulty;
        this.syncDifficultyUI(savedData.difficulty);
      }
    } else if (saveSlotsCount > 0) {
      this.btnContinue.style.display = 'inline-flex';
      this.btnStart.textContent = '🐾 Yeni Oyun';
      this.titleSaveInfo.style.display = 'none';
    } else {
      this.btnContinue.style.display = 'none';
      this.btnStart.textContent = '🐾 Oyuna Başla';
      this.titleSaveInfo.style.display = 'none';
    }

    if (highScore > 0) {
      this.titleBestBadge.style.display = 'inline-block';
      this.titleBestBadge.textContent = `🏆 En Yüksek Puan: ${Math.floor(highScore)}`;
    }
  }

  updateSavePreview(savedData: SaveDataV1 | null, highScore: number, saveSlotsCount = this.saveSlots.length): void {
    if (!this.isReady) return;
    this.setReady(highScore, savedData, saveSlotsCount);
  }

  openSaveLoadUI(
    mode: 'save' | 'load',
    canSave: boolean,
    activeMeta: SaveSlotMeta | null,
    sessionSnap: HudSnapshot | null,
  ): void {
    this.activeSaveMeta = activeMeta;
    this.saveloadTabs.style.display = canSave ? 'flex' : 'none';
    this.saveSlotNameInput.value = '';
    this.saveSlotNoteInput.value = '';

    if (canSave && sessionSnap) {
      const diffCfg = DIFFICULTY_CONFIG[sessionSnap.difficulty] ?? DIFFICULTY_CONFIG[DEFAULT_DIFFICULTY];
      const houseTxt = sessionSnap.secondHouseUnlocked ? ' • 2 Ev' : '';
      this.saveSessionSummary.textContent = `👤 ${sessionSnap.ownerName} • Gün ${sessionSnap.dayNumber} (${sessionSnap.clockText}) • ${diffCfg.emoji} ${diffCfg.label} • ⭐ ${Math.floor(sessionSnap.score)} Puan • 🐱 ${sessionSnap.totalCatCount} Kedi${houseTxt} • ✨ %${Math.round(sessionSnap.hygiene)} Hijyen`;
    }

    if (activeMeta) {
      this.saveActiveBanner.style.display = 'block';
      const noteHint = activeMeta.note ? ` (Not: "${activeMeta.note}")` : '';
      this.saveActiveBanner.textContent = `📌 Aktif kayıt: "${activeMeta.slotName}"${noteHint} — Yeni isim veya not girmezsen mevcut kaydın üzerine yazılır.`;
      this.saveSlotNameInput.placeholder = `Mevcut: ${activeMeta.slotName} (boş bırakırsan üzerine yazar)`;
      this.saveSlotNoteInput.placeholder = activeMeta.note
        ? `Mevcut not: ${activeMeta.note}`
        : 'Yeni bir not eklemek istersen buraya yaz...';
    } else {
      this.saveActiveBanner.style.display = 'none';
      this.saveSlotNameInput.placeholder = 'Örn: 2. Ev Açıldı (boş bırakırsan otomatik ad)';
      this.saveSlotNoteInput.placeholder = 'Örn: Kediler çok mutlu, mama ve kum dolu...';
    }

    this.syncSaveActionButtons();
    this.switchSaveLoadTab(canSave ? mode : 'load');
  }

  private switchSaveLoadTab(tab: 'save' | 'load'): void {
    const isSave = tab === 'save';
    this.tabSave.classList.toggle('active', isSave);
    this.tabLoad.classList.toggle('active', !isSave);
    this.saveloadSavePane.style.display = isSave ? 'block' : 'none';
    this.saveloadLoadPane.style.display = isSave ? 'none' : 'block';
  }

  private syncSaveActionButtons(): void {
    const hasInput =
      this.saveSlotNameInput.value.trim().length > 0 || this.saveSlotNoteInput.value.trim().length > 0;
    if (this.activeSaveMeta) {
      if (hasInput) {
        this.btnConfirmSave.textContent = '💾 Yeni Kayıt Oluştur';
        this.btnOverwriteSave.style.display = 'inline-flex';
      } else {
        this.btnConfirmSave.textContent = '💾 Mevcut Kaydın Üzerine Kaydet';
        this.btnOverwriteSave.style.display = 'none';
      }
    } else {
      this.btnConfirmSave.textContent = '💾 Oyunu Kaydet';
      this.btnOverwriteSave.style.display = 'none';
    }
  }

  renderSaveSlots(slots: SaveSlotMeta[], activeSlotId: string | null): void {
    this.saveSlots = slots;
    this.activeSaveSlotId = activeSlotId;
    this.savesCountBadge.textContent = String(slots.length);

    if (slots.length === 0) {
      this.savesEmpty.style.display = 'block';
      this.savesList.style.display = 'none';
      this.savesList.innerHTML = '';
      return;
    }

    this.savesEmpty.style.display = 'none';
    this.savesList.style.display = 'flex';
    this.savesList.innerHTML = '';

    for (const slot of slots) {
      const diffCfg = DIFFICULTY_CONFIG[slot.difficulty] ?? DIFFICULTY_CONFIG[DEFAULT_DIFFICULTY];
      const isActive = slot.id === this.activeSaveSlotId;
      const dateStr = new Date(slot.savedAt).toLocaleString('tr-TR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      const card = document.createElement('div');
      card.className = isActive ? 'save-slot-card active-slot' : 'save-slot-card';

      const top = document.createElement('div');
      top.className = 'save-slot-top';

      const title = document.createElement('div');
      title.className = 'save-slot-title';
      title.textContent = `💾 ${slot.slotName}`;
      if (isActive) {
        const pill = document.createElement('span');
        pill.className = 'save-slot-active-pill';
        pill.textContent = 'Aktif';
        title.appendChild(pill);
      }

      const dateEl = document.createElement('div');
      dateEl.className = 'save-slot-date';
      dateEl.textContent = `📅 ${dateStr}`;
      top.appendChild(title);
      top.appendChild(dateEl);

      const chips = document.createElement('div');
      chips.className = 'save-slot-chips';
      const chipItems = [
        `👤 ${slot.ownerName}`,
        `☀️ Gün ${slot.dayNumber} • ${slot.clockText}`,
        `${diffCfg.emoji} ${diffCfg.label}`,
        `⭐ ${slot.score} Puan`,
        `✨ ${slot.statusSummary}`,
      ];
      for (const txt of chipItems) {
        const c = document.createElement('span');
        c.className = 'save-chip';
        c.textContent = txt;
        chips.appendChild(c);
      }

      card.appendChild(top);
      card.appendChild(chips);

      if (slot.note) {
        const noteEl = document.createElement('div');
        noteEl.className = 'save-slot-note';
        noteEl.textContent = `📝 ${slot.note}`;
        card.appendChild(noteEl);
      }

      const actions = document.createElement('div');
      actions.className = 'save-slot-actions';

      const btnLoad = document.createElement('button');
      btnLoad.type = 'button';
      btnLoad.className = 'hud-btn small sage';
      btnLoad.textContent = '▶ Yükle / Devam Et';
      btnLoad.addEventListener('click', () => this.callbacks.onLoadGameSlot(slot.id));

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'hud-btn small';
      btnDel.style.background = '#fde2e2';
      btnDel.style.borderColor = '#c93e3e';
      btnDel.style.color = '#8a1c1c';
      btnDel.textContent = '🗑️ Sil';
      btnDel.addEventListener('click', () => this.callbacks.onDeleteGameSlot(slot.id));

      actions.appendChild(btnLoad);
      actions.appendChild(btnDel);
      card.appendChild(actions);

      this.savesList.appendChild(card);
    }
  }

  openCatEditor(catId: string): void {
    const found = this.latestCats.find((c) => c.id === catId);
    if (!found) return;
    this.editingCatId = found.id;
    this.selectedBreed = found.breed;
    this.custCatNameInput.value = found.name;
    this.refreshBreedSelectionUI();
    this.custCatEditor.style.display = 'block';
    this.custCatEditor.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('show');
    this.mobToastBanner.textContent = message;
    this.mobToastBanner.classList.add('show');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('show');
      this.mobToastBanner.classList.remove('show');
      this.toastTimer = null;
    }, 3800);

    // Also record in collapsible side panel recent events log
    if (this.recentNotifs[0] !== message) {
      this.recentNotifs.unshift(message);
      if (this.recentNotifs.length > 5) {
        this.recentNotifs.length = 5;
      }
      this.notifLogEl.innerHTML = '';
      for (const entry of this.recentNotifs) {
        const item = document.createElement('div');
        item.className = 'notif-log-item';
        item.textContent = entry;
        this.notifLogEl.appendChild(item);
      }
    }
  }

  triggerShutterFlash(): void {
    this.shutterFlashEl.classList.add('flash');
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        this.shutterFlashEl.classList.remove('flash');
      });
    });
  }

  private openLightbox(photo: PhotoEntry): void {
    this.activePhotoId = photo.id;
    this.lightboxImg.src = photo.dataUrl;
    this.lightboxCaption.textContent = photo.caption;
    const dateStr = new Date(photo.timestamp).toLocaleTimeString('tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    this.lightboxMeta.textContent = `🕒 Oyun Saati: ${photo.clockText} • 📍 ${photo.roomLabel} • Çekim: ${dateStr}`;
    this.albumLightbox.classList.add('open');
    this.albumGrid.style.display = 'none';
    this.albumEmpty.style.display = 'none';
  }

  private closeLightbox(): void {
    this.activePhotoId = null;
    this.albumLightbox.classList.remove('open');
    this.albumGrid.style.display = this.albumPhotos.length > 0 ? 'grid' : 'none';
    this.albumEmpty.style.display = this.albumPhotos.length === 0 ? 'block' : 'none';
  }

  renderAlbum(photos: PhotoEntry[]): void {
    this.albumPhotos = photos;
    const count = photos.length;
    this.albumCountBadgeEl.textContent = String(count);
    this.albumCountBadgeEl.style.display = count > 0 ? 'inline-flex' : 'none';
    this.albumSub.textContent =
      count > 0
        ? `Albümünde ${count} güzel anı saklı! Büyütmek, indirmek veya silmek için bir fotoğrafa tıkla.`
        : 'Evindeki patili dostlarınla yakaladığın en güzel anıları burada sakla!';

    if (this.activePhotoId && !photos.some((p) => p.id === this.activePhotoId)) {
      this.activePhotoId = null;
      this.albumLightbox.classList.remove('open');
    }

    const inLightbox = this.activePhotoId !== null;
    this.albumEmpty.style.display = !inLightbox && count === 0 ? 'block' : 'none';
    this.albumGrid.style.display = !inLightbox && count > 0 ? 'grid' : 'none';
    this.albumGrid.innerHTML = '';

    for (const photo of photos) {
      const card = document.createElement('div');
      card.className = 'polaroid-card';
      const img = document.createElement('img');
      img.className = 'polaroid-thumb';
      img.src = photo.dataUrl;
      img.alt = photo.caption;

      const cap = document.createElement('div');
      cap.className = 'polaroid-caption';
      cap.textContent = photo.caption;

      const meta = document.createElement('div');
      meta.className = 'polaroid-meta';
      meta.innerHTML = `<span>🕒 ${photo.clockText}</span><span>🔍 Büyüt</span>`;

      const actions = document.createElement('div');
      actions.className = 'polaroid-actions';
      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'polaroid-dl-btn';
      dlBtn.textContent = '⬇️ İndir';
      dlBtn.title = 'Fotoğrafı cihazına indir';
      dlBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onDownloadPhoto(photo.id);
      });
      actions.appendChild(dlBtn);

      card.appendChild(img);
      card.appendChild(cap);
      card.appendChild(meta);
      card.appendChild(actions);
      card.addEventListener('click', () => this.openLightbox(photo));
      this.albumGrid.appendChild(card);
    }
  }

  private formatDayPhase(dayNumber: number, phase: DayPhase, clockText: string): { text: string; full: string; cls: string } {
    if (phase === 'night') return { text: `🌙 Gün ${dayNumber} • ${clockText} • Gece`, full: `Gün ${dayNumber} • ${clockText} • Gece`, cls: 'day-pill night' };
    if (phase === 'evening') return { text: `🌅 Gün ${dayNumber} • ${clockText} • Akşam`, full: `Gün ${dayNumber} • ${clockText} • Akşam`, cls: 'day-pill evening' };
    if (phase === 'dawn') return { text: `🌤️ Gün ${dayNumber} • ${clockText} • Şafak`, full: `Gün ${dayNumber} • ${clockText} • Şafak`, cls: 'day-pill' };
    return { text: `☀️ Gün ${dayNumber} • ${clockText} • Gündüz`, full: `Gün ${dayNumber} • ${clockText} • Gündüz`, cls: 'day-pill' };
  }

  syncMuteButton(muted: boolean): void {
    this.btnMute.textContent = muted ? '🔇' : '🔊';
    this.btnMute.classList.toggle('muted', muted);
    this.btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
    this.btnMute.setAttribute(
      'aria-label',
      muted ? 'Müzik ve Efektleri Aç' : 'Müzik ve Efektleri Sessize Al',
    );
    this.btnMutePause.textContent = muted ? '🔇 Sessiz' : '🔊 Ses Açık';
  }

  openExitConfirmUI(activeMeta: SaveSlotMeta | null, sessionSnap: HudSnapshot | null): void {
    if (sessionSnap) {
      const diffCfg = DIFFICULTY_CONFIG[sessionSnap.difficulty] ?? DIFFICULTY_CONFIG[DEFAULT_DIFFICULTY];
      const houseTxt = sessionSnap.secondHouseUnlocked ? ' • 2 Ev' : '';
      this.exitSessionSummary.textContent = `👤 ${sessionSnap.ownerName} • Gün ${sessionSnap.dayNumber} (${sessionSnap.clockText}) • ${diffCfg.emoji} ${diffCfg.label} • ⭐ ${Math.floor(sessionSnap.score)} Puan • 🐱 ${sessionSnap.totalCatCount} Kedi${houseTxt}`;
    } else {
      this.exitSessionSummary.textContent = '';
    }
    if (activeMeta) {
      this.exitSaveHint.textContent = `📌 "Kaydet ve Çık" seçersen "${activeMeta.slotName}" kaydının üzerine yazılır.`;
    } else {
      this.exitSaveHint.textContent = '💾 "Kaydet ve Çık" seçersen mevcut ilerlemen yeni bir kayıt olarak saklanır.';
    }
  }

  update(snap: HudSnapshot): void {
    this.latestCats = snap.allCats.length > 0 ? snap.allCats : snap.cats;
    if (snap.screen === 'title') {
      this.openedFromTitle = true;
    } else if (snap.screen === 'playing' || snap.screen === 'paused' || snap.screen === 'gameover') {
      this.openedFromTitle = false;
    }
    const inGame =
      snap.screen !== 'title' &&
      !((snap.screen === 'saveload' || snap.screen === 'about') && this.openedFromTitle);
    this.hudHeader.classList.toggle('visible', inGame);
    this.hudFooter.classList.toggle('visible', inGame);
    this.sidePanel.classList.toggle('visible', inGame);
    this.mobileBottomDock.classList.toggle('visible', snap.screen === 'playing');
    this.mobileToastSlot.classList.toggle('visible', snap.screen === 'playing');
    this.mobCouchBanner.classList.toggle('visible', snap.screen === 'playing' && snap.restingOnCouch);
    const isMobileViewport = window.innerWidth <= 900 || window.innerHeight <= 540;
    this.sidePanelBackdrop.classList.toggle('open', inGame && isMobileViewport && !this.sidePanelCollapsed);
    this.lastActiveHouseId = snap.activeHouseId;

    const isMainRoom = snap.currentRoom === 'main';
    this.btnMobFood.style.display = isMainRoom ? 'inline-flex' : 'none';
    this.btnMobLitter.style.display = isMainRoom ? 'inline-flex' : 'none';
    this.btnMobHouse.style.display = isMainRoom && snap.secondHouseUnlocked ? 'inline-flex' : 'none';
    this.btnMobHouse.textContent = snap.activeHouseId === 1 ? '🏠2' : '🏠1';
    this.btnMobMain.style.display = isMainRoom ? 'none' : 'inline-flex';
    this.btnMobAuto.style.display = isMainRoom ? 'none' : 'inline-flex';
    this.mobFoodDot.classList.toggle('show', snap.warnings.foodLow || snap.warnings.waterLow);
    this.mobLitterDot.classList.toggle('show', snap.warnings.litterDirty);

    if (snap.nearestInteractLabel && snap.screen === 'playing') {
      this.btnMobileInteract.style.display = 'inline-flex';
      this.btnMobileInteract.textContent = snap.nearestInteractLabel;
    } else {
      this.btnMobileInteract.style.display = 'none';
    }
    this.zoomControlsEl.classList.toggle('visible', snap.screen === 'playing');
    this.btnZoomReset.textContent = `${Math.round((snap.zoom || 1) * 100)}%`;

    if (inGame && snap.difficulty && snap.difficulty !== this.selectedDifficulty) {
      this.selectedDifficulty = snap.difficulty;
      this.syncDifficultyUI(snap.difficulty);
    }

    const pct = Math.max(0, Math.min(100, Math.round((snap.dayTime ?? 0) * 100)));
    this.timeBarFillEl.style.width = `${pct}%`;
    this.timeBarKnobEl.style.left = `${pct}%`;
    for (const btn of this.speedButtons) {
      btn.classList.toggle('active', Number(btn.dataset.speed) === snap.timeSpeed);
    }
    this.pausedTimeBadgeEl.classList.toggle('visible', snap.screen === 'playing' && snap.timeSpeed === 0);
    this.couchRestBannerEl.classList.toggle('visible', snap.screen === 'playing' && snap.restingOnCouch);

    this.albumCountBadgeEl.textContent = String(snap.photoCount);
    this.albumCountBadgeEl.style.display = snap.photoCount > 0 ? 'inline-flex' : 'none';

    this.titleOverlay.classList.toggle('open', snap.screen === 'title');
    this.pauseOverlay.classList.toggle('open', snap.screen === 'paused');
    this.saveloadOverlay.classList.toggle('open', snap.screen === 'saveload');
    this.customizeOverlay.classList.toggle('open', snap.screen === 'customize');
    this.journalOverlay.classList.toggle('open', snap.screen === 'journal');
    this.albumOverlay.classList.toggle('open', snap.screen === 'album');
    this.helpOverlay.classList.toggle('open', snap.screen === 'help');
    this.exitConfirmOverlay.classList.toggle('open', snap.screen === 'exit_confirm');
    this.aboutOverlay.classList.toggle('open', snap.screen === 'about');
    this.doorOverlay.classList.toggle('open', snap.screen === 'door');
    this.goOverlay.classList.toggle('open', snap.screen === 'gameover');

    this.ownerPillEl.textContent = `👤 ${snap.ownerName}`;
    const dp = this.formatDayPhase(snap.dayNumber, snap.dayPhase, snap.clockText || '08:52');
    this.dayPillEl.textContent = dp.text;
    this.dayPillEl.title = dp.full;
    this.dayPillEl.className = dp.cls;

    this.scoreEl.textContent = String(Math.floor(snap.score));
    this.catsEl.textContent = snap.secondHouseUnlocked
      ? `${snap.totalCatCount}/${snap.maxCats}`
      : `${snap.totalCatCount}/${snap.maxCatsPerHouse}`;

    // House Switcher ("1. Ev" / "2. Ev") when 2nd house is unlocked
    this.houseSwitcherEl.style.display = snap.secondHouseUnlocked ? 'inline-flex' : 'none';
    if (snap.secondHouseUnlocked) {
      const h1 = snap.houses.find((h) => h.id === 1);
      const h2 = snap.houses.find((h) => h.id === 2);
      this.btnHouse1.classList.toggle('active', snap.activeHouseId === 1);
      this.btnHouse2.classList.toggle('active', snap.activeHouseId === 2);
      if (h1) {
        this.house1CountEl.textContent = String(h1.catCount);
        this.house1WarnEl.style.display = h1.hasWarning && snap.activeHouseId !== 1 ? 'inline-flex' : 'none';
      }
      if (h2) {
        this.house2CountEl.textContent = String(h2.catCount);
        this.house2WarnEl.style.display = h2.hasWarning && snap.activeHouseId !== 2 ? 'inline-flex' : 'none';
      }
    }

    // Show "Ana Odaya Dön" & "Hepsini Bak" whenever inside Mama Odası or Kum Odası
    this.btnBackMain.style.display = snap.currentRoom !== 'main' ? 'inline-flex' : 'none';
    this.btnAutoService.style.display = snap.currentRoom !== 'main' ? 'inline-flex' : 'none';

    this.hygieneLabelEl.textContent = snap.secondHouseUnlocked
      ? `✨${snap.activeHouseId}E`
      : '✨';
    const hyg = Math.max(0, Math.min(100, Math.round(snap.hygiene)));
    this.hygienePctEl.textContent = `${hyg}%`;
    this.hygieneFillEl.style.width = `${hyg}%`;
    this.hygieneFillEl.classList.toggle('warn', hyg <= 55 && hyg > 28);
    this.hygieneFillEl.classList.toggle('crit', hyg <= 28);

    this.btnPause.classList.toggle('active-pause', snap.paused);
    this.btnPause.textContent = '☰ Menü';
    this.btnPause.setAttribute('aria-label', snap.paused ? 'Menü (Oyun Duraklatıldı)' : 'Menü');
    this.syncMuteButton(snap.muted);

    // Daily Quests compact widget inside side panel
    this.renderQuests(snap.quests);

    // Toy chips (clickable to pin active toy; click again to return to auto-favorite)
    for (const id of TOY_ORDER) {
      const chip = document.getElementById(`toy-${id}`);
      if (!chip) continue;
      const unlocked = snap.unlockedToys.includes(id);
      const selected = unlocked && snap.selectedToy === id;
      const info = TOY_INFO[id];
      chip.classList.toggle('unlocked', unlocked);
      chip.classList.toggle('selected', selected);
      chip.setAttribute('aria-pressed', selected ? 'true' : 'false');
      chip.title = unlocked
        ? selected
          ? `${info.name} seçili — Otomatik favori seçime dönmek için tekrar tıkla`
          : `Tıkla: ${info.name} seç (şu an otomatik favori oyuncak kullanılıyor)`
        : `${info.name} henüz kilitli — Meraklı kediler evi gezerken bulur`;
      chip.textContent = unlocked
        ? `${selected ? '✓ ' : ''}${info.emoji} ${info.name}`
        : `🔒 ${info.name}`;
    }

    // Alerts (rendered inside collapsible right side panel so play area is never covered!)
    const alerts: Array<{
      text: string;
      cls?: string;
      door?: boolean;
      room?: RoomId;
      house?: HouseId;
      catId?: string;
    }> = [];

    if (snap.warnings.hygieneGraceSeconds !== null) {
      const sec = Math.max(1, Math.ceil(snap.warnings.hygieneGraceSeconds));
      const targetHouse = snap.warnings.hygieneGraceHouseId;
      const hPrefix = snap.secondHouseUnlocked && targetHouse ? `${targetHouse}. Ev ` : '';
      alerts.push({
        text: `🚨 ${hPrefix}Hijyen Kritik! Temizlemek için ${sec} sn!`,
        cls: 'alert-pill grace-danger',
        house: targetHouse && targetHouse !== snap.activeHouseId ? targetHouse : undefined,
        room:
          targetHouse && targetHouse !== snap.activeHouseId
            ? 'litter_room'
            : snap.currentRoom === 'main'
              ? 'litter_room'
              : undefined,
      });
    }

    for (const fc of snap.warnings.freakoutCats) {
      const hTag = snap.secondHouseUnlocked ? `[${fc.houseId}. Ev] ` : '';
      if (fc.kind === 'freakout') {
        alerts.push({
          text: `⚠️ ${hTag}${fc.name} tırladı! (Gitmek için tıkla)`,
          cls: 'alert-pill freakout-link',
          catId: fc.id,
        });
      } else {
        alerts.push({
          text: `🌙 ${hTag}${fc.name} yaramazlık yapıyor! (Gitmek için tıkla)`,
          cls: 'alert-pill mischief-link',
          catId: fc.id,
        });
      }
    }

    if (snap.warnings.doorVisitor) {
      alerts.push({ text: '🚪 Kapıda Yeni Kedi Var! (Tıkla)', door: true });
    }
    if (snap.secondHouseUnlocked && snap.warnings.otherHouseAttention) {
      const otherId = snap.warnings.otherHouseAttention;
      alerts.push({
        text: `🏠 ${otherId}. Ev İlgi Bekliyor! (Geç)`,
        house: otherId,
      });
    }
    if (snap.warnings.hygieneLow && snap.warnings.hygieneGraceSeconds === null) {
      alerts.push({
        text: snap.secondHouseUnlocked
          ? `🧹 ${snap.activeHouseId}. Ev Hijyeni Düşük!`
          : '🧹 Ev Hijyeni Düşük!',
      });
    }
    if (snap.warnings.litterDirty && snap.currentRoom !== 'litter_room') {
      alerts.push({ text: '🪣 Kum Odası Kirli! (Tıkla)', room: 'litter_room' });
    }
    if ((snap.warnings.foodLow || snap.warnings.waterLow) && snap.currentRoom !== 'food_room') {
      const txt =
        snap.warnings.foodLow && snap.warnings.waterLow
          ? '🍽️ Mama & Su Azaldı! (Tıkla)'
          : snap.warnings.foodLow
            ? '🍗 Mama Azaldı! (Tıkla)'
            : '💧 Su Azaldı! (Tıkla)';
      alerts.push({ text: txt, room: 'food_room' });
    }

    const alertCount = alerts.length;
    this.sideAlertBadge.textContent = String(alertCount);
    this.sideAlertBadge.classList.toggle('has-alerts', alertCount > 0);
    this.topAlertBadge.textContent = String(alertCount);
    this.topAlertBadge.classList.toggle('has-alerts', alertCount > 0);
    this.alertsEmptyEl.style.display = alertCount === 0 ? 'block' : 'none';

    const alertsKey = alerts.map((a) => `${a.text}:${a.catId ?? ''}:${a.room ?? ''}:${a.house ?? ''}`).join('|');
    if (alertsKey !== this.lastAlertsKey) {
      this.lastAlertsKey = alertsKey;
      this.alertsEl.innerHTML = '';
      for (const a of alerts) {
        const pill = document.createElement('div');
        pill.className =
          a.cls ??
          (a.door ? 'alert-pill door' : a.room || a.house || a.catId ? 'alert-pill room-link' : 'alert-pill');
        pill.textContent = a.text;
        if (a.catId) {
          const targetCatId = a.catId;
          pill.addEventListener('click', () => this.callbacks.onJumpToCat(targetCatId));
        } else if (a.door) {
          pill.addEventListener('click', () => this.callbacks.onClickDoorAlert());
        } else if (a.house && a.room) {
          const targetHouse = a.house;
          const targetRoom = a.room;
          pill.addEventListener('click', () => {
            this.callbacks.onSwitchHouse(targetHouse);
            this.callbacks.onEnterRoom(targetRoom);
          });
        } else if (a.house) {
          const targetHouse = a.house;
          pill.addEventListener('click', () => this.callbacks.onSwitchHouse(targetHouse));
        } else if (a.room) {
          const targetRoom = a.room;
          pill.addEventListener('click', () => this.callbacks.onEnterRoom(targetRoom));
        }
        this.alertsEl.appendChild(pill);
      }
    }

    // Pause inspection panel
    if (snap.screen === 'paused') {
      const rs = snap.roomSummary;
      const housePrefix = snap.secondHouseUnlocked ? `🏠 ${snap.activeHouseId}. Ev  •  ` : '';
      this.pauseStationSummary.textContent =
        `${housePrefix}🍽️ Mama Odası (${rs.foodCount} Mama %${Math.round(rs.foodAvg)} • ${rs.waterCount} Su %${Math.round(rs.waterAvg)})  |  🪣 Kum Odası (${rs.litterCount} Kap %${Math.round(rs.litterCleanAvg)})`;
      this.renderCatList(this.pauseCatList, snap.cats, true, false);
    }

    // Customize modal (shows all cats across unlocked houses)
    if (snap.screen === 'customize') {
      if (this.lastScreen !== 'customize') {
        this.custOwnerInput.value = snap.ownerName;
      }
      this.renderCatList(this.custCatList, this.latestCats, true, snap.secondHouseUnlocked);
    }

    // Cat Journal / Album modal
    if (snap.screen === 'journal') {
      const houseNote = snap.secondHouseUnlocked ? ' • 2 Ev' : '';
      this.journalSub.textContent = `${snap.ownerName} Evinin Günlüğü • Gün ${snap.dayNumber} (${this.latestCats.length} Kedi${houseNote})`;
      this.renderJournal(this.latestCats, snap.secondHouseUnlocked);
    }

    // Door candidate card
    if (snap.screen === 'door' && snap.doorCandidate) {
      const bMeta = BREED_INFO[snap.doorCandidate.breed] ?? BREED_INFO.ginger;
      this.doorCatName.textContent = `🐱 ${snap.doorCandidate.name}`;
      this.doorCatBreed.textContent = `Tür: ${bMeta.name}`;
      this.doorCatTrait.textContent = `${snap.doorCandidate.traitLabel} • ${snap.doorCandidate.traitDesc}`;
      if (!snap.secondHouseUnlocked && snap.totalCatCount >= snap.maxCatsPerHouse) {
        this.doorCatDesc.textContent = `🏠 1. Ev doldu (20/20)! ${snap.doorCandidate.name} sahiplenildiğinde 2. Ev otomatik tutulacak ve yeni dostun oraya yerleşecek!`;
      } else if (snap.secondHouseUnlocked) {
        const h1Count = snap.houses.find((h) => h.id === 1)?.catCount ?? 0;
        const targetHouse = h1Count < snap.maxCatsPerHouse ? '1. Eve' : '2. Eve';
        this.doorCatDesc.textContent = `${snap.doorCandidate.name} ailene katılmak istiyor! Sahiplenirsen ${targetHouse} yerleşecek.`;
      } else {
        this.doorCatDesc.textContent = `${snap.doorCandidate.name} evine katılmak istiyor! Daha fazla kedi daha yüksek puan ve daha fazla aksiyon demek.`;
      }
    }

    // Game Over card
    if (snap.screen === 'gameover') {
      this.goScore.textContent = `Toplam Puan: ${Math.floor(snap.score)}`;
      this.goBest.textContent = `En Yüksek Puan: ${Math.floor(snap.highScore)}`;
      this.goCats.textContent = snap.secondHouseUnlocked
        ? `Toplam Kedi Sayısı: ${snap.totalCatCount} (2 Ev)`
        : `Evdeki Kedi Sayısı: ${snap.totalCatCount}`;
      this.goToys.textContent = `Açılan Özel Oyuncaklar: ${snap.unlockedToys.length} / ${TOY_ORDER.length}`;
    }

    this.lastScreen = snap.screen;
  }

  private escapeHtml(raw: string): string {
    return raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  triggerStartFromKeyboard(): void {
    if (!this.btnStart.disabled) {
      this.btnStart.click();
    }
  }

  private renderQuests(quests: DailyQuest[]): void {
    const key = quests.map((q) => `${q.id}:${q.progress}:${q.completed}:${q.failed}`).join('|');
    if (key === this.lastQuestsKey) return;
    this.lastQuestsKey = key;
    this.questListEl.innerHTML = '';

    for (const q of quests) {
      const item = document.createElement('div');
      item.className = q.completed ? 'quest-item done' : q.failed ? 'quest-item failed' : 'quest-item';
      const status = q.completed
        ? '✅'
        : q.failed
          ? '❌'
          : q.target > 1
            ? `${q.progress}/${q.target}`
            : `+${q.reward}`;
      item.innerHTML = `<span>${this.escapeHtml(q.title)}</span><span style="font-weight:700;white-space:nowrap;">${status}</span>`;
      this.questListEl.appendChild(item);
    }
  }

  private renderJournal(cats: CatSnapshot[], showHouseTag: boolean): void {
    this.journalList.innerHTML = '';
    for (const c of cats) {
      const bMeta = BREED_INFO[c.breed] ?? BREED_INFO.ginger;
      const favToy = TOY_INFO[c.favoriteToy] ?? TOY_INFO.feather;
      const moodLabel =
        c.behavior === 'freakout'
          ? '⚡ Tırlıyor!'
          : c.behavior === 'night_mischief'
            ? '🌙 Gece Yaramazlığı!'
            : c.behavior === 'couch_cuddle'
              ? '🛋️ Kucakta Uyuyor'
              : c.behavior === 'sleep'
                ? '💤 Mışıl Mışıl Uyuyor'
                : c.happiness >= 80
                  ? '😊 Çok Mutlu'
                  : c.happiness >= 50
                    ? '🙂 Keyfi Yerinde'
                    : '😿 İlgi Bekliyor';

      const hist = c.happinessHistory.length > 0 ? c.happinessHistory : [Math.round(c.happiness)];
      const avgHappy = Math.round(hist.reduce((a, b) => a + b, 0) / hist.length);

      const barsHtml = hist
        .map((val) => {
          const h = Math.max(15, Math.min(100, Math.round(val)));
          const color = val >= 75 ? '#5ea365' : val >= 45 ? '#e8a435' : '#d94848';
          return `<div class="spark-bar" style="height:${h}%;background:${color};" title="%${Math.round(val)}"></div>`;
        })
        .join('');

      const houseTagHtml = showHouseTag
        ? `<span class="house-tag${c.houseId === 2 ? ' h2' : ''}">${c.houseId}. Ev</span>`
        : '';

      const entry = document.createElement('div');
      entry.className = 'journal-entry';
      entry.innerHTML = `
        <div class="journal-top">
          <div class="cat-name-tag">
            <span class="breed-dot" style="background:${bMeta.swatch};"></span>
            <span style="font-size:15px;">${this.escapeHtml(c.name)}</span>
            <span class="cat-trait-tag">(${this.escapeHtml(bMeta.name)})</span>
            ${houseTagHtml}
          </div>
          <span class="journal-chip">${moodLabel}</span>
        </div>
        <div class="journal-meta">
          <span class="journal-chip">✨ ${this.escapeHtml(c.traitLabel)}</span>
          <span class="journal-chip">🎁 Favori: ${favToy.emoji} ${favToy.name}</span>
          ${c.mischievous ? '<span class="journal-chip">🌙 Gece Yaramazı</span>' : ''}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:#7c5239;margin-top:2px;">
          <span>Bugünkü Mutluluk Geçmişi</span>
          <strong>Ort. %${avgHappy} • Şu an %${Math.round(c.happiness)}</strong>
        </div>
        <div class="sparkline-wrap">${barsHtml}</div>
      `;
      this.journalList.appendChild(entry);
    }
  }

  private renderCatList(container: HTMLElement, cats: CatSnapshot[], allowEdit: boolean, showHouseTag: boolean): void {
    container.innerHTML = '';
    for (const c of cats) {
      const bMeta = BREED_INFO[c.breed] ?? BREED_INFO.ginger;
      const row = document.createElement('div');
      row.className =
        c.behavior === 'freakout' || c.behavior === 'night_mischief' ? 'cat-status-row freakout' : 'cat-status-row';
      const stateText =
        c.behavior === 'freakout'
          ? '⚡ TIRLIYOR!'
          : c.behavior === 'night_mischief'
            ? '🌙 GECE YARAMAZLIĞI!'
            : c.behavior === 'couch_cuddle'
              ? '🛋️ Kucakta Uyuyor'
              : c.behavior === 'go_couch'
                ? '🛋️ Koltuğa Geliyor'
                : c.behavior === 'sleep'
                  ? c.sleepingInBed
                    ? '🛏️ Yatakta Uyuyor'
                    : '💤 Uyuyor'
                  : c.behavior === 'go_sleep'
                    ? '🛏️ Yatağa Gidiyor'
                    : c.behavior === 'eat'
                      ? '🍗 Mama Yiyor'
                      : c.behavior === 'drink'
                        ? '💧 Su İçiyor'
                        : c.behavior === 'use_litter'
                          ? '🪣 Kumda'
                          : '🐾 Geziniyor';

      const houseTagHtml = showHouseTag
        ? `<span class="house-tag${c.houseId === 2 ? ' h2' : ''}">${c.houseId}. Ev</span>`
        : '';

      const leftDiv = document.createElement('div');
      leftDiv.innerHTML = `
        <div class="cat-name-tag">
          <span class="breed-dot" style="background:${bMeta.swatch};"></span>
          <span>${this.escapeHtml(c.name)}</span>
          <span class="cat-trait-tag">(${this.escapeHtml(bMeta.name)} • ${this.escapeHtml(c.traitLabel)})</span>
          ${houseTagHtml}
        </div>
        <div class="cat-trait-tag">${stateText}</div>
      `;

      const rightDiv = document.createElement('div');
      rightDiv.className = 'mini-stats';
      rightDiv.innerHTML = `
        <span>🍗${Math.round(c.hunger)}%</span>
        <span>💧${Math.round(c.thirst)}%</span>
        <span>❤️${Math.round(c.happiness)}%</span>
      `;

      if (allowEdit) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'hud-btn small';
        editBtn.textContent = '✏️';
        editBtn.title = `${c.name} Düzenle`;
        editBtn.addEventListener('click', () => {
          this.callbacks.onOpenCustomize(c.id);
          this.openCatEditor(c.id);
        });
        rightDiv.appendChild(editBtn);
      }

      row.appendChild(leftDiv);
      row.appendChild(rightDiv);
      container.appendChild(row);
    }
  }
}
