let currentMode = "daily";
let targetSong = null;
let hintSong = null;
let attempts = [];
const DEFAULT_ATTEMPT_LIMIT = 7;
const ATTEMPT_LIMIT_KEY = "hanadoll_attempt_limit";
const LAST_MODE_KEY = "hanadoll_last_mode";
const DAILY_COMPLETED_KEY = "hanadoll_daily_completed";
const DAILY_PROGRESS_KEY = "hanadoll_daily_progress";
let currentAttemptLimit = DEFAULT_ATTEMPT_LIMIT;
let isGameOver = false;
let gameOutcome = "playing";
let selectedIndex = -1;

const songInput = document.getElementById("song-input");
const autocompleteList = document.getElementById("autocomplete-list");
const btnGiveup = document.getElementById("btn-giveup");
const attemptCountEl = document.getElementById("attempt-count");
const resultList = document.getElementById("result-list");
const errorMsg = document.getElementById("error-msg");
const gameMessage = document.getElementById("game-message");
const newFreeGameButton = document.getElementById("btn-new-free-game");
const confettiCanvas = document.getElementById("confetti-canvas");
newFreeGameButton.hidden = true;

function launchConfetti() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const context = confettiCanvas.getContext("2d");
  if (!context) return;

  const width = window.innerWidth;
  const height = window.innerHeight;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  confettiCanvas.width = width * pixelRatio;
  confettiCanvas.height = height * pixelRatio;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  confettiCanvas.hidden = false;

  const colors = ["#f87171", "#fbbf24", "#34d399", "#60a5fa", "#c084fc", "#fb7185"];
  const pieces = Array.from({ length: 140 }, () => {
    const fromLeft = Math.random() < 0.5;
    return {
      x: fromLeft ? width * 0.08 : width * 0.92,
      y: height * 0.68,
      vx: (fromLeft ? 1 : -1) * (180 + Math.random() * 480),
      vy: -(300 + Math.random() * 600),
      rotation: Math.random() * Math.PI,
      rotationSpeed: (Math.random() - 0.5) * 12,
      size: 5 + Math.random() * 7,
      color: colors[Math.floor(Math.random() * colors.length)]
    };
  });

  const duration = 2800;
  let startTime;
  let previousTime;

  function drawFrame(time) {
    if (startTime === undefined) startTime = time;
    const delta = Math.min((time - (previousTime === undefined ? time : previousTime)) / 1000, 0.04);
    const elapsed = time - startTime;
    previousTime = time;
    context.clearRect(0, 0, width, height);

    pieces.forEach(piece => {
      piece.x += piece.vx * delta;
      piece.y += piece.vy * delta;
      piece.vy += 700 * delta;
      piece.rotation += piece.rotationSpeed * delta;

      context.save();
      context.translate(piece.x, piece.y);
      context.rotate(piece.rotation);
      context.globalAlpha = Math.max(0, 1 - elapsed / duration);
      context.fillStyle = piece.color;
      context.fillRect(-piece.size / 2, -piece.size / 2, piece.size, piece.size * 1.6);
      context.restore();
    });

    if (elapsed < duration) {
      window.requestAnimationFrame(drawFrame);
    } else {
      context.clearRect(0, 0, width, height);
      confettiCanvas.hidden = true;
    }
  }

  window.requestAnimationFrame(drawFrame);
}

function init() {
  populateSeasonFilters();
  populateUnitFilters();
  loadSettings();
  setupEventListeners();
  const savedMode = localStorage.getItem(LAST_MODE_KEY);
  startNewGame(savedMode === "free" ? "free" : "daily");
}

function normalizeText(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[ァ-ン]/g, s => String.fromCharCode(s.charCodeAt(0) - 0x60))
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0))
    .trim();
}

function updateAutocomplete() {
  const query = normalizeText(songInput.value);
  autocompleteList.innerHTML = "";
  selectedIndex = -1;

  if (!query) {
    autocompleteList.classList.add("hidden");
    return;
  }

  const matches = SONGS_DATA.filter(song => {
    const normTitle = normalizeText(song.title);
    const normKana = normalizeText(song.kana);
    const aliases = song.aliases || [];
    const isAliasMatch = aliases.some(alias => normalizeText(alias).includes(query));

    return normTitle.includes(query) || normKana.includes(query) || isAliasMatch;
  });

  if (matches.length === 0) {
    autocompleteList.classList.add("hidden");
    return;
  }

  matches.forEach(song => {
    const li = document.createElement("li");
    const isGuessed = attempts.some(a => a.id === song.id) || (hintSong && hintSong.id === song.id);
    if (isGuessed) li.classList.add("guessed");

    li.innerHTML = `
      <span class="ac-title">${song.title}</span>
      <span class="ac-meta">${song.season} / ${song.singersDisplay.join(", ")}</span>
    `;

    li.addEventListener("mousedown", event => event.preventDefault());
    li.addEventListener("click", () => {
      songInput.value = song.title;
      autocompleteList.classList.add("hidden");
      selectedIndex = -1;
      handleGuess();
      songInput.blur();
    });

    autocompleteList.appendChild(li);
  });

  autocompleteList.classList.remove("hidden");
}

function updateSelectionHighlight(items) {
  items.forEach((item, idx) => {
    item.classList.toggle("is-selected", idx === selectedIndex);
  });
  if (selectedIndex >= 0 && items[selectedIndex]) {
    items[selectedIndex].scrollIntoView({ block: "nearest" });
  }
}

function getJstDateString() {
  const now = new Date();
  const jstDate = new Date(now.getTime() + (9 * 60 * 60 * 1000));
  return jstDate.toISOString().slice(0, 10);
}

function getAttemptLimit() {
  return Number(document.getElementById("attempt-limit").value);
}

function getAttemptLimitLabel() {
  const limit = getAttemptLimit();
  return limit === 0 ? "無制限" : `${limit}回`;
}

function updateAttemptLimitLabel() {
  document.getElementById("attempt-limit-label").textContent = getAttemptLimitLabel();
}

function getDailySong() {
  const dateStr = getJstDateString().replace(/-/g, "");
  let seed = parseInt(dateStr, 10);

  seed |= 0;
  seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  const rand = ((t ^ t >>> 14) >>> 0) / 4294967296;

  const index = Math.floor(rand * SONGS_DATA.length);
  return SONGS_DATA[index];
}

function readDailyProgress() {
  const savedProgress = localStorage.getItem(DAILY_PROGRESS_KEY);
  if (!savedProgress) return null;

  let progress;
  try {
    progress = JSON.parse(savedProgress);
  } catch (error) {
    console.error("Could not parse saved daily progress.", error);
    gameMessage.textContent = "今日の回答状況を読み込めませんでした。新しい状態で開始します。";
    return null;
  }

  if (!progress || progress.date !== getJstDateString()) return null;

  const outcomes = ["playing", "won", "lost"];
  const attemptIds = Array.isArray(progress.attemptIds) ? progress.attemptIds : [];
  const savedHint = SONGS_DATA.find(song => song.id === progress.hintSongId);
  const restoredAttempts = attemptIds.map(id => SONGS_DATA.find(song => song.id === id));
  const hasDuplicateAttempts = new Set(attemptIds).size !== attemptIds.length;
  const hasCorrectAttempt = restoredAttempts.some(song => song && song.id === targetSong.id);
  const attemptLimit = getAttemptLimit();
  const isInvalid =
    progress.targetSongId !== targetSong.id ||
    !savedHint ||
    savedHint.id === targetSong.id ||
    !Array.isArray(progress.attemptIds) ||
    (attemptLimit > 0 && attemptIds.length > attemptLimit) ||
    restoredAttempts.some(song => !song) ||
    hasDuplicateAttempts ||
    attemptIds.includes(progress.hintSongId) ||
    !outcomes.includes(progress.outcome) ||
    (progress.outcome === "won") !== hasCorrectAttempt ||
    (progress.outcome === "playing" && attemptLimit > 0 && attemptIds.length >= attemptLimit);

  if (isInvalid) {
    console.error("Saved daily progress has an invalid structure.");
    gameMessage.textContent = "今日の回答状況が不正なため、新しい状態で開始します。";
    return null;
  }

  return {
    hintSong: savedHint,
    attempts: restoredAttempts,
    outcome: progress.outcome
  };
}

function saveDailyProgress() {
  if (currentMode !== "daily" || !targetSong || !hintSong) return;

  const progress = {
    date: getJstDateString(),
    targetSongId: targetSong.id,
    hintSongId: hintSong.id,
    attemptIds: attempts.map(song => song.id),
    outcome: gameOutcome
  };
  localStorage.setItem(DAILY_PROGRESS_KEY, JSON.stringify(progress));
}

function getFilteredSongs() {
  const selectedSeasons = Array.from(document.querySelectorAll("#season-filters input:checked")).map(cb => cb.value);
  const selectedUnits = Array.from(document.querySelectorAll("#unit-filters input:checked")).map(cb => cb.value);

  return SONGS_DATA.filter(song =>
    selectedSeasons.includes(song.season) && selectedUnits.includes(song.unitCategory)
  );
}

function getFilteredRandomSong() {
  const filtered = getFilteredSongs();
  if (filtered.length === 0) {
    alert("出題範囲に該当する曲がありません。全曲から出題します。");
    return SONGS_DATA[Math.floor(Math.random() * SONGS_DATA.length)];
  }
  return filtered[Math.floor(Math.random() * filtered.length)];
}

function getHintSong() {
  const pool = currentMode === "free" ? getFilteredSongs() : SONGS_DATA;
  const filtered = pool.filter(song => song.id !== targetSong.id);
  const candidates = filtered.length > 0
    ? filtered
    : SONGS_DATA.filter(song => song.id !== targetSong.id);
  return candidates[Math.floor(Math.random() * candidates.length)];
}

//SONGS_DATAの曲情報を元に、シーズンとユニットのチェックボックスを動的に生成する関数
function populateSeasonFilters() {
  const seasonSet = new Set(SONGS_DATA.map(song => song.season));
  const seasonFilters = document.getElementById("season-filters");
  seasonFilters.innerHTML = "";
  seasonSet.forEach(season => {
    const label = document.createElement("label");
    label.innerHTML = `<input type="checkbox" value="${season}" checked> ${season}`;
    seasonFilters.appendChild(label);
  });
}

function populateUnitFilters() {
  const unitSet = new Set(SONGS_DATA.map(song => song.unitCategory));
  const unitFilters = document.getElementById("unit-filters");
  unitFilters.innerHTML = "";
  unitSet.forEach(unit => {
    const label = document.createElement("label");
    label.innerHTML = `<input type="checkbox" value="${unit}" checked> ${unit}`;
    unitFilters.appendChild(label);
  });
}

function startNewGame(mode) {
  currentMode = mode;
  localStorage.setItem(LAST_MODE_KEY, mode);
  updateCustomSettingsSummary();
  attempts = [];
  isGameOver = false;
  gameOutcome = "playing";
  selectedIndex = -1;
  resultList.innerHTML = "";
  attemptCountEl.textContent = "0";
  songInput.value = "";
  songInput.disabled = false;
  btnGiveup.disabled = false;
  errorMsg.textContent = "";
  gameMessage.textContent = "";
  document.getElementById("btn-new-free-game").hidden = true;
  autocompleteList.classList.add("hidden");

  document.getElementById("btn-daily").classList.toggle("active", mode === "daily");
  document.getElementById("btn-free").classList.toggle("active", mode === "free");
  document.getElementById("btn-apply-range").hidden = mode !== "free";

  targetSong = (mode === "daily") ? getDailySong() : getFilteredRandomSong();
  hintSong = null;
  if (mode === "daily") {
    const savedProgress = readDailyProgress();
    if (savedProgress) {
      hintSong = savedProgress.hintSong;
      attempts = savedProgress.attempts;
      gameOutcome = savedProgress.outcome;
      isGameOver = gameOutcome !== "playing";
      attemptCountEl.textContent = attempts.length;
      renderGuessRow(hintSong, true);
      attempts.forEach(guess => renderGuessRow(guess));
      if (isGameOver) {
        songInput.disabled = true;
        btnGiveup.disabled = true;
        gameMessage.textContent = gameOutcome === "won" ? "今日の1曲は正解済みです。明日また挑戦してください。" : "本日の回答は終了しました。";
      }
      return;
    }

    if (localStorage.getItem(DAILY_COMPLETED_KEY) === getJstDateString()) {
      isGameOver = true;
      gameOutcome = "daily-completed";
      songInput.disabled = true;
      btnGiveup.disabled = true;
      gameMessage.textContent = "今日の1曲は正解済みです。明日また挑戦してください。";
      return;
    }
  }

  hintSong = getHintSong();
  renderGuessRow(hintSong, true);
  saveDailyProgress();
}

function checkArrayMatch(guessArr, targetArr) {
  const guessSet = new Set(guessArr);
  const targetSet = new Set(targetArr);
  const intersection = [...guessSet].filter(item => targetSet.has(item));

  if (intersection.length === 0) return "none";
  if (intersection.length === guessSet.size && intersection.length === targetSet.size) return "match";
  return "partial";
}

function handleGuess() {
  if (isGameOver) return;
  const inputTitle = songInput.value.trim();
  const guessedSong = SONGS_DATA.find(s => s.title === inputTitle);

  if (!guessedSong) {
    errorMsg.textContent = "リストにある正しい曲名を選択してください。";
    return;
  }
  if (attempts.some(s => s.id === guessedSong.id)) {
    errorMsg.textContent = "すでに回答済みの曲です。";
    return;
  }
  if (hintSong && guessedSong.id === hintSong.id) {
    errorMsg.textContent = "初期ヒントとして表示済みの曲です。";
    return;
  }

  errorMsg.textContent = "";
  attempts.push(guessedSong);
  attemptCountEl.textContent = attempts.length;
  songInput.value = "";
  autocompleteList.classList.add("hidden");

  renderGuessRow(guessedSong);

  if (guessedSong.id === targetSong.id) {
    endGame(true);
  } else if (getAttemptLimit() > 0 && attempts.length >= getAttemptLimit()) {
    endGame(false);
  } else {
    saveDailyProgress();
  }
}

function createClue(label, className, value, match, detail = "") {
  const clue = document.createElement("div");
  clue.className = `clue clue-${match} l--grid ${className}`;

  const mark = match === "match" ? "✓" : match === "partial" ? "△" : "✕";
  const term = document.createElement("dt");
  term.textContent = `${mark} ${label}`;

  const definition = document.createElement("dd");
  definition.className = `clue-value cell-${match}`;
  definition.textContent = value;
  if (detail) {
    const detailText = document.createElement("small");
    detailText.className = "clue-detail";
    detailText.textContent = detail;
    definition.appendChild(detailText);
  }

  clue.appendChild(term);
  clue.appendChild(definition);
  return clue;
}

function renderGuessRow(guess, isInitialHint = false) {
  const card = document.createElement("li");
  card.className = `result-card l--stack -bgc:base -bd -bdrs:20 -p:20 -bxsh:10${isInitialHint ? " initial-hint-card" : ""}`;

  const header = document.createElement("div");
  header.className = "result-card-header l--cluster -g:10";

  const title = document.createElement("h2");
  title.className = "result-card-title";
  title.textContent = guess.title;
  header.appendChild(title);

  if (isInitialHint) {
    const badge = document.createElement("span");
    badge.className = "initial-hint-badge";
    badge.textContent = "初回ヒント";
    header.appendChild(badge);
  }

  const clues = document.createElement("dl");
  clues.className = "clue-list l--stack -g:5";

  const isSeasonMatch = guess.season === targetSong.season;
  const seasonMatch = isSeasonMatch ? "match" : "none";
  const singerMatch = checkArrayMatch(guess.singersMembers, targetSong.singersMembers);
  const lyricistMatch = checkArrayMatch(guess.lyricists, targetSong.lyricists);
  const composerMatch = checkArrayMatch(guess.composers, targetSong.composers);
  const arrangerMatch = checkArrayMatch(guess.arrangers || [], targetSong.arrangers || []);

  let dateMatch = "none";
  let dateMark = "";
  if (guess.releaseDate === targetSong.releaseDate) {
    dateMatch = "match";
  } else if (guess.releaseDate < targetSong.releaseDate) {
    dateMark = "▲ 以降";
  } else {
    dateMark = "▼ 以前";
  }

  clues.appendChild(createClue("シーズン", "clue-season", guess.season, seasonMatch));
  clues.appendChild(createClue("歌唱", "clue-singers", guess.singersDisplay.join(", "), singerMatch));
  clues.appendChild(createClue("発売日", "clue-releaseDate", guess.releaseDate, dateMatch, dateMark));
  clues.appendChild(createClue("作詞", "clue-lyricists", guess.lyricists.join(", "), lyricistMatch));
  clues.appendChild(createClue("作曲", "clue-composers", guess.composers.join(", "), composerMatch));
  clues.appendChild(createClue("編曲", "clue-arrangers", (guess.arrangers || []).join(", "), arrangerMatch));

  card.appendChild(header);
  card.appendChild(clues);
  resultList.prepend(card);
}

function endGame(isWin) {
  isGameOver = true;
  gameOutcome = isWin ? "won" : "lost";
  if (isWin) launchConfetti();
  songInput.disabled = true;
  btnGiveup.disabled = true;
  document.getElementById("btn-new-free-game").hidden = currentMode !== "free";
  if (isWin && currentMode === "daily") {
    localStorage.setItem(DAILY_COMPLETED_KEY, getJstDateString());
  }
  saveDailyProgress();

  document.getElementById("modal-title").textContent = isWin ? `🎉 ${attempts.length}回目で正解！` : "😢 残念！正解は…";
  document.getElementById("ans-title").textContent = targetSong.title;
  document.getElementById("ans-season").textContent = targetSong.season;
  document.getElementById("ans-album").textContent = targetSong.album;
  document.getElementById("ans-singers").textContent = targetSong.singersDisplay.join(", ");
  document.getElementById("ans-date").textContent = targetSong.releaseDate;
  document.getElementById("ans-lyricists").textContent = targetSong.lyricists.join(", ");
  document.getElementById("ans-composers").textContent = targetSong.composers.join(", ");
  document.getElementById("ans-arrangers").textContent = (targetSong.arrangers || []).join(", ");

  const ytContainer = document.getElementById("youtube-container");
  if (targetSong.youtubeId) {
    ytContainer.innerHTML = `<iframe src="https://www.youtube.com/embed/${targetSong.youtubeId}" allowfullscreen></iframe>`;
  } else {
    ytContainer.innerHTML = "";
  }

  document.getElementById("btn-share-x").onclick = shareResultOnX;
  document.getElementById("result-modal").classList.remove("hidden");
}

function shareResultOnX() {
  const pageUrl = window.location.href.split("?")[0];
  if (gameOutcome !== "won") {
    const shareText = `華Doll* 楽曲当てクイズで遊んでみませんか？\n今日の1曲やフリーモードに挑戦できます！\n#華Doll楽曲当てクイズ\n${pageUrl}`;
    const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`;
    window.open(intentUrl, "_blank", "noopener,noreferrer");
    return;
  }

  const dateLabel = getJstDateString().replace(/-/g, "/");
  const modeTitle = currentMode === "daily"
    ? `華Doll* 楽曲当てクイズ (${dateLabel})`
    : "華Doll* 楽曲当てクイズ [フリーモード]";
  const scoreText = `${attempts.length}/${getAttemptLimit() || "∞"}`;

  const activeHints = Array.from(document.querySelectorAll("#hint-toggles input:checked")).map(cb => cb.value);

  const gridLines = attempts.map(guess => {
    const emojis = [];
    if (activeHints.includes("season")) {
      emojis.push(guess.season === targetSong.season ? "🟩" : "⬜");
    }
    if (activeHints.includes("singers")) {
      const res = checkArrayMatch(guess.singersMembers, targetSong.singersMembers);
      emojis.push(res === "match" ? "🟩" : res === "partial" ? "🟨" : "⬜");
    }
    if (activeHints.includes("releaseDate")) {
      emojis.push(guess.releaseDate === targetSong.releaseDate ? "🟩" : "⬜");
    }
    if (activeHints.includes("lyricists")) {
      const res = checkArrayMatch(guess.lyricists, targetSong.lyricists);
      emojis.push(res === "match" ? "🟩" : res === "partial" ? "🟨" : "⬜");
    }
    if (activeHints.includes("composers")) {
      const res = checkArrayMatch(guess.composers, targetSong.composers);
      emojis.push(res === "match" ? "🟩" : res === "partial" ? "🟨" : "⬜");
    }
    if (activeHints.includes("arrangers")) {
      const res = checkArrayMatch(guess.arrangers || [], targetSong.arrangers || []);
      emojis.push(res === "match" ? "🟩" : res === "partial" ? "🟨" : "⬜");
    }

    return emojis.join("");
  });
  const shareText = `${modeTitle}\n結果: ${scoreText}\n\n${gridLines.join("\n")} \n\n#華Doll楽曲当てクイズ\n${pageUrl}`;
  const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`;
  window.open(intentUrl, "_blank", "noopener,noreferrer");
}
function updateHintVisibility() {
  const checkboxes = document.querySelectorAll("#hint-toggles input");
  const savedHints = {};
  checkboxes.forEach(cb => {
    const col = cb.value;
    savedHints[col] = cb.checked;
    resultList.classList.toggle(`hide-${col}`, !cb.checked);
  });
  localStorage.setItem("hanadoll_hints", JSON.stringify(savedHints));
  updateCustomSettingsSummary();
}

function updateCustomSettingsSummary() {
  const settings = [];
  const attemptLimit = getAttemptLimit();
  if (attemptLimit !== DEFAULT_ATTEMPT_LIMIT) {
    settings.push(`回答上限: ${getAttemptLimitLabel()}`);
  }

  const hintLabels = {
    season: "シーズン",
    singers: "歌唱",
    releaseDate: "発売日",
    lyricists: "作詞",
    composers: "作曲",
    arrangers: "編曲"
  };
  const hintInputs = Array.from(document.querySelectorAll("#hint-toggles input"));
  const visibleHints = hintInputs.filter(input => input.checked).map(input => hintLabels[input.value]);
  if (visibleHints.length !== hintInputs.length) {
    settings.push(`表示ヒント: ${visibleHints.length ? visibleHints.join("・") : "なし"}`);
  }

  const seasonInputs = Array.from(document.querySelectorAll("#season-filters input"));
  const selectedSeasons = seasonInputs.filter(input => input.checked).map(input => input.value);
  const unitInputs = Array.from(document.querySelectorAll("#unit-filters input"));
  const selectedUnits = unitInputs.filter(input => input.checked).map(input => input.value);
  const hasCustomRange = selectedSeasons.length !== seasonInputs.length || selectedUnits.length !== unitInputs.length;
  if (selectedSeasons.length !== seasonInputs.length) {
    settings.push(`シーズン: ${selectedSeasons.length ? selectedSeasons.join("、") : "なし"}`);
  }
  if (selectedUnits.length !== unitInputs.length) {
    settings.push(`ユニット: ${selectedUnits.length ? selectedUnits.join("、") : "なし"}`);
  }

  const rangeModeNote = currentMode === "daily" && hasCustomRange
    ? "（出題範囲はフリーモードのみ適用）"
    : "";
  const summary = settings.length
    ? `設定中: ${settings.join(" / ")}${rangeModeNote}`
    : "カスタム設定: 初期設定";
  document.getElementById("custom-settings-summary").textContent = summary;
}

function confirmSettingsReset() {
  const hasGameProgress = hintSong !== null || attempts.length > 0 || gameOutcome !== "playing";
  return !hasGameProgress || confirm("回答状況がリセットされます。よろしいですか？");
}

function restartAfterSettingsChange() {
  localStorage.removeItem(DAILY_PROGRESS_KEY);
  localStorage.removeItem(DAILY_COMPLETED_KEY);
  document.getElementById("result-modal").classList.add("hidden");
  document.getElementById("youtube-container").innerHTML = "";
  startNewGame(currentMode);
}

function applyAttemptLimitChange(attemptLimitSelect) {
  const nextAttemptLimit = Number(attemptLimitSelect.value);
  if (nextAttemptLimit === currentAttemptLimit) return;
  if (!confirmSettingsReset()) {
    attemptLimitSelect.value = String(currentAttemptLimit);
    return;
  }

  currentAttemptLimit = nextAttemptLimit;
  localStorage.setItem(ATTEMPT_LIMIT_KEY, String(currentAttemptLimit));
  updateAttemptLimitLabel();
  restartAfterSettingsChange();
}

function loadSettings() {
  const saved = JSON.parse(localStorage.getItem("hanadoll_hints"));
  if (saved) {
    document.querySelectorAll("#hint-toggles input").forEach(cb => {
      if (saved[cb.value] !== undefined) cb.checked = saved[cb.value];
    });
  }
  const savedAttemptLimit = localStorage.getItem(ATTEMPT_LIMIT_KEY);
  const attemptLimitSelect = document.getElementById("attempt-limit");
  if (savedAttemptLimit !== null) {
    const hasSavedOption = Array.from(attemptLimitSelect.options)
      .some(option => option.value === savedAttemptLimit);
    if (hasSavedOption) {
      attemptLimitSelect.value = savedAttemptLimit;
    } else {
      console.error("Invalid saved attempt limit; using the default.", savedAttemptLimit);
      attemptLimitSelect.value = String(DEFAULT_ATTEMPT_LIMIT);
    }
  } else {
    attemptLimitSelect.value = String(DEFAULT_ATTEMPT_LIMIT);
  }
  currentAttemptLimit = Number(attemptLimitSelect.value);
  updateAttemptLimitLabel();
  updateHintVisibility();
}
function setupEventListeners() {
  document.getElementById("attempt-limit").addEventListener("change", (event) => {
    applyAttemptLimitChange(event.target);
  });
  document.getElementById("btn-reset-attempt-limit").addEventListener("click", () => {
    const attemptLimitSelect = document.getElementById("attempt-limit");
    attemptLimitSelect.value = String(DEFAULT_ATTEMPT_LIMIT);
    applyAttemptLimitChange(attemptLimitSelect);
  });
  document.getElementById("btn-reset-hints").addEventListener("click", () => {
    document.querySelectorAll("#hint-toggles input").forEach(input => { input.checked = true; });
    updateHintVisibility();
  });
  document.getElementById("btn-reset-seasons").addEventListener("click", () => {
    document.querySelectorAll("#season-filters input").forEach(input => { input.checked = true; });
    updateCustomSettingsSummary();
  });
  document.getElementById("btn-reset-units").addEventListener("click", () => {
    document.querySelectorAll("#unit-filters input").forEach(input => { input.checked = true; });
    updateCustomSettingsSummary();
  });
  document.getElementById("btn-share-progress-x").addEventListener("click", shareResultOnX);
  btnGiveup.addEventListener("click", () => { if (confirm("答えを表示しますか？")) endGame(false); });
  songInput.addEventListener("input", updateAutocomplete);
  songInput.addEventListener("focus", updateAutocomplete);
  songInput.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const items = autocompleteList.querySelectorAll("li");
    const isListOpen = !autocompleteList.classList.contains("hidden") && items.length > 0;
    if (e.key === "ArrowDown" && isListOpen) {
      e.preventDefault();
      selectedIndex = (selectedIndex + 1) % items.length;
      updateSelectionHighlight(items);
    } else if (e.key === "ArrowUp" && isListOpen) {
      e.preventDefault();
      selectedIndex = (selectedIndex - 1 + items.length) % items.length;
      updateSelectionHighlight(items);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (isListOpen && selectedIndex >= 0) {
        const titleText = items[selectedIndex].querySelector(".ac-title").textContent;
        songInput.value = titleText;
        autocompleteList.classList.add("hidden");
        selectedIndex = -1;
        handleGuess();
      } else {
        autocompleteList.classList.add("hidden");
        handleGuess();
      }
    } else if (e.key === "Escape") {
      autocompleteList.classList.add("hidden");
      selectedIndex = -1;
    }
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".autocomplete-wrapper")) {
      autocompleteList.classList.add("hidden");
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.getElementById("result-modal").classList.contains("hidden")) {
      document.getElementById("result-modal").classList.add("hidden");
      document.getElementById("youtube-container").innerHTML = "";
    }
  });
  document.getElementById("btn-daily").addEventListener("click", () => startNewGame("daily"));
  document.getElementById("btn-free").addEventListener("click", () => startNewGame("free"));
  document.getElementById("btn-apply-range").addEventListener("click", () => {
    document.querySelector(".settings-box").open = false;
    startNewGame("free");
  });
  document.querySelectorAll("#season-filters input, #unit-filters input").forEach(input => {
    input.addEventListener("change", updateCustomSettingsSummary);
  });
  document.querySelectorAll("#hint-toggles input").forEach(cb => {
    cb.addEventListener("change", updateHintVisibility);
  });
  document.getElementById("btn-close-modal").addEventListener("click", () => {
    document.getElementById("result-modal").classList.add("hidden");
    document.getElementById("youtube-container").innerHTML = "";
  });
  document.getElementById("btn-next-free").addEventListener("click", () => {
    document.getElementById("result-modal").classList.add("hidden");
    document.getElementById("youtube-container").innerHTML = "";
    startNewGame("free");
  });
  document.getElementById("btn-new-free-game").addEventListener("click", () => {
    startNewGame("free");
  });
}
init();