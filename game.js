(() => {
  "use strict";

  const WIDTH = 1280;
  const HEIGHT = 720;
  const SAVE_KEY = "amberChronographSave";
  const LEVELS = [
    ["The First Tick", "A quiet chamber to learn the rhythm."],
    ["The Golden Pendulum", "Find the amber relay."],
    ["The Frozen Cavern", "The beat is growing less forgiving."],
    ["Gravity's Turn", "The cavern begins to rotate."],
    ["Resinfall", "Watch the ceiling for falling amber."],
    ["The Split Dial", "Two hands, one steady rhythm."],
    ["Echo Chamber", "Keep moving between each beat."],
    ["The Clockwork Spine", "The walls are part of the path."],
    ["The Last Measure", "A final test of timing."],
    ["The Golden Pendulum", "Restore the master chronograph."]
  ].map(([name, description], index) => ({
    name,
    description,
    relayCount: index < 2 ? 2 : 3,
    beatSpeed: 1 + index * 0.14,
    gravityShift: index >= 3,
    resin: index >= 4
  }));

  const byId = (id) => {
    const element = document.getElementById(id);
    if (!element) throw new Error(`Missing required game element: #${id}`);
    return element;
  };
  const canvas = byId("game-canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser does not support the game canvas.");

  const screens = ["menu", "levels", "howto", "settings", "game"]
    .map((name) => byId(`screen-${name}`));
  const overlays = ["pause", "complete", "gameover"]
    .map((name) => byId(`overlay-${name}`));
  const state = {
    screen: "menu",
    level: 0,
    running: false,
    paused: false,
    elapsed: 0,
    lastFrame: 0,
    score: 0,
    totalScore: 0,
    completed: 0,
    health: 3,
    activeHand: "gold",
    gravity: 0,
    actionsUntilShift: 0,
    relays: [],
    platforms: [],
    jumpQueued: false,
    messageUntil: 0,
    touchMode: "auto",
    joystick: { x: 0, y: 0, pointerId: null, jumping: false },
    resinDrops: [],
    resinPools: [],
    nextResinAt: 0,
    invulnerableUntil: 0,
    bestScores: Array(LEVELS.length).fill(0),
    settings: { sfx: true, music: true, shake: true },
    player: { x: 116, y: 570, width: 28, height: 38, vx: 0, vy: 0 },
    keys: new Set()
  };
  let audioContext = null;
  let musicOscillator = null;
  let musicGain = null;
  let musicTimer = 0;
  let musicStep = 0;

  function setScreen(name) {
    state.screen = name;
    screens.forEach((screen) => screen.classList.toggle("active", screen.id === `screen-${name}`));
  }

  function damagePlayer() {
    if (state.elapsed < state.invulnerableUntil) return;
    state.health -= 1;
    state.invulnerableUntil = state.elapsed + 1.2;
    setMessage("AMBER BURN! MOVE CLEAR OF THE RESIN");
    playTone(130, 0.25, "sawtooth");
    if (state.settings.shake && typeof canvas.animate === "function") {
      canvas.animate(
        [{ transform: "translateX(-7px)" }, { transform: "translateX(7px)" }, { transform: "translateX(0)" }],
        { duration: 180 }
      );
    }
    updateHud();
    if (state.health <= 0) {
      state.running = false;
      stopMusic();
      byId("gameover-score").textContent = String(state.score);
      byId("gameover-relays").textContent = `${state.relays.filter((relay) => relay.synced).length} / ${state.relays.length}`;
      setOverlay("gameover", true);
    }
  }

  function updateHazards(delta) {
    if (!LEVELS[state.level].resin) return;
    if (state.elapsed >= state.nextResinAt) {
      state.resinDrops.push({ x: 60 + Math.random() * (WIDTH - 120), y: 28, speed: 230 + Math.random() * 90 });
      state.nextResinAt = state.elapsed + 2.2 + Math.random() * 1.4;
    }
    const player = state.player;
    state.resinDrops = state.resinDrops.filter((drop) => {
      drop.y += drop.speed * delta;
      const hit = drop.x > player.x - 8 && drop.x < player.x + player.width + 8
        && drop.y + 10 > player.y && drop.y - 10 < player.y + player.height;
      if (hit) {
        damagePlayer();
        return false;
      }
      if (drop.y >= 620) {
        state.resinPools.push({ x: drop.x, hardensAt: state.elapsed + 1.4, expiresAt: state.elapsed + 7, platform: null });
        return false;
      }
      return true;
    });
    state.resinPools = state.resinPools.filter((pool) => {
      if (!pool.platform && state.elapsed >= pool.hardensAt) {
        pool.platform = { x: pool.x - 24, y: 598, width: 48, height: 32, kind: "resin" };
        state.platforms.push(pool.platform);
      }
      if (state.elapsed >= pool.expiresAt) {
        if (pool.platform) state.platforms = state.platforms.filter((platform) => platform !== pool.platform);
        return false;
      }
      return true;
    });
  }

  function setOverlay(name, visible) {
    byId(`overlay-${name}`).classList.toggle("active", visible);
    if (name === "pause") {
      state.paused = visible;
      if (visible) stopMusic();
      else if (state.running) startMusic();
    }
  }

  function formatTime(seconds) {
    const wholeSeconds = Math.floor(seconds);
    return `${String(Math.floor(wholeSeconds / 60)).padStart(2, "0")}:${String(wholeSeconds % 60).padStart(2, "0")}`;
  }

  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== "object") throw new Error("Save data must be an object.");
      if (Number.isInteger(saved.completed)) state.completed = Math.max(0, Math.min(LEVELS.length, saved.completed));
      if (Number.isFinite(saved.totalScore)) state.totalScore = Math.max(0, saved.totalScore);
      if (Array.isArray(saved.bestScores)) {
        state.bestScores = LEVELS.map((_, index) =>
          Number.isFinite(saved.bestScores[index]) ? Math.max(0, saved.bestScores[index]) : 0
        );
      }
      if (saved.settings && typeof saved.settings === "object") {
        ["sfx", "music", "shake"].forEach((key) => {
          if (typeof saved.settings[key] === "boolean") state.settings[key] = saved.settings[key];
        });
        if (["auto", "on", "off"].includes(saved.settings.touchMode)) state.touchMode = saved.settings.touchMode;
      }
    } catch (error) {
      console.warn("Could not load Amber Chronograph save data.", error);
    }
  }

  function saveGame() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        completed: state.completed,
        totalScore: state.totalScore,
        bestScores: state.bestScores,
        settings: { ...state.settings, touchMode: state.touchMode }
      }));
    } catch (error) {
      console.warn("Could not save Amber Chronograph progress.", error);
    }
  }

  function updateMenuStats() {
    byId("menu-progress-text").textContent = `Levels Cleared: ${state.completed} / ${LEVELS.length}`;
    byId("menu-highscore-text").textContent = `Total Score: ${state.totalScore}`;
  }

  function buildLevelTiles() {
    const grid = byId("levels-grid");
    grid.replaceChildren();
    LEVELS.forEach((level, index) => {
      const button = document.createElement("button");
      const unlocked = index <= state.completed;
      button.type = "button";
      button.className = `level-tile${index < state.completed ? " completed" : ""}`;
      button.disabled = !unlocked;
      button.setAttribute("aria-label", `${unlocked ? "Play" : "Locked"} level ${index + 1}: ${level.name}`);
      button.innerHTML = `<span class="level-tile-top"><span>CHAMBER ${String(index + 1).padStart(2, "0")}</span><span>${unlocked ? (index < state.completed ? "✦" : "OPEN") : "LOCKED"}</span></span><span class="level-tile-name"></span><span class="level-tile-tag"></span>`;
      button.querySelector(".level-tile-name").textContent = level.name;
      button.querySelector(".level-tile-tag").textContent = level.description;
      button.addEventListener("click", () => startLevel(index));
      grid.append(button);
    });
  }

  function resetLevel(index) {
    state.level = index;
    state.elapsed = 0;
    state.score = 0;
    state.health = 3;
    state.activeHand = "gold";
    state.gravity = 0;
    state.actionsUntilShift = 0;
    state.resinDrops = [];
    state.resinPools = [];
    state.nextResinAt = 2;
    state.invulnerableUntil = 0;
    state.relays = Array.from({ length: LEVELS[index].relayCount }, (_, relayIndex) => ({
      x: 420 + relayIndex * 340,
      y: 590,
      color: relayIndex % 2 === 0 ? "gold" : "amber",
      synced: false,
      phase: 0
    }));
    state.platforms = [
      { x: 0, y: 630, width: WIDTH, height: 90 },
      { x: 0, y: 0, width: WIDTH, height: 24 },
      { x: 0, y: 24, width: 24, height: 606 },
      { x: WIDTH - 24, y: 24, width: 24, height: 606 },
      { x: 300, y: 535, width: 180, height: 24 },
      { x: 610, y: 455, width: 190, height: 24 },
      { x: 920, y: 525, width: 190, height: 24 }
    ];
    state.jumpQueued = false;
    state.player = { x: 116, y: 570, width: 28, height: 38, vx: 0, vy: 0 };
  }

  function startLevel(index) {
    if (!Number.isInteger(index) || index < 0 || index >= LEVELS.length) return;
    resetLevel(index);
    state.running = true;
    setScreen("game");
    overlays.forEach((overlay) => overlay.classList.remove("active"));
    state.paused = false;
    updateHud();
    byId("objective-banner").textContent = LEVELS[index].description;
    startMusic();
  }

  function updateHud() {
    const level = LEVELS[state.level];
    byId("hud-level-num").textContent = `LVL ${state.level + 1}`;
    byId("hud-level-name").textContent = level.name;
    byId("hud-timer").textContent = formatTime(state.elapsed);
    byId("hud-score").textContent = String(state.score);
    byId("hud-relays").textContent = `${state.relays.filter((relay) => relay.synced).length} / ${state.relays.length}`;
    byId("hud-hand-label").textContent = `${state.activeHand.toUpperCase()} HAND`;
    byId("hud-hand-pill").className = `hud-pill hud-hand ${state.activeHand}`;
    const directions = ["↓", "←", "↑", "→"];
    const labels = ["DOWN", "LEFT", "UP", "RIGHT"];
    byId("hud-gravity-arrow").textContent = directions[state.gravity];
    byId("hud-gravity-arrow").style.transform = `rotate(${state.gravity * 90}deg)`;
    byId("hud-gravity-label").textContent = labels[state.gravity];
    byId("hud-gravity-pips").replaceChildren(...Array.from({ length: 5 }, (_, index) => {
      const pip = document.createElement("span");
      pip.className = `g-pip${index < state.actionsUntilShift ? " active" : ""}${!level.gravityShift ? " locked" : ""}`;
      return pip;
    }));
    byId("hud-hearts").replaceChildren(...Array.from({ length: 3 }, (_, index) => {
      const heart = document.createElement("span");
      heart.className = `heart-gem${index >= state.health ? " lost" : ""}`;
      heart.setAttribute("aria-hidden", "true");
      return heart;
    }));
    const beatCanvas = byId("hud-beat-canvas");
    const beatContext = beatCanvas.getContext("2d");
    if (beatContext) {
      const phase = state.relays.find((relay) => !relay.synced)?.phase || 0;
      beatContext.clearRect(0, 0, beatCanvas.width, beatCanvas.height);
      beatContext.strokeStyle = "rgba(255, 191, 0, 0.35)";
      beatContext.lineWidth = 4;
      beatContext.beginPath();
      beatContext.arc(22, 22, 17, 0, Math.PI * 2);
      beatContext.stroke();
      beatContext.strokeStyle = "#ffd700";
      beatContext.beginPath();
      beatContext.arc(22, 22, 17, 1.15, 1.85);
      beatContext.stroke();
      beatContext.strokeStyle = "#fff5dc";
      beatContext.lineWidth = 2;
      beatContext.beginPath();
      beatContext.moveTo(22, 22);
      beatContext.lineTo(22 + Math.cos(phase) * 15, 22 + Math.sin(phase) * 15);
      beatContext.stroke();
    }
  }

  function drawStage() {
    const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    gradient.addColorStop(0, "#321b10");
    gradient.addColorStop(1, "#140d0a");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.fillStyle = "rgba(255, 191, 0, 0.08)";
    for (let i = 0; i < 18; i += 1) {
      const x = (i * 173 + 47) % WIDTH;
      const y = (i * 97 + 35) % 470;
      ctx.beginPath();
      ctx.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }

    state.platforms.forEach((platform) => {
      ctx.fillStyle = platform.kind === "resin" ? "#d97706" : "#4a2918";
      ctx.fillRect(platform.x, platform.y, platform.width, platform.height);
      ctx.fillStyle = platform.kind === "resin" ? "#ffd700" : "#a45d1c";
      ctx.fillRect(platform.x, platform.y, platform.width, 5);
    });
    state.resinPools.forEach((pool) => {
      ctx.fillStyle = state.elapsed >= pool.hardensAt ? "rgba(255, 191, 0, 0.72)" : "rgba(255, 140, 0, 0.44)";
      ctx.beginPath();
      ctx.ellipse(pool.x, 625, 28, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    state.resinDrops.forEach((drop) => {
      ctx.fillStyle = "#ff8c00";
      ctx.shadowColor = "#ffd700";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.ellipse(drop.x, drop.y, 7, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    });
    state.relays.forEach((relay) => {
      ctx.save();
      ctx.translate(relay.x, relay.y - 22);
      ctx.fillStyle = relay.synced ? "#8b6b33" : relay.color === "gold" ? "#ffd700" : "#ff8c00";
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = relay.synced ? 4 : 18;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      if (!relay.synced) {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(255, 245, 220, 0.8)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(relay.phase) * 19, Math.sin(relay.phase) * 19);
        ctx.stroke();
      }
      ctx.restore();
    });

    ctx.fillStyle = state.activeHand === "gold" ? "#ffd700" : "#ff8c00";
    ctx.globalAlpha = state.elapsed < state.invulnerableUntil ? 0.45 : 1;
    ctx.fillRect(state.player.x, state.player.y, state.player.width, state.player.height);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#fff5dc";
    ctx.fillRect(state.player.x + 16, state.player.y + 8, 5, 5);
  }

  function setMessage(message) {
    byId("objective-banner").textContent = message;
    state.messageUntil = performance.now() + 1800;
  }

  function switchHand() {
    advanceAction();
    state.activeHand = state.activeHand === "gold" ? "amber" : "gold";
    updateHud();
    setMessage(`${state.activeHand.toUpperCase()} HAND ACTIVE`);
    playTone(390, 0.1, "sine");
  }

  function syncRelay() {
    advanceAction();
    const player = state.player;
    const relay = state.relays
      .filter((item) => !item.synced)
      .sort((a, b) => Math.abs(a.x - player.x) - Math.abs(b.x - player.x))[0];
    if (!relay || Math.abs(relay.x - (player.x + player.width / 2)) > 78) {
      setMessage("MOVE CLOSER TO A RELAY");
      return;
    }
    if (relay.color !== state.activeHand) {
      setMessage(`SWITCH TO THE ${relay.color.toUpperCase()} HAND`);
      return;
    }
    const difference = Math.abs(Math.atan2(Math.sin(relay.phase - 1.5), Math.cos(relay.phase - 1.5)));
    if (difference > 0.34 || performance.now() < relay.lockedUntil) {
      relay.lockedUntil = performance.now() + 350;
      setMessage("MISTIMED — WATCH THE GOLDEN ZONE");
      return;
    }
    relay.synced = true;
    state.score += 250;
    playTone(740, 0.22, "triangle");
    setMessage("RELAY SYNCHRONIZED +250");
    if (state.relays.every((item) => item.synced)) completeLevel();
  }

  function advanceAction() {
    if (!LEVELS[state.level].gravityShift) return;
    state.actionsUntilShift += 1;
    if (state.actionsUntilShift === 5) {
      state.actionsUntilShift = 0;
      state.gravity = (state.gravity + 1) % 4;
      setMessage("GRAVITY SHIFT!");
      playTone(220, 0.35, "sawtooth");
    }
  }

  function completeLevel() {
    state.running = false;
    stopMusic();
    state.completed = Math.max(state.completed, state.level + 1);
    state.totalScore += state.score;
    state.bestScores[state.level] = Math.max(state.bestScores[state.level], state.score);
    saveGame();
    playTone(660, 0.45, "triangle");
    byId("complete-title").textContent = state.level === LEVELS.length - 1 ? "Chronograph Restored!" : "Level Complete!";
    byId("complete-subtitle").textContent = LEVELS[state.level].description;
    byId("complete-score").textContent = String(state.score);
    byId("complete-time").textContent = formatTime(state.elapsed);
    byId("complete-relays").textContent = `${state.relays.length} / ${state.relays.length}`;
    byId("complete-total").textContent = String(state.totalScore);
    const nextButton = byId("btn-next-level");
    nextButton.disabled = state.level === LEVELS.length - 1;
    nextButton.textContent = state.level === LEVELS.length - 1 ? "Campaign Complete" : "Next Level →";
    buildLevelTiles();
    updateMenuStats();
    setOverlay("complete", true);
  }

  function updatePlayer(delta) {
    const player = state.player;
    const left = state.keys.has("ArrowLeft") || state.keys.has("a");
    const right = state.keys.has("ArrowRight") || state.keys.has("d");
    const direction = { x: [0, -1, 0, 1][state.gravity], y: [1, 0, -1, 0][state.gravity] };
    const tangent = { x: direction.y, y: -direction.x };
    const move = Math.max(-1, Math.min(1, (right ? 1 : 0) - (left ? 1 : 0) + state.joystick.x));
    player.vx = tangent.x * move * 260;
    player.vy = tangent.y * move * 260;
    if (state.jumpQueued && player.grounded) {
      player.vx = -direction.x * 570;
      player.vy = -direction.y * 570;
      player.grounded = false;
      advanceAction();
    }
    state.jumpQueued = false;

    const previous = { x: player.x, y: player.y };
    player.vx += direction.x * 1500 * delta;
    player.vy += direction.y * 1500 * delta;
    const maxX = WIDTH - player.width;
    const maxY = HEIGHT - player.height;
    player.x = Math.max(0, Math.min(maxX, player.x + player.vx * delta));
    player.y += player.vy * delta;
    player.grounded = false;
    player.y = Math.max(0, Math.min(maxY, player.y));
    const gravitySpeed = player.vx * direction.x + player.vy * direction.y;
    if (gravitySpeed >= 0) {
      const platform = state.platforms.find((item) => {
        const overlapsX = player.x + player.width > item.x && player.x < item.x + item.width;
        const overlapsY = player.y + player.height > item.y && player.y < item.y + item.height;
        if (direction.y > 0) return previous.y + player.height <= item.y && player.y + player.height >= item.y && overlapsX;
        if (direction.y < 0) return previous.y >= item.y + item.height && player.y <= item.y + item.height && overlapsX;
        if (direction.x > 0) return previous.x + player.width <= item.x && player.x + player.width >= item.x && overlapsY;
        return previous.x >= item.x + item.width && player.x <= item.x + item.width && overlapsY;
      });
      if (platform) {
        if (direction.y > 0) player.y = platform.y - player.height;
        else if (direction.y < 0) player.y = platform.y + platform.height;
        else if (direction.x > 0) player.x = platform.x - player.width;
        else player.x = platform.x + platform.width;
        player.vx = 0;
        player.vy = 0;
        player.grounded = true;
      }
    }
  }

  function setTouchMode(mode) {
    state.touchMode = mode;
    const detected = navigator.maxTouchPoints > 0 || window.matchMedia("(pointer: coarse)").matches;
    byId("touch-controls").classList.toggle("visible", mode === "on" || (mode === "auto" && detected));
    byId("cycle-touch").textContent = mode.toUpperCase();
    if (state.settings) saveGame();
  }

  function getAudioContext() {
    if (!audioContext) {
      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextConstructor) {
        console.warn("Web Audio is not available; sound is disabled.");
        return null;
      }
      audioContext = new AudioContextConstructor();
    }
    if (audioContext.state === "suspended") {
      audioContext.resume().catch((error) => console.warn("Could not resume game audio.", error));
    }
    return audioContext;
  }

  function playTone(frequency, duration, type) {
    if (!state.settings.sfx) return;
    const audio = getAudioContext();
    if (!audio) return;
    const now = audio.currentTime;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  function startMusic() {
    if (!state.settings.music || musicOscillator) return;
    const audio = getAudioContext();
    if (!audio) return;
    musicOscillator = audio.createOscillator();
    musicGain = audio.createGain();
    musicOscillator.type = "triangle";
    musicGain.gain.setValueAtTime(0.0001, audio.currentTime);
    musicGain.gain.linearRampToValueAtTime(0.025, audio.currentTime + 0.5);
    musicOscillator.connect(musicGain);
    musicGain.connect(audio.destination);
    musicOscillator.start();
    const notes = [110, 130.81, 164.81, 146.83, 98, 123.47];
    musicTimer = window.setInterval(() => {
      if (musicOscillator && audioContext) {
        musicOscillator.frequency.setTargetAtTime(notes[musicStep % notes.length], audioContext.currentTime, 0.18);
        musicStep += 1;
      }
    }, 850);
  }

  function stopMusic() {
    if (musicTimer) window.clearInterval(musicTimer);
    musicTimer = 0;
    if (!musicOscillator) return;
    const oscillator = musicOscillator;
    const gain = musicGain;
    musicOscillator = null;
    musicGain = null;
    if (gain && audioContext) {
      gain.gain.setTargetAtTime(0.0001, audioContext.currentTime, 0.08);
      window.setTimeout(() => {
        oscillator.stop();
        oscillator.disconnect();
        gain.disconnect();
      }, 300);
    }
  }

  function updateSettingButtons() {
    [["toggle-sfx", "sfx"], ["toggle-music", "music"], ["toggle-shake", "shake"]].forEach(([id, key]) => {
      const button = byId(id);
      button.textContent = state.settings[key] ? "ON" : "OFF";
      button.classList.toggle("active", state.settings[key]);
    });
    byId("btn-menu-sound").textContent = `Sound: ${state.settings.sfx ? "ON" : "OFF"}`;
    byId("btn-pause-sound").textContent = `Sound: ${state.settings.sfx ? "ON" : "OFF"}`;
    byId("btn-hud-sound").textContent = state.settings.sfx ? "🔊" : "🔇";
    byId("btn-hud-sound").setAttribute("aria-label", state.settings.sfx ? "Turn sound off" : "Turn sound on");
  }

  function toggleSetting(key) {
    state.settings[key] = !state.settings[key];
    if (key === "music") {
      if (state.settings.music && state.running && !state.paused) startMusic();
      else stopMusic();
    }
    updateSettingButtons();
    saveGame();
    if (key === "sfx" && state.settings.sfx) playTone(520, 0.12, "sine");
  }

  function updateJoystick(event) {
    const bounds = byId("joystick-zone").getBoundingClientRect();
    const dx = event.clientX - (bounds.left + bounds.width / 2);
    const dy = event.clientY - (bounds.top + bounds.height / 2);
    const radius = bounds.width * 0.32;
    const length = Math.hypot(dx, dy);
    const scale = length > radius ? radius / length : 1;
    state.joystick.x = Math.max(-1, Math.min(1, dx * scale / radius));
    state.joystick.y = Math.max(-1, Math.min(1, dy * scale / radius));
    byId("joystick-knob").style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
    if (state.joystick.y < -0.55 && !state.joystick.jumping) state.jumpQueued = true;
    state.joystick.jumping = state.joystick.y < -0.35;
  }

  function releaseJoystick() {
    state.joystick.x = 0;
    state.joystick.y = 0;
    state.joystick.pointerId = null;
    state.joystick.jumping = false;
    byId("joystick-knob").style.transform = "translate(0px, 0px)";
  }

  function frame(timestamp) {
    if (state.running && !state.paused) {
      const delta = state.lastFrame ? Math.min((timestamp - state.lastFrame) / 1000, 0.05) : 0;
      state.elapsed += delta;
      state.relays.forEach((relay) => {
        if (!relay.synced) relay.phase = (relay.phase + delta * LEVELS[state.level].beatSpeed * 2.5) % (Math.PI * 2);
      });
      updateHazards(delta);
      if (!state.running) {
        state.lastFrame = timestamp;
        window.requestAnimationFrame(frame);
        return;
      }
      updatePlayer(delta);
      if (timestamp > state.messageUntil) byId("objective-banner").textContent = LEVELS[state.level].description;
      updateHud();
      drawStage();
    }
    state.lastFrame = timestamp;
    window.requestAnimationFrame(frame);
  }

  function bindEvents() {
    byId("btn-play").addEventListener("click", () => startLevel(0));
    byId("btn-levels").addEventListener("click", () => {
      buildLevelTiles();
      setScreen("levels");
    });
    byId("btn-howto").addEventListener("click", () => setScreen("howto"));
    byId("btn-settings").addEventListener("click", () => setScreen("settings"));
    byId("btn-levels-back").addEventListener("click", () => setScreen("menu"));
    byId("btn-howto-back").addEventListener("click", () => setScreen("menu"));
    byId("btn-settings-back").addEventListener("click", () => setScreen("menu"));
    byId("btn-hud-pause").addEventListener("click", () => setOverlay("pause", true));
    byId("btn-resume").addEventListener("click", () => setOverlay("pause", false));
    byId("btn-pause-menu").addEventListener("click", () => {
      state.running = false;
      setOverlay("pause", false);
      setScreen("menu");
      updateMenuStats();
    });
    byId("btn-menu-sound").addEventListener("click", () => toggleSetting("sfx"));
    byId("btn-hud-sound").addEventListener("click", () => toggleSetting("sfx"));
    byId("btn-pause-sound").addEventListener("click", () => toggleSetting("sfx"));
    byId("toggle-sfx").addEventListener("click", () => toggleSetting("sfx"));
    byId("toggle-music").addEventListener("click", () => toggleSetting("music"));
    byId("toggle-shake").addEventListener("click", () => toggleSetting("shake"));
    byId("btn-reset-progress").addEventListener("click", () => {
      if (!window.confirm("Clear all saved progress and best scores?")) return;
      state.completed = 0;
      state.totalScore = 0;
      state.bestScores = Array(LEVELS.length).fill(0);
      buildLevelTiles();
      updateMenuStats();
      saveGame();
    });
    byId("btn-restart").addEventListener("click", () => startLevel(state.level));
    byId("btn-next-level").addEventListener("click", () => startLevel(Math.min(state.level + 1, LEVELS.length - 1)));
    byId("btn-replay-level").addEventListener("click", () => startLevel(state.level));
    byId("btn-complete-menu").addEventListener("click", () => {
      state.running = false;
      setOverlay("complete", false);
      setScreen("menu");
      updateMenuStats();
    });
    byId("btn-retry").addEventListener("click", () => startLevel(state.level));
    byId("btn-gameover-menu").addEventListener("click", () => {
      state.running = false;
      setOverlay("gameover", false);
      setScreen("menu");
      updateMenuStats();
    });
    byId("touch-btn-switch").addEventListener("click", switchHand);
    byId("touch-btn-interact").addEventListener("click", syncRelay);
    byId("cycle-touch").addEventListener("click", () => {
      setTouchMode(state.touchMode === "auto" ? "on" : state.touchMode === "on" ? "off" : "auto");
    });
    const joystickZone = byId("joystick-zone");
    joystickZone.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      state.joystick.pointerId = event.pointerId;
      joystickZone.setPointerCapture(event.pointerId);
      updateJoystick(event);
    });
    joystickZone.addEventListener("pointermove", (event) => {
      if (event.pointerId === state.joystick.pointerId) updateJoystick(event);
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((name) =>
      joystickZone.addEventListener(name, releaseJoystick)
    );
    document.addEventListener("keydown", (event) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (["ArrowLeft", "ArrowRight", "ArrowUp", " ", "a", "d", "w", "e"].includes(key)) event.preventDefault();
      state.keys.add(key);
      if (state.screen === "game" && !state.paused && !event.repeat) {
        if (["ArrowUp", "w"].includes(key)) state.jumpQueued = true;
        if (key === " ") syncRelay();
        if (key === "e") switchHand();
      }
      if (key === "Escape" && state.screen === "game") setOverlay("pause", !state.paused);
    });
    document.addEventListener("keyup", (event) => {
      state.keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
    });
  }

  loadSave();
  bindEvents();
  buildLevelTiles();
  updateMenuStats();
  updateSettingButtons();
  setTouchMode(state.touchMode);
  drawStage();
  window.requestAnimationFrame(frame);
})();
