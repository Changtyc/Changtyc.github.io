(() => {
  "use strict";

  const MAX_IMAGES = 12;
  const MAX_CHAPTERS = 12;
  const MAX_IMAGE_EDGE = 1800;
  const MAX_SOURCE_BYTES = 30 * 1024 * 1024;
  const MAX_UPLOAD_BYTES = 15.5 * 1024 * 1024;
  const SOUND_KEY = "yyll_sound";
  const REPLY_KEY_PREFIX = "yyll_reply_";

  const $ = (id) => document.getElementById(id);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const els = {
    canvas: $("fireworks"),
    ambientDots: $("ambient-dots"),
    topbar: $("topbar"),
    brandName: $("brand-name"),
    soundBtn: $("sound-btn"),
    openEditorBtn: $("open-editor-btn"),
    loadError: $("load-error"),
    loadErrorText: $("load-error-text"),
    retryLoad: $("retry-load"),
    coverView: $("cover-view"),
    coverEyebrow: $("cover-eyebrow"),
    envelope: $("envelope"),
    postmark: $("postmark"),
    letterDate: $("letter-date"),
    coverLetterTitle: $("cover-letter-title"),
    coverLetterText: $("cover-letter-text"),
    coverRecipient: $("cover-recipient"),
    coverSubtitle: $("cover-subtitle"),
    waxSeal: $("wax-seal"),
    sealHint: $("seal-hint"),
    coverActions: $("cover-actions"),
    coverFoot: $("cover-foot"),
    journeyView: $("journey-view"),
    journeyProgressLabel: $("journey-progress-label"),
    openMapInline: $("open-map-inline"),
    progressFill: $("progress-fill"),
    chapterCard: $("chapter-card"),
    prevChapterBtn: $("prev-chapter-btn"),
    backCoverBtn: $("back-cover-btn"),
    bottomDock: $("bottom-dock"),
    dockCover: $("dock-cover"),
    dockJourney: $("dock-journey"),
    dockMap: $("dock-map"),
    dockShare: $("dock-share"),
    mapModal: $("map-modal"),
    mapList: $("map-list"),
    restartJourneyBtn: $("restart-journey-btn"),
    gateModal: $("gate-modal"),
    gateInput: $("gate-input"),
    gateError: $("gate-error"),
    gateSubmit: $("gate-submit"),
    shareModal: $("share-modal"),
    shareUrl: $("share-url"),
    copyShareUrl: $("copy-share-url"),
    nativeShare: $("native-share"),
    lightbox: $("lightbox"),
    lightboxImg: $("lightbox-img"),
    lightboxCap: $("lightbox-cap"),
    lightboxClose: $("lightbox-close"),
    lightboxPrev: $("lightbox-prev"),
    lightboxNext: $("lightbox-next"),
    editorOverlay: $("editor-overlay"),
    editorTitle: $("editor-title"),
    editorStatus: $("editor-status"),
    editorClose: $("editor-close"),
    editorApply: $("editor-apply"),
    editorBody: $("editor-body"),
    toast: $("toast"),
  };

  const state = {
    data: null,
    serverUpdatedAt: "",
    ready: false,
    screen: "cover",
    envelopeOpened: false,
    currentIndex: 0,
    unlockedMax: 0,
    secrets: {},
    fragments: {},
    quizSolved: {},
    finaleOpened: false,
    soundOn: true,
    editorOpen: false,
    editorTab: "basic",
    editorChapter: 0,
    draftData: null,
    editorDirty: false,
    saving: false,
    uploading: false,
    lightboxImages: [],
    lightboxIndex: 0,
    lightboxCaption: "",
    holdTimer: null,
    holdStart: 0,
    countdownTimer: null,
  };

  let audioCtx = null;
  let toastTimer = null;

  // ---------- small utilities ----------

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]);
  }

  function safeImageSrc(src) {
    const value = String(src || "").trim();
    if (
      /^uploads\/img_[a-f0-9]{16}\.(?:jpg|png|webp|gif)$/i.test(value) ||
      /^defaults\/[a-z0-9_-]+\.(?:jpg|png|webp)$/i.test(value)
    ) {
      return value;
    }
    return "";
  }

  function paragraphs(text) {
    const parts = String(text || "")
      .split(/\n+/)
      .filter((part) => part.trim());
    if (!parts.length) {
      return "<p>这一页还空着，等写信的人补上文字。</p>";
    }
    return parts.map((part) => `<p>${esc(part.trim())}</p>`).join("");
  }

  function setByPath(target, path, value) {
    const keys = String(path).split(".");
    let cursor = target;
    for (let i = 0; i < keys.length - 1; i += 1) {
      const key = keys[i];
      if (cursor == null) return;
      if (cursor[key] == null) cursor[key] = {};
      cursor = cursor[key];
    }
    if (cursor != null) cursor[keys[keys.length - 1]] = value;
  }

  function todayText() {
    const now = new Date();
    return `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`;
  }

  function parseDateParts(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split("-").map(Number);
    if (!year || !month || !day) return null;
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
      probe.getUTCFullYear() !== year ||
      probe.getUTCMonth() !== month - 1 ||
      probe.getUTCDate() !== day
    ) {
      return null;
    }
    return { year, month, day };
  }

  function sinceDays(dateString) {
    const parts = parseDateParts(dateString);
    if (!parts) return null;
    const now = new Date();
    const start = Date.UTC(parts.year, parts.month - 1, parts.day);
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const days = Math.floor((today - start) / 86400000) + 1;
    return days >= 1 ? days : null;
  }

  function safeFileName(value) {
    return String(value || "跨年信")
      .replace(/[\\/:*?"<>|]/g, "")
      .replace(/\s+/g, "")
      .slice(0, 30) || "跨年信";
  }

  function currentUrl() {
    return window.location.href.split("#")[0];
  }

  function isLocalOnlyHost() {
    return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname);
  }

  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  // ---------- api ----------

  class ApiError extends Error {
    constructor(message, status) {
      super(message);
      this.name = "ApiError";
      this.status = status;
    }
  }

  async function apiFetch(path, options = {}) {
    const headers = { Accept: "application/json", ...(options.headers || {}) };
    let body = options.body;
    if (typeof body === "string" && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    let response;
    try {
      response = await fetch(path, {
        cache: "no-store",
        ...options,
        headers,
        body,
      });
    } catch {
      throw new ApiError("网络好像断开了，请检查网络后再试。", 0);
    }
    let data = null;
    const text = await response.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!response.ok) {
      throw new ApiError(
        data && typeof data.error === "string" ? data.error : `请求没有成功（${response.status}）`,
        response.status
      );
    }
    return data || {};
  }

  async function loadLetter() {
    if (state.ready) return;
    els.loadError.classList.add("hidden");
    try {
      const data = await apiFetch("api/letter");
      if (!data || !data.letter) throw new ApiError("没有读到信的内容。", 0);
      state.data = data.letter;
      state.serverUpdatedAt = data.updatedAt || "";
      state.ready = true;
      state.screen = "cover";
      state.envelopeOpened = false;
      state.currentIndex = 0;
      state.unlockedMax = 0;
      state.secrets = {};
      state.fragments = {};
      state.quizSolved = {};
      state.finaleOpened = false;
      applyTheme(state.data.theme);
      renderAll();
    } catch (error) {
      showLoadError(error.message || "这封信暂时没有打开，请稍后再试。");
    }
  }

  function showLoadError(message) {
    state.ready = false;
    stopCountdown();
    els.loadErrorText.textContent = message;
    els.loadError.classList.remove("hidden");
    els.coverView.classList.add("hidden");
    els.journeyView.classList.add("hidden");
    els.bottomDock.classList.add("hidden");
  }

  async function retryLoad() {
    els.loadError.classList.add("hidden");
    try {
      const data = await apiFetch("api/letter");
      if (!data || !data.letter) throw new ApiError("没有读到信的内容。", 0);
      state.data = data.letter;
      state.serverUpdatedAt = data.updatedAt || "";
      state.ready = true;
      state.editorTab = "basic";
      state.editorChapter = 0;
      applyTheme(state.data.theme);
      renderAll();
      toast("这封信已经重新打开了");
    } catch (error) {
      showLoadError(error.message || "这封信暂时还没有打开，请稍后再试。");
    }
  }

  // ---------- theme, status and toast ----------

  function applyTheme(theme) {
    const next = theme === "night" ? "night" : "ember";
    document.documentElement.setAttribute("data-theme", next);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", next === "night" ? "#0f1726" : "#170709");
  }

  function toast(message, duration = 2800) {
    els.toast.textContent = message;
    els.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove("show"), duration);
  }

  function updateSoundButton() {
    els.soundBtn.setAttribute("aria-pressed", state.soundOn ? "true" : "false");
    els.soundBtn.setAttribute("aria-label", state.soundOn ? "关闭音效" : "开启音效");
    els.soundBtn.title = state.soundOn ? "关闭音效" : "开启音效";
    els.soundBtn.textContent = state.soundOn ? "♪" : "♩";
  }

  function toggleSound() {
    state.soundOn = !state.soundOn;
    try {
      localStorage.setItem(SOUND_KEY, state.soundOn ? "1" : "0");
    } catch {
      // Storage can be restricted in private browsing.
    }
    updateSoundButton();
    if (state.soundOn) playChime("soft");
  }

  // ---------- audio and particles ----------

  function playChime(kind) {
    if (!state.soundOn) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const notes =
        kind === "finale"
          ? [523.25, 659.25, 783.99, 1046.5]
          : kind === "soft"
            ? [659.25, 783.99]
            : [523.25, 659.25, 783.99];
      notes.forEach((frequency, index) => {
        const oscillator = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        const at = audioCtx.currentTime + index * 0.11;
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(0.04, at + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.15);
        oscillator.connect(gain);
        gain.connect(audioCtx.destination);
        oscillator.start(at);
        oscillator.stop(at + 1.2);
      });
    } catch {
      // Audio is a nice-to-have; never let it break the letter.
    }
  }

  function burstPetals(count) {
    if (prefersReducedMotion()) return;
    const colors = ["#e8b66f", "#f6d79c", "#ce5e4b", "#f7edd8", "#a72b2e"];
    for (let i = 0; i < (count || 24); i += 1) {
      window.setTimeout(() => {
        const petal = document.createElement("i");
        petal.className = "petal";
        petal.style.left = `${Math.random() * 94 + 2}vw`;
        petal.style.width = `${7 + Math.random() * 8}px`;
        petal.style.height = petal.style.width;
        petal.style.background = colors[i % colors.length];
        petal.style.setProperty("--dx", `${Math.random() * 180 - 90}px`);
        petal.style.setProperty("--dur", `${2.2 + Math.random() * 1.8}s`);
        document.body.appendChild(petal);
        window.setTimeout(() => petal.remove(), 4400);
      }, i * 35);
    }
  }

  function initAmbientDots() {
    if (!els.ambientDots) return;
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 18; i += 1) {
      const dot = document.createElement("i");
      dot.style.left = `${Math.random() * 96 + 2}%`;
      dot.style.top = `${Math.random() * 94 + 2}%`;
      dot.style.animationDelay = `${(Math.random() * 9).toFixed(2)}s`;
      dot.style.animationDuration = `${(11 + Math.random() * 8).toFixed(2)}s`;
      fragment.appendChild(dot);
    }
    els.ambientDots.replaceChildren(fragment);
  }

  class FireworksBackground {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.particles = [];
      this.flashes = [];
      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.lastFrame = 0;
      this.nextBurst = 0;
      this.enabled = Boolean(this.ctx) && !prefersReducedMotion();
      if (!this.enabled) {
        if (canvas) canvas.style.display = "none";
        return;
      }
      this.resize = this.resize.bind(this);
      this.frame = this.frame.bind(this);
      this.resize();
      window.addEventListener("resize", this.resize);
      this.nextBurst = performance.now() + 900;
      requestAnimationFrame(this.frame);
    }

    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.canvas.width = Math.max(1, Math.floor(this.width * this.dpr));
      this.canvas.height = Math.max(1, Math.floor(this.height * this.dpr));
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    addBurst(x, y, strength = 1) {
      if (!this.enabled) return;
      const scale = clamp(this.width / 1400, 0.62, 1.25);
      const colors = ["#ffe2a4", "#ffd08a", "#ffa07c", "#fff0cf", "#ff8667", "#fff8e5"];
      const count = Math.round((this.width < 640 ? 58 : 86) * strength);
      this.flashes.push({
        x,
        y,
        life: 0.55,
        maxLife: 0.55,
        radius: 74 * scale * strength,
      });
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (55 + Math.random() * 205) * scale * strength;
        const life = 1.15 + Math.random() * 1.6;
        this.particles.push({
          x,
          y,
          previousX: x,
          previousY: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life,
          maxLife: life,
          color: colors[Math.floor(Math.random() * colors.length)],
          size: 1.0 + Math.random() * 1.9,
          opacity: 0.45 + Math.random() * 0.5,
        });
      }
    }

    randomBurst() {
      const x = this.width * (0.08 + Math.random() * 0.84);
      const y = this.height * (0.08 + Math.random() * 0.48);
      this.addBurst(x, y, 0.75 + Math.random() * 0.5);
      if (Math.random() < 0.3) {
        this.addBurst(
          this.width * (0.1 + Math.random() * 0.8),
          this.height * (0.1 + Math.random() * 0.4),
          0.65 + Math.random() * 0.35
        );
      }
    }

    frame(now) {
      if (!this.enabled) return;
      const delta = Math.min(0.05, (now - this.lastFrame) / 1000 || 0.016);
      this.lastFrame = now;
      if (now > this.nextBurst) {
        this.randomBurst();
        this.nextBurst = now + 2500 + Math.random() * 3800;
      }
      const context = this.ctx;
      context.clearRect(0, 0, this.width, this.height);
      context.globalCompositeOperation = "lighter";

      for (let i = this.flashes.length - 1; i >= 0; i -= 1) {
        const flash = this.flashes[i];
        flash.life -= delta;
        if (flash.life <= 0) {
          this.flashes.splice(i, 1);
          continue;
        }
        const progress = clamp(flash.life / flash.maxLife, 0, 1);
        const gradient = context.createRadialGradient(
          flash.x,
          flash.y,
          0,
          flash.x,
          flash.y,
          flash.radius
        );
        gradient.addColorStop(0, `rgba(255, 240, 205, ${0.42 * progress})`);
        gradient.addColorStop(0.35, `rgba(255, 194, 118, ${0.19 * progress})`);
        gradient.addColorStop(1, "rgba(255, 190, 110, 0)");
        context.globalAlpha = 1;
        context.fillStyle = gradient;
        context.beginPath();
        context.arc(flash.x, flash.y, flash.radius, 0, Math.PI * 2);
        context.fill();
      }

      context.lineCap = "round";
      for (let i = this.particles.length - 1; i >= 0; i -= 1) {
        const particle = this.particles[i];
        particle.life -= delta;
        if (particle.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        particle.previousX = particle.x;
        particle.previousY = particle.y;
        particle.vx *= Math.pow(0.982, delta * 60);
        particle.vy = particle.vy * Math.pow(0.982, delta * 60) + 27 * delta;
        particle.x += particle.vx * delta;
        particle.y += particle.vy * delta;
        const alpha = clamp(particle.life / particle.maxLife, 0, 1);
        context.strokeStyle = particle.color;
        context.globalAlpha = alpha * particle.opacity * 0.18;
        context.lineWidth = particle.size * 3.4;
        context.beginPath();
        context.moveTo(particle.previousX, particle.previousY);
        context.lineTo(particle.x, particle.y);
        context.stroke();
        context.globalAlpha = alpha * particle.opacity;
        context.lineWidth = particle.size;
        context.beginPath();
        context.moveTo(particle.previousX, particle.previousY);
        context.lineTo(particle.x, particle.y);
        context.stroke();
      }
      context.globalAlpha = 1;
      context.globalCompositeOperation = "source-over";
      requestAnimationFrame(this.frame);
    }
  }

  let fireworks = null;

  // ---------- chrome & cover ----------

  function targetYear() {
    if (!state.data) return new Date().getFullYear() + 1;
    const year = Number(state.data.meta.targetYear);
    return Number.isFinite(year) && year >= 2000 ? year : new Date().getFullYear() + 1;
  }

  function renderChrome() {
    if (!state.data) return;
    const meta = state.data.meta;
    const title = meta.title || "跨年信";
    document.title = title;
    els.brandName.textContent = title;
    els.openEditorBtn.disabled = !state.ready;
    updateSoundButton();
  }

  function stopCountdown() {
    if (state.countdownTimer) {
      clearInterval(state.countdownTimer);
      state.countdownTimer = null;
    }
  }

  function updateCountdown() {
    const label = $("countdown-label");
    const time = $("countdown-time");
    const sub = $("countdown-sub");
    if (!label || !time) return;
    const year = targetYear();
    const target = new Date(year, 0, 1, 0, 0, 0, 0);
    const now = new Date();
    if (now.getTime() < target.getTime()) {
      const diff = target.getTime() - now.getTime();
      const days = Math.floor(diff / 86400000);
      const hours = Math.floor((diff % 86400000) / 3600000);
      const minutes = Math.floor((diff % 3600000) / 60000);
      const seconds = Math.floor((diff % 60000) / 1000);
      label.textContent = `距离 ${year} 的第一秒`;
      time.textContent = `${days} 天 ${pad2(hours)} 时 ${pad2(minutes)} 分 ${pad2(seconds)} 秒`;
      if (sub) sub.textContent = `${year - 1}.12.31 → ${year}.01.01 · 跨年快乐`;
    } else {
      const after = now.getTime() - target.getTime();
      const isNewYearPeriod = after < 86400000 * 2;
      label.textContent = isNewYearPeriod
        ? `${year} 新年快乐`
        : `${year - 1} → ${year} · 跨年纪念`;
      time.textContent = isNewYearPeriod ? "新年快乐 · 万事顺意" : `${year - 1} → ${year}`;
      if (sub) sub.textContent = "跨年快乐 · 愿每一年都有彼此";
    }
  }

  function startCountdown() {
    stopCountdown();
    updateCountdown();
    state.countdownTimer = setInterval(updateCountdown, 1000);
  }

  function renderCover() {
    const meta = state.data.meta;
    const year = targetYear();
    els.envelope.classList.toggle("opened", state.envelopeOpened);
    els.coverEyebrow.textContent = `${year - 1} → ${year} · ${meta.sender} 写给 ${meta.recipient}`;
    els.postmark.innerHTML = `DEC 31 → JAN 01<br>${year - 1} → ${year}`;
    els.letterDate.textContent = `${todayText()} · ${meta.sender}`;
    els.coverLetterTitle.textContent = meta.title;
    els.coverLetterText.textContent = meta.coverText;
    els.coverRecipient.textContent = meta.recipient;
    els.coverSubtitle.textContent = meta.subtitle;
    els.sealHint.textContent = `轻点封蜡 · 拆开${meta.sender}的跨年信`;
    els.coverFoot.innerHTML = `共 <span>${state.data.chapters.length}</span> 封跨年信 · 从 ${year - 1} 慢慢走向 ${year}`;

    if (!state.envelopeOpened) {
      els.coverActions.innerHTML =
        `<div class="newyear-badge">✦ ${year - 1} → ${year} · 跨年专属 ✦</div>` +
        `<div class="countdown-card">` +
        `<div class="countdown-label" id="countdown-label">距离 ${year} 的第一秒</div>` +
        `<div class="countdown-time" id="countdown-time">…</div>` +
        `<div class="countdown-sub" id="countdown-sub">${year - 1}.12.31 → ${year}.01.01 · 跨年快乐</div>` +
        `</div>`;
    } else {
      const label =
        state.unlockedMax > 0
          ? `继续读第 ${state.currentIndex + 1} 封 →`
          : "拆开第一封信 →";
      els.coverActions.innerHTML =
        `<button class="primary-btn" id="start-journey-btn" type="button">${esc(label)}</button>` +
        `<div class="cover-start-note">共 ${state.data.chapters.length} 封 · 收信人：${esc(meta.recipient)}</div>`;
      const start = $("start-journey-btn");
      if (start) {
        start.addEventListener("click", () => {
          state.screen = "journey";
          state.envelopeOpened = true;
          playChime("soft");
          renderAll();
          scrollTop();
        });
      }
    }
  }

  function renderAll(options = {}) {
    if (!state.data || !state.ready) return;
    renderChrome();
    const inJourney = state.screen === "journey";
    els.coverView.classList.toggle("hidden", inJourney);
    els.journeyView.classList.toggle("hidden", !inJourney);
    els.bottomDock.classList.toggle("hidden", !inJourney);
    els.loadError.classList.add("hidden");
    els.dockJourney.classList.toggle("active", inJourney);
    els.dockCover.classList.remove("active");
    els.dockMap.classList.remove("active");
    els.dockShare.classList.remove("active");

    if (inJourney) {
      stopCountdown();
      renderJourney(options.animateChapter !== false);
    } else {
      renderCover();
      if (state.envelopeOpened) stopCountdown();
      else startCountdown();
    }
  }

  function scrollTop() {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }

  // ---------- envelope and gate ----------

  function gatePassed() {
    const code = state.data && state.data.meta ? state.data.meta.entryCode : "";
    if (!code) return true;
    try {
      return sessionStorage.getItem(`yyll_gate_${location.pathname}`) === "1";
    } catch {
      return false;
    }
  }

  function markGatePassed() {
    try {
      sessionStorage.setItem(`yyll_gate_${location.pathname}`, "1");
    } catch {
      // Gate is only a friendly speed bump, not strong security.
    }
  }

  function tryOpenEnvelope() {
    if (!state.ready || state.envelopeOpened) return;
    if (!gatePassed()) {
      els.gateInput.value = "";
      els.gateError.textContent = "";
      openModal("gate-modal");
      window.setTimeout(() => els.gateInput.focus(), 120);
      return;
    }
    actuallyOpenEnvelope();
  }

  function actuallyOpenEnvelope() {
    closeModal("gate-modal");
    state.envelopeOpened = true;
    playChime("open");
    burstPetals(18);
    if (fireworks) {
      fireworks.addBurst(window.innerWidth * 0.2, window.innerHeight * 0.42, 1.1);
      fireworks.addBurst(window.innerWidth * 0.8, window.innerHeight * 0.34, 1.0);
    }
    renderAll();
  }

  function submitGate() {
    if (!state.data) return;
    const code = String(state.data.meta.entryCode || "");
    const input = els.gateInput.value.trim();
    if (input && input === code) {
      markGatePassed();
      els.gateError.textContent = "";
      actuallyOpenEnvelope();
      return;
    }
    els.gateError.textContent = input ? "暗号好像不太对，再想想？" : "先输入暗号，再拆开信封。";
    els.gateInput.focus();
  }

  // ---------- reading journey ----------

  function isGateDone(chapter, index) {
    if (!chapter) return true;
    if (chapter.unlockType === "cards") {
      return (state.fragments[index] || []).length >= (chapter.fragments || []).length;
    }
    if (chapter.unlockType === "quiz") return Boolean(state.quizSolved[index]);
    if (chapter.unlockType === "hold") return Boolean(state.quizSolved[`hold_${index}`]);
    if (chapter.unlockType === "final") return state.finaleOpened;
    return true;
  }

  function unlockLabel(chapter) {
    return (
      {
        button: "点击按钮继续",
        cards: "翻开跨年碎片",
        quiz: "答对默契问答",
        hold: "长按开启下一封",
        final: "结尾彩蛋",
      }[chapter.unlockType] || "点击继续"
    );
  }

  function unlockNext(index) {
    state.unlockedMax = Math.max(
      state.unlockedMax,
      Math.min(state.data.chapters.length - 1, index + 1)
    );
  }

  function renderJourney(animate) {
    if (!state.data) return;
    const chapters = state.data.chapters;
    state.currentIndex = clamp(state.currentIndex, 0, chapters.length - 1);
    renderChapter({ animate });
  }

  function renderChapter(options = {}) {
    const chapters = state.data.chapters;
    state.currentIndex = clamp(state.currentIndex, 0, chapters.length - 1);
    const index = state.currentIndex;
    const chapter = chapters[index];
    const images = (chapter.images || []).map(safeImageSrc).filter(Boolean);
    const percent = chapters.length <= 1 ? 100 : Math.round((index / (chapters.length - 1)) * 100);

    els.journeyProgressLabel.textContent = `第 ${index + 1} 封 / 共 ${chapters.length} 封`;
    els.progressFill.style.width = `${Math.max(5, percent)}%`;
    els.prevChapterBtn.style.visibility = index > 0 ? "visible" : "hidden";

    const photos = images.length
      ? `<div class="photo-strip" id="chapter-photos">${images
          .map((source, photoIndex) => {
            const caption = chapter.imageCaption || `碎片 ${photoIndex + 1}`;
            return (
              `<div class="polaroid" data-photo-index="${photoIndex}" role="button" tabindex="0" aria-label="查看第 ${photoIndex + 1} 张照片大图">` +
              `<div class="photo-frame"><img src="${esc(source)}" alt="跨年照片 ${photoIndex + 1}" loading="lazy"></div>` +
              (images.length > 1
                ? `<div class="photo-count-badge">${photoIndex + 1} / ${images.length}</div>`
                : "") +
              `<div class="photo-caption">${esc(caption)}</div>` +
              `</div>`
            );
          })
          .join("")}</div>`
      : "";

    let secret = "";
    if (chapter.secretText) {
      const opened = Boolean(state.secrets[index]);
      secret =
        `<div class="secret-box">` +
        `<button class="secret-trigger" id="secret-trigger" type="button">` +
        `<span>${esc(chapter.secretTitle || "这一页的悄悄话")}</span>` +
        `<span>${opened ? "收起 ↑" : "轻轻拆开 ＋"}</span>` +
        `</button>` +
        (opened
          ? `<div class="secret-content">${esc(chapter.secretText).replace(/\n/g, "<br>")}</div>`
          : "") +
        `</div>`;
    }

    let interaction = "";
    if (chapter.unlockType === "button") {
      interaction =
        `<div class="interaction-panel">` +
        `<p class="interaction-tip">读到这里，想接着往下看吗？</p>` +
        `<div class="next-row is-flush"><button class="primary-btn" data-next-action="go" type="button">${esc(
          chapter.buttonText || "继续下一封"
        )} →</button></div></div>`;
    } else if (chapter.unlockType === "cards") {
      const openedArray = state.fragments[index] || [];
      const cards = (chapter.fragments || [])
        .map((fragment, fragmentIndex) => {
          const isOpen = openedArray.includes(fragmentIndex);
          return (
            `<button class="flip-card ${isOpen ? "flipped" : ""}" data-fragment="${fragmentIndex}" type="button">` +
            `<div class="flip-inner">` +
            `<div class="flip-face flip-front"><span class="num">${fragmentIndex + 1}</span><span>点开这枚碎片</span></div>` +
            `<div class="flip-face flip-back">${esc(fragment)}</div>` +
            `</div></button>`
          );
        })
        .join("");
      const done = isGateDone(chapter, index);
      interaction =
        `<div class="interaction-panel">` +
        `<p class="interaction-tip">集齐 ${chapter.fragments.length} 枚碎片，解锁下一封（已翻开 ${openedArray.length}/${chapter.fragments.length}）</p>` +
        `<div class="fragments-grid">${cards}</div>` +
        (done
          ? `<button class="primary-btn" data-next-action="go" type="button">碎片已集齐 · 打开下一封 →</button>`
          : `<div class="unlocked-note muted-note">每一枚碎片背面，都有一句想对你说的话</div>`) +
        `</div>`;
    } else if (chapter.unlockType === "quiz") {
      const solved = Boolean(state.quizSolved[index]);
      const quiz = chapter.quiz || { question: "", options: [], answer: 0 };
      interaction =
        `<div class="interaction-panel">` +
        `<p class="interaction-tip">${esc(quiz.question || "默契小问答")}</p>` +
        `<div class="quiz-options">` +
        (quiz.options || [])
          .map(
            (option, optionIndex) =>
              `<button class="quiz-opt ${solved && optionIndex === quiz.answer ? "right" : ""}" data-quiz-opt="${optionIndex}" type="button">${esc(
                option
              )}</button>`
          )
          .join("") +
        `</div>` +
        `<div id="quiz-feedback" class="unlocked-note">${
          solved ? "✓ 默契认证通过！下一封信已经为你打开。" : "选错也没关系，再试一次就好"
        }</div>` +
        (solved
          ? `<div class="next-row"><button class="primary-btn" data-next-action="go" type="button">带着默契继续 →</button></div>`
          : "") +
        `</div>`;
    } else if (chapter.unlockType === "hold") {
      interaction =
        `<div class="interaction-panel">` +
        `<p class="interaction-tip">有些话适合慢一点读。按住下面这枚按钮 ${chapter.holdSeconds || 2} 秒，下一封就会亮起。</p>` +
        `<button class="primary-btn hold-btn" id="hold-unlock-btn" type="button">` +
        `<span class="hold-fill" id="hold-fill"></span>` +
        `<span class="hold-label">${esc(chapter.buttonText || `长按 ${chapter.holdSeconds || 2} 秒开启`)}</span>` +
        `</button>` +
        (isGateDone(chapter, index)
          ? `<div class="next-row"><button class="ghost-btn small" data-next-action="go" type="button">再次进入下一封 →</button></div>`
          : "") +
        `</div>`;
    } else if (chapter.unlockType === "final") {
      const meta = state.data.meta;
      const days = sinceDays(meta.sinceDate);
      const finale =
        `<div class="finale-reveal">` +
        `<div class="newyear-badge">HAPPY NEW YEAR · 新年快乐</div>` +
        `<div class="finale-year">${targetYear()}</div>` +
        `<div class="finale-meta">FROM · ${esc(meta.sender)}　TO · ${esc(meta.recipient)}</div>` +
        (days ? `<div class="finale-days">第 ${days} 天</div>` : "") +
        `<h3>这是写给「${esc(meta.recipient)}」的新年第一页</h3>` +
        `<p>${esc(meta.signature || "").replace(/\n/g, "<br>")}</p>` +
        `</div>` +
        `<div class="reply-box">` +
        `<label for="reply-textarea">看完以后，留一句话给${esc(meta.sender)}吧</label>` +
        `<textarea id="reply-textarea" placeholder="写下你此刻最想对${esc(meta.sender)}说的一句话…">${esc(
          getSavedReply()
        )}</textarea>` +
        `<div class="reply-actions">` +
        `<button class="primary-btn small" id="copy-reply-btn" type="button">复制回信，去微信发给 TA</button>` +
        `<button class="ghost-btn small" id="restart-from-end" type="button">再从头看一遍</button>` +
        `</div>` +
        `<div class="help-text">小提示：回信内容保存在你的设备上，复制后粘贴到微信聊天里，TA 就能收到啦。</div>` +
        `</div>`;
      interaction =
        `<div class="interaction-panel">` +
        (!state.finaleOpened
          ? `<p class="interaction-tip">最后一封信的最后，还留着一点只给你的彩蛋。</p>` +
            `<button class="primary-btn" id="open-finale-btn" type="button">${esc(
              chapter.buttonText || "拆开最后的彩蛋"
            )}</button>`
          : finale) +
        `</div>`;
    }

    els.chapterCard.innerHTML =
      `<div class="chapter-kicker"><span>${esc(chapter.kicker || `第 ${index + 1} 封信`)}</span>` +
      `<span class="chapter-date">${esc(chapter.dateLabel || "")}</span></div>` +
      `<h1 class="chapter-title">${esc(chapter.title || "未命名的一页")}</h1>` +
      (chapter.subtitle ? `<p class="chapter-subtitle">${esc(chapter.subtitle)}</p>` : "") +
      photos +
      `<div class="letter-body">${paragraphs(chapter.text)}</div>` +
      secret +
      interaction;

    els.chapterCard.classList.remove("chapter-enter");
    if (options.animate) {
      void els.chapterCard.offsetWidth;
      els.chapterCard.classList.add("chapter-enter");
    }

    bindChapterEvents(chapter, index, images);
  }

  function bindChapterEvents(chapter, index, images) {
    $$("#chapter-photos .polaroid", els.chapterCard).forEach((photoEl) => {
      const open = () =>
        openLightbox(images, Number(photoEl.getAttribute("data-photo-index")) || 0, chapter.imageCaption);
      photoEl.addEventListener("click", open);
      photoEl.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open();
        }
      });
    });

    const secretTrigger = $("secret-trigger");
    if (secretTrigger) {
      secretTrigger.addEventListener("click", () => {
        state.secrets[index] = !state.secrets[index];
        playChime("soft");
        renderChapter({ animate: false });
      });
    }

    $$('[data-next-action="go"]', els.chapterCard).forEach((button) => {
      button.addEventListener("click", goNext);
    });

    $$("[data-fragment]", els.chapterCard).forEach((button) => {
      button.addEventListener("click", () => {
        const fragmentIndex = Number(button.getAttribute("data-fragment"));
        const opened = state.fragments[index] || [];
        if (!opened.includes(fragmentIndex)) opened.push(fragmentIndex);
        state.fragments[index] = opened;
        button.classList.add("flipped");
        playChime("soft");
        const panel = button.closest(".interaction-panel");
        const tip = panel ? panel.querySelector(".interaction-tip") : null;
        if (tip) {
          tip.textContent = `集齐 ${chapter.fragments.length} 枚碎片，解锁下一封（已翻开 ${opened.length}/${chapter.fragments.length}）`;
        }
        if (opened.length >= chapter.fragments.length) {
          window.setTimeout(() => {
            unlockNext(index);
            playChime("open");
            renderChapter({ animate: false });
          }, 380);
        }
      });
    });

    $$("[data-quiz-opt]", els.chapterCard).forEach((button) => {
      button.addEventListener("click", () => {
        const optionIndex = Number(button.getAttribute("data-quiz-opt"));
        if (optionIndex === chapter.quiz.answer) {
          state.quizSolved[index] = true;
          unlockNext(index);
          playChime("open");
          burstPetals(12);
          renderChapter({ animate: false });
        } else {
          button.classList.remove("wrong");
          void button.offsetWidth;
          button.classList.add("wrong");
          const feedback = $("quiz-feedback");
          if (feedback) feedback.textContent = "差一点点，再想想上一页的细节吧～";
        }
      });
    });

    const holdButton = $("hold-unlock-btn");
    if (holdButton) bindHold(holdButton, chapter, index);

    const finaleButton = $("open-finale-btn");
    if (finaleButton) {
      finaleButton.addEventListener("click", () => {
        state.finaleOpened = true;
        playChime("finale");
        burstPetals(42);
        if (fireworks) {
          fireworks.addBurst(window.innerWidth * 0.16, window.innerHeight * 0.35, 1.25);
          fireworks.addBurst(window.innerWidth * 0.84, window.innerHeight * 0.28, 1.2);
          fireworks.addBurst(window.innerWidth * 0.5, window.innerHeight * 0.2, 1.05);
        }
        renderChapter({ animate: false });
        window.setTimeout(() => {
          const box = document.querySelector(".finale-reveal");
          if (box) box.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
        }, 100);
      });
    }

    const replyArea = $("reply-textarea");
    if (replyArea) {
      replyArea.addEventListener("input", () => saveReply(replyArea.value));
    }

    const copyReply = $("copy-reply-btn");
    if (copyReply) {
      copyReply.addEventListener("click", async () => {
        const value = ($("reply-textarea")?.value || "").trim();
        if (!value) {
          toast("先写一句想对 TA 说的话吧");
          return;
        }
        saveReply(value);
        const text = `给「${state.data.meta.sender || "你"}」的回信：\n\n${value}\n\n—— 来自你的「${state.data.meta.recipient || "我"}」`;
        if (await copyText(text)) toast("回信已复制，打开微信粘贴发给 TA 吧", 3200);
        else toast("复制没有成功，可以长按文本框手动复制");
      });
    }

    const restart = $("restart-from-end");
    if (restart) restart.addEventListener("click", restartJourney);
  }

  function goNext() {
    if (!state.data) return;
    const chapters = state.data.chapters;
    unlockNext(state.currentIndex);
    if (state.currentIndex < chapters.length - 1) {
      state.currentIndex += 1;
      playChime("soft");
      renderChapter({ animate: true });
      scrollTop();
    }
  }

  function clearHold(resetFill = true) {
    if (state.holdTimer) cancelAnimationFrame(state.holdTimer);
    state.holdTimer = null;
    const fill = $("hold-fill");
    if (fill && resetFill !== false) fill.style.width = "0%";
  }

  function bindHold(button, chapter, index) {
    const fill = $("hold-fill");
    const seconds = Number(chapter.holdSeconds) || 2;
    const start = (event) => {
      if (event && event.preventDefault) event.preventDefault();
      clearHold();
      state.holdStart = performance.now();
      const duration = Math.max(800, seconds * 1000);
      const tick = () => {
        const progress = Math.min(1, (performance.now() - state.holdStart) / duration);
        if (fill) fill.style.width = `${Math.round(progress * 100)}%`;
        if (progress >= 1) {
          clearHold(false);
          state.quizSolved[`hold_${index}`] = true;
          unlockNext(index);
          playChime("open");
          burstPetals(20);
          goNext();
        } else {
          state.holdTimer = requestAnimationFrame(tick);
        }
      };
      state.holdTimer = requestAnimationFrame(tick);
    };
    const end = () => {
      if (!state.holdTimer || state.quizSolved[`hold_${index}`]) return;
      clearHold();
    };
    button.addEventListener("pointerdown", start);
    button.addEventListener("pointerup", end);
    button.addEventListener("pointercancel", end);
    button.addEventListener("pointerleave", end);
    button.addEventListener("keydown", (event) => {
      if ((event.key === "Enter" || event.key === " ") && !event.repeat) start(event);
    });
    button.addEventListener("keyup", (event) => {
      if (event.key === "Enter" || event.key === " ") end();
    });
  }

  function restartJourney() {
    closeModal("map-modal");
    state.envelopeOpened = false;
    state.screen = "cover";
    state.currentIndex = 0;
    state.unlockedMax = 0;
    state.secrets = {};
    state.fragments = {};
    state.quizSolved = {};
    state.finaleOpened = false;
    clearHold();
    renderAll();
    scrollTop();
  }

  function renderMap() {
    els.mapList.innerHTML = state.data.chapters
      .map((chapter, index) => {
        const unlocked = index <= state.unlockedMax;
        const current = state.screen === "journey" && index === state.currentIndex;
        return (
          `<button class="map-item ${unlocked ? "" : "locked"} ${current ? "current" : ""}" data-map-index="${index}" data-locked="${!unlocked}" type="button">` +
          `<div class="map-num">${unlocked ? String(index + 1).padStart(2, "0") : "封"}</div>` +
          `<div class="map-info">` +
          `<div class="map-title">${esc(chapter.title || chapter.kicker || "未命名的一页")}</div>` +
          `<div class="map-sub">${esc(
            unlocked
              ? `${chapter.kicker || `第 ${index + 1} 封`} · ${unlockLabel(chapter)}`
              : `尚未解锁 · ${chapter.kicker || `第 ${index + 1} 封`}`
          )}</div>` +
          `</div></button>`
        );
      })
      .join("");

    $$("[data-map-index]", els.mapList).forEach((button) => {
      button.addEventListener("click", () => {
        if (button.getAttribute("data-locked") === "true") {
          toast("先拆开前面那一封，这封就会出现啦");
          return;
        }
        state.screen = "journey";
        state.envelopeOpened = true;
        state.currentIndex = Number(button.getAttribute("data-map-index")) || 0;
        closeModal("map-modal");
        renderAll();
        scrollTop();
      });
    });
  }

  function openMap() {
    if (!state.data) return;
    renderMap();
    openModal("map-modal");
  }

  // ---------- lightbox ----------

  function openLightbox(images, index, caption) {
    const valid = images.map(safeImageSrc).filter(Boolean);
    if (!valid.length) return;
    state.lightboxImages = valid;
    state.lightboxIndex = clamp(index || 0, 0, valid.length - 1);
    state.lightboxCaption = caption || "";
    updateLightbox();
    openModal("lightbox");
  }

  function updateLightbox() {
    const images = state.lightboxImages;
    if (!images.length) return;
    state.lightboxIndex = clamp(state.lightboxIndex, 0, images.length - 1);
    els.lightboxImg.src = images[state.lightboxIndex];
    els.lightboxImg.alt = "跨年照片大图";
    els.lightboxCap.textContent =
      (images.length > 1 ? `${state.lightboxIndex + 1} / ${images.length} · ` : "") +
      `${state.lightboxCaption || ""}（长按图片可保存）`;
    const multi = images.length > 1;
    els.lightboxPrev.style.display = multi ? "" : "none";
    els.lightboxNext.style.display = multi ? "" : "none";
  }

  function stepLightbox(direction) {
    if (state.lightboxImages.length < 2) return;
    state.lightboxIndex =
      (state.lightboxIndex + direction + state.lightboxImages.length) %
      state.lightboxImages.length;
    updateLightbox();
  }

  function closeLightbox() {
    closeModal("lightbox");
    state.lightboxImages = [];
    state.lightboxIndex = 0;
  }

  // ---------- clipboard, share, reply ----------

  function replyStorageKey() {
    const seed = `${location.pathname}|${state.data?.meta.title || ""}|${state.data?.meta.recipient || ""}`;
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) {
      hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
    }
    return `${REPLY_KEY_PREFIX}${Math.abs(hash)}`;
  }

  function getSavedReply() {
    try {
      return localStorage.getItem(replyStorageKey()) || "";
    } catch {
      return "";
    }
  }

  function saveReply(text) {
    try {
      localStorage.setItem(replyStorageKey(), String(text || ""));
    } catch {
      // Ignore restricted storage.
    }
  }

  function fallbackCopy(text) {
    const area = document.createElement("textarea");
    area.className = "clipboard-helper";
    area.value = text;
    area.setAttribute("readonly", "");
    document.body.appendChild(area);
    area.focus();
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
      return fallbackCopy(text);
    } catch {
      return fallbackCopy(text);
    }
  }

  async function copyCurrentLink() {
    if (isLocalOnlyHost()) {
      toast("当前是本机地址，请用 start.bat 打开的专属链接再复制");
      return;
    }
    if (await copyText(currentUrl())) toast("专属链接已复制，可以发给 TA 了");
    else toast("复制没有成功，请手动复制地址栏里的链接");
  }

  async function nativeShare() {
    if (isLocalOnlyHost()) {
      toast("当前是本机地址，请用 start.bat 打开的专属链接再分享");
      return;
    }
    if (!navigator.share) {
      await copyCurrentLink();
      return;
    }
    try {
      await navigator.share({
        title: state.data?.meta.title || "跨年信",
        text: "有一封跨年信想给你看",
        url: currentUrl(),
      });
    } catch (error) {
      if (error && error.name !== "AbortError") {
        await copyCurrentLink();
      }
    }
  }

  function openShare() {
    if (!state.data) return;
    els.shareUrl.textContent = currentUrl();
    openModal("share-modal");
  }

  // ---------- modal helpers ----------

  function syncBodyLock() {
    const locked =
      ["map-modal", "gate-modal", "share-modal"].some(
        (id) => !$(id).classList.contains("hidden")
      ) ||
      !els.lightbox.classList.contains("hidden") ||
      !els.editorOverlay.classList.contains("hidden");
    document.body.classList.toggle("body-lock", locked);
  }

  function openModal(id) {
    $(id).classList.remove("hidden");
    syncBodyLock();
  }

  function closeModal(id) {
    $(id).classList.add("hidden");
    syncBodyLock();
  }

  // ---------- editor ----------

  function editorChapterSafeIndex() {
    return clamp(state.editorChapter, 0, Math.max(0, state.draftData.chapters.length - 1));
  }

  function markEditorDirty() {
    state.editorDirty = true;
    updateEditorStatus();
  }

  function updateEditorStatus() {
    if (!els.editorStatus) return;
    if (state.saving) {
      els.editorStatus.textContent = "正在保存并同步……";
    } else if (state.uploading) {
      els.editorStatus.textContent = "正在上传照片，请稍候……";
    } else if (state.editorDirty) {
      els.editorStatus.textContent = "有未保存的修改 · 点击「保存并预览」发布";
    } else {
      els.editorStatus.textContent = "修改后点击「保存并预览」，会同步到这个专属链接。";
    }
    els.editorApply.disabled = state.saving || state.uploading;
    els.editorApply.textContent = state.saving ? "保存中…" : "保存并预览";
  }

  function openEditor() {
    if (!state.ready || !state.data) {
      toast("这封信还没有打开，请稍等一下");
      return;
    }
    state.draftData = clone(state.data);
    state.editorOpen = true;
    state.editorTab = state.editorTab || "basic";
    state.editorChapter = editorChapterSafeIndex();
    state.editorDirty = false;
    els.editorTitle.textContent = `编辑${state.draftData.meta.sender || ""}的跨年信`;
    els.editorOverlay.classList.remove("hidden");
    syncBodyLock();
    renderEditor();
    window.setTimeout(() => {
      const firstInput = els.editorBody.querySelector("input, textarea, select");
      if (firstInput) firstInput.focus({ preventScroll: true });
    }, 80);
  }

  function closeEditor(force = false) {
    if (!state.editorOpen) return;
    if (state.saving) return;
    if (state.uploading && !force) {
      toast("照片还在上传，等一等再返回吧");
      return;
    }
    if (
      !force &&
      state.editorDirty &&
      !window.confirm("还有修改没有保存，确定返回吗？")
    ) {
      return;
    }
    state.editorOpen = false;
    state.draftData = null;
    state.editorDirty = false;
    els.editorOverlay.classList.add("hidden");
    if (state.data) applyTheme(state.data.theme);
    syncBodyLock();
  }

  function inputField(label, value, keyPath, options = {}) {
    const type = options.type || "text";
    const attributes = `data-bind="${esc(keyPath)}"` + (type === "number" ? ' data-type="number"' : "");
    const placeholder = options.placeholder ? ` placeholder="${esc(options.placeholder)}"` : "";
    let control;
    if (options.textarea) {
      control = `<textarea ${attributes} rows="${options.rows || 4}"${placeholder}>${esc(value || "")}</textarea>`;
    } else if (options.select) {
      control =
        `<select ${attributes}${options.refresh ? " data-refresh-chapter" : ""}>` +
        options.select
          .map(
            (item) =>
              `<option value="${esc(item.value)}"${
                String(value) === String(item.value) ? " selected" : ""
              }>${esc(item.label)}</option>`
          )
          .join("") +
        `</select>`;
    } else {
      control =
        `<input type="${type}" ${attributes} value="${esc(value == null ? "" : value)}"${placeholder}` +
        (options.min != null ? ` min="${options.min}"` : "") +
        (options.max != null ? ` max="${options.max}"` : "") +
        (options.step != null ? ` step="${options.step}"` : "") +
        `>`;
    }
    return (
      `<div class="field"><label>${esc(label)}</label>${control}` +
      (options.help ? `<div class="help-text">${esc(options.help)}</div>` : "") +
      `</div>`
    );
  }

  function chapterChipLabel(chapter, index) {
    const raw = String(chapter.title || chapter.kicker || "未命名的一页").trim();
    const characters = Array.from(raw);
    return `${index + 1} · ${characters.length > 8 ? `${characters.slice(0, 8).join("")}…` : raw}`;
  }

  function renderEditor(options = {}) {
    if (!state.draftData) return;
    $$("[data-editor-tab]").forEach((button) => {
      const active = button.getAttribute("data-editor-tab") === state.editorTab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
    });
    els.editorTitle.textContent = `编辑${state.draftData.meta.sender || ""}的跨年信`;
    const scroll = options.preserveScroll ? els.editorBody.scrollTop : 0;
    let html = "";
    if (state.editorTab === "chapters") html = renderEditorChapters();
    else if (state.editorTab === "share") html = renderEditorShare();
    else html = renderEditorBasic();
    els.editorBody.innerHTML = html;
    if (options.preserveScroll) els.editorBody.scrollTop = scroll;
    updateEditorStatus();
  }

  function renderEditorBasic() {
    const meta = state.draftData.meta;
    const theme = state.draftData.theme === "night" ? "night" : "ember";
    return (
      `<div class="form-card">` +
      `<h4>这封信写给谁</h4>` +
      `<div class="field-row">` +
      inputField("收信人昵称", meta.recipient, "meta.recipient", { placeholder: "例如：落落" }) +
      inputField("你的署名", meta.sender, "meta.sender", { placeholder: "例如：阿遥" }) +
      `</div>` +
      inputField("整封信的标题", meta.title, "meta.title", { placeholder: "例如：阿遥给落落的跨年" }) +
      inputField("封面副标题", meta.subtitle, "meta.subtitle", {
        placeholder: "写给那个让平凡日子发光的人",
      }) +
      inputField("拆信后第一段话", meta.coverText, "meta.coverText", { textarea: true, rows: 3 }) +
      inputField("结尾署名区 / 想说的话", meta.signature, "meta.signature", {
        textarea: true,
        rows: 3,
      }) +
      `</div>` +
      `<div class="form-card">` +
      `<h4>专属细节</h4>` +
      inputField("跨年目标年份（倒计时用）", meta.targetYear, "meta.targetYear", {
        type: "number",
        min: 2000,
        max: 2100,
        placeholder: "2027",
      }) +
      inputField("特殊纪念日（选填，结尾会显示“第 N 天”）", meta.sinceDate, "meta.sinceDate", {
        type: "date",
      }) +
      inputField("拆信封小暗号（选填）", meta.entryCode, "meta.entryCode", {
        placeholder: "留空则任何人点开信封就能拆",
        help: "设置后对方需要输入正确暗号才能拆开信封。适合当一个小小仪式感，不适合保存真正机密的信息。",
      }) +
      `<div class="field"><label>整体配色</label>` +
      `<div class="theme-swatches">` +
      `<button class="theme-swatch ${theme === "ember" ? "active" : ""}" type="button" data-theme-choice="ember" aria-pressed="${
        theme === "ember"
      }">` +
      `<span class="swatch-dot" style="background:linear-gradient(135deg,#7c1c21,#e8b66f)"></span>灯火红</button>` +
      `<button class="theme-swatch ${theme === "night" ? "active" : ""}" type="button" data-theme-choice="night" aria-pressed="${
        theme === "night"
      }">` +
      `<span class="swatch-dot" style="background:linear-gradient(135deg,#182234,#e8b372)"></span>夜蓝烟花</button>` +
      `</div></div>` +
      `</div>`
    );
  }

  function renderEditorChapters() {
    const chapters = state.draftData.chapters;
    state.editorChapter = editorChapterSafeIndex();
    const index = state.editorChapter;
    const chapter = chapters[index];
    const blocked = state.uploading || state.saving;
    const chips = chapters
      .map(
        (item, itemIndex) =>
          `<button class="chapter-chip ${itemIndex === index ? "active" : ""}" type="button" data-chapter-chip="${itemIndex}">${esc(
            chapterChipLabel(item, itemIndex)
          )}</button>`
      )
      .join("");

    const tools =
      `<div class="chapter-tools">` +
      `<button class="mini-btn" type="button" data-chapter-action="add" ${blocked ? "disabled" : ""}>＋ 加一封</button>` +
      `<button class="mini-btn" type="button" data-chapter-action="left" ${
        index === 0 || blocked ? "disabled" : ""
      }>← 前移</button>` +
      `<button class="mini-btn" type="button" data-chapter-action="right" ${
        index === chapters.length - 1 || blocked ? "disabled" : ""
      }>后移 →</button>` +
      `<button class="mini-btn danger" type="button" data-chapter-action="delete" ${
        chapters.length <= 1 || blocked ? "disabled" : ""
      }>删除这一封</button>` +
      `</div>`;

    const images = (chapter.images || []).map(safeImageSrc).filter(Boolean);
    const imageGrid = images.length
      ? `<div class="image-edit-grid">${images
          .map(
            (source, imageIndex) =>
              `<div class="image-edit-item">` +
              `<img src="${esc(source)}" alt="照片 ${imageIndex + 1}">` +
              `<div class="image-edit-bar">` +
              `<button type="button" data-image-move="-1" data-image-index="${imageIndex}" ${
                imageIndex === 0 || blocked ? "disabled" : ""
              }>←</button>` +
              `<button type="button" data-image-delete="${imageIndex}" ${blocked ? "disabled" : ""}>删</button>` +
              `<button type="button" data-image-move="1" data-image-index="${imageIndex}" ${
                imageIndex === images.length - 1 || blocked ? "disabled" : ""
              }>→</button>` +
              `</div></div>`
          )
          .join("")}</div>`
      : `<div class="help-text">这一封还没有照片，可以加一些属于你们的画面。</div>`;

    const unlockSelect = [
      { value: "button", label: "按钮：读完点击继续" },
      { value: "cards", label: "翻牌：翻开所有碎片后解锁" },
      { value: "quiz", label: "默契问答：答对指定选项后解锁" },
      { value: "hold", label: "长按：按住按钮几秒开启心里话" },
      { value: "final", label: "终章彩蛋：展示结尾寄语 + 回信框" },
    ];

    let conditional = "";
    if (chapter.unlockType === "cards") {
      conditional += inputField(
        "碎片内容（每行一条）",
        (chapter.fragments || []).join("\n"),
        `chapters.${index}.fragments`,
        { textarea: true, rows: 4, lines: true }
      ).replace(
        'data-bind="',
        'data-bind-lines="'
      );
    }
    if (chapter.unlockType === "quiz") {
      conditional += inputField("问答题目", chapter.quiz?.question || "", `chapters.${index}.quiz.question`, {
        placeholder: "一道只有你们懂的小题目",
      });
      conditional += inputField(
        "问答选项（每行一个，至少两项）",
        (chapter.quiz?.options || []).join("\n"),
        `chapters.${index}.quiz.options`,
        { textarea: true, rows: 3 }
      ).replace('data-bind="', 'data-bind-lines="');
      conditional +=
        `<div class="field"><label>正确答案是第几项（从 1 开始）</label>` +
        `<input type="number" min="1" value="${Number(chapter.quiz?.answer || 0) + 1}" data-quiz-answer="true">` +
        `<div class="help-text">选对之后，下一封信就会亮起。</div></div>`;
    }
    if (chapter.unlockType === "hold") {
      conditional += inputField("需要按住几秒", chapter.holdSeconds || 2, `chapters.${index}.holdSeconds`, {
        type: "number",
        min: 1,
        max: 5,
        help: "建议设置 2-3 秒。",
      });
    }

    return (
      `<div class="chapter-chips">${chips}</div>` +
      tools +
      `<div class="form-card">` +
      `<h4>这一封的文字</h4>` +
      `<div class="field-row">` +
      inputField("眉标（如：第一封信 · 年末回望）", chapter.kicker, `chapters.${index}.kicker`) +
      inputField("日期 / 时间标签", chapter.dateLabel, `chapters.${index}.dateLabel`, {
        placeholder: "2026 的尾巴",
      }) +
      `</div>` +
      inputField("标题", chapter.title, `chapters.${index}.title`, {
        placeholder: "给这一封起个标题",
      }) +
      inputField("副标题 / 引子", chapter.subtitle, `chapters.${index}.subtitle`) +
      inputField("正文（空行分段）", chapter.text, `chapters.${index}.text`, {
        textarea: true,
        rows: 6,
      }) +
      inputField("图片下方小字说明", chapter.imageCaption, `chapters.${index}.imageCaption`) +
      `</div>` +
      `<div class="form-card">` +
      `<h4>这一封的照片 <span class="help-text">${images.length}/${MAX_IMAGES}</span></h4>` +
      imageGrid +
      `<label class="upload-label">＋ 添加照片` +
      `<input id="editor-image-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/*" multiple ${blocked ? "disabled" : ""}>` +
      `</label>` +
      `<div class="upload-hint">上传后会自动压缩并保存到专属链接；每封最多 ${MAX_IMAGES} 张。</div>` +
      `</div>` +
      `<div class="form-card">` +
      `<h4>往里藏一张小纸条（选填）</h4>` +
      inputField("小纸条按钮文字", chapter.secretTitle, `chapters.${index}.secretTitle`, {
        placeholder: "这一页的悄悄话",
      }) +
      inputField("小纸条内容", chapter.secretText, `chapters.${index}.secretText`, {
        textarea: true,
        rows: 3,
      }) +
      `</div>` +
      `<div class="form-card">` +
      `<h4>通往下一封的方式</h4>` +
      inputField("解锁方式", chapter.unlockType, `chapters.${index}.unlockType`, {
        select: unlockSelect,
        refresh: true,
        help: chapter.unlockType === "final" ? "终章彩蛋建议放在最后一封。" : "",
      }) +
      conditional +
      inputField("解锁 / 继续按钮文字", chapter.buttonText, `chapters.${index}.buttonText`, {
        placeholder: "继续下一封",
      }) +
      `</div>`
    );
  }

  function renderEditorShare() {
    const url = currentUrl();
    return (
      `<div class="form-card">` +
      `<h4>专属链接</h4>` +
      `<p class="help-text">文字和照片已经保存在这个链接后面。发给 TA 之后，TA 打开就能读到最新内容。</p>` +
      `<div class="share-url">${esc(url)}</div>` +
      `<div class="button-stack">` +
      `<button class="primary-btn small" type="button" data-editor-action="copy-link">复制专属链接</button>` +
      `<button class="ghost-btn small" type="button" data-editor-action="native-share">用系统分享</button>` +
      `</div>` +
      `</div>` +
      `<div class="form-card">` +
      `<h4>备份与恢复</h4>` +
      `<p class="help-text">下载一份内容备份；以后可以把它重新导入，继续修改。</p>` +
      `<div class="button-stack">` +
      `<button class="ghost-btn small" type="button" data-editor-action="download-backup">下载备份（JSON）</button>` +
      `<button class="ghost-btn small" type="button" data-editor-action="import-backup">导入备份</button>` +
      `</div>` +
      `<input id="editor-import-file" type="file" accept=".json,application/json" hidden>` +
      `</div>` +
      `<div class="form-card">` +
      `<h4>关于这个链接</h4>` +
      `<p class="help-text">链接本身就是邀请；拿到链接的人都能打开，也可以点右上角「编辑这封信」。请只分享给你信任的人。文字和照片保存在这台电脑的 data 目录里。</p>` +
      `</div>`
    );
  }

  function syncVisibleInputsToDraft() {
    if (!state.draftData) return;
    $$("#editor-body input[data-bind], #editor-body textarea[data-bind], #editor-body select[data-bind]").forEach(
      (element) => {
        const value =
          element.getAttribute("data-type") === "number"
            ? Number(element.value) || 0
            : element.value;
        setByPath(state.draftData, element.getAttribute("data-bind"), value);
      }
    );
    $$("#editor-body [data-bind-lines]").forEach((element) => {
      const value = String(element.value || "")
        .split(/\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      setByPath(state.draftData, element.getAttribute("data-bind-lines"), value);
    });
    const quizAnswer = $("#editor-body [data-quiz-answer]");
    if (quizAnswer) {
      const chapter = state.draftData.chapters[state.editorChapter];
      if (chapter && chapter.quiz) {
        const options = Array.isArray(chapter.quiz.options) ? chapter.quiz.options : [];
        const wanted = Math.max(0, Math.floor(Number(quizAnswer.value) || 1) - 1);
        chapter.quiz.answer = clamp(wanted, 0, Math.max(0, options.length - 1));
      }
    }
  }

  function switchEditorTab(tab) {
    if (state.saving || state.uploading) {
      toast("等这一下完成，再切换吧");
      return;
    }
    syncVisibleInputsToDraft();
    state.editorTab = tab;
    renderEditor();
  }

  function updateEditorTitle() {
    if (!state.draftData) return;
    els.editorTitle.textContent = `编辑${state.draftData.meta.sender || ""}的跨年信`;
  }

  function handleEditorInput(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest("#editor-body")) return;

    if (target.matches("[data-bind]")) {
      const value =
        target.getAttribute("data-type") === "number"
          ? Number(target.value) || 0
          : target.value;
      setByPath(state.draftData, target.getAttribute("data-bind"), value);
      if (target.getAttribute("data-bind") === "meta.sender") updateEditorTitle();
      markEditorDirty();
    } else if (target.matches("[data-bind-lines]")) {
      const value = String(target.value || "")
        .split(/\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      setByPath(state.draftData, target.getAttribute("data-bind-lines"), value);
      markEditorDirty();
    } else if (target.matches("[data-quiz-answer]")) {
      const chapter = state.draftData.chapters[state.editorChapter];
      if (chapter && chapter.quiz) {
        const options = Array.isArray(chapter.quiz.options) ? chapter.quiz.options : [];
        const wanted = Math.max(0, Math.floor(Number(target.value) || 1) - 1);
        chapter.quiz.answer = clamp(wanted, 0, Math.max(0, options.length - 1));
      }
      markEditorDirty();
    }
  }

  function handleEditorChange(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.id === "editor-image-input") {
      const files = Array.from(target.files || []);
      target.value = "";
      uploadEditorImages(files);
      return;
    }
    if (target.id === "editor-import-file") {
      const file = target.files && target.files[0];
      target.value = "";
      if (file) importBackupFile(file);
      return;
    }
    handleEditorInput(event);
    if (target.matches("[data-refresh-chapter]")) {
      syncVisibleInputsToDraft();
      renderEditor({ preserveScroll: true });
    }
  }

  function handleEditorClick(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const actionButton = target.closest("[data-editor-action]");
    if (actionButton) {
      const action = actionButton.getAttribute("data-editor-action");
      if (action === "copy-link") copyCurrentLink();
      else if (action === "native-share") nativeShare();
      else if (action === "download-backup") downloadBackup();
      else if (action === "import-backup") {
        const input = $("editor-import-file");
        if (input) input.click();
      }
      return;
    }

    const themeButton = target.closest("[data-theme-choice]");
    if (themeButton) {
      syncVisibleInputsToDraft();
      const theme = themeButton.getAttribute("data-theme-choice") === "night" ? "night" : "ember";
      if (state.draftData.theme === theme) return;
      state.draftData.theme = theme;
      applyTheme(theme);
      $$("[data-theme-choice]").forEach((button) => {
        const active = button.getAttribute("data-theme-choice") === theme;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
      markEditorDirty();
      return;
    }

    const chapterChip = target.closest("[data-chapter-chip]");
    if (chapterChip) {
      if (state.uploading || state.saving) {
        toast("等这一下完成，再切换章节吧");
        return;
      }
      syncVisibleInputsToDraft();
      state.editorChapter = Number(chapterChip.getAttribute("data-chapter-chip")) || 0;
      renderEditor();
      return;
    }

    const toolButton = target.closest("[data-chapter-action]");
    if (toolButton) {
      if (state.uploading || state.saving) {
        toast("等这一下完成，再调整章节吧");
        return;
      }
      handleChapterAction(toolButton.getAttribute("data-chapter-action"));
      return;
    }

    const imageMove = target.closest("[data-image-move]");
    if (imageMove) {
      if (state.uploading || state.saving) return;
      syncVisibleInputsToDraft();
      const chapter = state.draftData.chapters[state.editorChapter];
      const imageIndex = Number(imageMove.getAttribute("data-image-index"));
      const direction = Number(imageMove.getAttribute("data-image-move"));
      const destination = imageIndex + direction;
      if (!chapter || !chapter.images || destination < 0 || destination >= chapter.images.length) return;
      [chapter.images[imageIndex], chapter.images[destination]] = [
        chapter.images[destination],
        chapter.images[imageIndex],
      ];
      markEditorDirty();
      renderEditor({ preserveScroll: true });
      return;
    }

    const imageDelete = target.closest("[data-image-delete]");
    if (imageDelete) {
      if (state.uploading || state.saving) return;
      syncVisibleInputsToDraft();
      const chapter = state.draftData.chapters[state.editorChapter];
      const imageIndex = Number(imageDelete.getAttribute("data-image-delete"));
      if (!chapter || !chapter.images) return;
      chapter.images.splice(imageIndex, 1);
      markEditorDirty();
      renderEditor({ preserveScroll: true });
    }
  }

  function handleChapterAction(action) {
    syncVisibleInputsToDraft();
    const chapters = state.draftData.chapters;
    const index = editorChapterSafeIndex();
    if (action === "add") {
      if (chapters.length >= MAX_CHAPTERS) {
        toast(`最多支持 ${MAX_CHAPTERS} 封信`);
        return;
      }
      const number = chapters.length + 1;
      chapters.push({
        id: `c${Date.now().toString(36)}`,
        kicker: `第 ${number} 封`,
        dateLabel: "",
        title: "新的一页",
        subtitle: "",
        text: "",
        images: [],
        imageCaption: "",
        secretTitle: "",
        secretText: "",
        unlockType: "button",
        buttonText: "继续下一封",
        fragments: [],
        quiz: { question: "跨年默契小问答", options: ["选项 A", "选项 B"], answer: 0 },
        holdSeconds: 2,
      });
      state.editorChapter = chapters.length - 1;
      markEditorDirty();
      renderEditor({ preserveScroll: true });
      return;
    }
    if (action === "delete") {
      if (chapters.length <= 1) {
        toast("至少要留下一封信");
        return;
      }
      if (!window.confirm("删掉这一封信吗？里面的文字和照片会一起从这一封里去掉。")) return;
      chapters.splice(index, 1);
      state.editorChapter = clamp(index, 0, chapters.length - 1);
      markEditorDirty();
      renderEditor({ preserveScroll: true });
      return;
    }
    if (action === "left" || action === "right") {
      const destination = action === "left" ? index - 1 : index + 1;
      if (destination < 0 || destination >= chapters.length) return;
      [chapters[index], chapters[destination]] = [chapters[destination], chapters[index]];
      state.editorChapter = destination;
      markEditorDirty();
      renderEditor({ preserveScroll: true });
    }
  }

  // ---------- image uploading ----------

  function loadImageElement(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      let settled = false;
      const release = () => URL.revokeObjectURL(url);
      image.onload = () => {
        if (settled) return;
        settled = true;
        if (!image.naturalWidth || !image.naturalHeight) {
          release();
          reject(new Error("这张照片打不开，可能是不支持的格式。"));
          return;
        }
        resolve({ image, release });
      };
      image.onerror = () => {
        if (settled) return;
        settled = true;
        release();
        reject(new Error("这张照片打不开，可能是不支持的格式。"));
      };
      image.src = url;
    });
  }

  function canvasToBlob(canvas, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("这张照片处理失败，请换一张试试。"));
        },
        "image/jpeg",
        quality
      );
    });
  }

  async function prepareEditorImage(file) {
    if (!file || !file.size) throw new Error("这张照片是空的，请重新选择。");
    if (file.size > MAX_SOURCE_BYTES) throw new Error("单张原图请控制在 30MB 以内。");
    const isGif = file.type === "image/gif" || /\.gif$/i.test(file.name || "");
    const loaded = await loadImageElement(file);
    try {
      const { image } = loaded;
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      if (isGif) {
        if (file.size > MAX_UPLOAD_BYTES) throw new Error("GIF 照片太大了，请换一张小一点的。");
        return file;
      }
      const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(width, height));
      const outputWidth = Math.max(1, Math.round(width * scale));
      const outputHeight = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = outputWidth;
      canvas.height = outputHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("这台设备暂时无法处理照片，请换一张试试。");
      context.fillStyle = "#f6f0e6";
      context.fillRect(0, 0, outputWidth, outputHeight);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, outputWidth, outputHeight);
      let blob = await canvasToBlob(canvas, 0.86);
      if (blob.size > 12 * 1024 * 1024) blob = await canvasToBlob(canvas, 0.72);
      if (blob.size > MAX_UPLOAD_BYTES) throw new Error("这张照片压缩后还是太大，请换一张试试。");
      return blob;
    } finally {
      loaded.release();
    }
  }

  async function uploadPhoto(blob) {
    let response;
    try {
      response = await fetch("api/uploads", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": blob.type || "image/jpeg" },
        body: blob,
      });
    } catch {
      throw new ApiError("网络好像断开了，照片没有上传成功。", 0);
    }
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      throw new ApiError(
        data && typeof data.error === "string" ? data.error : `照片上传失败（${response.status}）`,
        response.status
      );
    }
    if (!data || !safeImageSrc(data.url)) {
      throw new ApiError("服务器没有返回可用的照片地址，请再试一次。", 0);
    }
    return data.url;
  }

  async function uploadEditorImages(files) {
    if (state.saving || state.uploading) return;
    if (!state.draftData) return;
    const accepted = files.filter(
      (file) =>
        (file.type && file.type.startsWith("image/")) ||
        /\.(jpe?g|png|webp|gif|avif|heic|heif|bmp|tiff?)$/i.test(file.name || "")
    );
    if (!accepted.length) {
      toast("请选择图片文件");
      return;
    }
    syncVisibleInputsToDraft();
    const chapter = state.draftData.chapters[state.editorChapter];
    if (!chapter) return;
    chapter.images = Array.isArray(chapter.images) ? chapter.images : [];
    const available = MAX_IMAGES - chapter.images.length;
    if (available <= 0) {
      toast(`每一封最多放 ${MAX_IMAGES} 张照片`);
      return;
    }
    const selected = accepted.slice(0, available);
    if (accepted.length > available) {
      toast(`每一封最多放 ${MAX_IMAGES} 张照片，这次先添加 ${available} 张`);
    }
    state.uploading = true;
    updateEditorStatus();
    let added = 0;
    let failed = 0;
    let lastError = "";
    for (const file of selected) {
      try {
        const prepared = await prepareEditorImage(file);
        const url = await uploadPhoto(prepared);
        chapter.images.push(url);
        added += 1;
        state.editorDirty = true;
      } catch (error) {
        failed += 1;
        lastError = error.message || "照片上传失败";
      }
    }
    state.uploading = false;
    if (added) {
      state.editorDirty = true;
      if (state.editorOpen && state.editorTab === "chapters") {
        renderEditor({ preserveScroll: true });
      } else {
        updateEditorStatus();
      }
      toast(failed ? `已添加 ${added} 张照片，${failed} 张没有成功：${lastError}` : `已添加 ${added} 张照片`);
    } else {
      updateEditorStatus();
      toast(lastError || "照片没有上传成功");
    }
  }

  // ---------- backup ----------

  function downloadBackup() {
    if (!state.draftData) return;
    syncVisibleInputsToDraft();
    const blob = new Blob([JSON.stringify(state.draftData, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = `跨年信备份-${safeFileName(state.draftData.meta.recipient || "收信人")}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 2000);
    toast("备份已经下载");
  }

  async function importBackupFile(file) {
    try {
      const text = await file.text();
      let data = JSON.parse(text);
      if (data && data.letter) data = data.letter;
      if (
        !data ||
        typeof data !== "object" ||
        !data.meta ||
        !Array.isArray(data.chapters) ||
        data.chapters.length === 0
      ) {
        throw new Error("这个文件看起来不是跨年信备份");
      }
      state.draftData = clone(data);
      state.draftData.theme = data.theme === "night" ? "night" : "ember";
      state.editorChapter = 0;
      state.editorTab = "chapters";
      state.editorDirty = true;
      applyTheme(state.draftData.theme);
      renderEditor();
      toast("备份已导入，检查后点击「保存并预览」即可发布");
    } catch (error) {
      toast(error.message || "备份文件打不开");
    }
  }

  // ---------- save editor ----------

  function validateDraftForSave(draft) {
    const chapters = draft.chapters || [];
    for (let index = 0; index < chapters.length; index += 1) {
      const chapter = chapters[index];
      if (!String(chapter.title || "").trim()) {
        return { index, message: `第 ${index + 1} 封还缺一个标题` };
      }
      if (chapter.unlockType === "final" && index < chapters.length - 1) {
        return { index, message: "只有最后一封可以设为终章彩蛋，请先把它放在最后" };
      }
      if (chapter.unlockType === "cards" && !(chapter.fragments || []).length) {
        return { index, message: `第 ${index + 1} 封是翻牌解锁，至少需要一枚碎片` };
      }
      if (
        chapter.unlockType === "quiz" &&
        (!Array.isArray(chapter.quiz?.options) || chapter.quiz.options.length < 2)
      ) {
        return { index, message: `第 ${index + 1} 封是默契问答，至少需要两个选项` };
      }
    }
    return null;
  }

  async function saveEditor() {
    if (!state.editorOpen || !state.draftData || state.saving || state.uploading) return;
    syncVisibleInputsToDraft();
    const draft = state.draftData;
    if (!String(draft.meta.title || "").trim()) {
      toast("给这封信起个标题吧");
      return;
    }
    if (!String(draft.meta.recipient || "").trim() || !String(draft.meta.sender || "").trim()) {
      toast("收信人和署名都不能为空");
      return;
    }
    if (!Array.isArray(draft.chapters) || !draft.chapters.length) {
      toast("至少需要一封信");
      return;
    }
    const validation = validateDraftForSave(draft);
    if (validation) {
      state.editorTab = "chapters";
      state.editorChapter = validation.index;
      renderEditor();
      toast(validation.message);
      return;
    }
    state.saving = true;
    updateEditorStatus();
    try {
      const result = await apiFetch("api/letter", {
        method: "PUT",
        body: JSON.stringify({ letter: draft }),
      });
      if (!result || !result.letter) throw new ApiError("服务器没有返回保存后的内容", 0);
      state.data = result.letter;
      state.serverUpdatedAt = result.updatedAt || "";
      const chapters = state.data.chapters;
      state.currentIndex = clamp(state.currentIndex, 0, chapters.length - 1);
      state.unlockedMax = clamp(
        Math.max(state.unlockedMax, state.currentIndex),
        0,
        chapters.length - 1
      );
      state.editorDirty = false;
      state.saving = false;
      applyTheme(state.data.theme);
      state.editorOpen = false;
      state.draftData = null;
      els.editorOverlay.classList.add("hidden");
      syncBodyLock();
      renderAll({ animateChapter: false });
      toast("已经保存并同步到专属链接", 3200);
    } catch (error) {
      state.saving = false;
      updateEditorStatus();
      toast(error.message || "保存没有成功，请稍后再试", 4200);
    }
  }

  // ---------- global events ----------

  function bindStaticEvents() {
    els.waxSeal.addEventListener("click", tryOpenEnvelope);
    els.gateSubmit.addEventListener("click", submitGate);
    els.gateInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        submitGate();
      }
    });
    els.openMapInline.addEventListener("click", openMap);
    els.progressFill.style.width = "5%";
    els.restartJourneyBtn.addEventListener("click", restartJourney);
    els.prevChapterBtn.addEventListener("click", () => {
      if (state.currentIndex > 0) {
        state.currentIndex -= 1;
        renderChapter({ animate: true });
        scrollTop();
      }
    });
    els.backCoverBtn.addEventListener("click", () => {
      state.screen = "cover";
      renderAll();
      scrollTop();
    });
    els.dockCover.addEventListener("click", () => {
      state.screen = "cover";
      renderAll();
      scrollTop();
    });
    els.dockJourney.addEventListener("click", () => {
      state.screen = "journey";
      renderAll();
      scrollTop();
    });
    els.dockMap.addEventListener("click", openMap);
    els.dockShare.addEventListener("click", openShare);
    els.openEditorBtn.addEventListener("click", openEditor);
    els.copyShareUrl.addEventListener("click", copyCurrentLink);
    els.nativeShare.addEventListener("click", nativeShare);
    els.soundBtn.addEventListener("click", toggleSound);
    els.editorClose.addEventListener("click", () => closeEditor());
    els.editorApply.addEventListener("click", saveEditor);
    els.retryLoad.addEventListener("click", retryLoad);
    els.lightboxClose.addEventListener("click", closeLightbox);
    els.lightboxPrev.addEventListener("click", () => stepLightbox(-1));
    els.lightboxNext.addEventListener("click", () => stepLightbox(1));
    els.lightbox.addEventListener("click", (event) => {
      if (event.target === els.lightbox) closeLightbox();
    });

    $$("[data-close]").forEach((button) => {
      button.addEventListener("click", () => {
        closeModal(button.getAttribute("data-close"));
      });
    });
    ["map-modal", "gate-modal", "share-modal"].forEach((id) => {
      const modal = $(id);
      modal.addEventListener("click", (event) => {
        if (event.target === modal) closeModal(id);
      });
    });

    $$("[data-editor-tab]").forEach((button) => {
      button.addEventListener("click", () => {
        switchEditorTab(button.getAttribute("data-editor-tab"));
      });
    });
    els.editorBody.addEventListener("input", handleEditorInput);
    els.editorBody.addEventListener("change", handleEditorChange);
    els.editorBody.addEventListener("click", handleEditorClick);

    window.addEventListener(
      "scroll",
      () => {
        if (els.topbar) els.topbar.classList.toggle("scrolled", window.scrollY > 8);
      },
      { passive: true }
    );

    document.addEventListener("keydown", (event) => {
      if (!els.lightbox.classList.contains("hidden")) {
        if (event.key === "Escape") closeLightbox();
        else if (event.key === "ArrowLeft") stepLightbox(-1);
        else if (event.key === "ArrowRight") stepLightbox(1);
        return;
      }
      if (event.key !== "Escape") return;
      if (!els.gateModal.classList.contains("hidden")) closeModal("gate-modal");
      else if (!els.mapModal.classList.contains("hidden")) closeModal("map-modal");
      else if (!els.shareModal.classList.contains("hidden")) closeModal("share-modal");
      else if (state.editorOpen) closeEditor();
    });

    window.addEventListener("beforeunload", (event) => {
      if (state.editorDirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    });
  }

  // ---------- boot ----------

  function boot() {
    try {
      const savedSound = localStorage.getItem(SOUND_KEY);
      if (savedSound === "0") state.soundOn = false;
      else if (savedSound === "1") state.soundOn = true;
    } catch {
      // Default sound is on; storage may be unavailable.
    }
    initAmbientDots();
    updateSoundButton();
    bindStaticEvents();
    fireworks = new FireworksBackground(els.canvas);
    loadLetter();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
