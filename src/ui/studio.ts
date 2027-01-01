import { createDemoTimeline } from '../data/demo';
import { parseGoogleTimelineJson } from '../data/parser';
import {
  buildHighlightPresets,
  computeFilteredStats,
  filterTrips,
} from '../data/presets';
import { applyPrivacyToTrips } from '../data/privacy';
import { recordUsageEvent } from '../data/usageLog';
import type {
  AspectRatio,
  AttachedPhoto,
  CameraMode,
  DatePreset,
  DurationChoice,
  ExportFps,
  ExportResolution,
  FilmStyleId,
  FilteredStats,
  Lang,
  LineStyle,
  MapMode,
  MarkerStyle,
  ParsedTimeline,
  TimelineTrip,
  TrailColorMode,
  VideoSettings,
} from '../data/types';
import {
  exportTimelineVideo,
  type ExportProgress,
  type ExportResult,
} from '../engine/exporter';
import { TimelineVideoRenderer } from '../engine/renderer';
import {
  buildAnimationTrack,
  type AnimationTrack,
} from '../engine/timelineBuilder';
import {
  formatMonthDay,
  formatNumber,
  toDateInputValue,
  TRANSLATIONS,
} from '../i18n/translations';
import { FILM_THEMES, FILM_THEME_LIST, getTrailColor, MODE_COLORS } from '../map/themes';
import {
  buildAndroidExternalBrowserIntentUrl,
  copyTextToClipboard,
  detectBrowserEnv,
  type BrowserEnv,
} from '../utils/browser';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export class TimelineStudio {
  private root: HTMLElement;
  private lang: Lang = 'en';
  private timeline: ParsedTimeline | null = null;
  private dateMode: 'year' | 'all' | 'custom' = 'year';
  private selectedYear: number | null = null;
  private activePresetId = '';
  private startTime = 0;
  private endTime = 0;
  private presets: DatePreset[] = [];
  private filteredTrips: TimelineTrip[] = [];
  private stats: FilteredStats = {
    pointCount: 0,
    distanceKm: 0,
    longTripCount: 0,
    flightCount: 0,
    dayCount: 0,
    spanDays: 1,
    placesCount: 0,
    countries: [],
    majorStops: [],
    longestHopKm: 0,
    longestHopTime: 0,
    farthestFromStartKm: 0,
    biggestDayKm: 0,
    biggestDayTime: 0,
    autoDurationSec: 30,
    modeBreakdown: [],
  };

  private settings: VideoSettings = {
    mapMode: '2d',
    style: 'voyager',
    trailColorMode: 'by-trip',
    lineStyle: 'light',
    colorSeed: 0,
    markerStyle: 'plane-car',
    cameraMode: 'region',
    longTripsOnly: false,
    title: 'My 2026 Journey',
    handle: '',
    aspectRatio: '9:16',
    durationChoice: 'auto',
    resolution: '720p',
    fps: 24,
    hideHomeWork: false,
    hiddenRadiusKm: 10,
    hideDates: false,
    showPlaceNames: true,
    musicFile: null,
  };

  private showHandleInput = false;
  private fineTuneOpen = false;
  private showExportGuide = false;
  private parseErrorMsg = '';
  private isParsing = false;
  private attachedPhotosBySlot = new Map<string, AttachedPhoto[]>();

  // Playback & renderer state
  private track: AnimationTrack | null = null;
  private renderer: TimelineVideoRenderer | null = null;
  private isPlaying = false;
  private currentSec = 0;
  private rafId: number | null = null;
  private lastTickMs = 0;
  private previewAudioEl: HTMLAudioElement | null = null;
  private previewAudioUrl: string | null = null;

  // Export state
  private readonly browserEnv: BrowserEnv = detectBrowserEnv();
  private inAppBannerDismissed = false;
  private copiedLinkFeedback = false;
  private copiedLinkTimer: number | null = null;
  private isExporting = false;
  private exportAbort: AbortController | null = null;
  private exportProgress: ExportProgress | null = null;
  private lastExportUrl: string | null = null;
  private lastExportBlob: Blob | null = null;
  private lastExportMimeType = 'video/mp4';
  private lastExportName = '';
  private exportActionHint = '';

  // Persistent stage elements (kept alive across control re-renders so MapLibre never reloads!)
  private inAppBannerSlotEl: HTMLDivElement | null = null;
  private stageWrapEl: HTMLDivElement | null = null;
  private mapHostEl: HTMLDivElement | null = null;
  private canvasEl: HTMLCanvasElement | null = null;
  private scrubberEl: HTMLInputElement | null = null;
  private timeReadoutEl: HTMLSpanElement | null = null;
  private playBtnEl: HTMLButtonElement | null = null;
  private exportBtnEl: HTMLButtonElement | null = null;
  private placeholderEl: HTMLDivElement | null = null;
  private exportOverlayEl: HTMLDivElement | null = null;
  private exportBannerSlotEl: HTMLDivElement | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.mountShell();
    this.renderControls();
    this.updatePreviewStageMeta();
    void recordUsageEvent('access');
  }

  private mountShell(): void {
    this.root.innerHTML = `
      <div class="app-shell">
        <header class="topbar">
          <div class="topbar-inner">
            <div class="brand">
              <div class="brand-mark" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>
                </svg>
              </div>
              <div>
                <div class="brand-title" id="brand-title"></div>
                <div class="brand-sub" id="brand-sub"></div>
              </div>
            </div>
            <div class="topbar-right">
              <button type="button" class="btn btn-ghost btn-sm" id="btn-open-guide"></button>
              <span class="privacy-pill" id="privacy-pill"></span>
              <div class="lang-switch" role="group" aria-label="Language">
                <button type="button" class="lang-btn active" data-lang="en">English</button>
                <button type="button" class="lang-btn" data-lang="th">ไทย</button>
              </div>
            </div>
          </div>
        </header>

        <div id="inapp-banner-slot"></div>

        <main class="studio-main">
          <section class="controls-col" id="controls-col"></section>
          <aside class="preview-col">
            <div class="preview-card">
              <div class="stage-wrap" id="stage-wrap">
                <div class="map-host" id="map-host"></div>
                <canvas class="preview-canvas" id="preview-canvas"></canvas>
                <div class="stage-placeholder" id="stage-placeholder"></div>
                <div class="export-overlay hidden" id="export-overlay"></div>
              </div>

              <div class="player-controls">
                <div class="scrubber-row">
                  <input type="range" class="scrubber" id="scrubber" min="0" max="100" step="0.05" value="0" disabled />
                  <span class="time-readout" id="time-readout">0:00 / 0:00</span>
                </div>
                <div class="action-row">
                  <button type="button" class="btn btn-secondary" id="btn-play" disabled></button>
                  <button type="button" class="btn btn-primary" id="btn-export" disabled></button>
                </div>
                <div id="export-banner-slot"></div>
              </div>
            </div>
          </aside>
        </main>

        <footer class="footer" id="footer-text"></footer>
        <div class="modal-backdrop hidden" id="export-guide-modal" role="dialog" aria-modal="true"></div>
      </div>
    `;

    this.inAppBannerSlotEl = this.root.querySelector('#inapp-banner-slot');
    this.stageWrapEl = this.root.querySelector('#stage-wrap');
    this.mapHostEl = this.root.querySelector('#map-host');
    this.canvasEl = this.root.querySelector('#preview-canvas');
    this.scrubberEl = this.root.querySelector('#scrubber');
    this.timeReadoutEl = this.root.querySelector('#time-readout');
    this.playBtnEl = this.root.querySelector('#btn-play');
    this.exportBtnEl = this.root.querySelector('#btn-export');
    this.placeholderEl = this.root.querySelector('#stage-placeholder');
    this.exportOverlayEl = this.root.querySelector('#export-overlay');
    this.exportBannerSlotEl = this.root.querySelector('#export-banner-slot');

    // Language toggle
    this.root.querySelectorAll<HTMLButtonElement>('.lang-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextLang = btn.dataset.lang as Lang;
        if (nextLang && nextLang !== this.lang) {
          this.lang = nextLang;
          document.documentElement.lang = nextLang;
          if (this.timeline) {
            this.presets = buildHighlightPresets(
              this.timeline,
              this.dateMode === 'year' && this.selectedYear ? this.selectedYear : 'all',
              this.lang,
            );
            this.stats = computeFilteredStats(this.filteredTrips, this.timeline.visits, this.lang);
            this.rebuildTrackAndPreview(false);
          }
          this.renderTopAndFooter();
          this.renderControls();
          this.updatePreviewStageMeta();
          this.drawCurrentPreviewFrame();
        }
      });
    });

    // Scrubber
    this.scrubberEl?.addEventListener('input', () => {
      if (!this.track || !this.scrubberEl) return;
      this.pausePlayback();
      this.currentSec = Number(this.scrubberEl.value);
      this.drawCurrentPreviewFrame();
      this.updateTimeReadout();
    });

    // Play / Pause
    this.playBtnEl?.addEventListener('click', () => {
      if (!this.track) return;
      if (this.isPlaying) {
        this.pausePlayback();
      } else {
        if (this.currentSec >= this.track.totalDurationSec - 0.05) {
          this.currentSec = 0;
        }
        this.startPlayback();
      }
    });

    // Export Video
    this.exportBtnEl?.addEventListener('click', () => {
      void this.handleExportVideo();
    });

    // Export guide modal trigger & Escape key close
    this.root.querySelector('#btn-open-guide')?.addEventListener('click', () => {
      this.setExportGuideOpen(true);
    });
    this.root.querySelector('#export-guide-modal')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.setExportGuideOpen(false);
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.showExportGuide) {
        this.setExportGuideOpen(false);
      }
    });

    this.renderTopAndFooter();
  }

  private setExportGuideOpen(open: boolean): void {
    this.showExportGuide = open;
    this.renderExportGuideModal();
  }

  private renderExportGuideModal(): void {
    const modal = this.root.querySelector<HTMLElement>('#export-guide-modal');
    if (!modal) return;
    if (!this.showExportGuide) {
      modal.classList.add('hidden');
      modal.innerHTML = '';
      return;
    }

    const tr = TRANSLATIONS[this.lang];
    modal.classList.remove('hidden');
    modal.innerHTML = `
      <div class="modal-card">
        <div class="modal-header">
          <h2 class="modal-title">${escapeHtml(tr.exportGuideTitle)}</h2>
          <button type="button" class="modal-close" id="btn-close-guide" aria-label="${escapeHtml(tr.closeLabel)}">×</button>
        </div>
        <p class="helper-text" style="font-size:13px;">${escapeHtml(tr.exportGuideIntro)}</p>

        <div class="guide-section">
          <h3>🤖 ${escapeHtml(tr.exportGuideAndroidTitle)}</h3>
          <ol class="guide-steps">
            ${tr.exportGuideAndroidSteps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
          </ol>
        </div>

        <div class="guide-section">
          <h3>🍎 ${escapeHtml(tr.exportGuideIosTitle)}</h3>
          <ol class="guide-steps">
            ${tr.exportGuideIosSteps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
          </ol>
        </div>

        <div class="guide-section">
          <h3>📦 ${escapeHtml(tr.exportGuideLegacyTitle)}</h3>
          <p class="helper-text" style="font-size:12.5px;">${escapeHtml(tr.exportGuideLegacyNote)}</p>
        </div>

        <div class="guide-tip">🔒 ${escapeHtml(tr.exportGuideTip)}</div>
      </div>
    `;

    modal.querySelector('#btn-close-guide')?.addEventListener('click', () => {
      this.setExportGuideOpen(false);
    });
  }

  private renderTopAndFooter(): void {
    const tr = TRANSLATIONS[this.lang];
    const titleEl = this.root.querySelector('#brand-title');
    const subEl = this.root.querySelector('#brand-sub');
    const pillEl = this.root.querySelector('#privacy-pill');
    const guideBtnEl = this.root.querySelector('#btn-open-guide');
    const footerEl = this.root.querySelector('#footer-text');

    if (titleEl) titleEl.textContent = tr.appName;
    if (subEl) subEl.textContent = tr.tagline;
    if (pillEl) pillEl.textContent = `🔒 ${tr.privacyBadge}`;
    if (guideBtnEl) guideBtnEl.textContent = `📖 ${tr.exportGuideBtn}`;
    if (footerEl) footerEl.textContent = tr.footerCredit;
    if (this.showExportGuide) this.renderExportGuideModal();
    this.renderInAppBanner();

    this.root.querySelectorAll<HTMLButtonElement>('.lang-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.lang === this.lang);
    });
  }

  private async handleCopyCurrentLink(): Promise<void> {
    const ok = await copyTextToClipboard(window.location.href);
    if (!ok) return;
    this.copiedLinkFeedback = true;
    if (this.copiedLinkTimer !== null) {
      window.clearTimeout(this.copiedLinkTimer);
    }
    this.renderInAppBanner();
    this.renderExportBanner();
    this.copiedLinkTimer = window.setTimeout(() => {
      this.copiedLinkFeedback = false;
      this.copiedLinkTimer = null;
      this.renderInAppBanner();
      this.renderExportBanner();
    }, 2200);
  }

  private renderInAppBanner(): void {
    if (!this.inAppBannerSlotEl) return;
    if (!this.browserEnv.isInAppBrowser || this.inAppBannerDismissed) {
      this.inAppBannerSlotEl.innerHTML = '';
      return;
    }

    const tr = TRANSLATIONS[this.lang];
    const appName = this.browserEnv.inAppName || 'In-App Browser';
    const bodyText = this.browserEnv.isAndroid
      ? tr.inAppBannerAndroidBody
      : tr.inAppBannerIosBody;
    const intentUrl = this.browserEnv.isAndroid
      ? buildAndroidExternalBrowserIntentUrl(window.location.href)
      : null;
    const copyLabel = this.copiedLinkFeedback ? `✓ ${tr.linkCopied}` : `📋 ${tr.copyLink}`;

    this.inAppBannerSlotEl.innerHTML = `
      <div class="inapp-banner-wrap">
        <div class="inapp-banner" role="alert">
          <div class="inapp-banner-content">
            <div class="inapp-banner-title">⚠️ ${escapeHtml(tr.inAppBannerTitle(appName))}</div>
            <div class="inapp-banner-body">${escapeHtml(bodyText)}</div>
            <div class="inapp-banner-actions">
              ${
                intentUrl
                  ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(intentUrl)}" style="text-decoration:none;">🌐 ${escapeHtml(tr.openInBrowser)}</a>`
                  : ''
              }
              <button type="button" class="btn ${intentUrl ? 'btn-secondary' : 'btn-primary'} btn-sm" id="btn-copy-inapp-link">${escapeHtml(copyLabel)}</button>
            </div>
          </div>
          <button type="button" class="inapp-banner-close" id="btn-dismiss-inapp" aria-label="${escapeHtml(tr.closeLabel)}">×</button>
        </div>
      </div>
    `;

    this.inAppBannerSlotEl
      .querySelector<HTMLButtonElement>('#btn-copy-inapp-link')
      ?.addEventListener('click', () => {
        void this.handleCopyCurrentLink();
      });
    this.inAppBannerSlotEl
      .querySelector<HTMLButtonElement>('#btn-dismiss-inapp')
      ?.addEventListener('click', () => {
        this.inAppBannerDismissed = true;
        this.renderInAppBanner();
      });
  }

  private getEffectiveMotionDurationSec(): number {
    return this.settings.durationChoice === 'auto'
      ? this.stats.autoDurationSec
      : this.settings.durationChoice;
  }

  private async readFileAsText(file: File): Promise<string> {
    if (typeof file.text === 'function') {
      try {
        return await file.text();
      } catch {
        // Fall through to FileReader for older iOS WebView / in-app browsers
      }
    }
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Could not read file as text'));
        }
      };
      reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
      reader.readAsText(file);
    });
  }

  private async handleFileSelected(file: File): Promise<void> {
    this.isParsing = true;
    this.parseErrorMsg = '';
    this.renderControls();

    try {
      const text = await this.readFileAsText(file);
      const parsed = parseGoogleTimelineJson(text, file.name);
      this.loadTimelineData(parsed);
    } catch (err) {
      console.error('[TimelineVisualizer] Failed to load timeline JSON:', err);
      this.parseErrorMsg = TRANSLATIONS[this.lang].parseError;
    } finally {
      this.isParsing = false;
      this.renderControls();
    }
  }

  private clearAllAttachedPhotos(): void {
    for (const list of this.attachedPhotosBySlot.values()) {
      for (const p of list) {
        URL.revokeObjectURL(p.objectUrl);
      }
    }
    this.attachedPhotosBySlot.clear();
  }

  private async addPhotosToSlot(slotId: string, files: FileList): Promise<void> {
    const existing = this.attachedPhotosBySlot.get(slotId) ?? [];
    const added: AttachedPhoto[] = [];

    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) continue;
      const objectUrl = URL.createObjectURL(file);
      try {
        const img = new Image();
        img.src = objectUrl;
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Failed to load image'));
        });
        added.push({
          id: `${slotId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          slotId,
          fileName: file.name,
          objectUrl,
          image: img,
        });
      } catch {
        URL.revokeObjectURL(objectUrl);
      }
    }

    if (added.length === 0) return;
    this.attachedPhotosBySlot.set(slotId, [...existing, ...added]);
    this.rebuildTrackAndPreview(false);
    this.renderControls();

    // Jump preview straight onto the newly attached photo moment so the user sees it immediately!
    const showcase = this.track?.photoShowcases.find((ev) => ev.slotId === slotId);
    if (showcase) {
      this.currentSec = showcase.revealStartAnimSec + Math.min(0.6, (showcase.endAnimSec - showcase.revealStartAnimSec) * 0.35);
      this.drawCurrentPreviewFrame();
      this.updateTimeReadout();
    }
  }

  private removePhotoFromSlot(slotId: string, photoId: string): void {
    const list = this.attachedPhotosBySlot.get(slotId);
    if (!list) return;
    const target = list.find((p) => p.id === photoId);
    if (target) URL.revokeObjectURL(target.objectUrl);
    const remaining = list.filter((p) => p.id !== photoId);
    if (remaining.length === 0) {
      this.attachedPhotosBySlot.delete(slotId);
    } else {
      this.attachedPhotosBySlot.set(slotId, remaining);
    }
    this.rebuildTrackAndPreview(false);
    this.renderControls();
  }

  private loadTimelineData(parsed: ParsedTimeline): void {
    this.pausePlayback();
    this.clearAllAttachedPhotos();
    this.timeline = parsed;
    this.parseErrorMsg = '';

    // Default to latest year (matching reference e.g. 2026)
    const defaultYear = parsed.years[0] ?? null;
    if (defaultYear) {
      this.dateMode = 'year';
      this.selectedYear = defaultYear;
      this.settings.title =
        this.lang === 'th'
          ? `การเดินทางปี ${defaultYear} ของฉัน`
          : `My ${defaultYear} Journey`;
    } else {
      this.dateMode = 'all';
      this.selectedYear = null;
    }

    this.presets = buildHighlightPresets(
      parsed,
      this.dateMode === 'year' && this.selectedYear ? this.selectedYear : 'all',
      this.lang,
    );

    if (this.presets.length > 0) {
      this.selectPreset(this.presets[0], false);
    } else {
      this.startTime = parsed.minTime;
      this.endTime = parsed.maxTime;
      this.activePresetId = '';
    }

    this.rebuildTrackAndPreview(true);
    this.renderControls();
  }

  private selectPreset(preset: DatePreset, rebuild = true): void {
    this.activePresetId = preset.id;
    this.startTime = preset.startTime;
    this.endTime = preset.endTime;
    if (rebuild) {
      this.rebuildTrackAndPreview(true);
      this.renderControls();
    }
  }

  private rebuildTrackAndPreview(resetPosition: boolean): void {
    if (!this.timeline) return;
    this.pausePlayback();

    const rawFiltered = filterTrips(
      this.timeline,
      this.startTime,
      this.endTime,
      this.settings.longTripsOnly,
    );
    this.filteredTrips = applyPrivacyToTrips(
      rawFiltered,
      this.timeline.visitClusters,
      this.settings.hideHomeWork,
      this.settings.hiddenRadiusKm,
    );
    this.stats = computeFilteredStats(this.filteredTrips, this.timeline.visits, this.lang);

    const motionSec = this.getEffectiveMotionDurationSec();
    const homeAnchor = this.timeline.visitClusters[0]
      ? { lat: this.timeline.visitClusters[0].lat, lng: this.timeline.visitClusters[0].lng }
      : null;
    this.track = buildAnimationTrack(
      this.filteredTrips,
      motionSec,
      this.settings.cameraMode,
      360,
      this.stats,
      this.settings.mapMode,
      homeAnchor,
      this.lang,
      this.attachedPhotosBySlot,
    );
    if (resetPosition || this.currentSec > this.track.totalDurationSec) {
      this.currentSec = 0;
    }

    this.ensurePreviewRenderer().then(() => {
      this.syncCanvasDimensions();
      this.updatePreviewStageMeta();
      this.drawCurrentPreviewFrame();
    });
  }

  private async ensurePreviewRenderer(): Promise<void> {
    if (!this.mapHostEl) return;
    const center = this.track?.overviewCenter ?? { lat: 13.7563, lng: 100.5018 };
    const zoom = this.track?.overviewZoom ?? 5;

    if (!this.renderer) {
      this.renderer = new TimelineVideoRenderer(
        this.mapHostEl,
        this.settings.style,
        [center.lng, center.lat],
        zoom,
        undefined,
        this.settings.mapMode,
      );
      await this.renderer.waitReady();
      await this.renderer.waitForTiles(2000);
    }
  }

  private syncCanvasDimensions(): void {
    if (!this.canvasEl || !this.stageWrapEl) return;
    this.stageWrapEl.classList.remove('ratio-1-1', 'ratio-16-9');
    if (this.settings.aspectRatio === '1:1') {
      this.stageWrapEl.classList.add('ratio-1-1');
      this.canvasEl.width = 720;
      this.canvasEl.height = 720;
    } else if (this.settings.aspectRatio === '16:9') {
      this.stageWrapEl.classList.add('ratio-16-9');
      this.canvasEl.width = 1280;
      this.canvasEl.height = 720;
    } else {
      this.canvasEl.width = 720;
      this.canvasEl.height = 1280;
    }
    this.renderer?.resize();
  }

  private drawCurrentPreviewFrame(): void {
    if (!this.renderer || !this.canvasEl || !this.track) return;
    this.renderer.renderFrame(
      this.canvasEl,
      this.track,
      this.currentSec,
      this.settings,
      this.lang,
    );
  }

  private startPlayback(): void {
    if (!this.track || this.track.segments.length === 0 || this.isExporting) return;
    this.isPlaying = true;
    this.lastTickMs = performance.now();
    this.updatePlayButtonLabel();

    if (this.previewAudioEl && this.previewAudioUrl) {
      try {
        this.previewAudioEl.currentTime = this.currentSec % Math.max(1, this.previewAudioEl.duration || 999);
        void this.previewAudioEl.play();
      } catch {
        // Ignore browser autoplay restrictions
      }
    }

    const tick = (now: number) => {
      if (!this.isPlaying || !this.track) return;
      const dt = Math.min(0.1, (now - this.lastTickMs) / 1000);
      this.lastTickMs = now;
      this.currentSec += dt;

      if (this.currentSec >= this.track.totalDurationSec) {
        this.currentSec = this.track.totalDurationSec;
        this.drawCurrentPreviewFrame();
        this.updateTimeReadout();
        this.pausePlayback();
        return;
      }

      this.drawCurrentPreviewFrame();
      this.updateTimeReadout();
      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private pausePlayback(): void {
    this.isPlaying = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.previewAudioEl) {
      this.previewAudioEl.pause();
    }
    this.updatePlayButtonLabel();
  }

  private updatePlayButtonLabel(): void {
    if (!this.playBtnEl) return;
    const tr = TRANSLATIONS[this.lang];
    const atEnd =
      this.track && this.currentSec >= this.track.totalDurationSec - 0.05 && this.currentSec > 0;
    this.playBtnEl.textContent = this.isPlaying
      ? `⏸ ${tr.pause}`
      : atEnd
        ? `↻ ${tr.replay}`
        : `▶ ${tr.preview}`;
  }

  private updateTimeReadout(): void {
    if (!this.scrubberEl || !this.timeReadoutEl) return;
    const total = this.track?.totalDurationSec ?? 0;
    this.scrubberEl.max = String(Math.max(0.1, total));
    this.scrubberEl.value = String(this.currentSec);
    this.timeReadoutEl.textContent = `${formatClock(this.currentSec)} / ${formatClock(total)}`;
  }

  private updatePreviewStageMeta(): void {
    const tr = TRANSLATIONS[this.lang];
    const hasTrack = Boolean(this.track && this.track.segments.length > 0);

    if (this.placeholderEl) {
      this.placeholderEl.classList.toggle('hidden', hasTrack);
      this.placeholderEl.innerHTML = `
        <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>
        </svg>
        <h3>${escapeHtml(this.timeline ? tr.noDataInRange : tr.previewPlaceholderTitle)}</h3>
        <p>${escapeHtml(tr.previewPlaceholderSub)}</p>
      `;
    }

    if (this.scrubberEl) this.scrubberEl.disabled = !hasTrack || this.isExporting;
    if (this.playBtnEl) this.playBtnEl.disabled = !hasTrack || this.isExporting;
    if (this.exportBtnEl) {
      this.exportBtnEl.disabled = !hasTrack || this.isExporting;
      this.exportBtnEl.textContent = `🎬 ${tr.createVideo}`;
    }

    this.updatePlayButtonLabel();
    this.updateTimeReadout();
    this.renderExportOverlay();
    this.renderExportBanner();
  }

  private renderExportOverlay(): void {
    if (!this.exportOverlayEl) return;
    const tr = TRANSLATIONS[this.lang];

    if (!this.isExporting) {
      this.exportOverlayEl.classList.add('hidden');
      this.exportOverlayEl.innerHTML = '';
      return;
    }

    const p = this.exportProgress ?? { stage: 'rendering', percent: 0, frame: 0, totalFrames: 1 };
    const stageText =
      p.stage === 'audio'
        ? tr.encodingAudio
        : p.stage === 'finalizing'
          ? tr.finalizingVideo
          : tr.exportingVideo;

    this.exportOverlayEl.classList.remove('hidden');
    this.exportOverlayEl.innerHTML = `
      <div style="font-weight:700;font-size:15px;">${escapeHtml(stageText)}</div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${p.percent}%"></div>
      </div>
      <div style="font-size:13px;color:#cbd5e1;font-variant-numeric:tabular-nums;">
        ${p.percent}% · ${p.frame} / ${p.totalFrames}
      </div>
      <button type="button" class="btn btn-danger btn-sm" id="btn-cancel-export">${escapeHtml(tr.cancelExport)}</button>
    `;

    this.exportOverlayEl
      .querySelector<HTMLButtonElement>('#btn-cancel-export')
      ?.addEventListener('click', () => {
        this.exportAbort?.abort();
      });
  }

  private getExportedFile(): File | null {
    if (!this.lastExportBlob || !this.lastExportName) return null;
    try {
      return new File([this.lastExportBlob], this.lastExportName, {
        type: this.lastExportMimeType,
      });
    } catch {
      return null;
    }
  }

  private canNativeShareFile(): boolean {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      return false;
    }
    if (typeof navigator.canShare !== 'function') {
      return false;
    }
    const file = this.getExportedFile();
    if (!file) return false;
    try {
      return navigator.canShare({ files: [file] });
    } catch {
      return false;
    }
  }

  private triggerAnchorDownload(): void {
    if (!this.lastExportUrl) return;
    const a = document.createElement('a');
    a.href = this.lastExportUrl;
    a.download = this.lastExportName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  private async handleShareOrSaveVideo(): Promise<void> {
    const file = this.getExportedFile();
    if (!file) return;
    const tr = TRANSLATIONS[this.lang];
    try {
      await navigator.share({
        files: [file],
        title: this.settings.title || tr.appName,
      });
      this.exportActionHint = '';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      this.exportActionHint = tr.shareFailedHint;
      if (!this.browserEnv.isInAppBrowser) {
        this.triggerAnchorDownload();
      }
      this.renderExportBanner();
    }
  }

  private renderExportBanner(): void {
    if (!this.exportBannerSlotEl) return;
    const tr = TRANSLATIONS[this.lang];
    if (!this.lastExportUrl) {
      this.exportBannerSlotEl.innerHTML = '';
      return;
    }

    const isExpanded = this.browserEnv.isMobile || this.browserEnv.isInAppBrowser;
    if (!isExpanded) {
      this.exportBannerSlotEl.innerHTML = `
        <div class="success-banner">
          <span>✅ ${escapeHtml(tr.exportComplete)}</span>
          <a class="btn btn-sm btn-secondary" href="${this.lastExportUrl}" download="${escapeHtml(this.lastExportName)}" style="text-decoration:none;">
            ${escapeHtml(tr.downloadAgain)}
          </a>
        </div>
      `;
      return;
    }

    const headline = this.browserEnv.isInAppBrowser
      ? tr.exportCompleteInApp
      : tr.exportCompleteMobile;
    const canShare = this.canNativeShareFile();
    const intentUrl =
      this.browserEnv.isInAppBrowser && this.browserEnv.isAndroid
        ? buildAndroidExternalBrowserIntentUrl(window.location.href)
        : null;
    const copyLabel = this.copiedLinkFeedback ? `✓ ${tr.linkCopied}` : `📋 ${tr.copyLink}`;
    const hintText = this.exportActionHint
      ? this.exportActionHint
      : this.browserEnv.isIos && !this.browserEnv.isInAppBrowser && canShare
        ? tr.iosSaveHint
        : '';

    this.exportBannerSlotEl.innerHTML = `
      <div class="success-banner export-banner-mobile">
        <div>${this.browserEnv.isInAppBrowser ? '⚠️' : '✅'} ${escapeHtml(headline)}</div>
        <video class="export-video-preview" src="${this.lastExportUrl}" controls playsinline preload="metadata"></video>
        <div class="export-actions">
          ${
            canShare
              ? `<button type="button" class="btn btn-sm btn-primary" id="btn-share-video">📲 ${escapeHtml(tr.saveShareVideo)}</button>`
              : ''
          }
          ${
            !this.browserEnv.isInAppBrowser
              ? `<a class="btn btn-sm ${canShare ? 'btn-secondary' : 'btn-primary'}" href="${this.lastExportUrl}" download="${escapeHtml(this.lastExportName)}" style="text-decoration:none;">⬇️ ${escapeHtml(tr.downloadAgain)}</a>`
              : ''
          }
          ${
            intentUrl
              ? `<a class="btn btn-sm btn-primary" href="${escapeHtml(intentUrl)}" style="text-decoration:none;">🌐 ${escapeHtml(tr.openInBrowser)}</a>`
              : ''
          }
          ${
            this.browserEnv.isInAppBrowser
              ? `<button type="button" class="btn btn-sm btn-secondary" id="btn-copy-export-link">${escapeHtml(copyLabel)}</button>`
              : ''
          }
        </div>
        ${
          hintText
            ? `<div class="export-hint${this.exportActionHint ? ' export-hint-warn' : ''}">${escapeHtml(hintText)}</div>`
            : ''
        }
      </div>
    `;

    this.exportBannerSlotEl
      .querySelector<HTMLButtonElement>('#btn-share-video')
      ?.addEventListener('click', () => {
        void this.handleShareOrSaveVideo();
      });
    this.exportBannerSlotEl
      .querySelector<HTMLButtonElement>('#btn-copy-export-link')
      ?.addEventListener('click', () => {
        void this.handleCopyCurrentLink();
      });
  }

  private async handleExportVideo(): Promise<void> {
    if (!this.track || this.track.segments.length === 0 || this.isExporting) return;

    this.pausePlayback();
    this.isExporting = true;
    this.exportActionHint = '';
    this.exportAbort = new AbortController();
    this.exportProgress = { stage: 'rendering', percent: 0, frame: 0, totalFrames: 1 };
    this.updatePreviewStageMeta();

    try {
      const result: ExportResult = await exportTimelineVideo(
        this.track,
        this.settings,
        this.lang,
        (progress) => {
          this.exportProgress = progress;
          this.renderExportOverlay();
        },
        this.exportAbort.signal,
      );

      if (this.lastExportUrl) {
        URL.revokeObjectURL(this.lastExportUrl);
      }
      this.lastExportBlob = result.blob;
      this.lastExportMimeType = result.mimeType;
      this.lastExportUrl = URL.createObjectURL(result.blob);
      const slug = (this.settings.title || 'timeline-journey')
        .toLowerCase()
        .replace(/[^a-z0-9\u0E00-\u0E7F]+/gi, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      this.lastExportName = `${slug || 'timeline-journey'}.${result.extension}`;

      // In-app WebViews block blob downloads and iOS Safari drops async programmatic clicks.
      if (!this.browserEnv.isInAppBrowser && !this.browserEnv.isIos) {
        this.triggerAnchorDownload();
      }

      void recordUsageEvent('video');
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        console.error('Export failed:', err);
        this.parseErrorMsg =
          err instanceof Error ? err.message : 'Video export failed in this browser.';
        this.renderControls();
      }
    } finally {
      this.isExporting = false;
      this.exportAbort = null;
      this.updatePreviewStageMeta();
    }
  }

  private setMusicFile(file: File | null): void {
    this.settings.musicFile = file;
    if (this.previewAudioUrl) {
      URL.revokeObjectURL(this.previewAudioUrl);
      this.previewAudioUrl = null;
    }
    if (this.previewAudioEl) {
      this.previewAudioEl.pause();
      this.previewAudioEl = null;
    }
    if (file) {
      this.previewAudioUrl = URL.createObjectURL(file);
      this.previewAudioEl = new Audio(this.previewAudioUrl);
      this.previewAudioEl.volume = 0.7;
      this.previewAudioEl.loop = true;
    }
    this.renderControls();
  }

  private renderControls(): void {
    const col = this.root.querySelector<HTMLElement>('#controls-col');
    if (!col) return;
    const tr = TRANSLATIONS[this.lang];

    const fileCardHtml = this.timeline
      ? `
        <div class="card">
          <div class="file-bar">
            <div class="file-meta">
              <div class="file-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                  <polyline points="14 2 14 8 20 8"/>
                </svg>
              </div>
              <div style="min-width:0;">
                <div class="file-name">${escapeHtml(this.timeline.fileName)}</div>
                <div class="file-sub">
                  ${formatNumber(this.timeline.totalPoints, this.lang)} ${tr.pointsUnit} ·
                  ${formatMonthDay(this.timeline.minTime, this.lang)} ${new Date(this.timeline.minTime).getFullYear()} –
                  ${formatMonthDay(this.timeline.maxTime, this.lang)} ${new Date(this.timeline.maxTime).getFullYear()}
                </div>
              </div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-change-file">${escapeHtml(tr.changeFile)}</button>
            <input type="file" id="json-file-input" accept=".json,application/json" class="hidden" />
          </div>
          ${this.parseErrorMsg ? `<div class="error-banner" style="margin-top:10px;">${escapeHtml(this.parseErrorMsg)}</div>` : ''}
        </div>
      `
      : `
        <div class="card">
          <div class="dropzone" id="dropzone">
            <div class="dropzone-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="17 8 12 3 7 8"/>
                <line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
            </div>
            <div class="dropzone-title">${escapeHtml(this.isParsing ? tr.parsingFile : tr.dropzoneTitle)}</div>
            <div class="dropzone-sub">${escapeHtml(tr.dropzoneSub)}</div>
            <div class="dropzone-actions">
              <button type="button" class="btn btn-primary" id="btn-choose-file">${escapeHtml(tr.chooseFile)}</button>
              <button type="button" class="btn btn-secondary" id="btn-try-demo">${escapeHtml(tr.tryDemo)}</button>
            </div>
            <div style="margin-top:10px;">
              <button type="button" class="btn btn-ghost btn-sm" id="btn-dropzone-guide">📖 ${escapeHtml(tr.exportGuideLink)}</button>
            </div>
            <input type="file" id="json-file-input" accept=".json,application/json" class="hidden" />
          </div>
          ${this.parseErrorMsg ? `<div class="error-banner" style="margin-top:12px;">${escapeHtml(this.parseErrorMsg)}</div>` : ''}
        </div>
      `;

    const datesCardHtml = this.timeline ? this.buildDatesCardHtml() : '';
    const tripPhotosCardHtml = this.buildTripPhotosCardHtml();
    const styleAndSettingsHtml = this.buildStyleAndSettingsHtml();

    col.innerHTML = fileCardHtml + datesCardHtml + tripPhotosCardHtml + styleAndSettingsHtml;
    this.bindControlEvents(col);
  }

  private buildTripPhotosCardHtml(): string {
    const tr = TRANSLATIONS[this.lang];
    if (!this.timeline) {
      return `
        <div class="card">
          <div class="section-header">
            <h2 class="section-title">📸 ${escapeHtml(tr.tripPhotosTitle)}</h2>
            <span class="badge-soft">${escapeHtml(tr.tripPhotosOptional)}</span>
          </div>
          <p class="helper-text">${escapeHtml(tr.tripPhotosNeedsFile)}</p>
        </div>
      `;
    }
    const slots = this.track?.photoSlots ?? [];
    const theme = FILM_THEMES[this.settings.style];

    const slotRows =
      slots.length > 0
        ? `
          <div class="photo-slot-list">
            ${slots
              .map((slot) => {
                const attached = this.attachedPhotosBySlot.get(slot.id) ?? [];
                const dotColor = getTrailColor(
                  'flying',
                  theme,
                  this.settings.trailColorMode,
                  slot.tripGroupIndex,
                  this.settings.colorSeed,
                );
                const dateRange =
                  slot.durationDays <= 1
                    ? formatMonthDay(slot.startTime, this.lang)
                    : `${formatMonthDay(slot.startTime, this.lang)} – ${formatMonthDay(slot.endTime, this.lang)}`;
                const tripName =
                  this.lang === 'th'
                    ? `${tr.tripPhotosTripSuffix}${slot.city}`
                    : `${slot.city} ${tr.tripPhotosTripSuffix}`;
                const subParts = [dateRange, tr.tripPhotosDayCount(slot.durationDays)];
                if (attached.length > 0) {
                  subParts.push(tr.tripPhotosAttachedCount(attached.length));
                }

                const thumbsHtml =
                  attached.length > 0
                    ? `
                      <div class="photo-thumbs">
                        ${attached
                          .map(
                            (p) => `
                              <div class="photo-thumb" title="${escapeHtml(p.fileName)}">
                                <img src="${p.objectUrl}" alt="${escapeHtml(p.fileName)}" />
                                <button type="button" class="photo-thumb-remove" data-remove-photo-slot="${escapeHtml(slot.id)}" data-remove-photo-id="${escapeHtml(p.id)}" aria-label="Remove">×</button>
                              </div>
                            `,
                          )
                          .join('')}
                      </div>
                    `
                    : '';

                return `
                  <div class="photo-slot ${attached.length > 0 ? 'has-photos' : ''}">
                    <div class="photo-slot-top">
                      <button type="button" class="photo-slot-info" data-preview-slot="${escapeHtml(slot.id)}">
                        <span class="photo-slot-title">
                          <span class="mode-dot" style="background:${dotColor}"></span>
                          <span>${slot.flag} ${escapeHtml(tripName)}</span>
                        </span>
                        <span class="photo-slot-sub">${escapeHtml(subParts.join(' · '))}</span>
                      </button>
                      <button type="button" class="btn btn-secondary btn-sm" data-add-photo-slot="${escapeHtml(slot.id)}">
                        ${escapeHtml(tr.tripPhotosAdd)}
                      </button>
                      <input type="file" accept="image/*" multiple class="hidden" data-photo-input-slot="${escapeHtml(slot.id)}" />
                    </div>
                    ${thumbsHtml}
                  </div>
                `;
              })
              .join('')}
          </div>
        `
        : `<p class="helper-text" style="margin-top:8px;">${escapeHtml(tr.tripPhotosEmpty)}</p>`;

    return `
      <div class="card">
        <div class="section-header">
          <h2 class="section-title">📸 ${escapeHtml(tr.tripPhotosTitle)}</h2>
          <span class="badge-soft">${escapeHtml(tr.tripPhotosOptional)}</span>
        </div>
        <p class="helper-text">${escapeHtml(tr.tripPhotosHint)}</p>
        ${slotRows}
      </div>
    `;
  }

  private buildDatesCardHtml(): string {
    if (!this.timeline) return '';
    const tr = TRANSLATIONS[this.lang];

    const yearPills = this.timeline.years
      .map(
        (yr) => `
          <button type="button" class="pill-btn ${this.dateMode === 'year' && this.selectedYear === yr ? 'active' : ''}" data-date-tab="year" data-year="${yr}">
            ${yr}
          </button>
        `,
      )
      .join('');

    const presetCards =
      this.dateMode !== 'custom' && this.presets.length > 0
        ? `
          <div class="preset-grid">
            ${this.presets
              .map((p) => {
                const isActive = this.activePresetId === p.id;
                const title =
                  p.kind === 'recap' && p.year
                    ? `${p.year} ${tr.yearRecap}`
                    : p.titleKey === 'tripHighlights'
                      ? tr.tripHighlights
                      : p.titleKey === 'topMonth'
                        ? tr.topMonth
                        : p.titleKey === 'oneDay'
                          ? tr.oneDay
                          : tr.allData;
                return `
                  <button type="button" class="preset-card ${isActive ? 'active' : ''}" data-preset-id="${escapeHtml(p.id)}">
                    ${isActive ? '<span class="preset-check">✓</span>' : ''}
                    <div class="preset-title">${escapeHtml(title)}</div>
                    <div class="preset-sub">${escapeHtml(p.subtitle)}</div>
                    <div class="preset-km">${formatNumber(p.distanceKm, this.lang)} ${tr.kmUnit}</div>
                  </button>
                `;
              })
              .join('')}
          </div>
        `
        : '';

    const customDateInputs =
      this.dateMode === 'custom'
        ? `
          <div class="custom-date-row">
            <label class="field">
              <span class="field-label">${escapeHtml(tr.startDate)}</span>
              <input type="date" class="input" id="input-start-date" value="${toDateInputValue(this.startTime)}" />
            </label>
            <label class="field">
              <span class="field-label">${escapeHtml(tr.endDate)}</span>
              <input type="date" class="input" id="input-end-date" value="${toDateInputValue(this.endTime)}" />
            </label>
          </div>
        `
        : '';

    const modeChips = this.stats.modeBreakdown
      .slice(0, 6)
      .map(
        (m) => `
          <span class="mode-chip">
            <span class="mode-dot" style="background:${MODE_COLORS[m.mode]}"></span>
            ${escapeHtml(tr.modes[m.mode])} (${m.count})
          </span>
        `,
      )
      .join('');

    return `
      <div class="card">
        <div class="section-header">
          <h2 class="section-title">${escapeHtml(tr.videoDates)}</h2>
        </div>

        <div class="tab-row">
          <button type="button" class="pill-btn ${this.dateMode === 'custom' ? 'active' : ''}" data-date-tab="custom">
            ${escapeHtml(tr.customDates)}
          </button>
          ${yearPills}
          <button type="button" class="pill-btn ${this.dateMode === 'all' ? 'active' : ''}" data-date-tab="all">
            ${escapeHtml(tr.allData)}
          </button>
        </div>

        ${customDateInputs}
        ${presetCards}

        <div class="stats-strip">
          <div>
            <strong>${formatNumber(this.stats.pointCount, this.lang)}</strong> ${tr.pointsUnit} ·
            ${tr.aboutPrefix} <strong>${formatNumber(this.stats.distanceKm, this.lang)} ${tr.kmUnit}</strong> ·
            <strong>${formatNumber(this.stats.longTripCount, this.lang)}</strong> ${tr.longTripsUnit}
          </div>
          ${modeChips ? `<div class="mode-chips">${modeChips}</div>` : ''}
        </div>
      </div>
    `;
  }

  private buildStyleAndSettingsHtml(): string {
    const tr = TRANSLATIONS[this.lang];

    const styleNameMap: Record<FilmStyleId, { name: string; desc: string }> = {
      voyager: { name: tr.styleVoyager, desc: tr.styleVoyagerDesc },
      classic: { name: tr.styleClassic, desc: tr.styleClassicDesc },
      gold: { name: tr.styleGold, desc: tr.styleGoldDesc },
      midnight: { name: tr.styleMidnight, desc: tr.styleMidnightDesc },
      bloom: { name: tr.styleBloom, desc: tr.styleBloomDesc },
    };

    const styleCards = FILM_THEME_LIST.map((theme) => {
      const active = this.settings.style === theme.id;
      const meta = styleNameMap[theme.id];
      return `
        <button type="button" class="style-card ${active ? 'active' : ''}" data-style-id="${theme.id}">
          <div class="style-swatch" style="background:${theme.swatchGradient}">
            ${active ? '<span class="preset-check" style="top:5px;right:5px;">✓</span>' : ''}
          </div>
          <div class="style-name">${escapeHtml(meta.name)}</div>
          <div class="style-desc">${escapeHtml(meta.desc)}</div>
        </button>
      `;
    }).join('');

    const pickSec = this.getEffectiveMotionDurationSec();
    const photoSec = this.track?.photoDurationSec ?? 0;
    const totalSec = pickSec + photoSec + 2.0;

    return `
      <div class="card">
        <div class="section-header">
          <h2 class="section-title">${escapeHtml(tr.filmStyles)}</h2>
        </div>

        <div class="field" style="margin-bottom:12px;">
          <span class="field-label">${escapeHtml(tr.mapModeLabel)}</span>
          <div class="pin-grid">
            <button type="button" class="segmented-btn ${this.settings.mapMode === '2d' ? 'active' : ''}" data-map-mode="2d">
              🗺️ ${escapeHtml(tr.mapMode2d)}
            </button>
            <button type="button" class="segmented-btn ${this.settings.mapMode === '3d' ? 'active' : ''}" data-map-mode="3d">
              🌍 ${escapeHtml(tr.mapMode3d)}
            </button>
          </div>
        </div>

        <div class="style-grid">${styleCards}</div>
        <p class="helper-text">${escapeHtml(tr.styleHint)}</p>

        <div class="field" style="margin-top:14px;">
          <span class="field-label">${escapeHtml(tr.markerLabel)}</span>
          <div class="pin-grid">
            ${(
              [
                { id: 'plane-car', label: `✈️ 🚗 ${tr.markerPlaneCar}` },
                { id: 'plane-car-train', label: `✈️ 🚗 🚆 ${tr.markerPlaneCarTrain}` },
                { id: 'transport', label: `🧭 ${tr.markerTransport}` },
                { id: 'dot', label: `✨ ${tr.markerDot}` },
              ] as Array<{ id: MarkerStyle; label: string }>
            )
              .map(
                (opt) => `
                  <button type="button" class="segmented-btn ${this.settings.markerStyle === opt.id ? 'active' : ''}" data-marker-style="${opt.id}">
                    ${escapeHtml(opt.label)}
                  </button>
                `,
              )
              .join('')}
          </div>
        </div>

        <div class="field" style="margin-top:12px;">
          <span class="field-label">${escapeHtml(tr.cameraLabel)}</span>
          <div class="pin-grid">
            ${(
              [
                { id: 'region', label: `🎯 ${tr.cameraRegion}` },
                { id: 'overview', label: `🗺️ ${tr.cameraOverview}` },
                { id: 'steady', label: `🎥 ${tr.cameraSteady}` },
                { id: 'dynamic', label: `🔍 ${tr.cameraDynamic}` },
              ] as Array<{ id: CameraMode; label: string }>
            )
              .map(
                (opt) => `
                  <button type="button" class="segmented-btn ${this.settings.cameraMode === opt.id ? 'active' : ''}" data-camera-mode="${opt.id}">
                    ${escapeHtml(opt.label)}
                  </button>
                `,
              )
              .join('')}
          </div>
        </div>

        <div class="field" style="margin-top:12px;">
          <div class="field-label">
            <span>${escapeHtml(tr.lineStyleLabel)}</span>
            ${
              this.settings.trailColorMode === 'by-trip'
                ? `<button type="button" class="btn btn-ghost" id="btn-shuffle-colors" style="padding:2px 6px;font-size:12px;">🎲 ${escapeHtml(tr.shuffleColors)}</button>`
                : ''
            }
          </div>
          <div class="pin-grid">
            <button type="button" class="segmented-btn ${this.settings.lineStyle === 'light' ? 'active' : ''}" data-line-style="light">
              ✨ ${escapeHtml(tr.lineStyleLight)}
            </button>
            <button type="button" class="segmented-btn ${this.settings.lineStyle === 'normal' ? 'active' : ''}" data-line-style="normal">
              ➖ ${escapeHtml(tr.lineStyleNormal)}
            </button>
          </div>
        </div>

        <details class="accordion" id="fine-tune-details" ${this.fineTuneOpen ? 'open' : ''}>
          <summary>
            <span>${escapeHtml(tr.fineTune)}</span>
            <span style="color:var(--text-muted);font-size:12px;">▾</span>
          </summary>
          <div class="accordion-body">
            <div class="form-grid">
              <label class="field">
                <span class="field-label">${escapeHtml(tr.trailColorLabel)}</span>
                <select class="select" id="select-trail-color">
                  <option value="by-trip" ${this.settings.trailColorMode === 'by-trip' ? 'selected' : ''}>${escapeHtml(tr.trailByTrip)}</option>
                  <option value="by-mode" ${this.settings.trailColorMode === 'by-mode' ? 'selected' : ''}>${escapeHtml(tr.trailByMode)}</option>
                  <option value="theme-accent" ${this.settings.trailColorMode === 'theme-accent' ? 'selected' : ''}>${escapeHtml(tr.trailByTheme)}</option>
                </select>
              </label>

              <label class="field">
                <span class="field-label">${escapeHtml(tr.tripFilterLabel)}</span>
                <select class="select" id="select-trip-filter">
                  <option value="all" ${!this.settings.longTripsOnly ? 'selected' : ''}>${escapeHtml(tr.allMovement)}</option>
                  <option value="long" ${this.settings.longTripsOnly ? 'selected' : ''}>${escapeHtml(tr.longTripsOnly)}</option>
                </select>
              </label>
            </div>

            <label class="check-row">
              <input type="checkbox" id="chk-place-names" ${this.settings.showPlaceNames ? 'checked' : ''} />
              <span>${escapeHtml(tr.showPlaceNames)}</span>
            </label>
          </div>
        </details>
      </div>

      <div class="card">
        <div class="form-grid">
          <div class="field full">
            <div class="field-label">
              <span>${escapeHtml(tr.titleLabel)}</span>
              <span style="display:flex;align-items:center;gap:8px;">
                ${
                  !this.showHandleInput && !this.settings.handle
                    ? `<button type="button" class="btn btn-ghost" id="btn-add-handle" style="padding:2px 6px;font-size:12px;">${escapeHtml(tr.addHandle)}</button>`
                    : ''
                }
                <span style="color:var(--text-muted);font-weight:500;" id="title-counter">${this.settings.title.length}/80</span>
              </span>
            </div>
            <input type="text" class="input" id="input-title" maxlength="80" value="${escapeHtml(this.settings.title)}" placeholder="${escapeHtml(tr.titlePlaceholder)}" />
          </div>

          ${
            this.showHandleInput || this.settings.handle
              ? `
                <div class="field full">
                  <input type="text" class="input" id="input-handle" maxlength="40" value="${escapeHtml(this.settings.handle)}" placeholder="${escapeHtml(tr.handlePlaceholder)}" />
                </div>
              `
              : ''
          }

          <div class="field full">
            <span class="field-label">${escapeHtml(tr.aspectRatio)}</span>
            <div class="segmented">
              ${(['9:16', '1:1', '16:9'] as AspectRatio[])
                .map(
                  (ratio) => `
                    <button type="button" class="segmented-btn ${this.settings.aspectRatio === ratio ? 'active' : ''}" data-ratio="${ratio}">
                      ${ratio}
                    </button>
                  `,
                )
                .join('')}
            </div>
          </div>

          <label class="field">
            <span class="field-label">${escapeHtml(tr.duration)}</span>
            <select class="select" id="select-duration">
              <option value="auto" ${this.settings.durationChoice === 'auto' ? 'selected' : ''}>${escapeHtml(tr.autoDuration)} · ${this.stats.autoDurationSec} s</option>
              <option value="15" ${this.settings.durationChoice === 15 ? 'selected' : ''}>15 s</option>
              <option value="30" ${this.settings.durationChoice === 30 ? 'selected' : ''}>30 s</option>
              <option value="45" ${this.settings.durationChoice === 45 ? 'selected' : ''}>45 s</option>
              <option value="60" ${this.settings.durationChoice === 60 ? 'selected' : ''}>60 s</option>
            </select>
          </label>

          <label class="field">
            <span class="field-label">${escapeHtml(tr.exportQuality)}</span>
            <select class="select" id="select-quality">
              <option value="720p-24" ${this.settings.resolution === '720p' && this.settings.fps === 24 ? 'selected' : ''}>720p · 24 fps</option>
              <option value="720p-30" ${this.settings.resolution === '720p' && this.settings.fps === 30 ? 'selected' : ''}>720p · 30 fps</option>
              <option value="1080p-24" ${this.settings.resolution === '1080p' && this.settings.fps === 24 ? 'selected' : ''}>1080p · 24 fps</option>
              <option value="1080p-30" ${this.settings.resolution === '1080p' && this.settings.fps === 30 ? 'selected' : ''}>1080p · 30 fps</option>
            </select>
          </label>

          <div class="field full">
            <p class="helper-text">${escapeHtml(photoSec > 0 ? tr.tripPhotosDurationNote(pickSec, photoSec, totalSec) : tr.durationNote(pickSec, totalSec))}</p>
          </div>

          <div class="field full">
            <div class="field-label">
              <span>${escapeHtml(tr.musicLabel)}</span>
              <span class="badge-soft">${escapeHtml(tr.musicOptional)}</span>
            </div>
            <div class="audio-row">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-choose-audio">${escapeHtml(tr.chooseAudio)}</button>
              <span class="audio-filename">${escapeHtml(this.settings.musicFile ? this.settings.musicFile.name : tr.noFileChosen)}</span>
              ${
                this.settings.musicFile
                  ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-remove-audio">${escapeHtml(tr.removeAudio)}</button>`
                  : ''
              }
              <input type="file" id="audio-file-input" accept="audio/*" class="hidden" />
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="privacy-block">
          <label class="check-row">
            <input type="checkbox" id="chk-hide-home" ${this.settings.hideHomeWork ? 'checked' : ''} />
            <span>${escapeHtml(tr.hideMostVisited)}</span>
          </label>

          ${
            this.settings.hideHomeWork
              ? `
                <label class="field" style="max-width:200px;">
                  <span class="field-label">${escapeHtml(tr.hiddenRadius)}</span>
                  <select class="select" id="select-radius">
                    ${[2, 5, 10, 20]
                      .map(
                        (r) =>
                          `<option value="${r}" ${this.settings.hiddenRadiusKm === r ? 'selected' : ''}>${r} ${tr.kmUnit}</option>`,
                      )
                      .join('')}
                  </select>
                </label>
                <p class="privacy-explain">${escapeHtml(tr.privacyExplain)}</p>
              `
              : ''
          }

          <label class="check-row">
            <input type="checkbox" id="chk-hide-dates" ${this.settings.hideDates ? 'checked' : ''} />
            <span>${escapeHtml(tr.hideDates)}</span>
          </label>

          <p class="helper-text" style="padding-top:4px;border-top:1px solid var(--border);">
            ${escapeHtml(tr.mapPrivacyNote)}
          </p>
        </div>
      </div>
    `;
  }

  private bindControlEvents(col: HTMLElement): void {
    const fileInput = col.querySelector<HTMLInputElement>('#json-file-input');
    fileInput?.addEventListener('change', () => {
      const f = fileInput.files?.[0];
      fileInput.value = '';
      if (f) void this.handleFileSelected(f);
    });

    col.querySelector('#btn-choose-file')?.addEventListener('click', (e) => {
      e.stopPropagation();
      fileInput?.click();
    });

    col.querySelector('#btn-change-file')?.addEventListener('click', () => {
      fileInput?.click();
    });

    col.querySelector('#btn-try-demo')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.loadTimelineData(createDemoTimeline());
    });

    col.querySelector('#btn-dropzone-guide')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setExportGuideOpen(true);
    });

    const dropzone = col.querySelector<HTMLElement>('#dropzone');
    if (dropzone) {
      dropzone.addEventListener('click', () => fileInput?.click());
      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('dragover');
      });
      dropzone.addEventListener('dragleave', () => {
        dropzone.classList.remove('dragover');
      });
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        const f = e.dataTransfer?.files?.[0];
        if (f) void this.handleFileSelected(f);
      });
    }

    // Date tabs
    col.querySelectorAll<HTMLButtonElement>('[data-date-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.timeline) return;
        const tab = btn.dataset.dateTab as 'year' | 'all' | 'custom';
        this.dateMode = tab;
        if (tab === 'year') {
          this.selectedYear = Number(btn.dataset.year);
          this.presets = buildHighlightPresets(this.timeline, this.selectedYear, this.lang);
          if (this.presets[0]) this.selectPreset(this.presets[0]);
        } else if (tab === 'all') {
          this.selectedYear = null;
          this.presets = buildHighlightPresets(this.timeline, 'all', this.lang);
          if (this.presets[0]) this.selectPreset(this.presets[0]);
        } else {
          this.activePresetId = '';
          this.renderControls();
        }
      });
    });

    // Preset cards
    col.querySelectorAll<HTMLButtonElement>('[data-preset-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = this.presets.find((p) => p.id === btn.dataset.presetId);
        if (found) this.selectPreset(found);
      });
    });

    // Custom date inputs
    const startInput = col.querySelector<HTMLInputElement>('#input-start-date');
    const endInput = col.querySelector<HTMLInputElement>('#input-end-date');
    const onDateInputChange = () => {
      if (!startInput?.value || !endInput?.value) return;
      const s = new Date(`${startInput.value}T00:00:00`).getTime();
      const e = new Date(`${endInput.value}T23:59:59`).getTime();
      if (Number.isFinite(s) && Number.isFinite(e) && s <= e) {
        this.startTime = s;
        this.endTime = e;
        this.rebuildTrackAndPreview(true);
        this.renderControls();
      }
    };
    startInput?.addEventListener('change', onDateInputChange);
    endInput?.addEventListener('change', onDateInputChange);

    // Trip highlight photo slot uploads, preview jumps, and removals
    col.querySelectorAll<HTMLButtonElement>('[data-add-photo-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotId = btn.dataset.addPhotoSlot;
        if (!slotId) return;
        const input = col.querySelector<HTMLInputElement>(
          `[data-photo-input-slot="${CSS.escape(slotId)}"]`,
        );
        input?.click();
      });
    });

    col.querySelectorAll<HTMLInputElement>('[data-photo-input-slot]').forEach((input) => {
      input.addEventListener('change', () => {
        const slotId = input.dataset.photoInputSlot;
        if (slotId && input.files && input.files.length > 0) {
          void this.addPhotosToSlot(slotId, input.files);
        }
        input.value = '';
      });
    });

    col.querySelectorAll<HTMLButtonElement>('[data-remove-photo-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotId = btn.dataset.removePhotoSlot;
        const photoId = btn.dataset.removePhotoId;
        if (slotId && photoId) {
          this.removePhotoFromSlot(slotId, photoId);
        }
      });
    });

    col.querySelectorAll<HTMLButtonElement>('[data-preview-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotId = btn.dataset.previewSlot;
        if (!slotId || !this.track) return;
        this.pausePlayback();
        const showcase = this.track.photoShowcases.find((ev) => ev.slotId === slotId);
        if (showcase) {
          this.currentSec =
            showcase.revealStartAnimSec +
            Math.min(0.6, (showcase.endAnimSec - showcase.revealStartAnimSec) * 0.35);
        } else {
          const slot = this.track.photoSlots.find((s) => s.id === slotId);
          if (slot) this.currentSec = slot.triggerMotionSec;
        }
        this.drawCurrentPreviewFrame();
        this.updateTimeReadout();
      });
    });

    // 2D / 3D map view mode
    col.querySelectorAll<HTMLButtonElement>('[data-map-mode]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextMode = btn.dataset.mapMode as MapMode;
        if (nextMode === this.settings.mapMode) return;
        this.settings.mapMode = nextMode;
        this.renderControls();
        if (this.timeline) {
          this.rebuildTrackAndPreview(false);
        }
        if (this.renderer) {
          await this.renderer.setStyleAndMode(this.settings.style, nextMode);
          this.drawCurrentPreviewFrame();
        }
      });
    });

    // Film style selection
    col.querySelectorAll<HTMLButtonElement>('[data-style-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextStyle = btn.dataset.styleId as FilmStyleId;
        if (nextStyle === this.settings.style) return;
        this.settings.style = nextStyle;
        this.renderControls();
        if (this.renderer) {
          await this.renderer.setStyleAndMode(nextStyle, this.settings.mapMode);
          this.drawCurrentPreviewFrame();
        }
      });
    });

    // Fine-tune accordion state
    const fineTuneEl = col.querySelector<HTMLDetailsElement>('#fine-tune-details');
    fineTuneEl?.addEventListener('toggle', () => {
      this.fineTuneOpen = fineTuneEl.open;
    });

    col.querySelector<HTMLSelectElement>('#select-trail-color')?.addEventListener('change', (e) => {
      this.settings.trailColorMode = (e.target as HTMLSelectElement).value as TrailColorMode;
      this.drawCurrentPreviewFrame();
    });

    col.querySelectorAll<HTMLButtonElement>('[data-marker-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextPin = btn.dataset.markerStyle as MarkerStyle;
        if (nextPin === this.settings.markerStyle) return;
        this.settings.markerStyle = nextPin;
        this.renderControls();
        this.drawCurrentPreviewFrame();
      });
    });

    col.querySelectorAll<HTMLButtonElement>('[data-camera-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextCam = btn.dataset.cameraMode as CameraMode;
        if (nextCam === this.settings.cameraMode) return;
        this.settings.cameraMode = nextCam;
        this.rebuildTrackAndPreview(false);
        this.renderControls();
      });
    });

    col.querySelectorAll<HTMLButtonElement>('[data-line-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextLine = btn.dataset.lineStyle as LineStyle;
        if (nextLine === this.settings.lineStyle) return;
        this.settings.lineStyle = nextLine;
        this.renderControls();
        this.drawCurrentPreviewFrame();
      });
    });

    col.querySelector('#btn-shuffle-colors')?.addEventListener('click', () => {
      this.settings.colorSeed = (this.settings.colorSeed + 1) % 14;
      this.drawCurrentPreviewFrame();
    });

    col.querySelector<HTMLSelectElement>('#select-trip-filter')?.addEventListener('change', (e) => {
      this.settings.longTripsOnly = (e.target as HTMLSelectElement).value === 'long';
      this.rebuildTrackAndPreview(true);
      this.renderControls();
    });

    col.querySelector<HTMLInputElement>('#chk-place-names')?.addEventListener('change', (e) => {
      this.settings.showPlaceNames = (e.target as HTMLInputElement).checked;
      this.drawCurrentPreviewFrame();
    });

    // Title & @handle
    const titleInput = col.querySelector<HTMLInputElement>('#input-title');
    const titleCounter = col.querySelector<HTMLElement>('#title-counter');
    titleInput?.addEventListener('input', () => {
      this.settings.title = titleInput.value;
      if (titleCounter) titleCounter.textContent = `${titleInput.value.length}/80`;
      this.drawCurrentPreviewFrame();
    });

    col.querySelector('#btn-add-handle')?.addEventListener('click', () => {
      this.showHandleInput = true;
      this.renderControls();
      col.querySelector<HTMLInputElement>('#input-handle')?.focus();
    });

    const handleInput = col.querySelector<HTMLInputElement>('#input-handle');
    handleInput?.addEventListener('input', () => {
      this.settings.handle = handleInput.value;
      this.drawCurrentPreviewFrame();
    });

    // Aspect ratio
    col.querySelectorAll<HTMLButtonElement>('[data-ratio]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ratio = btn.dataset.ratio as AspectRatio;
        if (ratio === this.settings.aspectRatio) return;
        this.settings.aspectRatio = ratio;
        this.syncCanvasDimensions();
        this.renderControls();
        this.drawCurrentPreviewFrame();
      });
    });

    // Duration
    col.querySelector<HTMLSelectElement>('#select-duration')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value;
      this.settings.durationChoice = val === 'auto' ? 'auto' : (Number(val) as DurationChoice);
      this.rebuildTrackAndPreview(true);
      this.renderControls();
    });

    // Quality
    col.querySelector<HTMLSelectElement>('#select-quality')?.addEventListener('change', (e) => {
      const [res, fps] = (e.target as HTMLSelectElement).value.split('-');
      this.settings.resolution = res as ExportResolution;
      this.settings.fps = Number(fps) as ExportFps;
    });

    // Optional Audio
    const audioInput = col.querySelector<HTMLInputElement>('#audio-file-input');
    col.querySelector('#btn-choose-audio')?.addEventListener('click', () => audioInput?.click());
    audioInput?.addEventListener('change', () => {
      const f = audioInput.files?.[0] ?? null;
      this.setMusicFile(f);
    });
    col.querySelector('#btn-remove-audio')?.addEventListener('click', () => this.setMusicFile(null));

    // Privacy controls
    col.querySelector<HTMLInputElement>('#chk-hide-home')?.addEventListener('change', (e) => {
      this.settings.hideHomeWork = (e.target as HTMLInputElement).checked;
      this.rebuildTrackAndPreview(false);
      this.renderControls();
    });

    col.querySelector<HTMLSelectElement>('#select-radius')?.addEventListener('change', (e) => {
      this.settings.hiddenRadiusKm = Number((e.target as HTMLSelectElement).value);
      this.rebuildTrackAndPreview(false);
    });

    col.querySelector<HTMLInputElement>('#chk-hide-dates')?.addEventListener('change', (e) => {
      this.settings.hideDates = (e.target as HTMLInputElement).checked;
      this.drawCurrentPreviewFrame();
    });
  }
}
