import Phaser from 'phaser';
import { deleteState, loadState, registerAutoSave, saveState } from './kit/platform';
import { gameEvents } from './events';
import { BootScene } from './scenes/BootScene';
import { HomeScene } from './scenes/HomeScene';
import { HudController } from './hud';
import { gameAudio } from './audio';
import { PhotoAlbumStore } from './album';
import { SaveSlotsStore } from './saves';
import { DEFAULT_DIFFICULTY, HIGH_SCORE_KEY, SAVE_STORAGE_KEY } from './config';
import type { CatBreed, DifficultyLevel, HouseId, HudSnapshot, RoomId, SaveDataV1, TimeSpeed, ToyId } from './types';

function enableTileSpriteHardwareRepeat(game: Phaser.Game): void {
  const nodes = (game.renderer as unknown as { renderNodes?: { getNode?: (k: string) => unknown } })?.renderNodes;
  const submitter = nodes?.getNode?.('SubmitterTileSprite') as { _renderOptions?: { wrapFrame?: boolean } } | undefined;
  const texturer = nodes?.getNode?.('TexturerTileSprite') as {
    _hwRepeatPatched?: boolean;
    run?: (ctx: unknown, go: { isCropped?: boolean }, el: unknown) => void;
    frame?: {
      u0: number;
      v0: number;
      u1: number;
      v1: number;
      source?: { glTexture?: { wrapS: number; wrapT: number } };
    };
    uvMatrix?: { quad: number[] };
  } | undefined;

  if (!submitter || !texturer || texturer._hwRepeatPatched || !texturer.run) return;
  texturer._hwRepeatPatched = true;
  const origRun = texturer.run;
  texturer.run = function (ctx: unknown, go: { isCropped?: boolean }, el: unknown) {
    origRun.call(this, ctx, go, el);
    const f = this.frame;
    const glTex = f?.source?.glTexture;
    const hwRepeat =
      !go.isCropped &&
      glTex?.wrapS === Phaser.Textures.WrapMode.REPEAT &&
      glTex?.wrapT === Phaser.Textures.WrapMode.REPEAT &&
      f?.u0 === 0 &&
      f?.v0 === 1 &&
      f?.u1 === 1 &&
      f?.v1 === 0;
    if (submitter._renderOptions) {
      submitter._renderOptions.wrapFrame = !hwRepeat;
    }
    if (hwRepeat && this.uvMatrix) {
      const q = this.uvMatrix.quad;
      q[1] = 1 - q[1];
      q[3] = 1 - q[3];
      q[5] = 1 - q[5];
      q[7] = 1 - q[7];
    }
  };
}

function isValidSave(raw: unknown): raw is SaveDataV1 {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Partial<SaveDataV1>;
  const hasHouses =
    Array.isArray(obj.houses) &&
    obj.houses.some((h) => h && Array.isArray(h.cats) && h.cats.length > 0);
  const hasLegacyCats = Array.isArray(obj.cats) && obj.cats.length > 0;
  return (hasHouses || hasLegacyCats) && Number.isFinite(obj.hygiene);
}

async function bootstrap(): Promise<void> {
  let savedHighScore = 0;
  let loadedSave: SaveDataV1 | null = null;
  let activeSaveSlotId: string | null = null;
  let sceneReady = false;
  const albumStore = new PhotoAlbumStore();
  const saveSlotsStore = new SaveSlotsStore();
  const containerEl = document.getElementById('game-container');
  const initialWidth = Math.max(1, Math.floor(containerEl?.clientWidth || window.innerWidth));
  const initialHeight = Math.max(1, Math.floor(containerEl?.clientHeight || window.innerHeight));

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-container',
    backgroundColor: '#5c3924',
    scale: {
      parent: 'game-container',
      mode: Phaser.Scale.RESIZE,
      width: initialWidth,
      height: initialHeight,
    },
    render: {
      antialias: true,
      mipmapFilter: 'LINEAR_MIPMAP_LINEAR',
    },
    callbacks: {
      postBoot: enableTileSpriteHardwareRepeat,
    },
    scene: [BootScene, HomeScene],
  });

  // Keep Phaser canvas strictly matched 1:1 to #game-container whenever HUD, side panel, or fullscreen changes
  const syncContainerSize = () => {
    if (!containerEl || !game.isBooted || !game.scale) return;
    const rect = containerEl.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    if (game.scale.width !== w || game.scale.height !== h) {
      game.scale.setParentSize(w, h);
      game.scale.resize(w, h);
      game.scale.updateBounds();
    } else {
      game.scale.updateBounds();
    }
  };
  if (containerEl && typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      window.requestAnimationFrame(syncContainerSize);
    });
    ro.observe(containerEl);
  }
  document.addEventListener('fullscreenchange', () => {
    window.requestAnimationFrame(syncContainerSize);
    window.setTimeout(syncContainerSize, 150);
  });
  document.addEventListener('webkitfullscreenchange', () => {
    window.requestAnimationFrame(syncContainerSize);
    window.setTimeout(syncContainerSize, 150);
  });
  window.addEventListener('resize', () => {
    window.requestAnimationFrame(syncContainerSize);
  });

  const getHome = (): HomeScene | null => {
    const s = game.scene.getScene('HomeScene');
    return s && s instanceof HomeScene && s.sys?.isActive() ? s : null;
  };

  const refreshSaveUI = (): void => {
    const slots = saveSlotsStore.getSlots();
    hud.renderSaveSlots(slots, activeSaveSlotId);
    hud.updateSavePreview(loadedSave, savedHighScore, slots.length);
  };

  const persistAutoSave = async (): Promise<void> => {
    const home = getHome();
    if (!home) return;
    const payload = home.buildSavePayload();
    if (!payload) return;
    loadedSave = payload;
    try {
      // If playing inside an active named save slot, silently keep it up to date as well
      if (activeSaveSlotId && saveSlotsStore.getSlotMeta(activeSaveSlotId)) {
        await saveSlotsStore.saveSlot(payload, {
          existingSlotId: activeSaveSlotId,
          overwriteExisting: true,
        });
      } else {
        await saveState(SAVE_STORAGE_KEY, payload);
      }
      refreshSaveUI();
    } catch {
      // Non-fatal
    }
  };

  const triggerTakePhoto = (): void => {
    const home = getHome();
    if (!home) return;
    if (home.getPublicState().screen === 'album') {
      home.closeAlbumModal();
    }
    hud.triggerShutterFlash();
    home.capturePhoto((dataUrl, meta) => {
      void albumStore.addPhoto(dataUrl, meta).then((entry) => {
        if (!entry) return;
        home.setPhotoCount(albumStore.getCount());
        hud.renderAlbum(albumStore.getPhotos());
        hud.showToast(`📸 Fotoğraf albüme kaydedildi! (${albumStore.getCount()} fotoğraf)`);
      });
    });
  };

  const hud = new HudController({
    onStartNew: (ownerName: string, difficulty: DifficultyLevel) => {
      activeSaveSlotId = null;
      getHome()?.startNewGame(ownerName, difficulty);
      refreshSaveUI();
    },
    onContinueSave: () => {
      const slots = saveSlotsStore.getSlots();
      if (slots.length > 0) {
        const latestMeta = slots[0];
        void saveSlotsStore.loadSlotData(latestMeta.id).then((data) => {
          if (data) {
            activeSaveSlotId = latestMeta.id;
            loadedSave = data;
            getHome()?.continueFromSave(data);
            refreshSaveUI();
          } else if (loadedSave) {
            getHome()?.continueFromSave(loadedSave);
          } else {
            getHome()?.startNewGame();
          }
        });
      } else if (loadedSave) {
        getHome()?.continueFromSave(loadedSave);
      } else {
        getHome()?.startNewGame();
      }
    },
    onSetDifficulty: (level: DifficultyLevel) => {
      getHome()?.setDifficulty(level);
      void persistAutoSave();
    },
    onTogglePause: () => getHome()?.togglePause(),
    onResume: () => getHome()?.resumeGame(),
    onRestart: () => {
      activeSaveSlotId = null;
      getHome()?.restartGame();
      refreshSaveUI();
    },
    onToggleMute: () => {
      const muted = gameAudio.toggleMute();
      hud.syncMuteButton(muted);
      hud.showToast(muted ? '🔇 Müzik ve ses efektleri sessize alındı.' : '🔊 Müzik ve ses efektleri açıldı.');
    },
    onAdoptYes: () => {
      getHome()?.adoptDoorCat(true);
      void persistAutoSave();
    },
    onAdoptNo: () => getHome()?.adoptDoorCat(false),
    onClickDoorAlert: () => getHome()?.openDoorModal(),
    onJumpToCat: (catId: string) => getHome()?.jumpToCat(catId),
    onZoomIn: () => getHome()?.zoomIn(),
    onZoomOut: () => getHome()?.zoomOut(),
    onZoomReset: () => getHome()?.resetZoom(),
    onSetTimeSpeed: (speed: TimeSpeed) => getHome()?.setTimeSpeed(speed),
    onTakePhoto: () => triggerTakePhoto(),
    onOpenAlbum: () => {
      hud.renderAlbum(albumStore.getPhotos());
      getHome()?.openAlbumModal();
    },
    onCloseAlbum: () => getHome()?.closeAlbumModal(),
    onDeletePhoto: (id: string) => {
      void albumStore.deletePhoto(id).then((deleted) => {
        if (!deleted) return;
        getHome()?.setPhotoCount(albumStore.getCount());
        hud.renderAlbum(albumStore.getPhotos());
        hud.showToast('🗑️ Fotoğraf albümden silindi.');
      });
    },
    onDownloadPhoto: (id: string) => {
      const found = albumStore.getPhotos().find((p) => p.id === id);
      if (found) {
        const ok = albumStore.downloadPhoto(found);
        hud.showToast(ok ? '⬇️ Fotoğraf cihazına indirildi!' : '⚠️ Fotoğraf indirilemedi.');
      }
    },
    onEnterRoom: (room: RoomId) => getHome()?.enterRoom(room),
    onAutoServiceRoom: () => getHome()?.startAutoServiceRoom(),
    onSelectToy: (toy: ToyId) => getHome()?.setSelectedToy(toy),
    onInteractNearest: () => getHome()?.interactNearest(),
    onCycleTimeSpeed: () => getHome()?.cycleTimeSpeed(),
    onSwitchHouse: (houseId: HouseId) => {
      getHome()?.switchHouse(houseId);
      void persistAutoSave();
    },
    onOpenSaveLoad: (mode: 'save' | 'load') => {
      gameAudio.play('ui_click', 0.6);
      const home = getHome();
      const canSave = Boolean(home && home.getPublicState().screen !== 'title' && home.getPublicState().screen !== 'gameover');
      const activeMeta = activeSaveSlotId ? saveSlotsStore.getSlotMeta(activeSaveSlotId) : null;
      hud.renderSaveSlots(saveSlotsStore.getSlots(), activeSaveSlotId);
      hud.openSaveLoadUI(
        canSave ? mode : 'load',
        canSave,
        activeMeta,
        home ? home.getCurrentHudSnapshot() : null,
      );
      home?.openSaveLoadModal();
    },
    onCloseSaveLoad: () => {
      getHome()?.closeSaveLoadModal();
    },
    onSaveGameSlot: ({ slotName, note, forceOverwrite }) => {
      const home = getHome();
      if (!home) return;
      const payload = home.buildSavePayload();
      if (!payload) return;

      const trimmedName = slotName.trim();
      const trimmedNote = note.trim();
      const hasActive = Boolean(activeSaveSlotId && saveSlotsStore.getSlotMeta(activeSaveSlotId));
      // Overwrite existing active slot if user didn't enter a new name/note, or explicitly chose overwrite
      const shouldOverwrite = hasActive && (Boolean(forceOverwrite) || (trimmedName === '' && trimmedNote === ''));

      gameAudio.play('ui_click', 0.65);
      void saveSlotsStore
        .saveSlot(payload, {
          existingSlotId: activeSaveSlotId,
          overwriteExisting: shouldOverwrite,
          customName: trimmedName,
          customNote: trimmedNote,
        })
        .then(({ meta, overwritten }) => {
          activeSaveSlotId = meta.id;
          loadedSave = payload;
          refreshSaveUI();
          home.closeSaveLoadModal();
          hud.showToast(
            overwritten
              ? `💾 "${meta.slotName}" kaydının üzerine yazıldı!`
              : `💾 Yeni oyun kaydedildi: "${meta.slotName}"`,
          );
        })
        .catch(() => {
          hud.showToast('⚠️ Kayıt sırasında bir sorun oluştu.');
        });
    },
    onLoadGameSlot: (slotId: string) => {
      const meta = saveSlotsStore.getSlotMeta(slotId);
      void saveSlotsStore.loadSlotData(slotId).then((data) => {
        if (!data) {
          hud.showToast('⚠️ Bu kayıt dosyası okunamadı.');
          return;
        }
        activeSaveSlotId = slotId;
        loadedSave = data;
        getHome()?.continueFromSave(data);
        refreshSaveUI();
        hud.showToast(`📂 "${meta?.slotName ?? data.ownerName}" yüklendi! Kaldığın yerden devam ediyorsun.`);
      });
    },
    onDeleteGameSlot: (slotId: string) => {
      void saveSlotsStore.deleteSlot(slotId).then((deleted) => {
        if (!deleted) return;
        if (activeSaveSlotId === slotId) {
          activeSaveSlotId = null;
        }
        const remaining = saveSlotsStore.getSlots();
        if (remaining.length === 0) {
          loadedSave = null;
        }
        refreshSaveUI();
        hud.showToast('🗑️ Kayıtlı oyun silindi.');
      });
    },
    onOpenCustomize: (catId?: string) => {
      getHome()?.openCustomizeModal();
      if (catId) {
        hud.openCatEditor(catId);
      }
    },
    onCloseCustomize: () => getHome()?.closeCustomizeModal(),
    onOpenJournal: () => getHome()?.openJournalModal(),
    onCloseJournal: () => getHome()?.closeJournalModal(),
    onOpenHelp: () => getHome()?.openHelpModal(),
    onCloseHelp: () => getHome()?.closeHelpModal(),
    onRequestExit: () => {
      const home = getHome();
      if (!home) return;
      const activeMeta = activeSaveSlotId ? saveSlotsStore.getSlotMeta(activeSaveSlotId) : null;
      hud.openExitConfirmUI(activeMeta, home.getCurrentHudSnapshot());
      home.openExitConfirmModal();
    },
    onCancelExit: () => getHome()?.closeExitConfirmModal(),
    onExitWithSave: () => {
      const home = getHome();
      if (!home) return;
      const payload = home.buildSavePayload();
      if (!payload) {
        home.returnToTitle();
        return;
      }
      const hasActive = Boolean(activeSaveSlotId && saveSlotsStore.getSlotMeta(activeSaveSlotId));
      void saveSlotsStore
        .saveSlot(payload, {
          existingSlotId: activeSaveSlotId,
          overwriteExisting: hasActive,
        })
        .then(({ meta }) => {
          activeSaveSlotId = meta.id;
          loadedSave = payload;
          refreshSaveUI();
          home.returnToTitle();
        })
        .catch(() => {
          loadedSave = payload;
          home.returnToTitle();
        });
    },
    onExitWithoutSave: () => {
      getHome()?.returnToTitle();
    },
    onReturnToTitleDirect: () => {
      getHome()?.returnToTitle();
    },
    onOpenAbout: () => {
      const home = getHome();
      if (home) {
        home.openAboutModal();
      } else {
        document.getElementById('about-overlay')?.classList.add('open');
      }
    },
    onCloseAbout: () => {
      const home = getHome();
      if (home && home.getPublicState().screen === 'about') {
        home.closeAboutModal();
      } else {
        document.getElementById('about-overlay')?.classList.remove('open');
      }
    },
    onStandUpFromCouch: () => getHome()?.standUpFromCouch(),
    onUpdateOwnerName: (name: string) => {
      getHome()?.setOwnerName(name);
      void persistAutoSave();
    },
    onUpdateCat: (catId: string, name: string, breed: CatBreed) => {
      getHome()?.customizeCat(catId, name, breed);
      void persistAutoSave();
    },
  });

  hud.syncMuteButton(gameAudio.isMuted());

  // Hydrate high score, saved games, and photo album asynchronously so Phaser boots immediately
  void Promise.all([
    loadState<number>(HIGH_SCORE_KEY, 0).catch(() => 0),
    loadState<SaveDataV1 | null>(SAVE_STORAGE_KEY, null).catch(() => null),
    saveSlotsStore.load().catch(() => []),
    albumStore.load().catch(() => []),
  ]).then(([rawScore, rawSave, slots, photos]) => {
    if (Number.isFinite(rawScore) && rawScore > 0) {
      savedHighScore = rawScore;
      const home = getHome();
      if (home) home.setHighScore(savedHighScore);
    }
    if (isValidSave(rawSave)) {
      loadedSave = rawSave;
    }
    hud.renderSaveSlots(slots, activeSaveSlotId);
    hud.renderAlbum(photos);
    const home = getHome();
    if (home) {
      home.setPhotoCount(albumStore.getCount());
    }
    if (sceneReady) {
      hud.setReady(savedHighScore, loadedSave, slots.length);
    }
  });

  // Periodic & tab-close auto-save
  registerAutoSave(
    () => {
      const home = getHome();
      const payload = home?.buildSavePayload();
      if (payload) {
        loadedSave = payload;
        return payload;
      }
      return undefined;
    },
    { intervalMs: 15000, key: SAVE_STORAGE_KEY },
  );

  gameEvents.on('boot-progress', (p: number) => hud.setLoadingProgress(p));
  gameEvents.on('hud', (snap: HudSnapshot) => {
    hud.update(snap);
    window.requestAnimationFrame(syncContainerSize);
  });
  gameEvents.on('toast', (msg: string) => hud.showToast(msg));
  gameEvents.on('request-photo', () => triggerTakePhoto());
  gameEvents.on('request-start-from-title', () => hud.triggerStartFromKeyboard());
  gameEvents.on('toggle-mute', () => {
    const muted = gameAudio.toggleMute();
    hud.syncMuteButton(muted);
    hud.showToast(muted ? '🔇 Müzik ve ses efektleri sessize alındı.' : '🔊 Müzik ve ses efektleri açıldı.');
  });
  gameEvents.on('autosave', () => {
    void persistAutoSave();
  });
  gameEvents.on('clear-save', () => {
    activeSaveSlotId = null;
    loadedSave = null;
    void deleteState(SAVE_STORAGE_KEY);
    hud.updateSavePreview(null, savedHighScore, saveSlotsStore.getSlots().length);
  });
  gameEvents.on('high-score', (score: number) => {
    savedHighScore = Math.max(savedHighScore, score);
    void saveState(HIGH_SCORE_KEY, savedHighScore);
  });
  gameEvents.on('scene-ready', () => {
    sceneReady = true;
    const home = getHome();
    if (home) {
      home.setHighScore(savedHighScore);
      home.setPhotoCount(albumStore.getCount());
    }
    hud.setReady(savedHighScore, loadedSave, saveSlotsStore.getSlots().length);
    window.requestAnimationFrame(syncContainerSize);
  });

  // Handle WebGL context loss gracefully
  window.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });

  // Expose deterministic window.game handle for playtesting
  window.game = {
    get state() {
      const home = getHome();
      if (home) return home.getPublicState();
      return {
        screen: 'title' as const,
        currentRoom: 'main' as const,
        activeHouseId: 1 as HouseId,
        secondHouseUnlocked: false,
        ownerName: 'Kedi Dostu',
        dayNumber: 1,
        dayPhase: 'day' as const,
        timeSpeed: 1 as TimeSpeed,
        difficulty: DEFAULT_DIFFICULTY,
        photoCount: 0,
        score: 0,
        highScore: savedHighScore,
        hygiene: 100,
        catCount: 0,
        totalCatCount: 0,
        activeHouseCatCount: 0,
        houseCatCounts: { 1: 0, 2: 0 },
        houseHygiene: { 1: 100, 2: 100 },
        lives: 1,
        paused: false,
        muted: gameAudio.isMuted(),
        restingOnCouch: false,
        zoom: 1,
        unlockedToys: [],
        foodBowlCount: 2,
        waterBowlCount: 2,
        litterBoxCount: 2,
        player: { x: 0, y: 0 },
      };
    },
    sim(seconds: number) {
      getHome()?.simStep(seconds);
    },
    pause() {
      getHome()?.pauseGame();
    },
    resume() {
      getHome()?.resumeGame();
    },
    start() {
      getHome()?.startNewGame();
    },
    enterRoom(room: RoomId) {
      getHome()?.enterRoom(room);
    },
    switchHouse(houseId: HouseId) {
      getHome()?.switchHouse(houseId);
    },
    adoptNextCat() {
      return getHome()?.adoptNextCatDebug() ?? false;
    },
    jumpToCat(catId: string) {
      getHome()?.jumpToCat(catId);
    },
    setZoom(mult: number) {
      getHome()?.setZoomMult(mult);
    },
    setTimeSpeed(speed: TimeSpeed) {
      getHome()?.setTimeSpeed(speed);
    },
    setDifficulty(level: DifficultyLevel) {
      getHome()?.setDifficulty(level);
    },
    setSelectedToy(toy: ToyId | 'auto') {
      getHome()?.setSelectedToy(toy);
    },
    autoServiceRoom() {
      getHome()?.startAutoServiceRoom();
    },
    interactNearest() {
      getHome()?.interactNearest();
    },
    takePhoto() {
      triggerTakePhoto();
    },
    restOnCouch() {
      getHome()?.startCouchRest();
    },
    standUpFromCouch() {
      getHome()?.standUpFromCouch();
    },
  };
}

void bootstrap();
