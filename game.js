(() => {
  "use strict";

  const WIDTH = 1280;
  const HEIGHT = 720;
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
    relays: [],
    platforms: [],
    jumpQueued: false,
    player: { x: 116, y: 570, width: 28, height: 38, vx: 0, vy: 0 },
    keys: new Set()
  };

  function setScreen(name) {
    state.screen = name;
    screens.forEach((screen) => screen.classList.toggle("active", screen.id === `screen-${name}`));
  }

  function setOverlay(name, visible) {
    byId(`overlay-${name}`).classList.toggle("active", visible);
    if (name === "pause") state.paused = visible;
  }

  function formatTime(seconds) {
    const wholeSeconds = Math.floor(seconds);
    return `${String(Math.floor(wholeSeconds / 60)).padStart(2, "0")}:${String(wholeSeconds % 60).padStart(2, "0")}`;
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
    state.relays = Array.from({ length: LEVELS[index].relayCount }, (_, relayIndex) => ({
      x: 420 + relayIndex * 340,
      y: 590,
      color: relayIndex % 2 === 0 ? "gold" : "amber",
      synced: false,
      phase: 0
    }));
    state.platforms = [
      { x: 0, y: 630, width: WIDTH, height: 90 },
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
    byId("hud-hearts").replaceChildren(...Array.from({ length: 3 }, (_, index) => {
      const heart = document.createElement("span");
      heart.className = `heart-gem${index >= state.health ? " lost" : ""}`;
      heart.setAttribute("aria-hidden", "true");
      return heart;
    }));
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
      ctx.fillStyle = "#4a2918";
      ctx.fillRect(platform.x, platform.y, platform.width, platform.height);
      ctx.fillStyle = "#a45d1c";
      ctx.fillRect(platform.x, platform.y, platform.width, 5);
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
      ctx.restore();
    });

    ctx.fillStyle = state.activeHand === "gold" ? "#ffd700" : "#ff8c00";
    ctx.fillRect(state.player.x, state.player.y, state.player.width, state.player.height);
    ctx.fillStyle = "#fff5dc";
    ctx.fillRect(state.player.x + 16, state.player.y + 8, 5, 5);
  }

  function updatePlayer(delta) {
    const player = state.player;
    const movingLeft = state.keys.has("ArrowLeft") || state.keys.has("a");
    const movingRight = state.keys.has("ArrowRight") || state.keys.has("d");
    player.vx = (movingRight ? 260 : 0) - (movingLeft ? 260 : 0);
    if (state.jumpQueued && player.grounded) {
      player.vy = -570;
      player.grounded = false;
    }
    state.jumpQueued = false;

    const previousBottom = player.y + player.height;
    player.x = Math.max(0, Math.min(WIDTH - player.width, player.x + player.vx * delta));
    player.vy = Math.min(player.vy + 1500 * delta, 900);
    player.y += player.vy * delta;
    player.grounded = false;

    if (player.vy >= 0) {
      const nextBottom = player.y + player.height;
      const platform = state.platforms.find((item) =>
        previousBottom <= item.y
        && nextBottom >= item.y
        && player.x + player.width > item.x
        && player.x < item.x + item.width
      );
      if (platform) {
        player.y = platform.y - player.height;
        player.vy = 0;
        player.grounded = true;
      }
    }
    if (player.y < 0) {
      player.y = 0;
      player.vy = 0;
    }
  }

  function frame(timestamp) {
    if (state.running && !state.paused) {
      const delta = state.lastFrame ? Math.min((timestamp - state.lastFrame) / 1000, 0.05) : 0;
      state.elapsed += delta;
      updatePlayer(delta);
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
    document.addEventListener("keydown", (event) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (["ArrowLeft", "ArrowRight", "ArrowUp", " ", "a", "d", "w"].includes(key)) event.preventDefault();
      state.keys.add(key);
      if (["ArrowUp", "w", " "].includes(key) && !event.repeat) state.jumpQueued = true;
      if (key === "Escape" && state.screen === "game") setOverlay("pause", !state.paused);
    });
    document.addEventListener("keyup", (event) => {
      state.keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
    });
  }

  bindEvents();
  buildLevelTiles();
  updateMenuStats();
  drawStage();
  window.requestAnimationFrame(frame);
})();
