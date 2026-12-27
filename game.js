(() => {
  "use strict";

  /* ============================================================
     CONFIG — коды и видео. Для каждого кода свой файл.
     Файлы кладутся в assets/video/; коды можно менять здесь.
     ============================================================ */
  const CONFIG = {
    start: [2, 8, 0],                       // что стоит на табло при входе
    videos: {                               // код → путь к видео
      "666": "assets/video/666.mp4",
      "387": "assets/video/387.mp4",
      "514": "assets/video/514.mp4",
      "262": "assets/video/262.mp4",
      "800": "assets/video/800.mp4",
      "203": "assets/video/203.mp4"
    },
    noiseFrames: 16
  };

  const stage = document.getElementById("stage");
  const screenEl = document.getElementById("screen");
  const noiseEl = document.getElementById("noise");
  const videoEl = document.getElementById("video");
  const fallback = document.getElementById("fallback");
  const confirmBtn = document.getElementById("confirm");
  const soundBtn = document.getElementById("sound");
  const toastEl = document.getElementById("toast");
  const intro = document.getElementById("intro");
  const flash = document.getElementById("flash");

  let started = false;
  let muted = false;
  let playing = false;
  let drag = null;
  let scale = 1;

  const HANDLE_H = 42;

  const sliders = [...document.querySelectorAll(".slider")];
  const trackHeights = sliders.map(s => s.clientHeight);
  const handles = sliders.map(s => s.querySelector(".handle"));
  const digits = [0, 1, 2].map(i => document.getElementById("digit-" + i));

  const values = CONFIG.start.slice();
  const positions = values.map((v, i) => handleTop(i, v));

  /* ---------------- scaling ---------------- */
  function resize() {
    const s = Math.min(1, window.innerWidth / 1280, window.innerHeight / 720);
    scale = s;
    stage.style.setProperty("--s", String(s));
  }
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", () => setTimeout(resize, 120));
  resize();

  /* ---------------- values / view ---------------- */
  function handleTop(i, v) {
    return (1 - v / 9) * (trackHeights[i] - HANDLE_H);
  }

  function render() {
    for (let i = 0; i < 3; i++) {
      const v = values[i];
      digits[i].querySelector("img").src = `assets/digits/${v}.png`;
      const h = handles[i];
      h.style.top = positions[i] + "px";
      h.setAttribute("aria-valuenow", String(v));
      h.setAttribute("aria-valuetext", String(v));
    }
  }

  function setValue(i, v, silent = false, move = false) {
    v = Math.max(0, Math.min(9, Math.round(v)));
    if (move) positions[i] = handleTop(i, v);
    if (v === values[i]) { if (move) render(); return; }
    values[i] = v;
    render();
    if (!silent) sound.tick(300 + i * 70);
  }

  function setTop(i, top, silent = true) {
    positions[i] = Math.max(0, Math.min(trackHeights[i] - HANDLE_H, top));
    const v = Math.round((1 - positions[i] / (trackHeights[i] - HANDLE_H)) * 9);
    setValue(i, v, silent);
    render();
  }

  function valueFromClientY(i, clientY) {
    const rect = sliders[i].getBoundingClientRect();
    const y = (clientY - rect.top) / scale;
    return (1 - (y - HANDLE_H / 2) / (trackHeights[i] - HANDLE_H)) * 9;
  }

  /* ---------------- drag ---------------- */
  handles.forEach((h, i) => {
    h.addEventListener("pointerdown", e => {
      e.preventDefault();
      h.setPointerCapture(e.pointerId);
      h.classList.add("hot");
      drag = { i, startY: e.clientY, startPos: positions[i] };
      sound.tick(240 + i * 40);
    });
    h.addEventListener("pointermove", e => {
      if (!drag || drag.i !== i) return;
      const dy = (e.clientY - drag.startY) / scale;
      setTop(i, drag.startPos + dy, true);
    });
    const end = e => {
      if (!drag) return;
      h.classList.remove("hot");
      drag = null;
    };
    h.addEventListener("pointerup", end);
    h.addEventListener("pointercancel", end);

    h.addEventListener("keydown", e => {
      let v = values[i];
      if (e.key === "ArrowUp" || e.key === "ArrowRight") v++;
      else if (e.key === "ArrowDown" || e.key === "ArrowLeft") v--;
      else if (e.key === "Home") v = 0;
      else if (e.key === "End") v = 9;
      else return;
      e.preventDefault();
      setValue(i, v, false, true);
    });
  });

  sliders.forEach((s, i) => {
    s.addEventListener("pointerdown", e => {
      if (e.target.closest(".handle")) return;
      e.preventDefault();
      const rect = sliders[i].getBoundingClientRect();
      const y = (e.clientY - rect.top) / scale;
      setTop(i, y - HANDLE_H / 2, false);
    });
  });

  /* ---------------- noise ---------------- */
  const frames = Array.from({ length: CONFIG.noiseFrames }, (_, i) =>
    `assets/noise-screen/noise-screen-${String(i + 1).padStart(2, "0")}.png`
  );
  frames.forEach(src => { const im = new Image(); im.src = src; });
  for (let i = 0; i < 10; i++) { const im = new Image(); im.src = `assets/digits/${i}.png`; }
  let frame = 0;
  setInterval(() => {
    if (playing) return;
    frame = (frame + 1) % frames.length;
    noiseEl.src = frames[frame];
  }, 85);

  /* ---------------- audio ---------------- */
  const sound = {
    ctx: null, master: null, music: null, staticGain: null, wet: null,
    ambientStarted: false,

    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      const master = this.master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.42;
      master.connect(ctx.destination);

      const conv = ctx.createConvolver();
      conv.buffer = this.impulse(3.2, 2.6);
      const wet = ctx.createGain();
      wet.gain.value = 0.35;
      conv.connect(wet).connect(master);
      this.wet = wet;

      // drone
      const droneGain = ctx.createGain();
      droneGain.gain.value = 0.045;
      droneGain.connect(master);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 240;
      lp.connect(droneGain);
      [55, 82.5, 110, 164.81].forEach((f, i) => {
        const o = ctx.createOscillator();
        o.type = i === 3 ? "triangle" : "sine";
        o.frequency.value = f;
        const g = ctx.createGain();
        g.gain.value = [1, .45, .3, .08][i];
        o.connect(g).connect(lp);
        o.start();
      });
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.055;
      const lg = ctx.createGain();
      lg.gain.value = 0.012;
      lfo.connect(lg).connect(droneGain.gain);
      lfo.start();

      // hiss
      const hiss = ctx.createBufferSource();
      hiss.buffer = this.noiseBuffer(3);
      hiss.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 1800;
      const hg = ctx.createGain();
      hg.gain.value = 0.012;
      hiss.connect(hp).connect(hg).connect(master);
      hiss.start();

      // TV static
      const st = ctx.createBufferSource();
      st.buffer = this.noiseBuffer(2);
      st.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 950;
      bp.Q.value = 0.55;
      this.staticGain = ctx.createGain();
      this.staticGain.gain.value = 0.018;
      st.connect(bp).connect(this.staticGain).connect(master);
      st.start();

      this.ambientStarted = true;
      this.chords();
    },

    noiseBuffer(sec) {
      const len = this.ctx.sampleRate * sec;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return buf;
    },

    impulse(sec, decay) {
      const rate = this.ctx.sampleRate;
      const len = Math.floor(rate * sec);
      const buf = this.ctx.createBuffer(2, len, rate);
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        for (let i = 0; i < len; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
        }
      }
      return buf;
    },

    chords() {
      if (!this.ctx) return;
      const prog = [
        [110.00, 130.81, 164.81, 220.00], // Am
        [98.00, 123.47, 146.83, 196.00],  // G
        [87.31, 110.00, 130.81, 174.61],  // F
        [82.41, 103.83, 123.47, 164.81]   // E
      ];
      let n = 0;
      const play = () => {
        if (this.ctx.state !== "running") { setTimeout(play, 500); return; }
        const t = this.ctx.currentTime;
        const chord = prog[n++ % prog.length];
        chord.forEach((f, i) => {
          const o = this.ctx.createOscillator();
          o.type = i % 2 ? "triangle" : "sine";
          o.frequency.value = f;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.013, t + 2.2);
          g.gain.setValueAtTime(0.013, t + 4.0);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 8.0);
          o.connect(g);
          g.connect(this.master);
          g.connect(this.wet);
          o.start(t);
          o.stop(t + 8.2);
        });
        setTimeout(play, 7000);
        // rare high note
        if (Math.random() < 0.55) {
          setTimeout(() => this.chime(chord[Math.floor(Math.random() * chord.length)] * 4), 1400);
        }
      };
      play();
    },

    chime(f) {
      if (!this.ctx || this.ctx.state !== "running") return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.035, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
      o.connect(g);
      g.connect(this.master);
      g.connect(this.wet);
      o.start(t);
      o.stop(t + 3.3);
    },

    tick(freq = 300) {
      if (!this.ctx || this.ctx.state !== "running") return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      o.type = "square";
      o.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.025, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 0.05);
    },

    success() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      [196, 246.94, 293.66, 392].forEach((f, i) => {
        const o = this.ctx.createOscillator();
        o.type = "triangle";
        o.frequency.value = f;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t + i * 0.12);
        g.gain.exponentialRampToValueAtTime(0.05, t + i * 0.12 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 1.8);
        o.connect(g);
        g.connect(this.master);
        g.connect(this.wet);
        o.start(t + i * 0.12);
        o.stop(t + i * 0.12 + 1.9);
      });
    },

    error() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(90, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.35);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 0.55);

      if (this.staticGain) {
        this.staticGain.gain.cancelScheduledValues(t);
        this.staticGain.gain.setValueAtTime(0.11, t);
        this.staticGain.gain.exponentialRampToValueAtTime(0.018, t + 1.6);
      }
    },

    setPlaying(on) {
      if (!this.ctx || !this.staticGain) return;
      const t = this.ctx.currentTime;
      this.staticGain.gain.cancelScheduledValues(t);
      this.staticGain.gain.setTargetAtTime(on ? 0.004 : 0.018, t, 0.15);
    },

    mute(on) {
      if (!this.ctx) return;
      this.master.gain.setTargetAtTime(on ? 0 : 0.42, this.ctx.currentTime, 0.08);
    }
  };

  /* ---------------- toast ---------------- */
  let toastTimer = null;
  function toast(text, ms = 2200) {
    toastEl.textContent = text;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms);
  }

  /* ---------------- video / confirm ---------------- */
  function showFallback() {
    screenEl.classList.remove("hasvideo");
    fallback.style.display = "grid";
  }

  videoEl.addEventListener("error", showFallback);
  videoEl.addEventListener("loadeddata", () => {
    screenEl.classList.add("hasvideo");
  });

  function playVideo(src) {
    playing = true;
    screenEl.classList.remove("hasvideo");
    screenEl.classList.add("playing");
    stage.classList.add("playing");
    sound.setPlaying(true);
    sound.success();
    videoEl.src = src;
    videoEl.load();
    videoEl.currentTime = 0;
    const p = videoEl.play();
    if (p && p.catch) p.catch(showFallback);
    toast("КОД ВЕРНЫЙ · ЗАПИСЬ ЗАПУЩЕНА", 4000);
  }

  function wrong() {
    stage.classList.remove("error");
    void stage.offsetWidth;
    stage.classList.add("error");
    flash.classList.remove("on");
    void flash.offsetWidth;
    flash.classList.add("on");
    sound.error();
    toast("ПОМЕХИ · КОД НЕВЕРНЫЙ", 2200);
    setTimeout(() => stage.classList.remove("error"), 900);
  }

  function confirmCode() {
    const code = values.join("");
    if (Object.prototype.hasOwnProperty.call(CONFIG.videos, code)) playVideo(CONFIG.videos[code]);
    else wrong();
  }

  confirmBtn.addEventListener("click", confirmCode);

  /* ---------------- intro / sound ---------------- */
  function startGame() {
    if (started) return;
    started = true;
    intro.classList.add("hide");
    try {
      sound.init();
      if (sound.ctx && sound.ctx.state === "suspended") sound.ctx.resume();
    } catch (e) {
      console.warn("audio:", e);
    }
    toast("НАСТРОЙ ТЕЛЕВИЗОР", 2600);
  }

  document.getElementById("start").addEventListener("click", startGame);
  intro.addEventListener("click", e => { if (e.target === intro) startGame(); });

  soundBtn.addEventListener("click", () => {
    muted = !muted;
    soundBtn.classList.toggle("muted", muted);
    sound.mute(muted);
  });

  /* ---------------- test helpers ---------------- */
  window.__room588 = {
    setValues(v) { v.forEach((x, i) => setValue(i, x, true, true)); },
    confirm: confirmCode,
    config: CONFIG
  };

  const params = new URLSearchParams(location.search);
  if (params.has("auto")) {
    intro.classList.add("hide");
    intro.style.display = "none";
    started = true;
  }
  if (params.has("solve")) {
    intro.classList.add("hide");
    intro.style.display = "none";
    started = true;
    const requested = params.get("solve") || "";
    const solveCode = /^\d{3}$/.test(requested) ? requested : Object.keys(CONFIG.videos)[0];
    setTimeout(() => {
      solveCode.split("").map(Number).forEach((x, i) => setValue(i, x, true, true));
      render();
      confirmCode();
    }, 700);
  }

  render();
})();
