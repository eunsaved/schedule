(() => {
  // 일정 GitHub Pages 앱용 기본 Google OAuth Web Client ID (공개 값, 시크릿 아님)
  const DEFAULT_GOOGLE_CLIENT_ID = "428527213730-9iinun2navv7qeotapf03dupfkbvu6nm.apps.googleusercontent.com";
  // v2.2.0: 아이콘 모음은 js/icons.js로 분리 (window.SCHEDULE_ICONS)
  const ICONS = window.SCHEDULE_ICONS || {};

  const MOODS = [
    { id: "red", color: "#e66a4e" },
    { id: "yellow", color: "#f6bc3f" },
    { id: "green", color: "#6bb659" }
  ];

  // Legacy mood mapping for older saved diary entries
  const MOOD_ALIAS = { happy: "green", calm: "green", excited: "green", bright: "green", tired: "yellow", sad: "red", cloudy: "red" };
  function normalizeMood(id) { return MOOD_ALIAS[id] || (MOODS.some((m) => m.id === id) ? id : "green"); }

  // v2.1.25: 메모 ‘색상 포인트’ 기능 제거 — 기존 메모(localStorage note:<id>)에 남아 있는 tint 필드는 읽지 않고 그대로 보존한다

  const CAT_COLORS = {
    "개인": "var(--cat-personal)",
    "공식": "var(--cat-official)",
    "여가": "var(--cat-leisure)",
    "대한민국 공휴일": "var(--cat-holiday)",
    "내 일정": "var(--cat-local)"
  };
  const EV_CAT_CLASS = {
    "개인": "ev-cat-personal",
    "공식": "ev-cat-official",
    "여가": "ev-cat-leisure",
    "대한민국 공휴일": "ev-cat-holiday",
    "내 일정": "ev-cat-local"
  };

  // v2.1.25: 우선순위는 색 동그라미 대신 텍스트 기호로 표시한다 — 보통(!!) → 높음(!!!) → 낮음(!) → 없음(없음)
  const PRIO_META = [
    { key: "mid", label: "!!", name: "보통" },
    { key: "high", label: "!!!", name: "높음" },
    { key: "low", label: "!", name: "낮음" },
    { key: "none", label: "없음", name: "없음" }
  ];
  const PRIO_MARK = { mid: "!!", high: "!!!", low: "!", none: "없음" };
  const PRIO_NAME = { mid: "보통", high: "높음", low: "낮음", none: "없음" };
  function prioMarkHtml(key) {
    const k = PRIO_MARK[key] ? key : "mid";
    return `<span class="prio-mark prio-mark-${k}" role="img" aria-label="우선순위 ${PRIO_NAME[k]}">${PRIO_MARK[k]}</span>`;
  }

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  }[m]));

  function pad(n) { return String(n).padStart(2, "0"); }

  function localDateKey(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function parseDateKey(isoStr) {
    if (!isoStr) return "";
    return String(isoStr).slice(0, 10);
  }

  function parseTimeHM(isoStr) {
    if (!isoStr || String(isoStr).length < 16) return "";
    return String(isoStr).slice(11, 16);
  }

  function formatKoreanDate(key) {
    const [y, m, d] = key.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    const wk = ["일", "월", "화", "수", "목", "금", "토"][dt.getDay()];
    return `${m}월 ${d}일 (${wk})`;
  }

  function diffDaysFromToday(key) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const [y, m, d] = key.split("-").map(Number);
    const target = new Date(y, m - 1, d);
    return Math.round((target - today) / 86400000);
  }

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  // Per-item localStorage helpers
  function readPrefix(prefix) {
    const items = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        try {
          const val = JSON.parse(localStorage.getItem(k));
          if (val && typeof val === "object") items.push({ key: k, data: val });
        } catch (_) {}
      }
    }
    return items;
  }

  // ===== v2.0.7: Sonner-style stacked toasts — up to 3 deep, spring enter/exit, tap to dismiss =====
  const TOAST_MAX = 3;
  const TOAST_MS = 2400;
  const TOAST_UNDO_MS = 3800; // v2.2.0: 되돌리기 버튼이 있는 토스트는 3.8초간 머문다
  const toastItems = [];
  let toastSeq = 0;

  // number-flow style: vertical roll/fade tick when a count / badge changes
  function tickNumber(el) {
    if (!el) return;
    el.classList.remove("num-tick");
    void el.offsetWidth;
    el.classList.add("num-tick");
    // v2.1.2: 한 번 재생한 뒤 클래스를 제거해 두어, 탭을 다시 열 때 재생되지 않게 한다
    clearTimeout(el.__tickTimer);
    const done = () => el.classList.remove("num-tick");
    el.addEventListener("animationend", done, { once: true });
    el.__tickTimer = setTimeout(done, 340);
  }

  function relayoutToasts() {
    const n = toastItems.length;
    toastItems.forEach((t, idx) => {
      t.el.style.setProperty("--i", String(n - 1 - idx)); // newest is frontmost (depth 0)
    });
  }

  function dismissToast(item) {
    if (!item || item.leaving) return;
    item.leaving = true;
    clearTimeout(item.timer);
    const idx = toastItems.indexOf(item);
    if (idx !== -1) toastItems.splice(idx, 1);
    item.el.classList.remove("show");
    item.el.classList.add("leaving");
    relayoutToasts();
    setTimeout(() => { if (item.el && item.el.parentNode) item.el.parentNode.removeChild(item.el); }, 240);
  }

  // v2.2.0: opts = { actionLabel, onAction, duration } — onAction 이 있으면 ‘되돌리기’ 버튼이 붙은 토스트
  function showToast(msg, opts) {
    const stack = document.getElementById("toastStack");
    if (!stack) return;
    const o = opts || {};
    const hasAction = typeof o.onAction === "function";
    while (toastItems.length >= TOAST_MAX) dismissToast(toastItems[0]); // max 3 visible
    const el = document.createElement("div");
    el.className = `toast glass-strong${hasAction ? " has-action" : ""}`;
    el.setAttribute("role", "status");
    const msgEl = document.createElement("span");
    msgEl.className = "toast-msg";
    msgEl.textContent = String(msg ?? "");
    el.appendChild(msgEl);
    const item = { id: ++toastSeq, el, timer: null, leaving: false };
    if (hasAction) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toast-action";
      btn.textContent = o.actionLabel || "되돌리기";
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (item.leaving) return;
        dismissToast(item);
        try { o.onAction(); } catch (err) { console.warn("[undo] 되돌리기 실패:", err); }
      });
      el.appendChild(btn);
    }
    el.addEventListener("click", () => dismissToast(item), { passive: true });
    stack.appendChild(el);
    toastItems.push(item);
    relayoutToasts();
    void el.offsetWidth;
    el.classList.add("show");
    const ms = Number(o.duration) > 0 ? Number(o.duration) : (hasAction ? TOAST_UNDO_MS : TOAST_MS);
    item.timer = setTimeout(() => dismissToast(item), ms);
  }

  function showUndoToast(msg, undoFn, opts) {
    if (typeof undoFn !== "function") { showToast(msg); return; }
    showToast(msg, Object.assign({ actionLabel: "되돌리기", onAction: undoFn }, opts || {}));
  }
  function undoDone(msg) { showToast(msg || "되돌렸어요", { duration: 1600 }); }
  function restoreLocalRaw(key, raw) {
    try {
      if (raw === null || raw === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, raw);
    } catch (_) {}
  }

  // ===== v2.0.4: Trash (휴지통) — 30-day retention & auto-purge =====
  const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
  const TRASH_KIND_LABEL = { event: "일정", todo: "할 일", diary: "일기", note: "메모" };

  function moveToTrash(origKey, kind, title) {
    const raw = localStorage.getItem(origKey);
    if (raw === null) return null;
    const id = uid("trash");
    const item = {
      id,
      kind,
      origKey,
      rawValue: raw,
      title: String(title || "").trim() || `${TRASH_KIND_LABEL[kind] || "항목"} (제목 없음)`,
      deletedAt: Date.now()
    };
    localStorage.setItem(`trash:${id}`, JSON.stringify(item));
    localStorage.removeItem(origKey);
    updateTrashBadge();
    scheduleAutoGdriveBackup(); // v2.0.5: data mutated (deleted → trash)
    return item;
  }

  function purgeExpiredTrash() {
    const nowMs = Date.now();
    let removed = 0;
    readPrefix("trash:").forEach(({ key, data }) => {
      if (!data || typeof data.deletedAt !== "number" || nowMs - data.deletedAt >= TRASH_RETENTION_MS) {
        localStorage.removeItem(key);
        removed += 1;
      }
    });
    if (removed) { updateTrashBadge(); scheduleAutoGdriveBackup(); }
    return removed;
  }

  function getTrashItems() {
    return readPrefix("trash:")
      .map(({ key, data }) => ({ ...data, _key: key }))
      .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  }

  function updateTrashBadge() {
    const el = document.getElementById("trashCountBadge");
    if (!el) return;
    const next = `${readPrefix("trash:").length}건`;
    if (el.textContent !== next) { el.textContent = next; tickNumber(el); }
  }

  function trashRemainDays(item) {
    const end = (item.deletedAt || 0) + TRASH_RETENTION_MS;
    return Math.max(0, Math.ceil((end - Date.now()) / 86400000));
  }

  function renderTrash() {
    const list = document.getElementById("trashList");
    const emptyBtn = document.getElementById("trashEmptyBtn");
    if (!list) return;
    const items = getTrashItems();
    if (emptyBtn) emptyBtn.disabled = !items.length;
    if (!items.length) {
      list.innerHTML = `<div class="trash-empty-state">휴지통이 비어 있어요.<br>삭제한 일정·할 일·일기·메모가 여기에 30일간 보관돼요.</div>`;
      refreshHapticOverlays();
      return;
    }
    list.innerHTML = items.map((it) => {
      const kind = TRASH_KIND_LABEL[it.kind] ? it.kind : "note";
      const d = new Date(it.deletedAt || Date.now());
      const dstr = `${d.getMonth() + 1}월 ${d.getDate()}일 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      return `
        <div class="trash-item" data-trashid="${esc(it.id)}">
          <div>
            <div class="trash-item-top">
              <span class="trash-kind-badge trash-kind-${kind}">${TRASH_KIND_LABEL[kind]}</span>
              <span class="trash-remain">D-${trashRemainDays(it)}</span>
            </div>
            <div class="trash-item-title">${esc(it.title || "제목 없음")}</div>
            <div class="trash-item-meta">삭제 ${dstr}</div>
          </div>
          <div class="trash-item-actions">
            <button type="button" class="trash-restore-btn" data-trashrestore="${esc(it.id)}">복원</button>
            <button type="button" class="trash-purge-btn" data-trashpurge="${esc(it.id)}">영구 삭제</button>
          </div>
        </div>
      `;
    }).join("");

    list.querySelectorAll("[data-trashrestore]").forEach((btn) => {
      btn.addEventListener("click", () => restoreTrashItem(btn.dataset.trashrestore));
    });
    list.querySelectorAll("[data-trashpurge]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = getTrashItems().find((x) => x.id === btn.dataset.trashpurge);
        if (!item) return;
        openConfirmDelete({
          title: "영구 삭제할까요?",
          message: "이 항목을 영구 삭제하면 되돌릴 수 없어요.",
          confirmText: "영구 삭제",
          onConfirm: () => {
            localStorage.removeItem(`trash:${item.id}`);
            purgeExpiredTrash();
            renderTrash();
            updateTrashBadge();
            scheduleAutoGdriveBackup(); // v2.0.5: trash permanently purged
            triggerHaptic(14);
            showToast("영구 삭제했어요");
          }
        });
      });
    });
    refreshHapticOverlays();
  }

  function refreshAllDataViews() {
    renderCalendarAll();
    renderTodos();
    renderDiary();
    loadDiaryDate(document.getElementById("diaryDateInput").value || todayKey);
    renderNotes();
    updateSyncUI();
  }

  function restoreTrashItem(id, opts) {
    const raw = localStorage.getItem(`trash:${id}`);
    if (!raw) return;
    let item = null;
    try { item = JSON.parse(raw); } catch (_) { return; }
    if (!item || !item.origKey || typeof item.rawValue !== "string") return;
    if (!/^(ev|todo|diary|note):/.test(item.origKey)) return;
    localStorage.setItem(item.origKey, item.rawValue);
    localStorage.removeItem(`trash:${id}`);
    // v2.0.7: restored events/todos come back as brand-new Google items — clear the old remote id and push a create
    if (item.origKey.startsWith("ev:")) {
      try {
        const ev = JSON.parse(localStorage.getItem(item.origKey) || "null");
        if (ev && typeof ev === "object") {
          if (ev.gcalId) { delete ev.gcalId; localStorage.setItem(item.origKey, JSON.stringify(ev)); }
          syncEventToGoogle(item.origKey.slice(3));
        }
      } catch (_) {}
    } else if (item.origKey.startsWith("todo:")) {
      try {
        const td = JSON.parse(localStorage.getItem(item.origKey) || "null");
        if (td && typeof td === "object") {
          if (td.gtaskId) { delete td.gtaskId; localStorage.setItem(item.origKey, JSON.stringify(td)); }
          syncTodoToGoogle(item.origKey.slice(5));
        }
      } catch (_) {}
    }
    refreshAllDataViews();
    purgeExpiredTrash();
    renderTrash();
    updateTrashBadge();
    scheduleAutoGdriveBackup(); // v2.0.5: restored from trash
    triggerHaptic(14);
    if (!(opts && opts.silent)) showToast("복원했어요");
  }

  // v2.2.0: 삭제 되돌리기 토스트 버튼 — 휴지통 항목을 그대로 복원한다
  function trashUndo(trashId) {
    return () => {
      if (!localStorage.getItem(`trash:${trashId}`)) return;
      restoreTrashItem(trashId, { silent: true });
      undoDone("삭제를 되돌렸어요");
    };
  }

  // ===== v2.0.4: Reusable confirm-delete modal (red destructive button LEFT, 취소 RIGHT) =====
  // v2.1.22: 기본 제목 ‘삭제할까요?’ — 모든 삭제 경로가 이 확인 창을 거친다. 열 때 가벼운 햅틱.
  function openConfirmDelete(opts) {
    const o = opts || {};
    document.getElementById("confirmDeleteTitle").textContent = o.title || "삭제할까요?";
    document.getElementById("confirmDeleteSub").textContent = o.message || "삭제한 항목은 휴지통에 30일간 보관된 후 영구 삭제돼요.";
    document.getElementById("confirmDeleteOkBtn").textContent = o.confirmText || "삭제";
    confirmAction = typeof o.onConfirm === "function" ? o.onConfirm : null;
    // v2.1.25: leaveEl 이 있으면 확인 창이 닫히는 동안 항목이 부드럽게 줄어든 뒤 삭제를 실행한다
    if (confirmAction && o.leaveEl) {
      const fn = confirmAction;
      const leaveEl = o.leaveEl;
      confirmAction = () => {
        if (leaveEl && leaveEl.isConnected && !leaveEl.classList.contains("row-leaving")) {
          leaveEl.classList.add("row-leaving");
          setTimeout(fn, 190);
        } else {
          fn();
        }
      };
    }
    document.getElementById("confirmDeleteModal").classList.add("open");
    refreshHapticOverlays();
    iosHapticPulse(); // v2.1.22: 확인 창이 열릴 때 가벼운 햅틱
    triggerHaptic(8);
  }

  function closeConfirmDelete() {
    hideBackdrop(document.getElementById("confirmDeleteModal"));
    confirmAction = null;
  }

  // v2.1.22: 취소·삭제 버튼 모두 클릭 시 햅틱(오버레이 + 직접 펄스 + 진동)을 빠짐없이 울린다.
  document.getElementById("confirmDeleteCancelBtn").addEventListener("click", () => {
    iosHapticPulse();
    triggerHaptic(10);
    closeConfirmDelete();
  });
  document.getElementById("confirmDeleteOkBtn").addEventListener("click", () => {
    iosHapticPulse();
    triggerHaptic(16);
    const fn = confirmAction;
    closeConfirmDelete();
    if (fn) fn();
  });
  document.getElementById("confirmDeleteModal").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeConfirmDelete();
  });

  // App state
  const now = new Date();
  const todayKey = localDateKey(now);
  let activeTab = "calendar";
  let viewYear = now.getFullYear();
  let viewMonth = now.getMonth();
  let selectedDateKey = todayKey;
  let calView = "month"; // month | twoweek | week
  let twoWeekStartKey = "";
  let diaryEditorOpen = false;
  let diaryMenuDate = "";
  let confirmAction = null;
  let todoFilter = "all";
  let quickPrioIdx = 0;
  let selectedMood = "green";
  let editingEventId = null;
  let editingNoteId = null;
  let noteSessionPrevRaw = null; // v2.2.0: 메모 편집을 열 때의 원본 (저장 되돌리기용)
  // v2.1.25: 메모 ‘색상 포인트’ 제거로 선택 상태 변수도 삭제
  let evAllDay = false;
  let ntPinned = false;
  // v2.0.8 state
  let evPin = false;
  let evSheetReadonly = false;
  let editingOccurrenceDate = ""; // v2.0.8: when a repeating occurrence is opened for edit, save keeps the viewed date
  let diaryView = "list"; // list | mood (한눈에)
  let moodYear = now.getFullYear();
  let moodMonth = now.getMonth();
  let moodAnalysisOpen = false;
  let searchCat = "all";
  let searchQuery = "";
  try { diaryView = localStorage.getItem("cfg:diaryView") === "mood" ? "mood" : "list"; } catch (_) {}

  let appleData = {
    events: [],
    reminders: [],
    calendarSyncedAt: "",
    remindersSyncedAt: "",
    calendarStatus: "cached",
    remindersStatus: "cached"
  };

  if (window.initialData && typeof window.initialData === "object") {
    appleData = { ...appleData, ...window.initialData };
  }

  // Init static icons
  document.getElementById("prevMonthBtn").innerHTML = ICONS.chevL;
  document.getElementById("nextMonthBtn").innerHTML = ICONS.chevR;
  document.getElementById("quickTodoAddBtn").innerHTML = ICONS.plus;
  document.getElementById("fabBtn").innerHTML = ICONS.plus;
  document.getElementById("noteSearchIcon").innerHTML = ICONS.search;
  document.getElementById("trashRowIcon").innerHTML = ICONS.trash;
  // v2.0.8 icons
  const openSearchBtnEl = document.getElementById("openSearchBtn");
  if (openSearchBtnEl) openSearchBtnEl.insertAdjacentHTML("afterbegin", ICONS.search);
  // v2.1.17: 상단 백업·설정 글자 버튼 → 톱니바퀴 아이콘 (ICONS.settings 재사용)
  const syncBtnIconEl = document.getElementById("syncBtnIcon");
  if (syncBtnIconEl) syncBtnIconEl.innerHTML = ICONS.settings;
  const moodPrevEl = document.getElementById("moodPrevBtn");
  if (moodPrevEl) moodPrevEl.innerHTML = ICONS.chevL;
  const moodNextEl = document.getElementById("moodNextBtn");
  if (moodNextEl) moodNextEl.innerHTML = ICONS.chevR;
  const searchInputIconEl = document.getElementById("searchInputIcon");
  if (searchInputIconEl) searchInputIconEl.innerHTML = ICONS.search;
  const searchCloseBtnEl = document.getElementById("searchCloseBtn");
  if (searchCloseBtnEl) searchCloseBtnEl.innerHTML = ICONS.close;
  const moodChevEl = document.querySelector(".mood-analysis-chev");
  if (moodChevEl) moodChevEl.innerHTML = ICONS.chevR;
  document.querySelectorAll("[data-close]").forEach((b) => { if (b.classList.contains("icon-btn")) b.innerHTML = ICONS.close; });

  document.getElementById("dockCalendar").innerHTML = `${ICONS.calendar}<span>일정</span>`;
  document.getElementById("dockTodo").innerHTML = `${ICONS.todo}<span>할 일</span>`;
  document.getElementById("dockDiary").innerHTML = `${ICONS.diary}<span>일기</span>`;
  document.getElementById("dockNotes").innerHTML = `${ICONS.notes}<span>메모</span>`;
  // v2.1.17: 설정은 상단 톱니바퀴로 — 하단 독은 4탭(일정 · 할 일 · 일기 · 메모)

  document.getElementById("todaySubtitle").textContent = `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일 ${["일", "월", "화", "수", "목", "금", "토"][now.getDay()]}요일`;

  // Tab switching
  const TAB_ORDER = ["calendar", "todo", "diary", "notes"];
  const TAB_TITLES = { calendar: "일정", todo: "할 일", diary: "일기", notes: "메모" };

  let tabRenderRaf = 0;
  function renderTabContent(tab) {
    if (tab === "diary") renderDiary();
    if (tab === "notes") renderNotes();
    if (tab === "todo") renderTodos();
    if (tab === "calendar") renderCalendarAll();
  }

  // ===== v2.1.25: 물 흐르듯 등장하는 미세 스태거(motion-rise) =====
  // 탭·필터·보기 방식이 바뀌는 순간에만 컨테이너에 잠깐 붙였다 스스로 지운다.
  // (타이핑 검색·재렌더링에는 붙지 않으므로 입력 버벅임이 없다)
  function playRise(el, holdMs) {
    if (!el) return;
    el.classList.remove("motion-rise");
    void el.offsetWidth;
    el.classList.add("motion-rise");
    clearTimeout(el.__riseTimer);
    el.__riseTimer = setTimeout(() => el.classList.remove("motion-rise"), holdMs || 900);
  }

  function switchTab(tab) {
    activeTab = tab;
    const idx = Math.max(0, TAB_ORDER.indexOf(tab));
    // v2.1.2: 탭을 옮길 때 남아 있던 달력 슬라이드/제목 팝 애니메이션 클래스를 비운다
    // (display:none → block으로 다시 그려질 때 CSS 애니메이션이 재생되지 않도록)
    clearCalAnimClasses();
    // v2.0.10: translate3d keeps the traveling lens on the GPU compositor. The tab re-render is pushed
    // two frames out so the lens transition gets its first paint without competing with the innerHTML work.
    document.getElementById("dockLens").style.transform = `translate3d(${idx * 100}%, 0, 0)`;
    document.querySelectorAll(".dock-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll(".view-panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${tab}`));
    document.getElementById("headerTitle").textContent = TAB_TITLES[tab];
    playRise(document.getElementById(`panel-${tab}`), 1000); // v2.1.25: 탭이 바뀌면 셸 위에서 목록이 물결처럼 떠오른다

    const fab = document.getElementById("fabBtn");
    fab.classList.toggle("hidden", tab === "diary");

    try { sessionStorage.setItem("activeTab", tab); } catch (_) {}

    if (tabRenderRaf) cancelAnimationFrame(tabRenderRaf);
    tabRenderRaf = requestAnimationFrame(() => {
      tabRenderRaf = requestAnimationFrame(() => {
        tabRenderRaf = 0;
        if (activeTab === tab) renderTabContent(tab);
      });
    });
  }

  document.querySelectorAll(".dock-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  // ===== v2.0.3: Haptic feedback =====
  // Android / non-iOS: navigator.vibrate.
  // iOS 26.5+: scripted label.click() on <input type="checkbox" switch> is silent (WebKit bug 285120),
  // so ONLY a physical tap landing directly on a native switch fires the Taptic Engine.
  // On iOS we lay an invisible native switch (label.haptic-overlay) over every tappable control;
  // the tap toggles the switch (haptic) and the click bubbles to the control exactly once.
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  // v2.0.6: full Taptic coverage again — calendar dates, cards and every control get the native-switch
  // overlay; scroll gestures can never toggle them because html.is-scrolling switches overlay
  // pointer-events off mid-drag and the capture blockers below reject any trailing synthetic click.
  // (Text/date/select inputs still never receive an overlay so typing and pickers stay usable.)
  const HAPTIC_OVERLAY_SELECTOR = [
    ".dock-btn", ".fab", ".primary-btn", ".secondary-btn", ".danger-btn", ".sync-btn", ".icon-btn",
    ".sheet-nav-btn", ".sheet-delete-btn", ".subtask-add-btn", ".subtask-del", ".link-btn",
    ".cal-view-btn", ".today-pill", ".seg-btn", ".add-circle-btn", ".diary-write-toggle",
    ".diary-more-btn", ".diary-menu-item", ".confirm-danger-btn", ".confirm-cancel-btn", ".trash-restore-btn",
    ".trash-purge-btn", ".trash-empty-btn", ".check-ring", ".mini-del-btn",
    ".mood-btn", ".sec-add-btn", ".cat-chip", ".toggle",
    ".ios-switch", ".prio-cycle-btn",
    // v2.0.10: date tiles (.day-cell, .week-day-tile, .mood-day) are deliberately NOT covered anymore —
    // the native switch input swallowed vertical scroll gestures on iOS. Scrolling wins; tiles use tap-only guard.
    // v2.1.3: .dday-card 는 햅틱 오버레이 제외 — 카드 위를 가로로 쓸 때 iOS 네이티브 switch 입력이
    //   가로 스크롤 제스처를 가로채 D-Day 스트립이 좌우로 스크롤되지 않던 원인. 카드 탭 햅틱은
    //   탭 가드 + iosHapticPulse/triggerHaptic(click)으로 처리하고, 핀 버튼(.dday-pin-toggle)만 오버레이 유지.
    // v2.1.24: .note-card 는 햅틱 오버레이에서 제외 — 카드 위 어디서든 쓸어내리면 세로 스크롤이 바로 인식되도록
    //   (네이티브 switch 입력이 세로 팬을 가로채던 문제). 카드 탭 햅틱은 #notesGrid 탭 가드 + iosHapticPulse() 로 처리한다.
    ".event-card", ".todo-body",
    ".diary-entry-card", ".tl-card",
    ".search-open-btn", ".search-chip", ".search-result", ".search-close-btn",
    ".mood-nav-btn", ".mood-analysis-toggle", ".mood-total", ".dday-sort-btn", ".dday-pin-toggle",
    ".notes-sort-btn", ".notes-sort-opt", ".folder-add-btn", ".folder-chip",
    // v2.0.11: 토글 블록 + 카드 내 토글 미리보기 + 메모 컨텍스트 메뉴
    ".note-mini-toggle-head", ".note-toggle-add", ".note-toggle-chev", ".note-card-more",
    ".note-ctx-item", ".note-ctx-folder", ".note-ctx-back",
    // v2.1.0: 애플 메모 스타일 편집기 버튼
    ".note-round-btn", ".note-tool-btn",
    // v2.1.14: 하단 도구 바 플로팅 팝오버 항목
    ".note-tool-pop-item",
    // v2.1.15: 키보드 포맷 바 버튼
    ".note-kbd-btn", ".note-kbd-hide"
    // v2.1.21: .font-option 은 햅틱 오버레이에서 제외(NO_HAPTIC_OVERLAY_SELECTOR) — 행 위 세로 드래그가 스크롤을 막던 문제
  ].join(",");
  // Never lay a native-switch overlay over scrollable grid cells or full-row list items.
  // v2.1.21: 설정 시트 본문(#syncSheet .settings-body)의 전체 폭 목록 행(.font-option · .theme-card · button.settings-row)도 제외.
  //   그 위에 네이티브 switch 오버레이(input)를 깔면 iOS WebKit 이 행에서 시작한 세로 드래그를 가로채 스크롤이 안 된다(v2.0.10 날짜 타일과 같은 원인).
  //   대신 목록 탭 가드 + 클릭 핸들러의 iosHapticPulse() 로 탭 햅틱을 처리한다.
  // v2.2.1: 폰트 카드 행(.font-card-btn)도 같은 이유로 제외 — 탭 시 iosHapticPulse() + triggerHaptic()
  const NO_HAPTIC_OVERLAY_SELECTOR = ".day-cell, .week-day-tile, .mood-day, .font-option, .theme-card, .font-card-btn, button.settings-row";

  let lastHapticAt = 0;
  function triggerHaptic(pattern = 10) {
    const now = Date.now();
    if (now - lastHapticAt < 35) return; // 35ms 디바운스
    lastHapticAt = now;
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch (_) {}
  }

  // v2.1.0: iOS 네이티브 switch 햅틱 트릭 — 숨김 switch 를 "진짜 사용자 제스처"(click/pointerup) 안에서 토글한다.
  // iOS 26.5+ WebKit(285120)은 스크립트 click()의 Taptic 을 막지만, 그 이전 iOS 와 Android 진동은 이 경로로도 울린다.
  // (setTimeout 내부에서 부르면 사용자 제스처가 아니므로 울리지 않음 → 반드시 제스처 핸들러 안에서만 호출)
  function iosHapticPulse() {
    // v2.1.1: label[for] 안에 든 숨김 switch 를 누른다(라벨 활성화 → switch 토글).
    // 같은 사용자 제스처(pointerdown/pointerup/click) 안에서 "동기적으로" 불러야 Taptic 이 울린다.
    // v2.1.16: 라벨 활성화가 숨김 switch 로 포커스를 옮기므로, 직전 포커스(입력칸·커서)를 그대로 되돌린다.
    //   → 토글 추가 직후 토글 제목에 포커스 + 키보드 유지, Backspace 후 토글 본문 포커스 유지.
    try {
      const prev = document.activeElement;
      const lbl = document.getElementById("iosHapticPulseLabel");
      if (lbl && typeof lbl.click === "function") lbl.click();
      else {
        const el = document.getElementById("iosHapticPulse");
        if (el) el.click();
      }
      if (prev && prev !== document.body && prev !== document.activeElement && document.contains(prev) && typeof prev.focus === "function") {
        const ss = prev.selectionStart;
        const se = prev.selectionEnd;
        try { prev.focus({ preventScroll: true }); } catch (_) { try { prev.focus(); } catch (_) {} }
        if (typeof ss === "number" && typeof prev.setSelectionRange === "function") {
          try { prev.setSelectionRange(ss, se); } catch (_) {}
        }
      }
    } catch (_) {}
  }

  function attachHapticOverlay(el) {
    if (!el || el.disabled || el.getAttribute("aria-disabled") === "true") return;
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return;
    if (el.classList.contains("apple")) return; // non-interactive apple-sourced check ring
    if (el.matches && el.matches(NO_HAPTIC_OVERLAY_SELECTOR)) return; // v2.0.10: scroll-safe date tiles
    for (let i = 0; i < el.children.length; i++) {
      if (el.children[i].classList && el.children[i].classList.contains("haptic-overlay")) return;
    }
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    const lbl = document.createElement("label");
    lbl.className = "haptic-overlay";
    lbl.setAttribute("aria-hidden", "true");
    const inp = document.createElement("input");
    inp.type = "checkbox";
    inp.setAttribute("switch", "");
    inp.tabIndex = -1;
    inp.setAttribute("aria-hidden", "true");
    lbl.appendChild(inp);
    el.appendChild(lbl);
  }

  function refreshHapticOverlays(force) {
    if (!isIOS && !force) return; // non-iOS browsers never get the overlay
    document.querySelectorAll(HAPTIC_OVERLAY_SELECTOR).forEach(attachHapticOverlay);
  }

  // ===== v2.0.5: Strict tap-only guard on calendar date grids =====
  // A gesture that moves more than 8px is a scroll or swipe, never a date selection. We track the
  // start point on touchstart/pointerdown, flag `moved` once past the slop, and after touchend/
  // pointerup ignore any trailing synthetic click for 350ms. A fresh, stationary tap clears the
  // ignore window at its own touchend, so rapid tap-after-scroll still works.
  const TAP_SLOP_PX = 8;
  const TAP_DRAG_IGNORE_MS = 350;
  const tapGuard = { active: false, startX: 0, startY: 0, moved: false, ignoreClickUntil: 0 };
  let tapGuardTouchDriving = false;

  function tapGuardStart(x, y) {
    tapGuard.active = true;
    tapGuard.startX = x;
    tapGuard.startY = y;
    tapGuard.moved = false;
  }

  function tapGuardMove(x, y) {
    if (!tapGuard.active || tapGuard.moved) return;
    if (Math.hypot(x - tapGuard.startX, y - tapGuard.startY) > TAP_SLOP_PX) tapGuard.moved = true;
  }

  function tapGuardEnd() {
    if (!tapGuard.active) return;
    tapGuard.active = false;
    if (tapGuard.moved) {
      tapGuard.ignoreClickUntil = performance.now() + TAP_DRAG_IGNORE_MS;
    } else {
      tapGuard.ignoreClickUntil = 0; // clean tap: let its click through
    }
    tapGuard.moved = false;
  }

  function tapGuardAbort() {
    // Browser took over the gesture (scroll started / pointercancelled) — suppress its trailing click.
    tapGuard.active = false;
    tapGuard.moved = false;
    tapGuard.ignoreClickUntil = performance.now() + TAP_DRAG_IGNORE_MS;
  }

  function isTapGuardBlocking() {
    if (tapGuard.active && tapGuard.moved) return true;
    return performance.now() < tapGuard.ignoreClickUntil;
  }

  function bindTapOnlyGuard(el) {
    if (!el || el.dataset.tapGuardBound === "1") return;
    el.dataset.tapGuardBound = "1";
    el.addEventListener("touchstart", (e) => {
      if (e.touches && e.touches.length === 1) {
        tapGuardTouchDriving = true;
        if (!tapGuard.active) tapGuardStart(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true, capture: true });
    el.addEventListener("touchmove", (e) => {
      if (e.touches && e.touches.length === 1) tapGuardMove(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true, capture: true });
    el.addEventListener("touchend", () => {
      tapGuardTouchDriving = false;
      tapGuardEnd(); // arms the 350ms ignore window right at finger lift (after long scrolls too)
    }, { passive: true, capture: true });
    el.addEventListener("touchcancel", () => {
      tapGuardTouchDriving = false;
      tapGuardAbort();
    }, { passive: true, capture: true });
    // Pointer events mirror touch on Safari/Chrome; mouse pointers are excluded so desktop clicks work.
    el.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" || tapGuard.active) return;
      tapGuardStart(e.clientX, e.clientY);
    }, { passive: true, capture: true });
    el.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse") return;
      tapGuardMove(e.clientX, e.clientY);
    }, { passive: true, capture: true });
    el.addEventListener("pointerup", (e) => {
      if (e.pointerType === "mouse" || tapGuardTouchDriving) return; // touch path closes on touchend
      tapGuardEnd();
    }, { passive: true, capture: true });
    el.addEventListener("pointercancel", (e) => {
      if (e.pointerType === "mouse") return;
      if (tapGuardTouchDriving) {
        // Safari cancels pointer events when scrolling starts, but touch events continue.
        // Flag the gesture as a drag now and let touchend arm the ignore window at lift time.
        if (tapGuard.active) tapGuard.moved = true;
      } else {
        tapGuardAbort();
      }
    }, { passive: true, capture: true });
  }

  ["calGrid", "twoWeekGrid", "weekStrip"].forEach((id) => bindTapOnlyGuard(document.getElementById(id)));
  // v2.0.9: "한눈에" 탭도 캘린더와 같은 strict tap-only guard — 쓸어 올리면 스크롤만, 톡 눌러야만 연다.
  ["moodGrid", "moodSummary"].forEach((id) => bindTapOnlyGuard(document.getElementById(id)));
  bindTapOnlyGuard(document.querySelector(".mood-cal-card"));
  // v2.1.3: D-Day 가로 스트립 · 메모 폴더 칩 바 — 가로 드래그(스크롤)가 탭으로 오선택되지 않게 탭 가드
  ["ddayStrip", "noteFolderBar"].forEach((id) => bindTapOnlyGuard(document.getElementById(id)));
  // v2.1.21: 설정 시트 스크롤 본문 — 폰트·테마·휴지통 행 위 세로 드래그 끝의 클릭을 탭으로 오인하지 않게
  bindTapOnlyGuard(document.getElementById("settingsBody"));
  // v2.1.24: 메모 목록 — 카드 위에서 시작한 세로 스크롤 드래그 끝의 클릭이 메모를 열지 않게(탭만 열기)
  bindTapOnlyGuard(document.getElementById("notesGrid"));

  // ===== v2.0.6: Global touch-scroll guard for every haptic overlay =====
  // Any finger movement beyond 8px marks the page as scrolling (html.is-scrolling), and the CSS rule
  // `html.is-scrolling .haptic-overlay { pointer-events: none !important }` switches every native
  // switch off while the finger drags. The flag stays for 140ms after lift so a trailing synthetic
  // click from the same gesture is swallowed by the capture listeners below.
  const SCROLL_SLOP_PX = 8;
  const SCROLL_RELEASE_MS = 140;
  let scrollGuardStart = null;
  let scrollGuardTimer = 0;
  function isScrollingNow() {
    return document.documentElement.classList.contains("is-scrolling");
  }
  function clearScrollGuardSoon(ms) {
    clearTimeout(scrollGuardTimer);
    scrollGuardTimer = setTimeout(() => document.documentElement.classList.remove("is-scrolling"), ms);
  }
  document.addEventListener("touchstart", (e) => {
    if (!e.touches || e.touches.length !== 1) return;
    scrollGuardStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    clearTimeout(scrollGuardTimer);
    document.documentElement.classList.remove("is-scrolling");
  }, { passive: true, capture: true });
  document.addEventListener("touchmove", (e) => {
    if (!scrollGuardStart || !e.touches || e.touches.length !== 1) return;
    if (!isScrollingNow() && Math.hypot(e.touches[0].clientX - scrollGuardStart.x, e.touches[0].clientY - scrollGuardStart.y) > SCROLL_SLOP_PX) {
      document.documentElement.classList.add("is-scrolling");
    }
  }, { passive: true, capture: true });
  document.addEventListener("touchend", () => {
    scrollGuardStart = null;
    if (isScrollingNow()) clearScrollGuardSoon(SCROLL_RELEASE_MS);
  }, { passive: true, capture: true });
  document.addEventListener("touchcancel", () => {
    scrollGuardStart = null;
    document.documentElement.classList.add("is-scrolling");
    clearScrollGuardSoon(SCROLL_RELEASE_MS + 60);
  }, { passive: true, capture: true });

  function isOverlayGestureBlocked(e) {
    if (isScrollingNow()) return true;
    const ov = e.target && e.target.closest ? e.target.closest(".haptic-overlay") : null;
    const host = ov && ov.parentElement;
    if (host && host.closest && host.closest("#calGrid, #twoWeekGrid, #weekStrip, #moodGrid, #moodSummary, .mood-cal-card, #ddayStrip, #noteFolderBar")) return isTapGuardBlocking();
    return false;
  }
  // Capture phase: runs before any card/cell/button handler, so a scroll-released switch click dies here.
  document.addEventListener("click", (e) => {
    if (!e.target || !e.target.closest || !e.target.closest(".haptic-overlay")) return;
    if (isOverlayGestureBlocked(e)) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener("change", (e) => {
    if (!e.target || !e.target.closest || !e.target.closest(".haptic-overlay")) return;
    if (isOverlayGestureBlocked(e)) {
      e.target.checked = !e.target.checked;
      e.stopPropagation();
      e.stopImmediatePropagation();
    }
  }, true);

  // Global micro-haptic on interactive taps (Android vibrate; iOS haptic comes from the direct-tap switch)
  document.addEventListener("click", (e) => {
    if (!e.target || !e.target.closest) return;
    if (e.target.closest(".haptic-overlay")) return;
    const t = e.target.closest("button, a, .day-cell, .week-day-tile, .dday-card, .event-card, .todo-card, .note-card, .mood-btn, .dock-btn, summary, input[type=\"checkbox\"]");
    if (t) triggerHaptic(8);
  });

  // Standalone Backup & Settings helpers (no Pickle/Apple copy)
  function getBackupPayload() {
    const items = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (/^(ev|todo|diary|note):/.test(k) || k === "cfg:noteFolders" || k === "cfg:noteSort")) {
        items[k] = localStorage.getItem(k);
      }
    }
    return { app: "schedule", version: "1.1.0", exportedAt: new Date().toISOString(), items };
  }

  // ===== v2.1.13: 내용 기반 중복 제거 복원(merge only missing) =====
  // 새로 설치한 기기가 Google Calendar/Tasks에서 먼저 pull 하면 일정·할 일이 ev:gc_<id> /
  // todo:gt_<id> 키로 저장되는데, 이전 버전 백업에는 원래 로컬 키(ev:<oldId>)로 들어 있어
  // 같은 항목이 두 개로 복제됐다. 그래서 키뿐 아니라 gcalId/gtaskId 와 정규화한 내용
  // (제목·날짜·시간 등)으로 중복을 판별해 없는 항목만 안전하게 추가한다.
  function restoreNormTitle(v) {
    return String(v == null ? "" : v).trim().toLowerCase();
  }

  function restoreStoredRawIsBlank(raw) {
    if (raw == null) return true;
    const text = String(raw).trim();
    if (!text) return true;
    try {
      const parsed = JSON.parse(text);
      if (parsed == null) return true;
      if (typeof parsed === "object" && !Array.isArray(parsed)) {
        const keys = Object.keys(parsed);
        if (!keys.length) return true;
        // 껍데기 객체(값이 모두 빈 문자열·null·빈 배열)도 빈 값으로 본다.
        return keys.every((k) => {
          const x = parsed[k];
          return x == null || x === "" || x === false || (Array.isArray(x) && !x.length);
        });
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  function restoreParseObject(raw) {
    if (raw == null) return null;
    try {
      const v = JSON.parse(raw);
      return v && typeof v === "object" && !Array.isArray(v) ? v : null;
    } catch (_) { return null; }
  }

  function restoreEventHasContent(ev) {
    if (!ev || typeof ev !== "object") return false;
    return !!(restoreNormTitle(ev.title) || String(ev.startDate == null ? "" : ev.startDate).trim() || ev.gcalId);
  }

  function restoreEventSignature(ev) {
    if (!ev || typeof ev !== "object") return "";
    const allDay = !!ev.all_day;
    const startDate = String(ev.startDate == null ? "" : ev.startDate);
    const endDate = String(ev.endDate == null ? startDate : ev.endDate);
    return JSON.stringify([
      restoreNormTitle(ev.title),
      startDate,
      endDate,
      allDay,
      allDay ? "" : String(ev.startTime == null ? "" : ev.startTime),
      allDay ? "" : String(ev.endTime == null ? "" : ev.endTime)
    ]);
  }

  function restoreTodoHasContent(td) {
    if (!td || typeof td !== "object") return false;
    return !!(restoreNormTitle(td.title) || String(td.due == null ? "" : td.due).trim() || td.gtaskId);
  }

  function restoreTodoSignature(td) {
    if (!td || typeof td !== "object") return "";
    return JSON.stringify([
      restoreNormTitle(td.title),
      String(td.due == null ? "" : td.due),
      String(td.dueTime == null ? "" : td.dueTime)
    ]);
  }

  function restoreNoteHasContent(note) {
    if (!note || typeof note !== "object") return false;
    return !!(restoreNormTitle(note.title) || String(note.body == null ? "" : note.body).trim());
  }

  function restoreNoteSignature(note) {
    if (!note || typeof note !== "object") return "";
    return JSON.stringify([
      restoreNormTitle(note.title),
      String(note.body == null ? "" : note.body)
    ]);
  }

  function restoreDiaryHasContent(d) {
    if (!d || typeof d !== "object") return false;
    return !!(String(d.title == null ? "" : d.title).trim()
      || String(d.body == null ? "" : d.body).trim()
      || d.mood);
  }

  // 기존 항목이 중복이라 건너뛸 때도 gcalId/gtaskId 연결은 잃지 않게 한다.
  // · 기존에 id가 있으면 그대로 보존
  // · 기존엔 없고 백업에만 있으면 기존 항목에 붙여 둔다(다음 동기화에서 또 올라가 중복 생성되는 것 방지)
  function restoreKeepLinkOnExisting(existingKey, existingObj, field, incomingObj) {
    if (!existingObj || typeof existingObj !== "object" || !incomingObj || typeof incomingObj !== "object") return;
    const incomingId = incomingObj[field];
    if (incomingId && !existingObj[field]) {
      existingObj[field] = incomingId;
      try { localStorage.setItem(existingKey, JSON.stringify(existingObj)); } catch (_) {}
    }
  }

  function formatRestoreFeedback(stats) {
    const s = stats || {};
    const added = Number(s.added) || 0;
    const skipped = Number(s.skipped) || 0;
    if (added > 0) return `새 항목 ${added}개만 추가했어요 (중복 ${skipped}개 건너뜀)`;
    if (skipped > 0) return `추가할 새 항목이 없어요 (중복 ${skipped}개 건너뜀)`;
    return "추가할 새 항목이 없어요";
  }

  // payload: { items: { "ev:...": "{...}", ... } }
  // opts.mergeOnly === true → 이미 있는 항목(같은 키·같은 링크 ID·같은 내용)은 건너뛰고 없는 것만 추가
  // opts.mergeOnly !== true → 같은 키는 백업 내용으로 덮어쓰되, 다른 키의 내용 중복은 만들지 않는다
  // 반환: { added, skipped, overwritten, foldersAdded }
  function applyBackupPayload(payload, opts = {}) {
    if (!payload || typeof payload.items !== "object" || payload.items === null) throw new Error("잘못된 백업 파일이에요");
    const o = opts || {};
    const mergeOnly = o.mergeOnly === true;
    const stats = { added: 0, skipped: 0, overwritten: 0, foldersAdded: 0 };

    // 기존(localStorage) 항목 인덱스 — 링크 ID·내용 시그니처 → 키
    const evByGcalId = new Map();
    const evBySig = new Map();
    const todoByGtaskId = new Map();
    const todoBySig = new Map();
    const noteBySig = new Map();

    function indexEvent(key, data) {
      if (!restoreEventHasContent(data)) return;
      if (data.gcalId && !evByGcalId.has(String(data.gcalId))) evByGcalId.set(String(data.gcalId), key);
      const sig = restoreEventSignature(data);
      if (sig && !evBySig.has(sig)) evBySig.set(sig, key);
    }
    function indexTodo(key, data) {
      if (!restoreTodoHasContent(data)) return;
      if (data.gtaskId && !todoByGtaskId.has(String(data.gtaskId))) todoByGtaskId.set(String(data.gtaskId), key);
      const sig = restoreTodoSignature(data);
      if (sig && !todoBySig.has(sig)) todoBySig.set(sig, key);
    }
    function indexNote(key, data) {
      if (!restoreNoteHasContent(data)) return;
      const sig = restoreNoteSignature(data);
      if (sig && !noteBySig.has(sig)) noteBySig.set(sig, key);
    }

    readPrefix("ev:").forEach(({ key, data }) => indexEvent(key, data));
    readPrefix("todo:").forEach(({ key, data }) => indexTodo(key, data));
    readPrefix("note:").forEach(({ key, data }) => indexNote(key, data));

    Object.entries(payload.items).forEach(([k, v]) => {
      if (typeof v !== "string") return;

      // ----- cfg:noteFolders — 기존 폴더 보존 + 백업에만 있는 폴더를 id/name 기준 중복 없이 병합 -----
      if (k === "cfg:noteFolders") {
        let incoming = [];
        try { incoming = JSON.parse(v); } catch (_) { incoming = []; }
        if (!Array.isArray(incoming)) return;
        let existing = [];
        try { existing = JSON.parse(localStorage.getItem(k) || "[]"); } catch (_) { existing = []; }
        if (!Array.isArray(existing)) existing = [];
        const cur = existing
          .filter((f) => f && typeof f.id === "string" && typeof f.name === "string")
          .map((f) => ({ ...f }));
        const ids = new Set(cur.map((f) => f.id));
        const names = new Set(cur.map((f) => restoreNormTitle(f.name)));
        let maxOrder = cur.reduce((m, f) => Math.max(m, Number(f.order) || 0), 0);
        let addedFolders = 0;
        incoming.forEach((f) => {
          if (!f || typeof f.id !== "string" || typeof f.name !== "string") return;
          const nm = restoreNormTitle(f.name);
          if (ids.has(f.id) || names.has(nm)) return; // 같은 id 또는 같은 이름이면 중복
          const next = { ...f };
          if (next.order == null) next.order = ++maxOrder;
          cur.push(next);
          ids.add(f.id);
          names.add(nm);
          addedFolders += 1;
        });
        if (addedFolders > 0) {
          localStorage.setItem(k, JSON.stringify(cur));
          stats.foldersAdded += addedFolders;
        }
        return;
      }

      // ----- cfg:noteSort — mergeOnly 면 기존 설정을 보존하고 비어 있을 때만 채운다 -----
      if (k === "cfg:noteSort") {
        const curSort = localStorage.getItem(k);
        if (mergeOnly) {
          if (!curSort) localStorage.setItem(k, v);
        } else {
          localStorage.setItem(k, v);
        }
        return;
      }

      // ----- ev: 일정 -----
      if (k.startsWith("ev:")) {
        const existingRaw = localStorage.getItem(k);
        const existingBlank = restoreStoredRawIsBlank(existingRaw);
        const incoming = restoreParseObject(v);

        // 1) 같은 키에 이미 내용이 있음
        if (existingRaw != null && !existingBlank) {
          if (mergeOnly) {
            restoreKeepLinkOnExisting(k, restoreParseObject(existingRaw), "gcalId", incoming);
            stats.skipped += 1;
            return;
          }
          // 기본 복원: 같은 키는 백업 내용으로 덮어쓰되 기존 gcalId 연결은 보존한다.
          const prevObj = restoreParseObject(existingRaw);
          if (incoming) {
            const nextObj = { ...incoming };
            if (prevObj && prevObj.gcalId && !nextObj.gcalId) nextObj.gcalId = prevObj.gcalId;
            localStorage.setItem(k, JSON.stringify(nextObj));
            indexEvent(k, nextObj);
          } else {
            localStorage.setItem(k, v);
          }
          stats.overwritten += 1;
          stats.added += 1;
          return;
        }

        // 2) 키가 없거나 빈 값 → 다른 키에 같은 일정이 있는지 확인 (gcalId 또는 내용 시그니처)
        if (incoming) {
          const gcalId = incoming.gcalId ? String(incoming.gcalId) : "";
          const sig = restoreEventHasContent(incoming) ? restoreEventSignature(incoming) : "";
          const dupKey = (gcalId && evByGcalId.get(gcalId)) || (sig && evBySig.get(sig)) || null;
          if (dupKey && dupKey !== k) {
            restoreKeepLinkOnExisting(dupKey, restoreParseObject(localStorage.getItem(dupKey)), "gcalId", incoming);
            stats.skipped += 1;
            return;
          }
          localStorage.setItem(k, JSON.stringify(incoming));
          indexEvent(k, incoming);
          stats.added += 1;
          return;
        }

        // 해석할 수 없는 값이면 예전처럼 그대로 저장
        localStorage.setItem(k, v);
        stats.added += 1;
        return;
      }

      // ----- todo: 할 일 -----
      if (k.startsWith("todo:")) {
        const existingRaw = localStorage.getItem(k);
        const existingBlank = restoreStoredRawIsBlank(existingRaw);
        const incoming = restoreParseObject(v);

        if (existingRaw != null && !existingBlank) {
          if (mergeOnly) {
            restoreKeepLinkOnExisting(k, restoreParseObject(existingRaw), "gtaskId", incoming);
            stats.skipped += 1;
            return;
          }
          const prevObj = restoreParseObject(existingRaw);
          if (incoming) {
            const nextObj = { ...incoming };
            if (prevObj && prevObj.gtaskId && !nextObj.gtaskId) nextObj.gtaskId = prevObj.gtaskId;
            localStorage.setItem(k, JSON.stringify(nextObj));
            indexTodo(k, nextObj);
          } else {
            localStorage.setItem(k, v);
          }
          stats.overwritten += 1;
          stats.added += 1;
          return;
        }

        if (incoming) {
          const gtaskId = incoming.gtaskId ? String(incoming.gtaskId) : "";
          const sig = restoreTodoHasContent(incoming) ? restoreTodoSignature(incoming) : "";
          const dupKey = (gtaskId && todoByGtaskId.get(gtaskId)) || (sig && todoBySig.get(sig)) || null;
          if (dupKey && dupKey !== k) {
            restoreKeepLinkOnExisting(dupKey, restoreParseObject(localStorage.getItem(dupKey)), "gtaskId", incoming);
            stats.skipped += 1;
            return;
          }
          localStorage.setItem(k, JSON.stringify(incoming));
          indexTodo(k, incoming);
          stats.added += 1;
          return;
        }

        localStorage.setItem(k, v);
        stats.added += 1;
        return;
      }

      // ----- diary: 일기 — 같은 날짜(diary:YYYY-MM-DD)에 이미 내용(title/body/mood)이 있으면 건너뜀 -----
      if (k.startsWith("diary:")) {
        const existingRaw = localStorage.getItem(k);
        const existing = restoreParseObject(existingRaw);
        const hasExisting = existingRaw != null && !restoreStoredRawIsBlank(existingRaw) && restoreDiaryHasContent(existing);
        if (hasExisting && mergeOnly) {
          stats.skipped += 1;
          return;
        }
        if (hasExisting && !mergeOnly) stats.overwritten += 1;
        localStorage.setItem(k, v);
        stats.added += 1;
        return;
      }

      // ----- note: 메모 — 같은 키 또는 정규화 title + body 완전 일치면 건너뜀 -----
      if (k.startsWith("note:")) {
        const existingRaw = localStorage.getItem(k);
        const existingBlank = restoreStoredRawIsBlank(existingRaw);
        const incoming = restoreParseObject(v);

        if (existingRaw != null && !existingBlank) {
          if (mergeOnly) {
            stats.skipped += 1;
            return;
          }
          if (incoming) {
            localStorage.setItem(k, JSON.stringify(incoming));
            indexNote(k, incoming);
          } else {
            localStorage.setItem(k, v);
          }
          stats.overwritten += 1;
          stats.added += 1;
          return;
        }

        if (incoming) {
          // 제목·본문이 모두 비어 있는 체크리스트 메모는 서로 다른 메모일 수 있으므로 내용 중복 판정에서 뺀다.
          const sig = restoreNoteHasContent(incoming) ? restoreNoteSignature(incoming) : "";
          const dupKey = sig ? noteBySig.get(sig) : null;
          if (dupKey && dupKey !== k) {
            stats.skipped += 1;
            return;
          }
          localStorage.setItem(k, JSON.stringify(incoming));
          indexNote(k, incoming);
          stats.added += 1;
          return;
        }

        localStorage.setItem(k, v);
        stats.added += 1;
        return;
      }
    });

    renderCalendarAll();
    renderTodos();
    loadDiaryDate(document.getElementById("diaryDateInput").value || todayKey);
    renderDiary();
    renderNotes();
    updateSyncUI();
    return stats;
  }

  function updateSyncUI() {
    const evs = readPrefix("ev:").length;
    const todos = readPrefix("todo:").length;
    const diaries = readPrefix("diary:").length;
    const notes = readPrefix("note:").length;
    const sum = document.getElementById("backupSummaryText");
    if (sum) sum.textContent = `일정 ${evs}건 · 할 일 ${todos}건 · 일기 ${diaries}건 · 메모 ${notes}건`;
    // v2.1.4: 내 데이터 4칸 컴팩트 그리드 숫자 갱신
    const counts = { dataCountEv: evs, dataCountTodo: todos, dataCountDiary: diaries, dataCountNote: notes };
    Object.keys(counts).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(counts[id]);
    });
    updateGdriveUI();
  }

  // ===== v2.0.3: Google Drive connection state persistence (fixes stuck '미연결' badge) =====
  function formatBackupStamp(d) {
    try {
      return d.toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
    } catch (_) {
      return d.toLocaleString("ko-KR");
    }
  }

  function updateGdriveUI() {
    const connected = localStorage.getItem("cfg:gdriveConnected") === "1";
    const last = localStorage.getItem("cfg:gdriveLastBackup") || "";
    // v2.1.4: 토큰(약 1시간)이 만료됐는데도 '연결됨'으로 보이면 자동 백업이 조용히 멈춘 걸 놓친다.
    // cfg:gdriveConnected 기록이 있어도 유효 토큰이 없으면 '만료됨'(중립/주의)으로 정직하게 표시.
    // v2.1.7: Cloudflare Worker 세션이 있으면 1시간 만료와 무관하게 자동 갱신되므로 '상시 연결됨'으로 표시.
    const hasWorkerSession = connected && isWorkerConnected();
    const tokenValid = connected && (!!getValidGdriveToken() || hasWorkerSession);
    const expired = connected && !tokenValid;
    const badge = document.getElementById("authBadge");
    const badgeText = document.getElementById("authBadgeText");
    if (badge) {
      badge.classList.toggle("on", connected && tokenValid);
      badge.classList.toggle("warn", expired);
      badge.classList.toggle("off", !connected);
    }
    if (badgeText) badgeText.textContent = !connected ? "미연결" : (hasWorkerSession ? "상시 연결됨" : (tokenValid ? "연결됨" : "만료됨"));
    const expireHint = document.getElementById("gdriveExpireHint");
    if (expireHint) expireHint.style.display = expired ? "block" : "none";
    const lastEl = document.getElementById("gdriveLastBackup");
    if (lastEl) {
      if (last) {
        lastEl.textContent = `최근 백업 ${last}`;
        lastEl.style.display = "block";
      } else {
        lastEl.textContent = "";
        lastEl.style.display = "none";
      }
    }
    const unl = document.getElementById("gdriveUnlinkBtn");
    if (unl) unl.style.display = connected ? "block" : "none";
    updateGdriveAutoUI();
    updateGoogleSyncUI(); // v2.0.7: Calendar / Tasks toggles + scope-upgrade hint
    updateCloudBackupUI(); // v2.2.0: Cloudflare 이중 백업 배지
  }

  function setGdriveConnected(on) {
    if (on) {
      localStorage.setItem("cfg:gdriveConnected", "1");
    } else {
      localStorage.removeItem("cfg:gdriveConnected");
      localStorage.removeItem("cfg:gdriveLastBackup");
      localStorage.removeItem("cfg:googleScopeVer"); // v2.0.7: unlink also forgets the scope grant so next connect re-consents
      localStorage.removeItem(GDRIVE_SESSION_KEY); // v2.1.7: unlink also forgets the Worker session
      clearGdriveTokenCache(); // v2.0.5: disconnect also drops the cached access token
    }
    updateGdriveUI();
  }

  function markGdriveBackup(date) {
    localStorage.setItem("cfg:gdriveLastBackup", formatBackupStamp(date || new Date()));
    setGdriveConnected(true);
  }

  // Events helpers
  function getAllEvents() {
    const apple = (appleData.events || []).map((ev) => ({
      ...ev,
      source: "apple",
      startKey: parseDateKey(ev.start),
      endKey: parseDateKey(ev.end || ev.start),
      startTime: ev.all_day ? "" : parseTimeHM(ev.start),
      endTime: ev.all_day ? "" : parseTimeHM(ev.end)
    }));
    const local = readPrefix("ev:").map(({ key, data }) => ({
      ...data,
      event_id: key.slice(3),
      source: "local",
      startKey: parseDateKey(data.startDate),
      endKey: parseDateKey(data.endDate || data.startDate),
      startTime: data.all_day ? "" : (data.startTime || ""),
      endTime: data.all_day ? "" : (data.endTime || "")
    }));
    return [...apple, ...local];
  }

  // v2.0.8: event repeat engine — occurrences are expanded only for the visible date range
  const EVENT_REPEAT_LABEL = { daily: "매일", weekly: "매주", monthly: "매월", yearly: "매년" };

  function daysBetweenKeys(a, b) {
    const [ay, am, ad] = a.split("-").map(Number);
    const [by, bm, bd] = b.split("-").map(Number);
    return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
  }

  function addMonthsClampedKey(baseKey, months) {
    const [y, m, d] = baseKey.split("-").map(Number);
    const total = (m - 1) + months;
    const y2 = y + Math.floor(total / 12);
    const m2 = ((total % 12) + 12) % 12;
    const last = new Date(y2, m2 + 1, 0).getDate();
    return localDateKey(new Date(y2, m2, Math.min(d, last)));
  }

  function addYearsKey(baseKey, years) {
    const [y, m, d] = baseKey.split("-").map(Number);
    const last = new Date(y + years, m, 0).getDate();
    return localDateKey(new Date(y + years, m - 1, Math.min(d, last)));
  }

  // Events whose start..end overlaps [fromKey, toKey]. Repeating events yield one occurrence per matching start date.
  function expandEventsInRange(all, fromKey, toKey) {
    if (!Array.isArray(all) || !all.length || !fromKey || !toKey) return [];
    const out = [];
    all.forEach((ev) => {
      const rep = ev.repeat && EVENT_REPEAT_LABEL[ev.repeat] ? ev.repeat : "";
      if (!rep) {
        if (ev.startKey <= toKey && ev.endKey >= fromKey) out.push(ev);
        return;
      }
      const baseStart = ev.startKey;
      if (!baseStart) return;
      const duration = Math.max(0, daysBetweenKeys(baseStart, ev.endKey || baseStart));
      const until = ev.repeatUntil || "";
      const earliest = addDaysKey(fromKey, -duration);
      const pushOcc = (occStart) => {
        if (occStart < baseStart) return false;
        if (until && occStart > until) return false;
        const occEnd = addDaysKey(occStart, duration);
        if (occEnd < fromKey || occStart > toKey) return true;
        out.push({
          ...ev,
          startKey: occStart,
          endKey: occEnd,
          isOccurrence: true,
          occurrenceStart: occStart,
          occurrenceKey: `${ev.event_id}@${occStart}`
        });
        return true;
      };
      if (rep === "daily" || rep === "weekly") {
        const step = rep === "daily" ? 1 : 7;
        const diffEarliest = daysBetweenKeys(baseStart, earliest);
        let k = diffEarliest > 0 ? Math.floor(diffEarliest / step) : 0;
        if (k < 0) k = 0;
        let occ = addDaysKey(baseStart, k * step);
        for (let guard = 0; occ <= toKey && guard < 800; guard++) {
          if (occ >= earliest) { if (!pushOcc(occ)) break; }
          occ = addDaysKey(occ, step);
        }
      } else if (rep === "monthly") {
        const [sy, sm] = baseStart.split("-").map(Number);
        const [ey, em] = earliest.split("-").map(Number);
        let k = (ey - sy) * 12 + (em - sm);
        if (k < 0) k = 0;
        if (k > 0) k -= 1; // step back one to be safe with clamped month days
        let occ = addMonthsClampedKey(baseStart, k);
        for (let guard = 0; occ <= toKey && guard < 600; guard++) {
          if (occ >= earliest) { if (!pushOcc(occ)) break; }
          k += 1;
          occ = addMonthsClampedKey(baseStart, k);
        }
      } else if (rep === "yearly") {
        const sy = Number(baseStart.slice(0, 4));
        const ey = Number(earliest.slice(0, 4));
        let k = Math.max(0, ey - sy - 1);
        let occ = addYearsKey(baseStart, k);
        for (let guard = 0; occ <= toKey && guard < 160; guard++) {
          if (occ >= earliest) { if (!pushOcc(occ)) break; }
          k += 1;
          occ = addYearsKey(baseStart, k);
        }
      }
    });
    return out;
  }

  // `all` here is an occurrence list (already expanded by expandEventsInRange)
  function eventsOnDate(all, dateKey) {
    return all.filter((ev) => ev.startKey <= dateKey && dateKey <= ev.endKey)
      .sort((a, b) => {
        if (a.all_day && !b.all_day) return -1;
        if (!a.all_day && b.all_day) return 1;
        const t = (a.startTime || "").localeCompare(b.startTime || "");
        if (t) return t;
        return (a.isOccurrence ? 1 : 0) - (b.isOccurrence ? 1 : 0);
      });
  }

  function occurrencesOnDate(baseAll, dateKey) {
    return eventsOnDate(expandEventsInRange(baseAll, dateKey, dateKey), dateKey);
  }

  // v2.0.8: D-Day pinned sort (가까운 순 / 고정 우선)
  function getDdaySort() {
    try { return localStorage.getItem("cfg:ddaySort") === "pinned" ? "pinned" : "nearest"; } catch (_) { return "nearest"; }
  }

  function syncDdaySortUI() {
    const mode = getDdaySort();
    document.querySelectorAll("#ddaySortSeg .dday-sort-btn").forEach((b) => {
      const on = b.dataset.ddaysort === mode;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function setDdaySort(mode) {
    try { localStorage.setItem("cfg:ddaySort", mode === "pinned" ? "pinned" : "nearest"); } catch (_) {}
    syncDdaySortUI();
    renderCalendarAll();
    triggerHaptic(10);
  }

  function toggleEventPin(id, forceVal) {
    const key = `ev:${id}`;
    let ev = null;
    try { ev = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { ev = null; }
    if (!ev) return;
    ev.pinned = typeof forceVal === "boolean" ? forceVal : !ev.pinned;
    localStorage.setItem(key, JSON.stringify(ev));
    scheduleAutoGdriveBackup();
    syncEventToGoogle(id);
    triggerHaptic(10);
    // v2.1.2: 고정/해제 상단 토스트 제거 — 핀 버튼의 채움 상태와 햅틱만으로 표현
    renderCalendarAll();
  }

  function renderDdayStrip(all) {
    const strip = document.getElementById("ddayStrip");
    const wrap = document.getElementById("ddayWrap");
    if (!strip) return;
    const items = all
      .filter((ev) => ev.calendar !== "대한민국 공휴일" || ev.title === "새해" || ev.title === "설날")
      .map((ev) => ({ ev, diff: diffDaysFromToday(ev.startKey) }))
      .filter((x) => x.diff >= 0 && (x.diff <= 45 || x.ev.pinned));

    if (!items.length) {
      strip.innerHTML = "";
      if (wrap) wrap.hidden = true;
      return;
    }
    if (wrap) wrap.hidden = false;
    syncDdaySortUI();

    // v2.1.3: 고정 우선 + 날짜 가까운(오름차순) 순 — 최대 5개만 표시 (전체 데이터는 그대로 보존)
    //   · 고정된 D-Day 먼저, 고정끼리도 날짜가 앞선 것부터
    //   · 이어서 고정되지 않은 D-Day 를 날짜 순으로 채워 최종 5개
    const byDiff = (a, b) => a.diff - b.diff || (a.ev.startTime || "").localeCompare(b.ev.startTime || "");
    const pinned = items.filter((x) => x.ev.pinned).sort(byDiff);
    const rest = items.filter((x) => !x.ev.pinned).sort(byDiff);
    const list = [...pinned, ...rest].slice(0, 5);

    strip.innerHTML = list.map(({ ev, diff }) => {
      const col = CAT_COLORS[ev.calendar] || "var(--accent)";
      const badge = diff === 0 ? "D-Day" : `D-${diff}`;
      const canPin = ev.source === "local";
      // v2.1.0: '고정' 배지 완전 제거 — 우측 하단 핀 버튼이 파랗게 채워지는 것만으로 고정 상태를 표현한다.
      const pinBtn = canPin
        ? `<button type="button" class="dday-pin-toggle ${ev.pinned ? "on" : ""}" data-ddaypin="${esc(ev.event_id)}" aria-pressed="${ev.pinned ? "true" : "false"}" aria-label="${ev.pinned ? "D-Day 고정 해제" : "D-Day 고정"}">${ev.pinned ? ICONS.pin : ICONS.pinOutline}</button>`
        : "";
      return `
        <div class="dday-card glass ${ev.pinned ? "pinned" : ""}" data-jump="${esc(ev.startKey)}" data-pinned="${ev.pinned ? "1" : "0"}">
          <div class="dday-top">
            <span class="dday-badge" style="background:${col}">${badge}</span>
            <span class="dday-cat">${esc(ev.calendar || "내 일정")}</span>
          </div>
          <div class="dday-title">${esc(ev.title)}</div>
          <div class="dday-date">${esc(formatKoreanDate(ev.startKey))}</div>
          ${pinBtn}
        </div>
      `;
    }).join("");

    strip.querySelectorAll("[data-ddaypin]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (isTapGuardBlocking()) return; // v2.1.3: 좌우 스크롤 드래그 끝의 클릭 무시
        toggleEventPin(btn.dataset.ddaypin);
      });
    });

    strip.querySelectorAll("[data-jump]").forEach((card) => {
      card.addEventListener("click", () => {
        if (isTapGuardBlocking()) return; // v2.1.3: 좌우 스크롤 드래그 끝의 클릭 무시
        iosHapticPulse(); // v2.1.3: 카드 햅틱 오버레이 제거에 따른 탭 햅틱 대체 경로
        const key = card.dataset.jump;
        const [y, m] = key.split("-").map(Number);
        viewYear = y;
        viewMonth = m - 1;
        selectedDateKey = key;
        renderCalendarAll();
        triggerHaptic(8);
      });
    });
    refreshHapticOverlays();
  }

  // ===== v2.0.4: Calendar view helpers (월 / 2주 / 주) =====
  function syncViewToSelected() {
    const [y, m] = selectedDateKey.split("-").map(Number);
    viewYear = y;
    viewMonth = m - 1;
  }

  function weekStartKey(key) {
    const [y, m, d] = key.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - dt.getDay());
    return localDateKey(dt);
  }

  // ===== v2.1.11: 월 · 2주 — 주(일~토) 단위 이어지는 막대(spanning bar) + 가운데 정렬 =====
  // 같은 일정이 연속된 날짜에 걸쳐 있으면 한 주 안에서 하나의 막대로 잇고, 주 경계(토→일)에서 끊는다.
  // 칸은 날짜 숫자·선택 배경만 담당하고, 일정 막대는 주 컨테이너 위의 오버레이 그리드(.cal-bars)에 그린다.
  const CAL_BAR_LANES = 2;
  const CAL_SKY_CATS = { "공식": 1, "여가": 1, "대한민국 공휴일": 1 };

  // v2.2.0: 한국 법정 공휴일 — 날짜 숫자를 빨간색으로, 그 아래에 작은 공휴일 이름을 붙인다
  function holidayOf(key) {
    return window.ScheduleHolidays ? window.ScheduleHolidays.get(key) : null;
  }

  function buildDayCell(c, mode) {
    const hol = holidayOf(c.key);
    const cls = [
      "day-cell",
      mode === "twoweek" ? "twoweek-cell" : "",
      c.other ? "other-month" : "",
      c.dow === 0 ? "sun" : "",
      c.dow === 6 ? "sat" : "",
      c.key === todayKey ? "today" : "",
      c.key === selectedDateKey ? "selected" : "",
      hol ? "has-holiday" : ""
    ].filter(Boolean).join(" ");
    const aria = hol ? ` aria-label="${c.num}일 ${esc(hol.name)}" title="${esc(hol.name)}"` : "";
    return `<button type="button" class="${cls}" data-date="${c.key}"${aria}>
        <span class="day-num">${c.num}</span>
        ${hol ? `<span class="day-holiday">${esc(hol.label)}</span>` : ""}
      </button>`;
  }

  function buildWeekHtml(cells, viewAll, mode, evMap) {
    const weekStart = cells[0].key;
    const weekEnd = cells[6].key;
    const items = viewAll
      .map((ev, order) => ({ ev, order }))
      .filter(({ ev }) => ev.startKey <= weekEnd && ev.endKey >= weekStart)
      .map(({ ev, order }) => ({
        ev, order,
        cs: Math.max(0, daysBetweenKeys(weekStart, ev.startKey)),
        ce: Math.min(6, daysBetweenKeys(weekStart, ev.endKey))
      }))
      .filter((it) => it.cs <= it.ce)
      .sort((a, b) =>
        (a.cs - b.cs) ||
        ((b.ev.all_day ? 1 : 0) - (a.ev.all_day ? 1 : 0)) ||
        (a.ev.startTime || "").localeCompare(b.ev.startTime || "") ||
        (a.ev.title || "").localeCompare(b.ev.title || "") ||
        (a.order - b.order));

    const laneEnd = [-1, -1];
    const hidden = [0, 0, 0, 0, 0, 0, 0];
    const barsHtml = [];

    items.forEach((it) => {
      const ev = it.ev;
      let lane = -1;
      for (let l = 0; l < CAL_BAR_LANES; l++) {
        if (laneEnd[l] < it.cs) { lane = l; break; }
      }
      if (lane < 0) {
        // 최대 2줄을 넘으면 그 날들의 '+N'에 합산 (기존 규칙)
        for (let c = it.cs; c <= it.ce; c++) hidden[c] += 1;
        return;
      }
      laneEnd[lane] = it.ce;

      // 이번 달이 아닌(other-month) 칸은 옅게 — 달 경계에서 조각을 나눠 밝기와 모서리를 맞춘다
      const pieces = [];
      let ps = it.cs;
      for (let c = it.cs + 1; c <= it.ce + 1; c++) {
        if (c > it.ce || (!!cells[c].other !== !!cells[ps].other)) {
          pieces.push([ps, c - 1]);
          ps = c;
        }
      }
      const key = `${ev.source}:${ev.occurrenceKey || ev.event_id}`;
      evMap.set(key, ev);
      const catCls = EV_CAT_CLASS[ev.calendar] || "ev-cat-default";
      const skyCat = !!CAL_SKY_CATS[ev.calendar];
      pieces.forEach(([a, b]) => {
        const single = a === b;
        const cls = [
          "cal-bar",
          ev.all_day ? "is-allday" : "is-timed",
          catCls,
          cells[a].key === ev.startKey ? "round-l" : "flat-l",
          cells[b].key === ev.endKey ? "round-r" : "flat-r",
          single ? "is-single" : "is-span",
          cells[a].other ? "is-other" : "",
          (skyCat && selectedDateKey >= cells[a].key && selectedDateKey <= cells[b].key) ? "is-on-sel" : ""
        ].filter(Boolean).join(" ");
        barsHtml.push(
          `<button type="button" class="${cls}" style="grid-column:${a + 1} / span ${b - a + 1};grid-row:${lane + 1};" data-barkey="${esc(key)}" aria-label="${esc(ev.title)}"><span class="cal-bar-text">${esc(ev.title)}</span></button>`
        );
      });
    });

    for (let c = 0; c < 7; c++) {
      if (hidden[c] > 0) {
        barsHtml.push(
          `<button type="button" class="cal-bar-more${cells[c].key === selectedDateKey ? " is-sel" : ""}" style="grid-column:${c + 1};grid-row:${CAL_BAR_LANES + 1};" data-moreday="${cells[c].key}" aria-label="${hidden[c]}개 더 보기">+${hidden[c]}</button>`
        );
      }
    }

    const weekHasHoliday = cells.some((c) => !!holidayOf(c.key));
    return `<div class="cal-week${weekHasHoliday ? " has-holiday" : ""}">
        ${cells.map((c) => buildDayCell(c, mode)).join("")}
        <div class="cal-bars">${barsHtml.join("")}</div>
      </div>`;
  }

  // v2.1.11: 제목이 막대 너비를 실제로 넘칠 때만 .is-truncated 로 오른쪽 페이드를 붙인다
  function markCalBarTruncation(root) {
    if (!root) return;
    root.querySelectorAll(".cal-bar").forEach((bar) => {
      const text = bar.querySelector(".cal-bar-text");
      if (!text) return;
      const over = bar.clientWidth > 0 && text.scrollWidth > text.clientWidth + 1;
      bar.classList.toggle("is-truncated", over);
    });
  }

  function scheduleCalBarTruncation() {
    requestAnimationFrame(() => {
      markCalBarTruncation(document.getElementById("calGrid"));
      markCalBarTruncation(document.getElementById("twoWeekGrid"));
    });
  }
  window.addEventListener("resize", scheduleCalBarTruncation, { passive: true });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(scheduleCalBarTruncation).catch(() => {});
  }

  function bindDayCellClicks(grid, evMap) {
    bindTapOnlyGuard(grid);
    grid.querySelectorAll("[data-date]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (isTapGuardBlocking()) return; // v2.0.5: scroll/drag gestures never select a date
        selectedDateKey = btn.dataset.date;
        syncViewToSelected();
        renderCalendarAll();
      });
    });
    grid.querySelectorAll("[data-barkey]").forEach((bar) => {
      bar.addEventListener("click", () => {
        if (isTapGuardBlocking()) return;
        iosHapticPulse();
        const ev = evMap.get(bar.dataset.barkey);
        if (ev) openEventSheet(ev);
      });
    });
    grid.querySelectorAll("[data-moreday]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (isTapGuardBlocking()) return;
        selectedDateKey = btn.dataset.moreday;
        syncViewToSelected();
        renderCalendarAll();
      });
    });
    scheduleCalBarTruncation();
  }

  function renderCalendarGrid(grid, cells, viewAll, mode) {
    const evMap = new Map();
    const weeks = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    grid.innerHTML = weeks.map((w) => buildWeekHtml(w, viewAll, mode, evMap)).join("");
    bindDayCellClicks(grid, evMap);
  }

  function renderTwoWeekGrid(baseAll) {
    const grid = document.getElementById("twoWeekGrid");
    if (!grid) return;
    const anchor = (twoWeekStartKey && selectedDateKey >= twoWeekStartKey && selectedDateKey <= addDaysKey(twoWeekStartKey, 13))
      ? twoWeekStartKey
      : weekStartKey(selectedDateKey);
    twoWeekStartKey = anchor;
    const cells = [];
    for (let i = 0; i < 14; i++) {
      const key = addDaysKey(anchor, i);
      const [y, m, d] = key.split("-").map(Number);
      const dt = new Date(y, m - 1, d);
      cells.push({ key, num: d, dow: dt.getDay(), other: false });
    }
    const viewAll = expandEventsInRange(baseAll, cells[0].key, cells[cells.length - 1].key);
    renderCalendarGrid(grid, cells, viewAll, "twoweek");
  }

  function renderCalendarAll() {
    const baseAll = getAllEvents();
    renderDdayStrip(baseAll);

    document.getElementById("calMonthTitle").textContent = `${viewYear}년 ${viewMonth + 1}월`;
    const grid = document.getElementById("calGrid");
    const first = new Date(viewYear, viewMonth, 1);
    const startDow = first.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevDays = new Date(viewYear, viewMonth, 0).getDate();

    const cells = [];
    for (let i = startDow - 1; i >= 0; i--) {
      const d = prevDays - i;
      const dt = new Date(viewYear, viewMonth - 1, d);
      cells.push({ key: localDateKey(dt), num: d, other: true, dow: dt.getDay() });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(viewYear, viewMonth, d);
      cells.push({ key: localDateKey(dt), num: d, other: false, dow: dt.getDay() });
    }
    while (cells.length % 7 !== 0) {
      const d = cells.length - (startDow + daysInMonth) + 1;
      const dt = new Date(viewYear, viewMonth + 1, d);
      cells.push({ key: localDateKey(dt), num: d, other: true, dow: dt.getDay() });
    }

    // v2.0.8: expand repeating events only across the visible grid range
    const viewAll = cells.length ? expandEventsInRange(baseAll, cells[0].key, cells[cells.length - 1].key) : [];
    renderCalendarGrid(grid, cells, viewAll, "month");

    // Selected day event list
    const list = document.getElementById("dayEventsList");
    const dayEvs = occurrencesOnDate(baseAll, selectedDateKey);
    document.getElementById("selectedDayTitle").textContent =
      selectedDateKey === todayKey ? "오늘의 일정" : `${formatKoreanDate(selectedDateKey)} 일정`;
    const selCountEl = document.getElementById("selectedDayCount");
    const selCountText = `${dayEvs.length}건`;
    if (selCountEl.textContent !== selCountText) { selCountEl.textContent = selCountText; tickNumber(selCountEl); }

    if (!dayEvs.length) {
      list.innerHTML = `<div class="empty-state glass">이날 등록된 일정이 없어요.<br>오른쪽 아래 + 버튼으로 가볍게 추가해 보세요.</div>`;
    } else {
      list.innerHTML = dayEvs.map((ev) => {
        const col = CAT_COLORS[ev.calendar] || "var(--accent)";
        const timeTxt = ev.all_day
          ? "하루 종일"
          : (ev.startTime && ev.endTime && ev.startTime !== ev.endTime ? `${ev.startTime} – ${ev.endTime}` : (ev.startTime || "시간 미정"));
        const srcBadge = ev.source === "apple"
          ? `<span class="source-badge">${ICONS.apple} ${esc(ev.calendar || "캘린더")}</span>`
          : `<span class="source-badge">${esc(ev.calendar || "내 일정")}</span>`;
        const loc = ev.location ? `<span>${esc(ev.location)}</span>` : "";
        const repBadge = ev.repeat && EVENT_REPEAT_LABEL[ev.repeat]
          ? `<span class="repeat-tag">${ICONS.repeat}${EVENT_REPEAT_LABEL[ev.repeat]}</span>`
          : "";
        return `
        <div class="event-card glass" data-evid="${esc(ev.event_id)}" data-src="${ev.source}">
          <div class="event-bar" style="background:${col}"></div>
          <div class="event-main">
            <div class="event-title">${esc(ev.title)}</div>
            <div class="event-meta">
              <span>${esc(timeTxt)}</span>
              ${srcBadge}
              ${repBadge}
              ${loc}
            </div>
          </div>
          <span style="color:var(--text-muted)">${ICONS.chevR}</span>
        </div>
      `;
      }).join("");

      list.querySelectorAll("[data-evid]").forEach((card) => {
        card.addEventListener("click", () => {
          const id = card.dataset.evid;
          const src = card.dataset.src;
          const ev = dayEvs.find((e) => e.event_id === id && e.source === src);
          if (ev) openEventSheet(ev);
        });
      });
    }
    if (calView === "twoweek") renderTwoWeekGrid(baseAll);
    if (calView === "week") renderWeekView();
    refreshHapticOverlays();
  }

  function clearCalAnimClasses() {
    ["calGrid", "weekStrip", "weekTimeline", "twoWeekGrid"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.remove("slide-next", "slide-prev");
    });
    const title = document.getElementById("calMonthTitle");
    if (title) title.classList.remove("pop");
  }

  function animateCalSlide(elId, delta) {
    const el = document.getElementById(elId);
    if (!el) return;
    el.classList.remove("slide-next", "slide-prev");
    void el.offsetWidth;
    el.classList.add(delta > 0 ? "slide-next" : "slide-prev");
    // v2.1.2: 애니메이션이 끝나면 클래스를 바로 제거 — 다른 탭을 갔다 와도 재생되지 않는다
    const onEnd = (e) => {
      if (e.target !== el) return;
      el.classList.remove("slide-next", "slide-prev");
      el.removeEventListener("animationend", onEnd);
    };
    el.addEventListener("animationend", onEnd);
  }

  function popCalTitle() {
    const title = document.getElementById("calMonthTitle");
    if (!title) return;
    title.classList.remove("pop");
    void title.offsetWidth;
    title.classList.add("pop");
    // v2.1.2: 팝 애니메이션 종료 후 클래스 제거
    const onEnd = (e) => {
      if (e.target !== title) return;
      title.classList.remove("pop");
      title.removeEventListener("animationend", onEnd);
    };
    title.addEventListener("animationend", onEnd);
  }

  function shiftMonth(delta) {
    viewMonth += delta;
    if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
    if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
    renderCalendarAll();
    animateCalSlide("calGrid", delta);
    popCalTitle();
    triggerHaptic(12);
  }

  // v2.0.4: 주 mode — shift selectedDateKey ±7 days, sync header month + 7-day strip + timeline + bottom list
  function shiftWeek(deltaWeeks) {
    selectedDateKey = addDaysKey(selectedDateKey, deltaWeeks * 7);
    syncViewToSelected();
    renderCalendarAll();
    animateCalSlide("weekStrip", deltaWeeks);
    animateCalSlide("weekTimeline", deltaWeeks);
    popCalTitle();
    triggerHaptic(12);
  }

  // v2.0.4: 2주 mode — shift selectedDateKey ±14 days
  function shiftTwoWeek(deltaBlocks) {
    selectedDateKey = addDaysKey(selectedDateKey, deltaBlocks * 14);
    twoWeekStartKey = weekStartKey(selectedDateKey);
    syncViewToSelected();
    renderCalendarAll();
    animateCalSlide("twoWeekGrid", deltaBlocks);
    popCalTitle();
    triggerHaptic(12);
  }

  function shiftCalendar(delta) {
    if (calView === "week") { shiftWeek(delta); return; }
    if (calView === "twoweek") { shiftTwoWeek(delta); return; }
    shiftMonth(delta);
  }

  function updateCalNavLabels() {
    const prev = document.getElementById("prevMonthBtn");
    const next = document.getElementById("nextMonthBtn");
    const unit = calView === "week" ? "주" : calView === "twoweek" ? "2주" : "달";
    if (prev) prev.setAttribute("aria-label", `이전 ${unit}`);
    if (next) next.setAttribute("aria-label", `다음 ${unit}`);
  }

  document.getElementById("prevMonthBtn").addEventListener("click", () => shiftCalendar(-1));
  document.getElementById("nextMonthBtn").addEventListener("click", () => shiftCalendar(1));

  // Horizontal swipe gesture on calendar card (month / 2주 / week aware)
  (function bindCalendarSwipe() {
    const calCard = document.querySelector(".calendar-card");
    if (!calCard) return;
    let startX = 0, startY = 0, tracking = false;
    calCard.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      tracking = true;
    }, { passive: true });
    calCard.addEventListener("touchend", (e) => {
      if (!tracking || e.changedTouches.length !== 1) return;
      tracking = false;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        shiftCalendar(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
  })();

  document.getElementById("goTodayBtn").addEventListener("click", () => {
    viewYear = now.getFullYear();
    viewMonth = now.getMonth();
    selectedDateKey = todayKey;
    twoWeekStartKey = weekStartKey(todayKey);
    renderCalendarAll();
  });

  // Event sheet
  function setAllDay(val) {
    evAllDay = !!val;
    const t = document.getElementById("evAllDayToggle");
    t.classList.toggle("on", evAllDay);
    t.setAttribute("aria-pressed", String(evAllDay));
    // v2.0.6: 시작/종료 rows now hold date + time together, so hide only the time capsules.
    const sheet = document.getElementById("eventSheet");
    if (sheet) sheet.classList.toggle("is-allday", evAllDay);
    const st = document.getElementById("evStartTime");
    const et = document.getElementById("evEndTime");
    if (st) st.style.display = evAllDay ? "none" : "";
    if (et) et.style.display = evAllDay ? "none" : "";
    const tr = document.getElementById("evTimeRow");
    if (tr) tr.style.display = evAllDay ? "none" : "grid";
  }

  document.getElementById("evAllDayToggle").addEventListener("click", () => setAllDay(!evAllDay));

  // v2.0.8: repeat + D-Day pin controls in the event sheet
  function setEvPin(val) {
    evPin = !!val;
    const t = document.getElementById("evDdayPinToggle");
    if (t) { t.classList.toggle("on", evPin); t.setAttribute("aria-pressed", String(evPin)); }
  }

  function syncRepeatUntilRow() {
    const sel = document.getElementById("evRepeat");
    const row = document.getElementById("evRepeatUntilRow");
    const until = document.getElementById("evRepeatUntil");
    const on = !!(sel && sel.value);
    if (row) row.hidden = !on;
    if (until) until.disabled = evSheetReadonly || !on;
  }

  document.getElementById("evRepeat").addEventListener("change", syncRepeatUntilRow);
  document.getElementById("evDdayPinToggle").addEventListener("click", () => {
    if (evSheetReadonly) return;
    setEvPin(!evPin);
    triggerHaptic(8);
  });

  function openEventSheet(ev = null) {
    const isApple = ev && ev.source === "apple";
    evSheetReadonly = !!isApple;
    editingEventId = ev && ev.source === "local" ? ev.event_id : null;
    editingOccurrenceDate = ev && ev.isOccurrence ? ev.occurrenceStart : "";

    // v2.0.8: a repeating occurrence keeps its series' original start/end in the editor
    const evStartKey = ev ? (ev.source === "apple" ? ev.startKey : parseDateKey(ev.startDate || ev.startKey)) : selectedDateKey;
    const evEndKey = ev ? (ev.source === "apple" ? ev.endKey : parseDateKey(ev.endDate || ev.startDate || ev.startKey)) : selectedDateKey;

    document.getElementById("eventSheetTitle").textContent =
      isApple ? "애플 캘린더 일정" : (editingEventId ? "일정 수정" : "새 일정");
    document.getElementById("eventReadonlyBanner").style.display = isApple ? "block" : "none";

    document.getElementById("evTitle").value = ev ? ev.title : "";
    document.getElementById("evStartDate").value = evStartKey;
    document.getElementById("evEndDate").value = evEndKey;
    document.getElementById("evStartTime").value = ev && ev.startTime ? ev.startTime : "10:00";
    document.getElementById("evEndTime").value = ev && ev.endTime ? ev.endTime : "11:00";
    document.getElementById("evCategory").value = ev && ["내 일정","개인","공식","여가"].includes(ev.calendar) ? ev.calendar : "내 일정";
    document.getElementById("evLocation").value = ev && ev.location ? ev.location : "";
    document.getElementById("evNotes").value = ev && ev.notes ? ev.notes : "";
    document.getElementById("evRepeat").value = ev && EVENT_REPEAT_LABEL[ev.repeat] ? ev.repeat : "";
    document.getElementById("evRepeatUntil").value = ev && ev.repeatUntil ? ev.repeatUntil : "";
    syncRepeatUntilRow();
    setEvPin(!!(ev && ev.pinned));
    setAllDay(ev ? !!ev.all_day : false);

    ["evTitle","evStartDate","evEndDate","evStartTime","evEndTime","evCategory","evLocation","evNotes","evRepeat","evRepeatUntil"].forEach((id) => {
      document.getElementById(id).disabled = !!isApple;
    });
    document.getElementById("evAllDayToggle").disabled = !!isApple;
    document.getElementById("evDdayPinToggle").disabled = !!isApple;
    document.getElementById("evSaveBtn").style.display = isApple ? "none" : "";
    document.getElementById("evDeleteBtn").style.display = editingEventId ? "block" : "none";

    document.getElementById("eventSheet").classList.add("open");
    refreshHapticOverlays();
  }

  document.getElementById("evSaveBtn").addEventListener("click", () => {
    const title = document.getElementById("evTitle").value.trim();
    if (!title) { showToast("일정 제목을 입력해 주세요"); return; }
    const startDate = document.getElementById("evStartDate").value || selectedDateKey;
    let endDate = document.getElementById("evEndDate").value || startDate;
    if (endDate < startDate) endDate = startDate;
    const id = editingEventId || uid("ev");
    let prevEvent = null;
    if (editingEventId) {
      try { prevEvent = JSON.parse(localStorage.getItem(`ev:${id}`) || "null"); } catch (_) {}
    }
    const repeat = document.getElementById("evRepeat").value || "";
    const untilRaw = document.getElementById("evRepeatUntil").value || "";
    const repeatUntil = repeat && untilRaw && untilRaw >= startDate ? untilRaw : "";
    const obj = {
      title,
      startDate,
      endDate,
      all_day: evAllDay,
      startTime: document.getElementById("evStartTime").value || "10:00",
      endTime: document.getElementById("evEndTime").value || "11:00",
      calendar: document.getElementById("evCategory").value,
      location: document.getElementById("evLocation").value.trim(),
      notes: document.getElementById("evNotes").value.trim(),
      repeat,
      repeatUntil,
      pinned: evPin,
      syncToApple: "pending"
    };
    if (prevEvent && prevEvent.gcalId) obj.gcalId = prevEvent.gcalId; // v2.0.7: keep the Google Calendar link on edit
    const evKey = `ev:${id}`;
    const prevRaw = localStorage.getItem(evKey); // v2.2.0: 되돌리기용 직전 상태
    localStorage.setItem(evKey, JSON.stringify(obj));
    scheduleAutoGdriveBackup(); // v2.0.5: event saved
    syncEventToGoogle(id); // v2.0.7: push to Google Calendar (silent unless a scoped cached token exists)
    selectedDateKey = editingOccurrenceDate || startDate;
    const [y, m] = selectedDateKey.split("-").map(Number);
    viewYear = y;
    viewMonth = m - 1;
    closeSheet("eventSheet");
    renderCalendarAll();
    const wasEdit = !!editingEventId;
    showUndoToast(wasEdit ? "일정을 수정했어요" : "일정을 추가했어요", () => {
      if (prevRaw === null) {
        try { const cur = JSON.parse(localStorage.getItem(evKey) || "null"); if (cur && cur.gcalId) deleteEventFromGoogle(cur.gcalId); } catch (_) {}
        localStorage.removeItem(evKey);
      } else {
        restoreLocalRaw(evKey, prevRaw);
        syncEventToGoogle(id);
      }
      scheduleAutoGdriveBackup();
      renderCalendarAll();
      undoDone(wasEdit ? "일정 수정을 되돌렸어요" : "일정 추가를 되돌렸어요");
    });
  });

  document.getElementById("evDeleteBtn").addEventListener("click", () => {
    if (!editingEventId) return;
    const key = `ev:${editingEventId}`;
    // v2.1.22: 바로 삭제하지 않고 ‘삭제할까요?’ 확인 창을 거친다
    openConfirmDelete({
      title: "삭제할까요?",
      leaveEl: (() => { const c = document.querySelector(`#dayEventsList [data-evid="${editingEventId}"]`) || document.querySelector(`#weekTimeline [data-tlev="${editingEventId}"]`); return c || null; })(),
      onConfirm: () => {
        let title = "";
        let gcalId = "";
        try { const old = JSON.parse(localStorage.getItem(key) || "{}"); title = old.title || ""; gcalId = old.gcalId || ""; } catch (_) {}
        const trashed = moveToTrash(key, "event", title);
        if (gcalId) deleteEventFromGoogle(gcalId); // v2.0.7: moving to trash also deletes it in Google Calendar
        closeSheet("eventSheet");
        renderCalendarAll();
        triggerHaptic(14);
        showUndoToast("일정을 삭제했어요", trashed ? trashUndo(trashed.id) : null);
      }
    });
  });

  // ===== v2.1.24: 비순환 시간 휠 피커 =====
  // iOS 네이티브 <input type="time"> 휠은 끝없이 빙글빙글 순환한다. 대신 00~23(시) · 00~59(분)만 담은
  // 두 개의 스냅 스크롤 열을 띄운다 — 끝에서 멈추고 다음으로 넘어가지 않는다.
  const TIME_PICK_ITEM_H = 44;
  let timePickTargetId = null;
  let timePickH = 0;
  let timePickM = 0;
  let timePickBuilt = false;

  function buildTimePickerColumns() {
    if (timePickBuilt) return;
    const hCol = document.getElementById("timePickHour");
    const mCol = document.getElementById("timePickMin");
    if (!hCol || !mCol) return;
    timePickBuilt = true;
    const p2 = (n) => String(n).padStart(2, "0");
    let hh = "";
    for (let i = 0; i < 24; i += 1) hh += `<div class="timepick-item" role="option" aria-selected="false" data-tph="${i}">${p2(i)}</div>`;
    let mm = "";
    for (let i = 0; i < 60; i += 1) mm += `<div class="timepick-item" role="option" aria-selected="false" data-tpm="${i}">${p2(i)}</div>`;
    hCol.innerHTML = hh;
    mCol.innerHTML = mm;
    [hCol, mCol].forEach((col) => {
      let timer = 0;
      const settle = () => {
        clearTimeout(timer);
        const isHour = col.id === "timePickHour";
        const max = isHour ? 23 : 59;
        const idx = Math.max(0, Math.min(max, Math.round(col.scrollTop / TIME_PICK_ITEM_H)));
        const prev = isHour ? timePickH : timePickM;
        if (idx !== prev) {
          if (isHour) timePickH = idx; else timePickM = idx;
          highlightTimePicker();
          triggerHaptic(6);
        }
      };
      col.addEventListener("scroll", () => {
        clearTimeout(timer);
        timer = setTimeout(settle, 70);
      }, { passive: true });
      if ("onscrollend" in window) col.addEventListener("scrollend", settle, { passive: true });
      col.addEventListener("click", (e) => {
        const it = e.target && e.target.closest ? e.target.closest(".timepick-item, [data-tph], [data-tpm]") : null;
        if (!it) return;
        const isHour = col.id === "timePickHour";
        const idx = Number(isHour ? it.dataset.tph : it.dataset.tpm);
        if (!Number.isFinite(idx)) return;
        col.scrollTo({ top: idx * TIME_PICK_ITEM_H, behavior: "smooth" });
        if (isHour) timePickH = idx; else timePickM = idx;
        highlightTimePicker();
        triggerHaptic(8);
      });
    });
  }
  function highlightTimePicker() {
    const hCol = document.getElementById("timePickHour");
    const mCol = document.getElementById("timePickMin");
    if (hCol) hCol.querySelectorAll("[data-tph]").forEach((el) => {
      const on = Number(el.dataset.tph) === timePickH;
      el.classList.toggle("selected", on);
      el.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (mCol) mCol.querySelectorAll("[data-tpm]").forEach((el) => {
      const on = Number(el.dataset.tpm) === timePickM;
      el.classList.toggle("selected", on);
      el.setAttribute("aria-selected", on ? "true" : "false");
    });
  }
  function openTimePicker(inputId) {
    const inp = document.getElementById(inputId);
    if (!inp || inp.disabled) return;
    buildTimePickerColumns();
    timePickTargetId = inputId;
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(inp.value || "").trim());
    timePickH = m ? Math.max(0, Math.min(23, Number(m[1]))) : 10;
    timePickM = m ? Math.max(0, Math.min(59, Number(m[2]))) : 0;
    const bd = document.getElementById("timePickerSheet");
    if (!bd) return;
    bd._hideToken = (bd._hideToken || 0) + 1;
    clearTimeout(bd._closeTimer);
    bd.classList.remove("closing");
    bd.classList.add("open");
    const hCol = document.getElementById("timePickHour");
    const mCol = document.getElementById("timePickMin");
    if (hCol) hCol.scrollTop = timePickH * TIME_PICK_ITEM_H;
    if (mCol) mCol.scrollTop = timePickM * TIME_PICK_ITEM_H;
    highlightTimePicker();
    refreshHapticOverlays();
    triggerHaptic(8);
  }
  function closeTimePicker(apply) {
    const bd = document.getElementById("timePickerSheet");
    if (!bd || !bd.classList.contains("open") || bd.classList.contains("closing")) return;
    if (apply && timePickTargetId) {
      const inp = document.getElementById(timePickTargetId);
      if (inp) {
        const next = `${String(timePickH).padStart(2, "0")}:${String(timePickM).padStart(2, "0")}`;
        if (inp.value !== next) {
          inp.value = next;
          try { inp.dispatchEvent(new Event("input", { bubbles: true })); } catch (_) {}
          try { inp.dispatchEvent(new Event("change", { bubbles: true })); } catch (_) {}
        }
      }
    }
    timePickTargetId = null;
    hideBackdrop(bd);
    triggerHaptic(apply ? 10 : 6);
  }
  (function bindTimePicker() {
    const bd = document.getElementById("timePickerSheet");
    if (!bd) return;
    ["evStartTime", "evEndTime", "tdDueTime"].forEach((id) => {
      const inp = document.getElementById(id);
      if (!inp) return;
      inp.addEventListener("click", () => openTimePicker(id));
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openTimePicker(id); }
      });
    });
    const ok = document.getElementById("timePickOk");
    if (ok) ok.addEventListener("click", () => closeTimePicker(true));
    const cancel = document.getElementById("timePickCancel");
    if (cancel) cancel.addEventListener("click", () => closeTimePicker(false));
  })();

  // Todos
  function getAllTodos() {
    const local = readPrefix("todo:").map(({ key, data }) => ({
      ...data,
      id: key.slice(5),
      source: "local"
    })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const apple = (appleData.reminders || []).map((r) => ({
      id: r.reminder_id,
      title: r.title,
      done: !!r.completed,
      due: r.due ? parseDateKey(r.due) : "",
      list: r.list || "미리 알림",
      notes: r.notes || "",
      priority: "mid",
      source: "apple"
    }));
    return { local, apple };
  }

  let editingTodoId = null;
  let tdFlagged = false;
  let tdDone = false; // v2.1.24: 편집 시트의 ‘완료’ 토글 (목록 왼쪽 동그라미 대체)
  let tdList = "개인";
  let tdSubtasks = [];

  // v2.1.25: 우선순위 색 동그라미(PRIO_COLOR) 제거 — 목록에는 prioMarkHtml()의 텍스트 배지(!!! / !! / ! / 없음)로 표시
  const REPEAT_LABEL = { none: "", daily: "매일", weekly: "매주", monthly: "매월" };
  const FLAG_ICON = `<svg class="ic" width="12" height="12" viewBox="0 0 24 24" fill="#ff3b5c" stroke="#ff3b5c" stroke-width="2" stroke-linejoin="round"><path d="M5 3v18M5 4h12l-2.8 4L17 12H5"/></svg>`;

  function addDaysKey(baseKey, days) {
    const [y, m, d] = baseKey.split("-").map(Number);
    const dt = new Date(y, m - 1, d + days);
    return localDateKey(dt);
  }

  function addMonthsKey(baseKey, months) {
    const [y, m, d] = baseKey.split("-").map(Number);
    const dt = new Date(y, m - 1 + months, d);
    return localDateKey(dt);
  }

  function renderSubtasksInSheet() {
    const wrap = document.getElementById("tdSubtaskList");
    if (!wrap) return;
    wrap.innerHTML = tdSubtasks.map((st, idx) => `
      <div class="subtask-row ${st.done ? "done" : ""}">
        <input type="checkbox" class="subtask-check" ${st.done ? "checked" : ""} data-stcheck="${idx}">
        <span class="subtask-title">${esc(st.title)}</span>
        <button type="button" class="subtask-del" data-stdel="${idx}" aria-label="하위 항목 삭제">✕</button>
      </div>
    `).join("");
    wrap.querySelectorAll("[data-stcheck]").forEach((cb) => {
      cb.addEventListener("change", () => {
        tdSubtasks[Number(cb.dataset.stcheck)].done = cb.checked;
        renderSubtasksInSheet();
      });
    });
    wrap.querySelectorAll("[data-stdel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.stdel);
        // v2.1.22: 하위 항목 삭제도 확인 창을 거친다
        openConfirmDelete({
          title: "삭제할까요?",
          message: "이 하위 항목을 목록에서 삭제해요.",
          onConfirm: () => {
            tdSubtasks.splice(idx, 1);
            renderSubtasksInSheet();
            triggerHaptic(14);
          }
        });
      });
    });
    refreshHapticOverlays();
  }

  function openTodoSheet(id) {
    editingTodoId = id || null;
    const isEdit = !!id;
    document.getElementById("todoSheetTitle").textContent = isEdit ? "미리알림 편집" : "새 미리알림";
    document.getElementById("deleteTodoBtn").style.display = isEdit ? "block" : "none";
    let item = { title: "", notes: "", due: "", dueTime: "", list: "개인", priority: "mid", repeat: "none", flagged: false, subtasks: [] };
    if (isEdit) {
      try { item = { ...item, ...JSON.parse(localStorage.getItem(`todo:${id}`) || "{}") }; } catch (_) {}
    }
    document.getElementById("tdTitle").value = item.title || "";
    document.getElementById("tdNotes").value = item.notes || "";
    document.getElementById("tdDueDate").value = item.due || "";
    document.getElementById("tdDueTime").value = item.dueTime || "";
    document.getElementById("tdPrio").value = item.priority || "mid";
    document.getElementById("tdRepeat").value = item.repeat || "none";
    tdFlagged = !!item.flagged;
    tdDone = !!item.done;
    tdList = item.list || "개인";
    tdSubtasks = Array.isArray(item.subtasks) ? item.subtasks.map((s) => ({ ...s })) : [];
    const fsw = document.getElementById("tdFlagSwitch");
    fsw.classList.toggle("on", tdFlagged);
    fsw.setAttribute("aria-checked", tdFlagged ? "true" : "false");
    const dsw = document.getElementById("tdDoneSwitch");
    if (dsw) {
      dsw.classList.toggle("on", tdDone);
      dsw.setAttribute("aria-checked", tdDone ? "true" : "false");
      dsw.disabled = item.source === "apple";
    }
    document.querySelectorAll("#tdListChips .cat-chip").forEach((c) => c.classList.toggle("selected", c.dataset.tdlist === tdList));
    document.getElementById("tdSubtaskInput").value = "";
    renderSubtasksInSheet();
    syncDueDateChips();
    document.getElementById("todoSheet").classList.add("open");
    triggerHaptic(8);
    refreshHapticOverlays();
  }

  document.getElementById("tdFlagSwitch").addEventListener("click", (e) => {
    tdFlagged = !tdFlagged;
    e.currentTarget.classList.toggle("on", tdFlagged);
    e.currentTarget.setAttribute("aria-checked", tdFlagged ? "true" : "false");
    triggerHaptic(8);
  });

  // v2.1.24: 목록 왼쪽 동그라미 삭제로 완료 전환은 여기서 — 편집 시트의 ‘완료’ 스위치
  const tdDoneSwitchEl = document.getElementById("tdDoneSwitch");
  if (tdDoneSwitchEl) tdDoneSwitchEl.addEventListener("click", (e) => {
    tdDone = !tdDone;
    e.currentTarget.classList.toggle("on", tdDone);
    e.currentTarget.setAttribute("aria-checked", tdDone ? "true" : "false");
    triggerHaptic(8);
  });

  document.querySelectorAll("#tdListChips .cat-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      tdList = chip.dataset.tdlist;
      document.querySelectorAll("#tdListChips .cat-chip").forEach((c) => c.classList.toggle("selected", c === chip));
    });
  });

  function syncDueDateChips() {
    const inp = document.getElementById("tdDueDate");
    const v = inp ? inp.value : "";
    const map = { today: todayKey, tomorrow: addDaysKey(todayKey, 1), week: addDaysKey(todayKey, 7), none: "" };
    let matched = null;
    Object.keys(map).forEach((k) => { if (map[k] === v) matched = k; });
    document.querySelectorAll("#tdDateChips .cat-chip").forEach((c) => c.classList.toggle("selected", c.dataset.duechip === matched));
  }
  const tdDueDateInput = document.getElementById("tdDueDate");
  if (tdDueDateInput) tdDueDateInput.addEventListener("change", syncDueDateChips);

  document.querySelectorAll("#tdDateChips .cat-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const k = chip.dataset.duechip;
      const inp = document.getElementById("tdDueDate");
      if (k === "today") inp.value = todayKey;
      else if (k === "tomorrow") inp.value = addDaysKey(todayKey, 1);
      else if (k === "week") inp.value = addDaysKey(todayKey, 7);
      else inp.value = "";
      syncDueDateChips();
      triggerHaptic(8);
    });
  });

  document.getElementById("tdSubtaskAddBtn").addEventListener("click", () => {
    const inp = document.getElementById("tdSubtaskInput");
    const v = inp.value.trim();
    if (!v) return;
    tdSubtasks.push({ title: v, done: false });
    inp.value = "";
    renderSubtasksInSheet();
    triggerHaptic(8);
  });
  document.getElementById("tdSubtaskInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); document.getElementById("tdSubtaskAddBtn").click(); }
  });

  document.getElementById("saveTodoBtn").addEventListener("click", () => {
    const title = document.getElementById("tdTitle").value.trim();
    if (!title) { showToast("제목을 입력해 주세요"); return; }
    const id = editingTodoId || uid("todo");
    let prevDone = false;
    let prevCreated = Date.now();
    let prevGtaskId = "";
    if (editingTodoId) {
      try {
        const old = JSON.parse(localStorage.getItem(`todo:${id}`) || "{}");
        prevDone = !!old.done;
        prevCreated = old.createdAt || prevCreated;
        prevGtaskId = old.gtaskId || ""; // v2.0.7: keep the Google Tasks link on edit
      } catch (_) {}
    }
    const todoObj = {
      title,
      notes: document.getElementById("tdNotes").value.trim(),
      due: document.getElementById("tdDueDate").value,
      dueTime: document.getElementById("tdDueTime").value,
      list: tdList,
      priority: document.getElementById("tdPrio").value,
      repeat: document.getElementById("tdRepeat").value,
      flagged: tdFlagged,
      subtasks: tdSubtasks,
      done: tdDone,
      createdAt: prevCreated
    };
    if (prevGtaskId) todoObj.gtaskId = prevGtaskId;
    const tdKey = `todo:${id}`;
    const tdPrevRaw = localStorage.getItem(tdKey); // v2.2.0: 되돌리기용 직전 상태
    const tdWasEdit = !!editingTodoId;
    localStorage.setItem(tdKey, JSON.stringify(todoObj));
    scheduleAutoGdriveBackup(); // v2.0.5: todo saved
    syncTodoToGoogle(id); // v2.0.7: push to Google Tasks (silent unless a scoped cached token exists)
    let createdRepeatId = "";
    // v2.1.24: 이 편집에서 처음 ‘완료’로 바뀐 반복 할 일이면 다음 반복 항목을 만든다(예전 목록 동그라미 토글과 같은 규칙)
    if (tdDone && !prevDone && todoObj.repeat && todoObj.repeat !== "none") {
      const base = todoObj.due || todayKey;
      const nextDue = todoObj.repeat === "daily" ? addDaysKey(base, 1)
        : todoObj.repeat === "weekly" ? addDaysKey(base, 7)
        : addMonthsKey(base, 1);
      const newRepeatId = uid("todo");
      const nextItem = {
        ...todoObj, due: nextDue, createdAt: Date.now(),
        subtasks: (todoObj.subtasks || []).map((s) => ({ ...s, done: false }))
      };
      delete nextItem.gtaskId;
      localStorage.setItem(`todo:${newRepeatId}`, JSON.stringify(nextItem));
      syncTodoToGoogle(newRepeatId);
      createdRepeatId = newRepeatId;
      showToast(`다음 반복 일정(${formatKoreanDate(nextDue)})을 만들었어요`);
    }
    closeSheet("todoSheet");
    renderTodos();
    triggerHaptic(14);
    const doneToggleMsg = tdWasEdit && prevDone !== tdDone ? (tdDone ? "할 일을 완료했어요" : "할 일을 되돌렸어요") : null;
    showUndoToast(doneToggleMsg || (tdWasEdit ? "할 일을 수정했어요" : "할 일을 추가했어요"), () => {
      if (createdRepeatId) localStorage.removeItem(`todo:${createdRepeatId}`);
      if (tdPrevRaw === null) {
        try { const cur = JSON.parse(localStorage.getItem(tdKey) || "null"); if (cur && cur.gtaskId) deleteTodoFromGoogle(cur.gtaskId); } catch (_) {}
        localStorage.removeItem(tdKey);
      } else {
        restoreLocalRaw(tdKey, tdPrevRaw);
        syncTodoToGoogle(id);
      }
      scheduleAutoGdriveBackup();
      renderTodos();
      undoDone(tdWasEdit ? "할 일 수정을 되돌렸어요" : "할 일 추가를 되돌렸어요");
    });
  });

  document.getElementById("deleteTodoBtn").addEventListener("click", () => {
    if (!editingTodoId) return;
    const key = `todo:${editingTodoId}`;
    // v2.1.22: 바로 삭제하지 않고 ‘삭제할까요?’ 확인 창을 거친다
    openConfirmDelete({
      title: "삭제할까요?",
      leaveEl: (() => { const b = document.querySelector(`[data-todobody="${editingTodoId}"]`); return b ? b.closest(".todo-row") : null; })(),
      onConfirm: () => {
        let title = "";
        let gtaskId = "";
        try { const old = JSON.parse(localStorage.getItem(key) || "{}"); title = old.title || ""; gtaskId = old.gtaskId || ""; } catch (_) {}
        const trashed = moveToTrash(key, "todo", title);
        if (gtaskId) deleteTodoFromGoogle(gtaskId); // v2.0.7: moving to trash also deletes it in Google Tasks
        closeSheet("todoSheet");
        renderTodos();
        triggerHaptic(14);
        showUndoToast("할 일을 삭제했어요", trashed ? trashUndo(trashed.id) : null);
      }
    });
  });

  // v2.2.0: 할 일 우선순위 정렬 (기본순 / 우선순위순 !!! → !! → ! → 없음)
  const TODO_SORT_KEY = "cfg:todoSort";
  function getTodoSort() {
    try { return localStorage.getItem(TODO_SORT_KEY) === "priority" ? "priority" : "default"; } catch (_) { return "default"; }
  }
  function syncTodoSortUI() {
    const on = getTodoSort() === "priority";
    const btn = document.getElementById("todoSortBtn");
    if (btn) {
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", String(on));
      btn.setAttribute("aria-label", on ? "우선순위순 정렬 (켜짐) — 누르면 기본순" : "기본순 정렬 — 누르면 우선순위순");
    }
    const lbl = document.getElementById("todoSortLabel");
    if (lbl) lbl.textContent = on ? "우선순위순" : "기본순";
  }
  function setTodoSort(mode) {
    try { localStorage.setItem(TODO_SORT_KEY, mode === "priority" ? "priority" : "default"); } catch (_) {}
    syncTodoSortUI();
    renderTodos();
    playRise(document.getElementById("todoList"), 900);
    triggerHaptic(10);
  }

  function renderTodos() {
    syncTodoSortUI();
    const { local, apple } = getAllTodos();
    let rows = [...apple, ...local];
    rows.sort((a, b) => {
      if (!!a.done !== !!b.done) return a.done ? 1 : -1;
      if (!!a.flagged !== !!b.flagged) return a.flagged ? -1 : 1;
      if ((a.due || "9999") !== (b.due || "9999")) return (a.due || "9999").localeCompare(b.due || "9999");
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    if (getTodoSort() === "priority") {
      const rank = { high: 0, mid: 1, low: 2, none: 3 };
      const rk = (t) => (Object.prototype.hasOwnProperty.call(rank, t.priority) ? rank[t.priority] : 1);
      rows.sort((a, b) => {
        if (!!a.done !== !!b.done) return a.done ? 1 : -1;
        const pr = rk(a) - rk(b);
        if (pr) return pr;
        if (!!a.flagged !== !!b.flagged) return a.flagged ? -1 : 1;
        if ((a.due || "9999") !== (b.due || "9999")) return (a.due || "9999").localeCompare(b.due || "9999");
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
    }
    if (todoFilter === "open") rows = rows.filter((t) => !t.done);
    else if (todoFilter === "flagged") rows = rows.filter((t) => !!t.flagged);
    else if (todoFilter === "done") rows = rows.filter((t) => t.done);

    const list = document.getElementById("todoList");
    if (!rows.length) {
      const msg = todoFilter === "flagged"
        ? "깃발 표시된 할 일이 없어요.<br>중요한 항목을 눌러 깃발을 켜 보세요."
        : "할 일이 비어 있어요.<br>위 입력창이나 오른쪽 아래 + 버튼으로 추가해 보세요.";
      list.innerHTML = `<div class="empty-state glass">${msg}</div>`;
      return;
    }

    list.innerHTML = rows.map((t) => {
      const pKey = t.priority || "mid";
      const badge = t.source === "apple"
        ? `<span class="source-badge">${ICONS.apple} ${esc(t.list || "미리알림")}</span>`
        : `${prioMarkHtml(pKey)}<span class="source-badge">${esc(t.list || "개인")}</span>`;
      const due = t.due ? `<span>${esc(formatKoreanDate(t.due))}${t.dueTime ? " " + esc(t.dueTime) : ""}</span>` : "";
      const rep = t.repeat && t.repeat !== "none" ? `<span class="source-badge">${REPEAT_LABEL[t.repeat]}</span>` : "";
      const stCount = Array.isArray(t.subtasks) && t.subtasks.length
        ? `<span class="source-badge">${t.subtasks.filter((s) => s.done).length}/${t.subtasks.length}</span>` : "";
      const flagHtml = t.flagged ? `<span style="display:inline-flex;align-items:center;">${FLAG_ICON}</span>` : "";
      const noteHtml = t.notes ? `<div style="font-size:12px;color:var(--text-muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(t.notes)}</div>` : "";
      const del = t.source === "local"
        ? `<button type="button" class="mini-del-btn" data-deltodo="${esc(t.id)}" aria-label="삭제">${ICONS.trash}</button>`
        : "";
      // v2.1.24: 제목 왼쪽 하늘색 동그라미(.check-ring) 삭제 — 완료 상태는 할 일 편집 시트의 ‘완료’ 토글로 바꾼다
      return `
        <div class="todo-row glass ${t.done ? "done" : ""}">
          <div class="todo-body" data-todobody="${esc(t.id)}" data-src="${t.source}" style="cursor:pointer;">
            <div class="todo-title" style="display:flex;align-items:center;gap:5px;">${flagHtml}<span>${esc(t.title)}</span></div>
            ${noteHtml}
            <div class="todo-meta">${badge}${due}${rep}${stCount}</div>
          </div>
          ${del}
        </div>
      `;
    }).join("");

    list.querySelectorAll("[data-todobody]").forEach((body) => {
      body.addEventListener("click", () => {
        if (body.dataset.src === "local") openTodoSheet(body.dataset.todobody);
      });
    });

    list.querySelectorAll("[data-deltodo]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = `todo:${btn.dataset.deltodo}`;
        // v2.1.22: 목록 카드의 휴지통 아이콘도 바로 삭제하지 않고 ‘삭제할까요?’ 확인 창을 거친다
        openConfirmDelete({
          title: "삭제할까요?",
          leaveEl: btn.closest(".todo-row"),
          onConfirm: () => {
            let title = "";
            let gtaskId = "";
            try { const old = JSON.parse(localStorage.getItem(key) || "{}"); title = old.title || ""; gtaskId = old.gtaskId || ""; } catch (_) {}
            const trashed = moveToTrash(key, "todo", title);
            if (gtaskId) deleteTodoFromGoogle(gtaskId); // v2.0.7: moving to trash also deletes it in Google Tasks
            renderTodos();
            triggerHaptic(14);
            showUndoToast("할 일을 삭제했어요", trashed ? trashUndo(trashed.id) : null);
          }
        });
      });
    });
    refreshHapticOverlays();
  }

  function addQuickTodo() {
    iosHapticPulse(); // v2.1.22: 추가 버튼 탭 햅틱
    const inp = document.getElementById("quickTodoInput");
    const title = inp.value.trim();
    if (!title) {
      openTodoSheet(null);
      return;
    }
    const id = uid("todo");
    const prio = PRIO_META[quickPrioIdx].key;
    localStorage.setItem(`todo:${id}`, JSON.stringify({
      title,
      notes: "",
      done: false,
      priority: prio,
      list: "개인",
      repeat: "none",
      flagged: false,
      subtasks: [],
      due: "",
      dueTime: "",
      createdAt: Date.now()
    }));
    scheduleAutoGdriveBackup(); // v2.0.5: quick todo added
    syncTodoToGoogle(id); // v2.0.7: push to Google Tasks (silent unless a scoped cached token exists)
    inp.value = "";
    renderTodos();
    triggerHaptic(12);
    showToast("할 일을 추가했어요");
  }

  document.getElementById("quickTodoAddBtn").addEventListener("click", addQuickTodo);
  document.getElementById("quickTodoInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); addQuickTodo(); }
  });

  document.getElementById("quickPrioBtn").addEventListener("click", () => {
    // v2.1.22: 우선순위 순환 버튼 — 누를 때마다 햅틱(오버레이 + 직접 펄스 + 진동)
    iosHapticPulse();
    triggerHaptic(10);
    quickPrioIdx = (quickPrioIdx + 1) % PRIO_META.length;
    const pm = PRIO_META[quickPrioIdx];
    const lbl = document.getElementById("quickPrioLabel");
    // v2.1.25: 색 동그라미 대신 텍스트(!! → !!! → ! → 없음)로 표시 + 바뀔 때 부드럽게 롤
    lbl.textContent = pm.label;
    lbl.className = `prio-mark prio-mark-${pm.key}`;
    void lbl.offsetWidth;
    lbl.classList.add("prio-swap");
    clearTimeout(lbl.__swapTimer);
    lbl.__swapTimer = setTimeout(() => lbl.classList.remove("prio-swap"), 260);
    lbl.setAttribute("aria-label", `우선순위 ${pm.name}`);
    const btn = document.getElementById("quickPrioBtn");
    if (btn) btn.setAttribute("aria-label", `우선순위: ${pm.name} (${pm.label})`);
  });

  const TODO_FILTERS = ["all", "open", "flagged", "done"];
  function setTodoFilter(filter) {
    todoFilter = TODO_FILTERS.includes(filter) ? filter : "all";
    const idx = TODO_FILTERS.indexOf(todoFilter);
    const thumb = document.getElementById("todoSegThumb");
    if (thumb) thumb.style.transform = `translateX(${idx * 100}%)`;
    document.querySelectorAll("#todoFilter .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.filter === todoFilter));
    renderTodos();
    playRise(document.getElementById("todoList"), 900); // v2.1.25: 필터가 바뀌면 할 일 목록이 물결처럼 다시 흐른다
  }
  document.querySelectorAll("#todoFilter .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      setTodoFilter(btn.dataset.filter);
      triggerHaptic(8);
    });
  });

  // v2.2.0: 우선순위 정렬 토글 버튼
  (function bindTodoSortBtn() {
    const btn = document.getElementById("todoSortBtn");
    if (!btn) return;
    const ic = document.getElementById("todoSortIcon");
    if (ic && ICONS.sort) ic.innerHTML = ICONS.sort;
    btn.addEventListener("click", () => {
      iosHapticPulse();
      setTodoSort(getTodoSort() === "priority" ? "default" : "priority");
    });
    syncTodoSortUI();
  })();

  // Diary
  function renderMoodButtons() {
    const row = document.getElementById("moodRow");
    row.innerHTML = MOODS.map((m) => `
      <button type="button" class="mood-btn traffic ${selectedMood === m.id ? "selected" : ""}" data-mood="${m.id}" style="background:${m.color};" aria-label="${m.id}"></button>
    `).join("");
    row.querySelectorAll("[data-mood]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedMood = btn.dataset.mood;
        renderMoodButtons();
      });
    });
    refreshHapticOverlays();
  }

  function loadDiaryDate(dateKey) {
    document.getElementById("diaryDateInput").value = dateKey;
    const raw = localStorage.getItem(`diary:${dateKey}`);
    const delBtn = document.getElementById("diaryDeleteBtn");
    if (raw) {
      try {
        const d = JSON.parse(raw);
        selectedMood = entryMoodOf(d); // v2.0.10: 하루 1개 신호등
        document.getElementById("diaryTitleInput").value = d.title || "";
        document.getElementById("diaryBodyInput").value = d.body || "";
        document.getElementById("diaryTagsInput").value = (d.tags || []).join(", ");
        delBtn.style.display = "block";
      } catch (_) {}
    } else {
      selectedMood = "green";
      document.getElementById("diaryTitleInput").value = "";
      document.getElementById("diaryBodyInput").value = "";
      document.getElementById("diaryTagsInput").value = "";
      delBtn.style.display = "none";
    }
    renderMoodButtons();
  }

  // ===== v2.0.4: Diary editor starts collapsed; + 일기 쓰기 toggle / 취소 closes it =====
  function setDiaryEditorOpen(open, dateKey) {
    if (open && diaryView === "mood") setDiaryView("list"); // editor lives in the list view
    diaryEditorOpen = !!open;
    const wrap = document.getElementById("diaryEditorWrap");
    const tog = document.getElementById("diaryWriteToggle");
    if (wrap) wrap.hidden = !diaryEditorOpen;
    if (tog) {
      tog.classList.toggle("open", diaryEditorOpen);
      tog.setAttribute("aria-expanded", diaryEditorOpen ? "true" : "false");
    }
    document.getElementById("diaryWriteToggleIcon").textContent = diaryEditorOpen ? "✕" : "+";
    document.getElementById("diaryWriteToggleLabel").textContent = diaryEditorOpen ? "닫기" : "일기 쓰기";
    loadDiaryDate(diaryEditorOpen ? (dateKey || todayKey) : todayKey);
    refreshHapticOverlays();
  }

  function diaryTitleFor(dateKey, data) {
    if (data && data.title) return data.title;
    if (data && data.body) return String(data.body).replace(/\s+/g, " ").trim().slice(0, 24);
    return `${formatKoreanDate(dateKey)} 일기`;
  }

  function openDiaryMenu(dateKey) {
    diaryMenuDate = dateKey;
    document.getElementById("diaryMenuTitle").textContent = `${formatKoreanDate(dateKey)} · ${dateKey}`;
    document.getElementById("diaryMenuSheet").classList.add("open");
    refreshHapticOverlays();
  }

  function requestDiaryDelete(dateKey) {
    const key = `diary:${dateKey}`;
    let data = null;
    try { data = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) {}
    if (!data) { showToast("삭제할 일기가 없어요"); return; }
    const title = diaryTitleFor(dateKey, data);
    openConfirmDelete({
      title: "삭제할까요?",
      message: "삭제한 항목은 휴지통에 30일간 보관된 후 영구 삭제돼요.",
      confirmText: "삭제",
      onConfirm: () => {
        const trashed = moveToTrash(key, "diary", title);
        if (diaryEditorOpen) setDiaryEditorOpen(false);
        else loadDiaryDate(document.getElementById("diaryDateInput").value || todayKey);
        renderDiary();
        triggerHaptic(14);
        showUndoToast("일기를 삭제했어요", trashed ? trashUndo(trashed.id) : null);
      }
    });
  }

  // ===== v2.0.8: 신호등 한눈에 보기 (mood overview — IMG_0964 mood tracker reference) =====
  // ===== v2.0.9: 신호등은 표정 없는 순수한 빛 원(orb) — 눈·눈썹·입 전부 제거 =====
  // 유리 렌즈 질감(상단 스페큘러·림·하단 반사)은 CSS(.mood-orb)가 테마별로 그린다.
  const MOOD_ORB_TONES = {
    red:    { hi: "#ff9e88", mid: "#e66a4e", lo: "#b8422a" },
    yellow: { hi: "#ffd97a", mid: "#f6bc3f", lo: "#cf9014" },
    green:  { hi: "#a3de8b", mid: "#6bb659", lo: "#3f8738" }
  };
  function moodFaceSvg(mood) {
    const id = mood === "red" ? "red" : mood === "yellow" ? "yellow" : "green";
    const t = MOOD_ORB_TONES[id];
    return `<span class="mood-orb mood-orb-${id}" style="--orb-hi:${t.hi};--orb-mid:${t.mid};--orb-lo:${t.lo}"></span>`;
  }

  function moodLabelOf(id) { return id === "red" ? "빨강" : id === "yellow" ? "노랑" : "초록"; }

  // v2.0.10: 신호등은 하루에 딱 하나 — 날짜(date)당 신호등은 정확히 1개.
  // 옛 데이터에 moods 배열(중복 선택)이 남아 있거나 같은 날짜 항목이 겹쳐 있어도 최신 1개 기준으로 병합한다.
  function entryMoodOf(entry) {
    if (!entry || typeof entry !== "object") return "green";
    if (entry.mood != null && entry.mood !== "") return normalizeMood(entry.mood);
    if (Array.isArray(entry.moods) && entry.moods.length) return normalizeMood(entry.moods[entry.moods.length - 1]);
    return "green";
  }

  // 옛 다중 신호등(moods 배열)을 하루 1개 모델로 로컬 데이터에 정리해 둔다 (백업·분석도 하루 1건으로 일치).
  function normalizeDiaryStorage() {
    let changed = 0;
    readPrefix("diary:").forEach(({ key, data }) => {
      if (!data || typeof data !== "object") return;
      const hasMoods = Array.isArray(data.moods) || (data.mood != null && typeof data.mood !== "string");
      if (!hasMoods) return;
      const next = { ...data, mood: entryMoodOf(data) };
      delete next.moods;
      try { localStorage.setItem(key, JSON.stringify(next)); changed += 1; } catch (_) {}
    });
    return changed;
  }

  // date → 단일 신호등 id 문자열 (하루 1개)
  function getDiaryMoodMap(entries) {
    const map = {};
    const latest = {};
    entries.forEach((e) => {
      if (!e || !e.date) return;
      const ts = Number(e.updatedAt) || 0;
      if (latest[e.date] != null && latest[e.date] > ts) return;
      latest[e.date] = ts;
      map[e.date] = entryMoodOf(e);
    });
    return map;
  }

  function moodStatsForYear(map, year) {
    const counts = { red: 0, yellow: 0, green: 0 };
    let total = 0;
    Object.keys(map).forEach((date) => {
      if (Number(String(date).slice(0, 4)) !== year) return;
      counts[normalizeMood(map[date])] += 1;
      total += 1; // 하루 1건
    });
    return { counts, total };
  }

  function moodStreak(map) {
    let streak = 0;
    let cursor = map[todayKey] ? todayKey : addDaysKey(todayKey, -1);
    let guard = 0;
    while (map[cursor] && guard < 4000) { streak += 1; cursor = addDaysKey(cursor, -1); guard += 1; }
    return streak;
  }

  function setDiaryView(view) {
    diaryView = view === "mood" ? "mood" : "list";
    try { localStorage.setItem("cfg:diaryView", diaryView); } catch (_) {}
    const idx = diaryView === "mood" ? 1 : 0;
    const thumb = document.getElementById("diarySegThumb");
    if (thumb) thumb.style.transform = `translateX(${idx * 100}%)`;
    document.querySelectorAll("#diaryViewSeg .seg-btn").forEach((b) => {
      const on = b.dataset.diaryview === diaryView;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    const isMood = diaryView === "mood";
    const moodViewEl = document.getElementById("moodView");
    const listWrap = document.getElementById("diaryListWrap");
    const writeToggle = document.getElementById("diaryWriteToggle");
    const editorWrap = document.getElementById("diaryEditorWrap");
    if (moodViewEl) moodViewEl.hidden = !isMood;
    if (listWrap) listWrap.hidden = isMood;
    if (writeToggle) writeToggle.hidden = isMood;
    if (editorWrap) editorWrap.hidden = isMood ? true : !diaryEditorOpen;
    renderDiary();
    playRise(isMood ? document.getElementById("moodView") : document.getElementById("diaryHistoryList"), 950); // v2.1.25: 일기 보기 방식 전환에도 부드러운 등장
    refreshHapticOverlays();
  }

  function setMoodAnalysisOpen(open, scroll) {
    moodAnalysisOpen = !!open;
    const tgl = document.getElementById("moodAnalysisToggle");
    const panel = document.getElementById("moodAnalysis");
    if (tgl) tgl.setAttribute("aria-expanded", moodAnalysisOpen ? "true" : "false");
    if (panel) panel.hidden = !moodAnalysisOpen;
    if (scroll && moodAnalysisOpen) {
      setTimeout(() => { if (tgl && tgl.scrollIntoView) tgl.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, 40);
    }
    triggerHaptic(8);
  }

  function shiftMoodMonth(delta) {
    moodMonth += delta;
    if (moodMonth < 0) { moodMonth = 11; moodYear -= 1; }
    if (moodMonth > 11) { moodMonth = 0; moodYear += 1; }
    renderMoodView();
    triggerHaptic(10);
  }

  function renderMoodAnalysis(map, year, month) {
    const panel = document.getElementById("moodAnalysis");
    if (!panel) return;
    const prefix = `${year}-${pad(month + 1)}-`;
    const counts = { red: 0, yellow: 0, green: 0 };
    let recordedDays = 0;
    Object.keys(map).forEach((date) => {
      if (!String(date).startsWith(prefix)) return;
      recordedDays += 1;
      counts[normalizeMood(map[date])] += 1;
    });
    // v2.0.10: 하루 1개 기준 — 빨강 + 노랑 + 초록 = 기록한 날 = 총합
    const total = recordedDays;
    const ranked = MOODS.map((m) => ({ id: m.id, color: m.color, n: counts[m.id] || 0 })).sort((a, b) => b.n - a.n);
    const dominant = ranked[0];
    const pct = total ? Math.round(((dominant && dominant.n) || 0) / total * 100) : 0;
    const streak = moodStreak(map);
    const barSegs = total
      ? MOODS.filter((m) => (counts[m.id] || 0) > 0)
        .map((m) => `<span class="mood-ratio-seg" style="width:${(counts[m.id] / total * 100).toFixed(1)}%;background:${m.color}"></span>`)
        .join("")
      : "";
    const ratioAria = MOODS.map((m) => `${moodLabelOf(m.id)} ${counts[m.id] || 0}건`).join(", ");
    panel.innerHTML = `
      <div class="mood-analysis-grid">
        <div class="mood-stat"><div class="mood-stat-label">기록한 날</div><div class="mood-stat-value">${recordedDays}<small>일</small></div></div>
        <div class="mood-stat"><div class="mood-stat-label">가장 많은 신호등</div><div class="mood-stat-value">${total ? `<span class="mood-stat-face">${moodFaceSvg(dominant.id)}</span>${pct}<small>%</small>` : "–"}</div></div>
        <div class="mood-stat"><div class="mood-stat-label">연속 기록</div><div class="mood-stat-value">${streak}<small>일</small></div></div>
      </div>
      <div class="mood-ratio-title"><span>이번 달 신호등 비율</span><span>${total ? `${total}건` : "기록 없음"}</span></div>
      ${total
        ? `<div class="mood-ratio-bar" role="img" aria-label="${ratioAria}">${barSegs}</div>
           <div class="mood-ratio-legend">${MOODS.map((m) => `<span><i class="mood-ratio-dot" style="background:${m.color}"></i>${moodLabelOf(m.id)} ${counts[m.id] || 0} · ${Math.round((counts[m.id] || 0) / total * 100)}%</span>`).join("")}</div>`
        : `<div class="mood-analysis-empty">이번 달 기록이 아직 없어요. 날짜를 눌러 첫 기록을 남겨 보세요.</div>`}
    `;
  }

  function renderMoodView(entriesArg) {
    const entries = entriesArg || readPrefix("diary:").map(({ key, data }) => ({ date: key.slice(6), ...data }));
    const map = getDiaryMoodMap(entries);
    const year = moodYear;
    const month = moodMonth;
    const ys = moodStatsForYear(map, year);

    const sumEl = document.getElementById("moodSummary");
    if (sumEl) {
      sumEl.innerHTML = `
        <div class="mood-summary-head"><span>기록</span><b>${year}</b></div>
        <div class="mood-summary-row">
          <div class="mood-faces" role="list" aria-label="${year}년 신호등별 기록 수">
            ${MOODS.map((m) => `
              <div class="mood-face-stat" role="listitem" aria-label="${moodLabelOf(m.id)} ${ys.counts[m.id] || 0}건">
                <span class="mood-face-icon">${moodFaceSvg(m.id)}</span>
                <span class="mood-face-count">${ys.counts[m.id] || 0}</span>
              </div>`).join("")}
          </div>
          <button type="button" class="mood-total" id="moodTotalBtn" aria-label="${year}년 총 기록 ${ys.total}건, 월간 분석 보기">
            <b>${ys.total}</b><span class="mood-total-chev">${ICONS.chevR}</span>
          </button>
        </div>`;
      const totalBtn = document.getElementById("moodTotalBtn");
      if (totalBtn) totalBtn.addEventListener("click", () => {
        if (isTapGuardBlocking()) return; // v2.0.9: 스크롤·드래그 끝의 클릭은 무시
        setMoodAnalysisOpen(true, true);
      });
    }

    const titleEl = document.getElementById("moodCalTitle");
    if (titleEl) titleEl.textContent = `${year}년 ${month + 1}월`;
    const grid = document.getElementById("moodGrid");
    if (grid) {
      const first = new Date(year, month, 1);
      const startDow = first.getDay();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const prevDays = new Date(year, month, 0).getDate();
      const cells = [];
      for (let i = startDow - 1; i >= 0; i--) {
        const d = prevDays - i;
        const dt = new Date(year, month - 1, d);
        cells.push({ key: localDateKey(dt), num: d, other: true });
      }
      for (let d = 1; d <= daysInMonth; d++) {
        const dt = new Date(year, month, d);
        cells.push({ key: localDateKey(dt), num: d, other: false });
      }
      while (cells.length % 7 !== 0) {
        const d = cells.length - (startDow + daysInMonth) + 1;
        const dt = new Date(year, month + 1, d);
        cells.push({ key: localDateKey(dt), num: d, other: true });
      }
      grid.innerHTML = cells.map((c) => {
        const mood = map[c.key] || null; // v2.0.10: 하루 1개 신호등
        const isToday = c.key === todayKey;
        const tile = mood
          ? `<span class="mood-tile face">${moodFaceSvg(mood)}</span>`
          : `<span class="mood-tile empty">${c.num}</span>`;
        const [cy, cm, cd] = c.key.split("-").map(Number);
        const label = mood
          ? `${cm}월 ${cd}일 · ${moodLabelOf(mood)} 기록`
          : `${cm}월 ${cd}일 · 기록 없음`;
        return `<button type="button" class="mood-day ${isToday ? "today" : ""} ${c.other ? "other" : ""}" data-mooddate="${c.key}" aria-label="${label}">${tile}</button>`;
      }).join("");
      grid.querySelectorAll("[data-mooddate]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (isTapGuardBlocking()) return; // v2.0.9: 쓸어내리는 스크롤은 날짜를 열지 않는다 (톡 탭만)
          const key = btn.dataset.mooddate;
          setDiaryView("list");
          setDiaryEditorOpen(true, key);
          window.scrollTo({ top: 0, behavior: "smooth" });
          triggerHaptic(10);
        });
      });
      bindTapOnlyGuard(grid);
    }

    renderMoodAnalysis(map, year, month);
    const tgl = document.getElementById("moodAnalysisToggle");
    const panel = document.getElementById("moodAnalysis");
    if (tgl) tgl.setAttribute("aria-expanded", moodAnalysisOpen ? "true" : "false");
    if (panel) panel.hidden = !moodAnalysisOpen;
    refreshHapticOverlays();
  }

  document.querySelectorAll("#diaryViewSeg .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (diaryView === btn.dataset.diaryview) return;
      setDiaryView(btn.dataset.diaryview);
      triggerHaptic(8);
    });
  });
  const moodPrevBtnEl = document.getElementById("moodPrevBtn");
  if (moodPrevBtnEl) moodPrevBtnEl.addEventListener("click", () => { if (isTapGuardBlocking()) return; shiftMoodMonth(-1); });
  const moodNextBtnEl = document.getElementById("moodNextBtn");
  if (moodNextBtnEl) moodNextBtnEl.addEventListener("click", () => { if (isTapGuardBlocking()) return; shiftMoodMonth(1); });
  const moodAnalysisToggleEl = document.getElementById("moodAnalysisToggle");
  if (moodAnalysisToggleEl) moodAnalysisToggleEl.addEventListener("click", () => { if (isTapGuardBlocking()) return; setMoodAnalysisOpen(!moodAnalysisOpen, false); });

  function renderDiary() {
    const entries = readPrefix("diary:")
      .map(({ key, data }) => ({ date: key.slice(6), ...data }))
      .sort((a, b) => b.date.localeCompare(a.date));

    const diaryCountEl = document.getElementById("diaryCount");
    const diaryCountText = `${entries.length}편`;
    if (diaryCountEl.textContent !== diaryCountText) { diaryCountEl.textContent = diaryCountText; tickNumber(diaryCountEl); }
    if (diaryView === "mood") { renderMoodView(entries); return; }
    const hist = document.getElementById("diaryHistoryList");
    if (!entries.length) {
      hist.innerHTML = `<div class="empty-state glass">아직 저장된 일기가 없어요.<br>오늘 하루를 첫 번째 기록으로 남겨 보세요.</div>`;
      return;
    }

    hist.innerHTML = entries.map((e) => {
      const m = MOODS.find((x) => x.id === entryMoodOf(e)) || MOODS[2];
      return `
        <div class="diary-entry-card glass" data-diarydate="${esc(e.date)}">
          <div class="diary-entry-top">
            <span class="diary-entry-date">${esc(formatKoreanDate(e.date))} · ${esc(e.date)}</span>
            <span class="diary-entry-tools">
              <span class="mood-dot-sm" style="background:${m.color};"></span>
              <button type="button" class="diary-more-btn" data-diarymore="${esc(e.date)}" aria-label="더보기">⋯</button>
            </span>
          </div>
          ${e.title ? `<div class="diary-entry-title">${esc(e.title)}</div>` : ""}
          <div class="diary-entry-body">${esc(e.body || "")}</div>
        </div>
      `;
    }).join("");

    hist.querySelectorAll("[data-diarymore]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        openDiaryMenu(btn.dataset.diarymore);
        triggerHaptic(10);
      });
    });

    hist.querySelectorAll("[data-diarydate]").forEach((card) => {
      card.addEventListener("click", () => {
        setDiaryEditorOpen(true, card.dataset.diarydate);
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
    refreshHapticOverlays();
  }

  document.getElementById("diaryWriteToggle").addEventListener("click", () => {
    if (diaryEditorOpen) {
      setDiaryEditorOpen(false);
    } else {
      setDiaryEditorOpen(true, todayKey);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    triggerHaptic(10);
  });

  document.getElementById("diaryCancelBtn").addEventListener("click", () => {
    setDiaryEditorOpen(false);
    triggerHaptic(8);
  });

  document.getElementById("diaryMenuEditBtn").addEventListener("click", () => {
    const dk = diaryMenuDate || todayKey;
    closeSheet("diaryMenuSheet");
    setDiaryEditorOpen(true, dk);
    window.scrollTo({ top: 0, behavior: "smooth" });
    triggerHaptic(10);
  });

  document.getElementById("diaryMenuDeleteBtn").addEventListener("click", () => {
    const dk = diaryMenuDate || todayKey;
    closeSheet("diaryMenuSheet");
    requestDiaryDelete(dk);
  });

  document.getElementById("diaryDateInput").addEventListener("change", (e) => {
    if (e.target.value) loadDiaryDate(e.target.value);
  });
  document.getElementById("diaryTodayBtn").addEventListener("click", () => loadDiaryDate(todayKey));

  document.getElementById("diarySaveBtn").addEventListener("click", () => {
    const dateKey = document.getElementById("diaryDateInput").value || todayKey;
    const title = document.getElementById("diaryTitleInput").value.trim();
    const body = document.getElementById("diaryBodyInput").value.trim();
    const tags = document.getElementById("diaryTagsInput").value.split(",").map((s) => s.trim()).filter(Boolean);
    if (!title && !body) { showToast("제목이나 내용을 입력해 주세요"); return; }
    const diaryKey = `diary:${dateKey}`;
    const diaryPrevRaw = localStorage.getItem(diaryKey); // v2.2.0: 되돌리기용 직전 상태
    localStorage.setItem(diaryKey, JSON.stringify({
      mood: selectedMood, title, body, tags, updatedAt: Date.now()
    }));
    scheduleAutoGdriveBackup(); // v2.0.5: diary saved
    renderDiary();
    setDiaryEditorOpen(false);
    showUndoToast("일기를 저장했어요", () => {
      restoreLocalRaw(diaryKey, diaryPrevRaw);
      scheduleAutoGdriveBackup();
      renderDiary();
      loadDiaryDate(document.getElementById("diaryDateInput").value || todayKey);
      undoDone("일기 저장을 되돌렸어요");
    });
  });

  document.getElementById("diaryDeleteBtn").addEventListener("click", () => {
    const dateKey = document.getElementById("diaryDateInput").value || todayKey;
    requestDiaryDelete(dateKey);
  });

  // Notes
  // v2.1.25: 색상 포인트 선택 UI(renderNoteTints)는 제거됨 — 메모 색상 포인트 기능을 없앴다

  // ===== v2.0.10: 메모 폴더 · 정렬 · 길게 눌러 옮기기 =====
  const NOTE_FOLDER_KEY = "cfg:noteFolders";
  const NOTE_SORT_KEY = "cfg:noteSort";
  const NOTE_SORTS = [
    { id: "updated", label: "최근 수정 순" },
    { id: "titleAsc", label: "가나다 순" },
    { id: "titleDesc", label: "가나다 역순" },
    { id: "createdDesc", label: "생성일 최신 순" },
    { id: "createdAsc", label: "생성일 오래된 순" }
  ];
  let noteFolderFilter = "all"; // all | unfiled | folder id
  let selectedNoteFolderId = null; // folder chosen inside the note editor sheet
  let folderMenuId = null;
  let folderEditId = null;
  let folderEditFromSheet = false;

  function getNoteFolders() {
    try {
      const arr = JSON.parse(localStorage.getItem(NOTE_FOLDER_KEY) || "[]");
      if (!Array.isArray(arr)) return [];
      return arr
        .filter((f) => f && typeof f.id === "string" && typeof f.name === "string")
        .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0) || (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
    } catch (_) { return []; }
  }

  function saveNoteFolders(list) {
    try { localStorage.setItem(NOTE_FOLDER_KEY, JSON.stringify(list)); } catch (_) {}
    if (typeof scheduleAutoGdriveBackup === "function") scheduleAutoGdriveBackup();
  }

  function noteFolderName(id) {
    if (!id) return "미분류";
    const f = getNoteFolders().find((x) => x.id === id);
    return f ? f.name : "미분류";
  }

  function getNoteSort() {
    try {
      const s = localStorage.getItem(NOTE_SORT_KEY);
      return NOTE_SORTS.some((o) => o.id === s) ? s : "updated";
    } catch (_) { return "updated"; }
  }

  function setNoteSort(id) {
    const valid = NOTE_SORTS.some((o) => o.id === id) ? id : "updated";
    try { localStorage.setItem(NOTE_SORT_KEY, valid); } catch (_) {}
    setNoteSortMenu(false);
    renderNotes();
    triggerHaptic(10);
  }

  function syncNoteSortUI() {
    const cur = getNoteSort();
    const meta = NOTE_SORTS.find((o) => o.id === cur) || NOTE_SORTS[0];
    const lbl = document.getElementById("noteSortLabel");
    if (lbl) lbl.textContent = meta.label;
    document.querySelectorAll("#noteSortMenu .notes-sort-opt").forEach((b) => {
      const on = b.dataset.notesort === cur;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  function setNoteSortMenu(open) {
    const menu = document.getElementById("noteSortMenu");
    const btn = document.getElementById("noteSortBtn");
    if (!menu || !btn) return;
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.classList.toggle("open", !!open);
  }

  const noteSortIconEl = document.getElementById("noteSortIcon");
  if (noteSortIconEl) noteSortIconEl.innerHTML = ICONS.sort;
  const noteSortBtnEl = document.getElementById("noteSortBtn");
  if (noteSortBtnEl) noteSortBtnEl.addEventListener("click", (e) => {
    e.stopPropagation();
    const menu = document.getElementById("noteSortMenu");
    setNoteSortMenu(!!(menu && menu.hidden));
    triggerHaptic(8);
  });
  document.querySelectorAll("#noteSortMenu .notes-sort-opt").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      setNoteSort(b.dataset.notesort);
    });
  });
  document.addEventListener("pointerdown", (e) => {
    if (!e.target || !e.target.closest) return;
    if (!e.target.closest(".notes-sort-wrap")) setNoteSortMenu(false);
  }, { passive: true });

  function noteCompare(a, b) {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1; // pinned notes stay on top
    const mode = getNoteSort();
    const ta = String(a.title || "");
    const tb = String(b.title || "");
    switch (mode) {
      case "titleAsc": return ta.localeCompare(tb, "ko") || String(a.id).localeCompare(String(b.id));
      case "titleDesc": return tb.localeCompare(ta, "ko") || String(b.id).localeCompare(String(a.id));
      case "createdDesc": return (Number(b.createdAt) || Number(b.updatedAt) || 0) - (Number(a.createdAt) || Number(a.updatedAt) || 0);
      case "createdAsc": return (Number(a.createdAt) || Number(a.updatedAt) || 0) - (Number(b.createdAt) || Number(b.updatedAt) || 0);
      case "updated":
      default: return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
    }
  }

  function renderNoteFolderBar(allNotes, folders) {
    const bar = document.getElementById("noteFolderBar");
    if (!bar) return;
    const total = allNotes.length;
    const unfiled = allNotes.filter((n) => !n.folderId).length;
    const counts = {};
    allNotes.forEach((n) => { if (n.folderId) counts[n.folderId] = (counts[n.folderId] || 0) + 1; });
    const isAll = noteFolderFilter === "all";
    const isUnfiled = noteFolderFilter === "unfiled";
    let html = "";
    html += `<button type="button" class="folder-chip folder-chip-all ${isAll ? "active" : ""}" data-folderfilter="all" role="tab" aria-selected="${isAll ? "true" : "false"}">`
      + `<span class="folder-name">전체</span><span class="folder-count">${total}</span></button>`;
    html += `<div class="folder-chip folder-chip-drop ${isUnfiled ? "active" : ""}" data-folderfilter="unfiled" data-dropfolder="unfiled" role="tab" tabindex="0" aria-selected="${isUnfiled ? "true" : "false"}">`
      + `<span class="folder-ic">${ICONS.inbox}</span><span class="folder-name">미분류</span><span class="folder-count">${unfiled}</span></div>`;
    folders.forEach((f) => {
      const on = noteFolderFilter === f.id;
      html += `<div class="folder-chip folder-chip-drop ${on ? "active" : ""}" data-folderfilter="${esc(f.id)}" data-dropfolder="${esc(f.id)}" role="tab" tabindex="0" aria-selected="${on ? "true" : "false"}">`
        + `<span class="folder-ic">${ICONS.folder}</span><span class="folder-name">${esc(f.name)}</span><span class="folder-count">${counts[f.id] || 0}</span>`
        + `<button type="button" class="folder-more" data-foldermore="${esc(f.id)}" aria-label="${esc(f.name)} 폴더 관리">⋯</button></div>`;
    });
    bar.innerHTML = html;

    bar.querySelectorAll("[data-folderfilter]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target.closest && e.target.closest(".folder-more")) return;
        if (isTapGuardBlocking()) return; // v2.1.3: 폴더 칩 바 가로 스크롤/드래그 끝의 클릭은 무시
        const next = el.dataset.folderfilter;
        if (noteFolderFilter === next) return;
        noteFolderFilter = next;
        iosHapticPulse(); // v2.1.3: 전체·미분류·폴더 칩 탭 햅틱(Android 진동 + iOS 펄스)
        triggerHaptic(8);
        renderNotes();
        playRise(document.getElementById("notesGrid"), 950); // v2.1.25: 폴더를 바꾸면 메모 카드가 물결처럼 올라온다
      });
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); el.click(); }
      });
      // long-press a user folder chip → rename / delete sheet
      if (el.dataset.dropfolder && el.dataset.dropfolder !== "unfiled") {
        let pressTimer = 0;
        let sx = 0, sy = 0;
        el.addEventListener("pointerdown", (e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          if (e.target.closest && e.target.closest(".folder-more")) return;
          sx = e.clientX; sy = e.clientY;
          clearTimeout(pressTimer);
          pressTimer = setTimeout(() => { pressTimer = 0; openFolderMenu(el.dataset.folderfilter); }, 520);
        });
        el.addEventListener("pointermove", (e) => {
          if (!pressTimer) return;
          if (Math.hypot(e.clientX - sx, e.clientY - sy) > 10) { clearTimeout(pressTimer); pressTimer = 0; }
        });
        el.addEventListener("pointerup", () => { clearTimeout(pressTimer); pressTimer = 0; });
        el.addEventListener("pointercancel", () => { clearTimeout(pressTimer); pressTimer = 0; });
      }
    });
    bar.querySelectorAll("[data-foldermore]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openFolderMenu(btn.dataset.foldermore);
      });
    });
    refreshHapticOverlays(); // v2.1.3: 전체·미분류·폴더 칩에 iOS switch 햅틱 오버레이 부착
  }

  // "+ 폴더" button sits outside the scrollable chip bar so it is always reachable
  const folderAddBtnEl = document.getElementById("folderAddBtn");
  if (folderAddBtnEl) {
    folderAddBtnEl.innerHTML = `${ICONS.folderPlus}<span>폴더</span>`;
    folderAddBtnEl.addEventListener("click", () => openFolderEdit(null, false));
  }

  function openFolderMenu(id) {
    const f = getNoteFolders().find((x) => x.id === id);
    if (!f) return;
    folderMenuId = id;
    document.getElementById("folderMenuTitle").textContent = f.name;
    const sheet = document.getElementById("folderMenuSheet");
    sheet._hideToken = (sheet._hideToken || 0) + 1;
    clearTimeout(sheet._closeTimer);
    sheet.classList.remove("closing");
    sheet.classList.add("open");
    refreshHapticOverlays();
    triggerHaptic(10);
  }

  function openFolderEdit(id, fromSheet) {
    folderEditId = id || null;
    folderEditFromSheet = !!fromSheet;
    const f = id ? getNoteFolders().find((x) => x.id === id) : null;
    document.getElementById("folderEditTitle").textContent = f ? "폴더 이름 변경" : "새 폴더";
    const inp = document.getElementById("folderNameInput");
    inp.value = f ? f.name : "";
    const modal = document.getElementById("folderEditModal");
    modal._hideToken = (modal._hideToken || 0) + 1;
    clearTimeout(modal._closeTimer);
    modal.classList.remove("closing");
    modal.classList.add("open");
    setTimeout(() => { try { inp.focus(); } catch (_) {} }, 140);
    refreshHapticOverlays();
    triggerHaptic(8);
  }

  function closeFolderEdit() {
    hideBackdrop(document.getElementById("folderEditModal"));
    folderEditId = null;
    folderEditFromSheet = false;
  }

  function saveFolderName() {
    const inp = document.getElementById("folderNameInput");
    const name = inp.value.trim();
    if (!name) { showToast("폴더 이름을 입력해 주세요"); return; }
    const list = getNoteFolders();
    if (folderEditId) {
      const f = list.find((x) => x.id === folderEditId);
      if (f) f.name = name;
      saveNoteFolders(list);
      showToast("폴더 이름을 바꿨어요");
    } else {
      const id = uid("fld");
      const maxOrder = list.reduce((m, x) => Math.max(m, Number(x.order) || 0), 0);
      list.push({ id, name, createdAt: Date.now(), order: maxOrder + 1 });
      saveNoteFolders(list);
      if (folderEditFromSheet) {
        selectedNoteFolderId = id;
        renderNoteFolderPicker();
        scheduleNoteAutosave(); // v2.1.3: 새 폴더 선택도 자동저장
      }
      showToast(`'${name}' 폴더를 만들었어요`);
    }
    closeFolderEdit();
    renderNotes();
    triggerHaptic(12);
  }

  function requestFolderDelete(id) {
    const f = getNoteFolders().find((x) => x.id === id);
    if (!f) return;
    openConfirmDelete({
      title: `'${f.name}' 폴더를 삭제할까요?`,
      message: "폴더 안의 메모는 삭제되지 않고 '미분류'로 옮겨져요.",
      confirmText: "삭제",
      onConfirm: () => {
        saveNoteFolders(getNoteFolders().filter((x) => x.id !== id));
        readPrefix("note:").forEach(({ key, data }) => {
          if (data && data.folderId === id) {
            const next = { ...data, folderId: null };
            try { localStorage.setItem(key, JSON.stringify(next)); } catch (_) {}
          }
        });
        if (noteFolderFilter === id) noteFolderFilter = "all";
        if (selectedNoteFolderId === id) selectedNoteFolderId = null;
        renderNotes();
        triggerHaptic(14);
        showToast(`'${f.name}' 폴더를 삭제했어요`);
      }
    });
  }

  document.getElementById("folderEditCancelBtn").addEventListener("click", closeFolderEdit);
  document.getElementById("folderSaveBtn").addEventListener("click", saveFolderName);
  document.getElementById("folderNameInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); saveFolderName(); }
  });
  document.getElementById("folderMenuRenameBtn").addEventListener("click", () => {
    const id = folderMenuId;
    closeSheet("folderMenuSheet");
    if (id) setTimeout(() => openFolderEdit(id, false), 30);
  });
  document.getElementById("folderMenuDeleteBtn").addEventListener("click", () => {
    const id = folderMenuId;
    closeSheet("folderMenuSheet");
    if (id) setTimeout(() => requestFolderDelete(id), 30);
  });

  // ===== v2.1.24: 메모 리치 텍스트 — 연한 형광펜 5색 · 하이퍼링크 =====
  // 텍스트 블록(blk.text)·토글 본문(blk.body)의 평문 위에 문자 오프셋 범위(marks: 형광펜 / links: 링크)로 저장한다.
  // 저장 구조는 기존 note:<id> JSON 의 blocks[] 안에 marks·links 로만 추가되어 Google Drive 백업·복원도 그대로 따라간다.
  const NOTE_HL_COLORS = [
    { id: "yellow", label: "노랑" },
    { id: "green", label: "초록" },
    { id: "blue", label: "파랑" },
    { id: "pink", label: "분홍" },
    { id: "purple", label: "보라" }
  ];
  const NOTE_HL_MAP = {};
  NOTE_HL_COLORS.forEach((c) => { NOTE_HL_MAP[c.id] = c; });

  // 허용 스킴(http · https · mailto)만 통과 — javascript: 등은 차단. 스킴이 없으면 https:// 를 붙인다.
  function safeNoteLinkUrl(raw) {
    let u = String(raw == null ? "" : raw).trim();
    if (!u) return "";
    if (!/^[a-zA-Z][a-zA-Z0-9+.\-]*:/.test(u)) u = "https://" + u;
    try {
      const p = new URL(u);
      if (!/^(https?:|mailto:)$/i.test(p.protocol)) return "";
      return p.href;
    } catch (_) { return ""; }
  }

  function noteClampRanges(list, len) {
    return (Array.isArray(list) ? list : [])
      .map((r) => ({ ...r, s: Math.max(0, Math.min(Number(r.s) | 0, len)), e: Math.max(0, Math.min(Number(r.e) | 0, len)) }))
      .filter((r) => r.e > r.s)
      .sort((a, b) => a.s - b.s || a.e - b.e);
  }
  function noteCleanMarks(list, len) {
    return noteClampRanges((Array.isArray(list) ? list : []).filter((m) => m && NOTE_HL_MAP[m.c]), len || 1e9)
      .map((m) => ({ t: "hl", c: m.c, s: m.s, e: m.e }));
  }
  function noteCleanLinks(list, len) {
    return noteClampRanges((Array.isArray(list) ? list : []).map((l) => {
      if (!l) return null;
      const u = safeNoteLinkUrl(l.u);
      return u ? { u, s: l.s, e: l.e } : null;
    }).filter(Boolean), len || 1e9);
  }
  function noteRichSegments(text, marks, links) {
    const len = text.length;
    const ms = noteClampRanges(marks, len), ls = noteClampRanges(links, len);
    const cuts = new Set([0, len]);
    ms.forEach((m) => { cuts.add(m.s); cuts.add(m.e); });
    ls.forEach((l) => { cuts.add(l.s); cuts.add(l.e); });
    const pts = Array.from(cuts).sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < pts.length - 1; i += 1) {
      const s = pts[i], e = pts[i + 1];
      if (e <= s) continue;
      const hl = ms.find((m) => m.s <= s && m.e >= e);
      const lk = ls.find((l) => l.s <= s && l.e >= e);
      out.push({ s, e, text: text.slice(s, e), hl: hl ? hl.c : "", link: lk ? lk.u : "" });
    }
    return out;
  }
  // 메모 목록 미리보기용 HTML — 형광펜은 <mark>, 링크는 새 탭으로 열리는 <a>
  function notePreviewRichHtml(text, marks, links) {
    const t = String(text == null ? "" : text);
    if (!t) return "";
    const hasRich = (Array.isArray(marks) && marks.length) || (Array.isArray(links) && links.length);
    if (!hasRich) return esc(t);
    return noteRichSegments(t, marks, links).map((sg) => {
      let h = esc(sg.text);
      if (sg.hl) h = `<mark class="note-hl note-hl-${sg.hl}">${h}</mark>`;
      if (sg.link) h = `<a class="note-link" href="${esc(sg.link)}" target="_blank" rel="noopener noreferrer">${h}</a>`;
      return h;
    }).join("");
  }
  // 편집기 textarea 뒤에 깔리는 미러 레이어 — 배경(형광펜)·밑줄(링크)만 그린다(글자는 투명, pointer-events 없음)
  function noteMirrorHtml(text, marks, links) {
    const t = String(text == null ? "" : text);
    if (!t) return "";
    return noteRichSegments(t, marks, links).map((sg) => {
      let h = esc(sg.text);
      if (sg.hl) h = `<span class="note-hl-mirror note-hl-${sg.hl}">${h}</span>`;
      if (sg.link) h = `<span class="note-link-mirror">${h}</span>`;
      return h;
    }).join("") + "\u200b";
  }
  // 편집으로 텍스트가 바뀌었을 때 문자 범위를 함께 이동(공통 접두/접미 diff). pendingColor 가 있으면 새로 입력된 글자에 형광펜 적용.
  function noteShiftRanges(list, oldLen, newLen, p, s) {
    const delta = newLen - oldLen;
    const mapPos = (pos, isEnd) => {
      if (pos <= p) return pos;
      if (pos >= oldLen - s) return pos + delta;
      if (!isEnd) return p;
      return p + Math.max(0, newLen - s - p);
    };
    return (Array.isArray(list) ? list : []).map((r) => {
      let ns = mapPos(r.s, false), ne = mapPos(r.e, true);
      ns = Math.max(0, Math.min(ns, newLen));
      ne = Math.max(0, Math.min(ne, newLen));
      if (ne <= ns) return null;
      return { ...r, s: ns, e: ne };
    }).filter(Boolean);
  }
  function noteApplyShiftToBlock(blk, oldText, newText, pendingColor) {
    if (!blk) return;
    oldText = String(oldText == null ? "" : oldText);
    newText = String(newText == null ? "" : newText);
    const oldLen = oldText.length, newLen = newText.length;
    if (oldLen === newLen) return;
    let p = 0;
    while (p < oldLen && p < newLen && oldText.charCodeAt(p) === newText.charCodeAt(p)) p += 1;
    let s = 0;
    while (s < oldLen - p && s < newLen - p && oldText.charCodeAt(oldLen - 1 - s) === newText.charCodeAt(newLen - 1 - s)) s += 1;
    blk.marks = noteShiftRanges(blk.marks || [], oldLen, newLen, p, s);
    blk.links = noteShiftRanges(blk.links || [], oldLen, newLen, p, s);
    const delta = newLen - oldLen;
    const pureInsert = oldLen - s === p;
    if (pendingColor && delta > 0 && pureInsert) {
      const insS = p, insE = p + delta;
      blk.marks = blk.marks || [];
      let merged = false;
      blk.marks.forEach((m) => { if (!merged && m.c === pendingColor && m.e === insS) { m.e = insE; merged = true; } });
      if (!merged) blk.marks.forEach((m) => { if (!merged && m.c === pendingColor && m.s === insE) { m.s = insS; merged = true; } });
      if (!merged) blk.marks.push({ t: "hl", c: pendingColor, s: insS, e: insE });
    }
  }
  // 평문을 다듬은 뒤(앞뒤 공백 제거 등)의 문자 범위를 정리
  function noteSliceRich(marks, links, rawText, cleanedText) {
    const raw = String(rawText == null ? "" : rawText);
    const clean = String(cleanedText == null ? "" : cleanedText);
    let off = raw === clean ? 0 : raw.indexOf(clean);
    if (off < 0) off = 0;
    const len = clean.length;
    const cut = (arr) => (Array.isArray(arr) ? arr : []).map((r) => ({ ...r, s: Math.max(0, Math.min(r.s - off, len)), e: Math.max(0, Math.min(r.e - off, len)) })).filter((r) => r.e > r.s);
    return { marks: cut(marks), links: cut(links) };
  }

  function noteSearchText(n) {
    const tg = Array.isArray(n.toggles) ? n.toggles : [];
    return [
      n.title || "", n.body || "",
      ...tg.map((t) => `${(t && t.title) || ""} ${(t && t.body) || ""}`)
    ].join(" ").toLowerCase();
  }

  function noteDisplayTitle(n) {
    if (n.title) return n.title;
    const tg = Array.isArray(n.toggles) ? n.toggles.find((t) => t && String(t.title || "").trim()) : null;
    if (tg) return String(tg.title).trim();
    return "제목 없음";
  }

  function noteToggleList(n) {
    // v2.0.11: 토글 블록 — 기존 메모에는 필드가 없으므로 항상 []로 정규화
    return (Array.isArray(n && n.toggles) ? n.toggles : [])
      .filter((t) => t && (String(t.title || "").trim() || String(t.body || "").trim()));
  }
  // v2.1.16: 카드 미리보기용 블록 순서 — n.blocks 가 있으면 그 순서(텍스트·토글 섞인 흐름),
  // 없으면 구형 n.body + n.toggles 순으로 100% 호환
  function noteCardBlocks(n) {
    const out = [];
    if (n && Array.isArray(n.blocks) && n.blocks.length) {
      n.blocks.forEach((b) => {
        if (!b || typeof b !== "object") return;
        if (b.type === "toggle") {
          const title = String(b.title == null ? "" : b.title).trim();
          const body = String(b.body == null ? "" : b.body).trim();
          if (title || body) out.push({ type: "toggle", title, body, marks: b.marks, links: b.links });
        } else if (b.type === "text") {
          const text = String(b.text == null ? "" : b.text).replace(/^\n+|\n+$/g, "");
          if (text.trim()) {
            const rich = noteSliceRich(b.marks, b.links, String(b.text == null ? "" : b.text).replace(/^\n+|\n+$/g, ""), text);
            out.push({ type: "text", text, marks: rich.marks, links: rich.links });
          }
        }
      });
      if (out.length) return out;
    }
    const body = n && n.body != null ? String(n.body).trim() : "";
    if (body) out.push({ type: "text", text: body });
    noteToggleList(n).forEach((t) => out.push({ type: "toggle", title: String(t.title || "").trim(), body: String(t.body || "").trim(), marks: t.marks, links: t.links }));
    return out;
  }

  // ===== v2.1.24: 메모 목록 보기 방식 — 기본 카드 · 네모 썸네일 · 제목만 · 작게 =====
  const NOTE_VIEW_KEY = "cfg:noteView";
  const NOTE_VIEWS = [
    { id: "card", label: "기본", short: "기본" },
    { id: "thumb", label: "네모 썸네일", short: "네모" },
    { id: "title", label: "제목만", short: "제목만" },
    { id: "compact", label: "작게", short: "작게" }
  ];
  const NOTE_VIEW_ICONS = {
    card: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="3.4"/><path d="M7 9h10M7 12.5h7"/></svg>`,
    thumb: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.8"/><rect x="13" y="4" width="7" height="7" rx="1.8"/><rect x="4" y="13" width="7" height="7" rx="1.8"/><rect x="13" y="13" width="7" height="7" rx="1.8"/></svg>`,
    title: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M4 12h16M4 17h10"/></svg>`,
    compact: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="5.4" rx="2"/><rect x="3.5" y="13.6" width="17" height="5.4" rx="2"/></svg>`
  };
  function getNoteView() {
    try {
      const v = localStorage.getItem(NOTE_VIEW_KEY);
      return NOTE_VIEWS.some((o) => o.id === v) ? v : "card";
    } catch (_) { return "card"; }
  }
  function syncNoteViewUI() {
    const cur = getNoteView();
    const meta = NOTE_VIEWS.find((o) => o.id === cur) || NOTE_VIEWS[0];
    const lbl = document.getElementById("noteViewLabel");
    if (lbl) lbl.textContent = meta.short;
    const ic = document.getElementById("noteViewIcon");
    if (ic) ic.innerHTML = NOTE_VIEW_ICONS[cur] || NOTE_VIEW_ICONS.card;
    document.querySelectorAll("#noteViewMenu .notes-sort-opt").forEach((b) => {
      const on = b.dataset.noteview === cur;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
  }
  function setNoteViewMenu(open) {
    const menu = document.getElementById("noteViewMenu");
    const btn = document.getElementById("noteViewBtn");
    if (!menu || !btn) return;
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.classList.toggle("open", !!open);
  }
  function setNoteView(id) {
    const valid = NOTE_VIEWS.some((o) => o.id === id) ? id : "card";
    try { localStorage.setItem(NOTE_VIEW_KEY, valid); } catch (_) {}
    setNoteViewMenu(false);
    setNoteSortMenu(false);
    renderNotes();
    playRise(document.getElementById("notesGrid"), 950); // v2.1.25: 보기 방식이 바뀌면 메모 카드가 물결처럼 올라온다
    triggerHaptic(10);
  }
  document.querySelectorAll("#noteViewMenu .notes-sort-opt").forEach((b) => {
    b.addEventListener("click", (e) => { e.stopPropagation(); setNoteView(b.dataset.noteview); });
  });

  function renderNotes() {
    const q = document.getElementById("noteSearchInput").value.trim().toLowerCase();
    const folders = getNoteFolders();
    const folderIds = new Set(folders.map((f) => f.id));
    if (noteFolderFilter !== "all" && noteFolderFilter !== "unfiled" && !folderIds.has(noteFolderFilter)) noteFolderFilter = "all";
    const allNotes = readPrefix("note:")
      .map(({ key, data }) => ({ id: key.slice(5), ...data }))
      .map((n) => ({ ...n, folderId: n.folderId && folderIds.has(n.folderId) ? n.folderId : null }));

    renderNoteFolderBar(allNotes, folders);
    syncNoteSortUI();
    syncNoteViewUI();
    const noteView = getNoteView();

    const notes = allNotes
      .filter((n) => {
        if (q && !noteSearchText(n).includes(q)) return false;
        if (noteFolderFilter === "unfiled") return !n.folderId;
        if (noteFolderFilter !== "all") return n.folderId === noteFolderFilter;
        return true;
      })
      .sort(noteCompare);

    const grid = document.getElementById("notesGrid");
    grid.className = `notes-grid note-view-${noteView}`;
    if (!notes.length) {
      let emptyMsg;
      if (q) emptyMsg = "검색 결과가 없어요.";
      else if (noteFolderFilter === "unfiled") emptyMsg = "미분류 메모가 없어요.<br>메모 오른쪽 위 ⋯ 버튼에서 폴더로 옮길 수 있어요.";
      else if (noteFolderFilter !== "all") emptyMsg = "이 폴더에 메모가 없어요.<br>메모 오른쪽 위 ⋯ 버튼에서 폴더를 옮길 수 있어요.";
      else emptyMsg = "저장된 메모가 없어요.<br>오른쪽 아래 + 버튼으로 메모를 남겨 보세요.";
      grid.innerHTML = `<div class="empty-state glass" style="grid-column:1/-1;">${emptyMsg}</div>`;
      return;
    }

    grid.innerHTML = notes.map((n) => {
      const d = new Date(n.updatedAt || Date.now());
      const timeStr = `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      const folderName = n.folderId ? noteFolderName(n.folderId) : "";
      const folderTag = folderName ? `<span class="note-folder-tag">${ICONS.folder}<span>${esc(folderName)}</span></span>` : "";
      const pinHtml = n.pinned ? `<span class="note-pin-ic" style="color:var(--accent);display:inline-flex;">${ICONS.pin}</span>` : "";
      const moreBtn = `<button type="button" class="note-card-more" data-notemore="${esc(n.id)}" aria-label="메모 옵션" aria-haspopup="menu" aria-controls="noteCtxMenu">${ICONS.dots}</button>`;
      const titleHtml = `<div class="note-title-wrap">
              <span class="note-title">${esc(noteDisplayTitle(n))}</span>
            </div>`;
      // v2.1.24: 제목만 보기 — 제목 + 시각만 한 줄로
      if (noteView === "title") {
        return `
        <div class="note-card glass note-card-titleonly" data-noteid="${esc(n.id)}">
          <div class="note-head">
            ${titleHtml}
            <div class="note-head-actions">
              <span class="note-time note-time-inline">${timeStr}</span>
              ${pinHtml}
              ${moreBtn}
            </div>
          </div>
        </div>
      `;
      }
      // v2.0.11: 토글 블록 미리보기 — 탭 한 번으로 카드 안에서 바로 접고 펼친다
      // v2.1.16: 편집기와 같은 블록 순서·줄바꿈 그대로 — 텍스트 블록은 .note-preview, 토글은 미니 토글
      // v2.1.24: 형광펜(<mark>)·링크(<a>) 미리보기 렌더
      const cardBlocks = noteCardBlocks(n);
      const blocksHtml = cardBlocks.length ? `
        <div class="note-card-blocks">
          ${cardBlocks.map((b, i) => {
            if (b.type !== "toggle") return `<div class="note-preview">${notePreviewRichHtml(b.text, b.marks, b.links)}</div>`;
            const tTitle = esc(String(b.title || "").trim() || "토글");
            const tBody = String(b.body || "").trim();
            if (!tBody) {
              return `<div class="note-mini-toggle is-static"><span class="note-mini-static-row"><span class="note-mini-tri" aria-hidden="true"></span>${tTitle}</span></div>`;
            }
            return `<div class="note-mini-toggle" data-minitgl="${i}">
              <button type="button" class="note-mini-toggle-head" data-notetoggle="${i}" aria-expanded="false">
                <span class="note-mini-tri" aria-hidden="true"></span>
                <span class="note-mini-title">${tTitle}</span>
              </button>
              <div class="note-mini-body"><div class="note-mini-body-inner">${notePreviewRichHtml(tBody, b.marks, b.links)}</div></div>
            </div>`;
          }).join("")}
        </div>` : "";
      return `
        <div class="note-card glass" data-noteid="${esc(n.id)}">
          <div class="note-head">
            ${titleHtml}
            <div class="note-head-actions">
              ${pinHtml}
              ${moreBtn}
            </div>
          </div>
          ${blocksHtml}
          <div class="note-foot">
            <span class="note-time">${timeStr}</span>
            ${folderTag}
          </div>
        </div>
      `;
    }).join("");

    grid.querySelectorAll("[data-notetoggle]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const item = btn.closest(".note-mini-toggle");
        if (!item) return;
        const open = !item.classList.contains("open");
        item.classList.toggle("open", open);
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        noteToggleHaptic(8);
      });
    });

    grid.querySelectorAll("[data-noteid]").forEach((card) => {
      card.addEventListener("click", (e) => {
        if (e.target && e.target.closest && e.target.closest("a.note-link")) return; // v2.1.24: 링크는 새 탭으로
        if (isTapGuardBlocking()) return; // v2.1.24: 카드 위 스크롤 드래그 끝의 클릭은 무시
        iosHapticPulse();
        triggerHaptic(8);
        const raw = localStorage.getItem(`note:${card.dataset.noteid}`);
        if (raw) {
          try { openNoteSheet(card.dataset.noteid, JSON.parse(raw)); } catch (_) {}
        }
      });
    });

    // v2.1.23: 메모 카드 오른쪽 위 ⋯ 버튼 — 길게 누르기 대신 이 버튼으로 메모 메뉴를 연다
    grid.querySelectorAll("[data-notemore]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const noteId = btn.dataset.notemore;
        if (!noteId) return;
        triggerHaptic(8);
        iosHapticPulse();
        openNoteContextMenu(noteId, btn);
      });
    });
    refreshHapticOverlays();
  }

  // v2.1.24: 보기 방식 버튼(팝오버)은 위 정의 뒤에 바인딩
  (function bindNoteViewBtn() {
    const btn = document.getElementById("noteViewBtn");
    if (!btn) return;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const menu = document.getElementById("noteViewMenu");
      setNoteSortMenu(false);
      setNoteViewMenu(!!(menu && menu.hidden));
      triggerHaptic(8);
    });
    document.addEventListener("pointerdown", (e) => {
      if (!e.target || !e.target.closest) return;
      if (!e.target.closest(".notes-view-wrap")) setNoteViewMenu(false);
    }, { passive: true });
  })();

  document.getElementById("noteSearchInput").addEventListener("input", renderNotes);

  // v2.1.23: 메모 카드 길게 누르기·드래그 제거 — 메뉴는 카드 오른쪽 위 ⋯ 버튼(data-notemore)에서 연다.
  //   폴더 이동도 ⋯ 메뉴의 ‘폴더로 이동’에서 처리한다.
  function moveNoteToFolder(noteId, folderId) {
    const key = `note:${noteId}`;
    let data = null;
    try { data = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) {}
    if (!data) return false;
    const nextFolder = folderId || null;
    if ((data.folderId || null) === nextFolder) {
      showToast(nextFolder ? `'${noteFolderName(nextFolder)}'에 이미 있어요` : "이미 미분류에 있어요");
      return false;
    }
    const prevRaw = localStorage.getItem(key); // v2.2.0: 되돌리기용 직전 상태
    data.folderId = nextFolder;
    localStorage.setItem(key, JSON.stringify(data));
    if (typeof scheduleAutoGdriveBackup === "function") scheduleAutoGdriveBackup();
    triggerHaptic(14);
    showUndoToast(`'${nextFolder ? noteFolderName(nextFolder) : "미분류"}'에 옮겼어요`, () => {
      restoreLocalRaw(key, prevRaw);
      scheduleAutoGdriveBackup();
      renderNotes();
      undoDone("폴더 이동을 되돌렸어요");
    });
    if (activeTab === "notes") renderNotes();
    return true;
  }

  // ===== 메모 컨텍스트 메뉴 (편집 · 고정 · 폴더로 이동 · 복제 · 삭제) — v2.1.23: 카드 오른쪽 위 ⋯ 버튼에서 열림 =====
  let noteCtxNoteId = null;
  let noteCtxAnchorEl = null;
  let noteCtxOpen = false;
  let noteCtxCloseTimer = 0;

  function noteCtxData() {
    if (!noteCtxNoteId) return null;
    try { return JSON.parse(localStorage.getItem(`note:${noteCtxNoteId}`) || "null"); } catch (_) { return null; }
  }

  function positionNoteCtxMenu(anchorEl) {
    const menu = document.getElementById("noteCtxMenu");
    if (!menu) return;
    const anchor = anchorEl || noteCtxAnchorEl || (noteCtxNoteId ? document.querySelector(`.note-card[data-noteid="${noteCtxNoteId}"]`) : null);
    const mw = menu.offsetWidth || 272;
    const mh = menu.offsetHeight || 260;
    const vw = window.innerWidth || 390;
    const vh = window.innerHeight || 844;
    const pad = 12;
    let left, top, originX = mw / 2, originY = mh / 2;
    const rect = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
    if (rect && (rect.width || rect.height)) {
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      left = Math.max(pad, Math.min(cx - mw / 2, vw - mw - pad));
      const gap = 10;
      const roomAbove = rect.top - gap - pad;
      const roomBelow = vh - rect.bottom - gap - pad;
      if (roomAbove >= mh) top = rect.top - gap - mh;
      else if (roomBelow >= mh) top = rect.bottom + gap;
      else if (roomAbove >= roomBelow) top = Math.max(pad, rect.top - gap - mh);
      else top = Math.min(vh - mh - pad, rect.bottom + gap);
      top = Math.max(pad, Math.min(top, vh - mh - pad));
      originX = Math.max(0, Math.min(mw, cx - left));
      originY = Math.max(0, Math.min(mh, cy - top));
    } else {
      left = (vw - mw) / 2;
      top = (vh - mh) / 2;
    }
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
    menu.style.transformOrigin = `${Math.round(originX)}px ${Math.round(originY)}px`;
  }

  function openNoteContextMenu(noteId, anchorEl) {
    let data = null;
    try { data = JSON.parse(localStorage.getItem(`note:${noteId}`) || "null"); } catch (_) { data = null; }
    if (!data) return false;
    noteCtxNoteId = noteId;
    noteCtxAnchorEl = anchorEl || document.querySelector(`.note-card[data-noteid="${noteId}"]`);
    const menu = document.getElementById("noteCtxMenu");
    const bd = document.getElementById("noteCtxBackdrop");
    if (!menu || !bd) return false;
    clearTimeout(noteCtxCloseTimer);
    const flat = String(data.body || "").replace(/\s+/g, " ").trim();
    document.getElementById("noteCtxTitle").textContent = data.title || (flat ? flat.slice(0, 18) : noteDisplayTitle(data));
    document.getElementById("noteCtxPinLabel").textContent = data.pinned ? "상단 고정 해제" : "상단 고정";
    document.getElementById("noteCtxIcPin").innerHTML = data.pinned ? ICONS.pin : ICONS.pinOutline;
    const main = document.getElementById("noteCtxMain");
    const fol = document.getElementById("noteCtxFolders");
    main.hidden = false;
    fol.hidden = true;
    main.classList.remove("ctx-panel-back", "ctx-panel-anim");
    const folderBtn = main.querySelector('[data-ctxact="folder"]');
    if (folderBtn) folderBtn.setAttribute("aria-expanded", "false");
    menu.classList.remove("closing", "open");
    menu.hidden = false;
    positionNoteCtxMenu();
    void menu.offsetWidth;
    menu.classList.add("open");
    bd.classList.add("open");
    noteCtxOpen = true;
    refreshHapticOverlays();
    triggerHaptic(12);
    return true;
  }

  function closeNoteContextMenu(immediate) {
    if (!noteCtxOpen) return;
    noteCtxOpen = false;
    const menu = document.getElementById("noteCtxMenu");
    const bd = document.getElementById("noteCtxBackdrop");
    bd.classList.remove("open");
    if (menu) {
      menu.classList.remove("open");
      menu.classList.add("closing");
      clearTimeout(noteCtxCloseTimer);
      const finish = () => {
        menu.hidden = true;
        menu.classList.remove("closing");
        noteCtxNoteId = null;
        noteCtxAnchorEl = null;
      };
      if (immediate) finish();
      else noteCtxCloseTimer = setTimeout(finish, 190);
    } else {
      noteCtxNoteId = null;
      noteCtxAnchorEl = null;
    }
  }

  function noteCtxFolderItem(id, label, active, ic) {
    const key = id === null ? "__none__" : id;
    return `<button type="button" class="note-ctx-folder ${active ? "active" : ""}" data-ctxfolder="${esc(key)}" role="menuitemradio" aria-checked="${active ? "true" : "false"}">
      <span class="note-ctx-folder-ic" aria-hidden="true">${ic}</span>
      <span class="note-ctx-folder-name">${esc(label)}</span>
      ${active ? `<span class="note-ctx-check" aria-hidden="true">${ICONS.check}</span>` : ""}
    </button>`;
  }

  function renderNoteCtxFolders() {
    const list = document.getElementById("noteCtxFolderList");
    if (!list) return;
    const data = noteCtxData() || {};
    const folders = getNoteFolders();
    const cur = data.folderId && folders.some((f) => f.id === data.folderId) ? data.folderId : null;
    list.innerHTML = noteCtxFolderItem(null, "미분류", cur === null, ICONS.inbox)
      + folders.map((f) => noteCtxFolderItem(f.id, f.name, cur === f.id, ICONS.folder)).join("");
    list.querySelectorAll("[data-ctxfolder]").forEach((btn) => {
      btn.addEventListener("pointerdown", () => { triggerHaptic(5); }, { passive: true });
      btn.addEventListener("click", () => {
        const raw = btn.dataset.ctxfolder;
        triggerHaptic(8);
        iosHapticPulse();
        handleNoteCtxAction("move", raw === "__none__" ? null : raw);
      });
    });
    refreshHapticOverlays();
  }

  function showNoteCtxPanel(which) {
    const main = document.getElementById("noteCtxMain");
    const fol = document.getElementById("noteCtxFolders");
    if (!main || !fol) return;
    const toFolders = which === "folders";
    if (toFolders) renderNoteCtxFolders();
    main.hidden = toFolders;
    fol.hidden = !toFolders;
    const shown = toFolders ? fol : main;
    shown.classList.remove("ctx-panel-anim");
    void shown.offsetWidth;
    shown.classList.add("ctx-panel-anim");
    shown.classList.toggle("ctx-panel-back", !toFolders);
    const folderBtn = main.querySelector('[data-ctxact="folder"]');
    if (folderBtn) folderBtn.setAttribute("aria-expanded", toFolders ? "true" : "false");
    positionNoteCtxMenu();
    refreshHapticOverlays();
    triggerHaptic(8);
  }

  function handleNoteCtxAction(act, arg) {
    const id = noteCtxNoteId;
    if (!id) return false;
    const key = `note:${id}`;
    const data = noteCtxData();
    if (!data) { closeNoteContextMenu(); return false; }
    if (act === "edit") {
      closeNoteContextMenu();
      openNoteSheet(id, data);
      return true;
    }
    if (act === "pin") {
      data.pinned = !data.pinned;
      localStorage.setItem(key, JSON.stringify(data));
      scheduleAutoGdriveBackup();
      triggerHaptic(12);
      // v2.1.2: 메모 상단 고정/해제 토스트 제거 — 메모 목록 맨 위로 올라가는 것으로만 표현
      closeNoteContextMenu();
      renderNotes();
      return true;
    }
    if (act === "folder") { showNoteCtxPanel("folders"); return true; }
    if (act === "back") { showNoteCtxPanel("main"); return true; }
    if (act === "move") {
      const target = arg || null;
      closeNoteContextMenu();
      moveNoteToFolder(id, target, true);
      return true;
    }
    if (act === "duplicate") {
      const nowTs = Date.now();
      const copyId = uid("note");
      // v2.1.16: 블록 메모는 blocks·toggles 양쪽 모두 새 id 로 복제
      const newBlocks = Array.isArray(data.blocks)
        ? data.blocks.map((b) => ({ ...b, id: uid(b && b.type === "toggle" ? "tgl" : "blk") }))
        : null;
      const copyToggles = newBlocks
        ? newBlocks.filter((b) => b.type === "toggle").map((b) => ({ id: b.id, title: b.title, body: b.body, open: b.open !== false }))
        : (Array.isArray(data.toggles) ? data.toggles : []).map((t) => ({ ...t, id: uid("tgl") }));
      const copy = {
        ...data,
        title: data.title ? `${data.title} (사본)` : data.title,
        pinned: false,
        createdAt: nowTs,
        updatedAt: nowTs,
        toggles: copyToggles
      };
      if (newBlocks) copy.blocks = newBlocks;
      localStorage.setItem(`note:${copyId}`, JSON.stringify(copy));
      scheduleAutoGdriveBackup();
      triggerHaptic(14);
      showToast("메모를 복제했어요");
      closeNoteContextMenu();
      renderNotes();
      return true;
    }
    if (act === "delete") {
      const title = data.title || "";
      closeNoteContextMenu();
      // v2.1.22: 메모 컨텍스트 메뉴 삭제도 ‘삭제할까요?’ 확인 창을 거친다
      openConfirmDelete({
        title: "삭제할까요?",
        leaveEl: document.querySelector(`.note-card[data-noteid="${id}"]`),
        onConfirm: () => {
          const trashed = moveToTrash(key, "note", title);
          triggerHaptic(14);
          showUndoToast("메모를 삭제했어요", trashed ? trashUndo(trashed.id) : null);
          renderNotes();
        }
      });
      return true;
    }
    return false;
  }

  (function bindNoteContextMenu() {
    const menu = document.getElementById("noteCtxMenu");
    const bd = document.getElementById("noteCtxBackdrop");
    if (!menu || !bd) return;
    const ics = {
      noteCtxIcEdit: ICONS.pencil, noteCtxIcFolder: ICONS.folder, noteCtxIcCopy: ICONS.copy,
      noteCtxIcTrash: ICONS.trash, noteCtxFolderChev: ICONS.chevR, noteCtxBackChev: ICONS.chevL
    };
    Object.keys(ics).forEach((k) => { const el = document.getElementById(k); if (el) el.innerHTML = ics[k]; });
    menu.querySelectorAll("[data-ctxact]").forEach((btn) => {
      btn.addEventListener("pointerdown", () => { triggerHaptic(5); }, { passive: true });
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        // v2.1.0: 항목 탭은 직접 사용자 제스처 — click 시점에 triggerHaptic + 숨김 switch 토글을 모두 실행
        triggerHaptic(8);
        // v2.1.22: ‘삭제’는 확인 창(openConfirmDelete)이 열리며 햅틱을 한 번 울리므로 중복 펄스를 피한다
        if (btn.dataset.ctxact !== "delete") iosHapticPulse();
        handleNoteCtxAction(btn.dataset.ctxact);
      });
    });
    bd.addEventListener("click", () => closeNoteContextMenu());
    menu.addEventListener("click", (e) => e.stopPropagation());
  })();

  function setNotePin(val) {
    ntPinned = !!val;
    const t = document.getElementById("ntPinToggle");
    t.classList.toggle("on", ntPinned);
    t.setAttribute("aria-pressed", String(ntPinned));
  }

  document.getElementById("ntPinToggle").addEventListener("click", () => { setNotePin(!ntPinned); scheduleNoteAutosave(); });

  // ===== v2.0.11: 메모 토글 블록 (Notion / Apple Notes 스타일 접고 펴는 블록) — 전체 화면 편집기 =====
  // ===== v2.1.16: 노션 스타일 인라인 블록 — 텍스트 블록과 토글 블록이 한 흐름(n.blocks)에서 순서대로 섞여 배치 =====
  //   { id, type:"text", text } / { id, type:"toggle", title, body, open }
  //   기존 v2.1.15 이하 n.body + n.toggles 메모는 열 때 자동으로 블록으로 변환하고, 저장할 때는
  //   n.blocks 와 함께 n.body(텍스트 블록들을 \n 으로 이은 값) · n.toggles 도 항상 동기화한다.
  let editingBlocks = []; // 인라인 블록 배열
  let noteCaretMemo = null; // { blockId, field:"text"|"toggle-title"|"toggle-body", start, end } — 마지막 커서 위치

  function noteNewTextBlock(text) {
    return { id: uid("blk"), type: "text", text: String(text == null ? "" : text), marks: [], links: [] };
  }
  function noteNewToggleBlock(src) {
    const t = src && typeof src === "object" ? src : {};
    const body = String(t.body == null ? "" : t.body);
    return {
      id: t.id || uid("tgl"),
      type: "toggle",
      title: String(t.title == null ? "" : t.title),
      body,
      open: t.open !== false,
      // v2.1.24: 토글 본문의 형광펜(marks)·링크(links) — body 평문의 문자 오프셋 기준
      marks: noteCleanMarks(t.marks, body.length),
      links: noteCleanLinks(t.links, body.length)
    };
  }
  function noteBlockById(id) {
    for (let i = 0; i < editingBlocks.length; i += 1) if (editingBlocks[i] && editingBlocks[i].id === id) return editingBlocks[i];
    return null;
  }
  function noteBlockIndexById(id) {
    for (let i = 0; i < editingBlocks.length; i += 1) if (editingBlocks[i] && editingBlocks[i].id === id) return i;
    return -1;
  }
  // 저장된 메모(신형 blocks / 구형 body+toggles) → 편집 블록 배열
  function noteBlocksFromData(data) {
    const out = [];
    const pushTxt = (id, text, marks, links) => {
      const s = String(text == null ? "" : text);
      if (!s) return;
      const prev = out[out.length - 1];
      const ms = noteCleanMarks(marks, s.length), ls = noteCleanLinks(links, s.length);
      if (prev && prev.type === "text") {
        // v2.1.24: 이어 붙는 구형 텍스트 블록의 형광펜·링크 오프셋을 개행 1칸만큼 밀어 함께 합친다
        const off = prev.text ? prev.text.length + 1 : 0;
        prev.text = prev.text ? `${prev.text}\n${s}` : s;
        prev.marks = (prev.marks || []).concat(ms.map((m) => ({ ...m, s: m.s + off, e: m.e + off })));
        prev.links = (prev.links || []).concat(ls.map((l) => ({ ...l, s: l.s + off, e: l.e + off })));
      } else {
        out.push({ id: id || uid("blk"), type: "text", text: s, marks: ms, links: ls });
      }
    };
    const pushTog = (t) => {
      const tg = noteNewToggleBlock(t);
      if (!tg.title.trim() && !tg.body.trim()) return;
      out.push(tg);
    };
    if (data && Array.isArray(data.blocks) && data.blocks.length) {
      data.blocks.forEach((b) => {
        if (!b || typeof b !== "object") return;
        if (b.type === "toggle") pushTog(b);
        else if (b.type === "text") pushTxt(b.id, b.text, b.marks, b.links);
      });
      if (out.length) return out;
    }
    // 구형(v2.1.15 이하): 본문 텍스트 하나 + 그 아래 토글 목록
    if (data) {
      const body = data.body == null ? "" : String(data.body);
      if (body.trim()) pushTxt("", body);
      (Array.isArray(data.toggles) ? data.toggles : []).forEach(pushTog);
    }
    return out;
  }
  // 편집 블록 → 저장용 요약 (blocks · body · toggles 동시 동기화)
  function noteBlocksSummary(blocks) {
    const clean = [];
    (blocks || []).forEach((b) => {
      if (!b || typeof b !== "object") return;
      if (b.type === "toggle") {
        const rawBody = String(b.body == null ? "" : b.body);
        const title = String(b.title == null ? "" : b.title).trim();
        const body = rawBody.trim();
        if (!title && !body) return;
        // v2.1.24: 앞뒤 공백을 다듬은 만큼 형광펜·링크 오프셋을 맞춘다
        const rich = noteSliceRich(b.marks, b.links, rawBody, body);
        clean.push({ id: b.id || "", type: "toggle", title, body, open: b.open !== false, marks: noteCleanMarks(rich.marks, body.length), links: noteCleanLinks(rich.links, body.length) });
      } else if (b.type === "text") {
        const rawText = String(b.text == null ? "" : b.text);
        let text = rawText;
        if (!text.trim()) return;
        text = text.replace(/^\n+/, "").replace(/\n+$/, "");
        if (!text) return;
        const rich = noteSliceRich(b.marks, b.links, rawText, text);
        const ms = noteCleanMarks(rich.marks, text.length), ls = noteCleanLinks(rich.links, text.length);
        const prev = clean[clean.length - 1];
        if (prev && prev.type === "text") {
          const off = prev.text.length + 1;
          prev.text = `${prev.text}\n${text}`;
          prev.marks = (prev.marks || []).concat(ms.map((m) => ({ ...m, s: m.s + off, e: m.e + off })));
          prev.links = (prev.links || []).concat(ls.map((l) => ({ ...l, s: l.s + off, e: l.e + off })));
        } else {
          clean.push({ id: b.id || "", type: "text", text, marks: ms, links: ls });
        }
      }
    });
    const body = clean.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
    const toggles = clean.filter((b) => b.type === "toggle").map((b) => ({ id: b.id || "", title: b.title, body: b.body, open: b.open, marks: b.marks || [], links: b.links || [] }));
    return { blocks: clean, body, toggles };
  }
  // 토글 조작 햅틱 — 사용자 제스처 핸들러 안에서 즉시: Android 진동 + iOS 숨김 switch 펄스
  function noteToggleHaptic(pattern) {
    triggerHaptic(typeof pattern === "number" ? pattern : 8);
    iosHapticPulse();
  }

  // ===== v2.1.0: 애플 메모 스타일 편집기 — 실행 취소 스택 · 옵션 팝오버 · 하단 도구 바 =====
  let noteUndoStack = [];
  let noteLastSnap = null;
  let noteUndoKey = null;
  let noteUndoAt = 0;
  let noteOptionsOpen = false;
  let noteEditingStamp = Date.now();

  // ===== v2.1.14: 메모 하단 도구 바 플로팅 팝오버 (+ 추가 / 목록) =====
  let noteToolPop = null; // "add" | "list" | null
  const notePopTimers = { add: 0, list: 0 };

  function noteToolPopEls(which) {
    return which === "add"
      ? { pop: document.getElementById("ntAddMenu"), btn: document.getElementById("ntAddMenuBtn") }
      : { pop: document.getElementById("ntListMenu"), btn: document.getElementById("ntListMenuBtn") };
  }

  function setNoteToolPop(which) {
    which = which === "add" || which === "list" ? which : null;
    if (noteToolPop === which) return;
    const prev = noteToolPop;
    if (prev) {
      const prevEls = noteToolPopEls(prev);
      clearTimeout(notePopTimers[prev]);
      if (prevEls.pop) {
        prevEls.pop.classList.remove("open");
        notePopTimers[prev] = setTimeout(() => {
          if (noteToolPop !== prev && prevEls.pop) prevEls.pop.hidden = true;
        }, 180);
      }
      if (prevEls.btn) prevEls.btn.setAttribute("aria-expanded", "false");
    }
    noteToolPop = which;
    if (which) {
      const els = noteToolPopEls(which);
      if (els.pop) {
        clearTimeout(notePopTimers[which]);
        els.pop.hidden = false;
        els.pop.classList.remove("open");
        void els.pop.offsetWidth;
        els.pop.classList.add("open");
        refreshHapticOverlays();
      }
      if (els.btn) els.btn.setAttribute("aria-expanded", "true");
    }
  }

  function closeNoteToolPopNow() {
    noteToolPop = null;
    ["add", "list"].forEach((w) => {
      const els = noteToolPopEls(w);
      clearTimeout(notePopTimers[w]);
      if (els.pop) { els.pop.classList.remove("open"); els.pop.hidden = true; }
      if (els.btn) els.btn.setAttribute("aria-expanded", "false");
    });
  }

  function noteCloneBlock(b) {
    return {
      ...b,
      marks: Array.isArray(b.marks) ? b.marks.map((m) => ({ ...m })) : [],
      links: Array.isArray(b.links) ? b.links.map((l) => ({ ...l })) : []
    };
  }
  function noteTakeSnap() {
    const t = document.getElementById("ntTitle");
    return {
      title: t ? t.value : "",
      blocks: editingBlocks.map(noteCloneBlock)
    };
  }

  function syncNoteUndoBtn() {
    const btn = document.getElementById("ntUndoBtn");
    if (!btn) return;
    const can = noteUndoStack.length > 0;
    btn.classList.toggle("is-disabled", !can);
    btn.setAttribute("aria-disabled", can ? "false" : "true");
  }

  function noteResetUndo() {
    noteUndoStack = [];
    noteLastSnap = noteTakeSnap();
    noteUndoKey = null;
    noteUndoAt = 0;
    syncNoteUndoBtn();
  }

  // 입력 직후 호출 — 700ms 안의 같은 입력칸 연속 타이핑은 한 번의 실행 취소로 묶는다
  function noteUndoOnInput(key) {
    const now = Date.now();
    if (key === noteUndoKey && now - noteUndoAt < 700) {
      noteUndoAt = now;
      // v2.1.24: 같은 타자 묶음 안에서는 매 입력마다 스냅샷을 복제하지 않는다 — 필요할 때(noteUndoPushCurrent/다음 묶음 시작) 최신 상태를 만든다
      noteLastSnap = null;
      return;
    }
    if (noteLastSnap === null) noteLastSnap = noteTakeSnap();
    if (noteLastSnap) {
      noteUndoStack.push(noteLastSnap);
      if (noteUndoStack.length > 80) noteUndoStack.shift();
    }
    noteUndoKey = key;
    noteUndoAt = now;
    noteLastSnap = noteTakeSnap();
    syncNoteUndoBtn();
  }

  // 구조 변경(토글 추가/삭제 등) 직전에 현재 상태를 스택에 넣는다
  function noteUndoPushCurrent() {
    // v2.1.24: noteLastSnap === null 은 "같은 타자 묶음이 진행 중"이라는 표시 — 지금 상태를 스냅샷으로 떠 둔다
    noteUndoStack.push(noteLastSnap || noteTakeSnap());
    if (noteUndoStack.length > 80) noteUndoStack.shift();
    noteLastSnap = null;
    noteUndoKey = null;
    noteUndoAt = 0;
    syncNoteUndoBtn();
  }

  function noteUndoCommit() {
    noteLastSnap = noteTakeSnap();
    noteUndoKey = null;
    noteUndoAt = 0;
    syncNoteUndoBtn();
  }

  function noteUndo() {
    if (!noteUndoStack.length) {
      showToast("되돌릴 내용이 없어요");
      triggerHaptic(6);
      return false;
    }
    const snap = noteUndoStack.pop();
    noteLastSnap = snap;
    noteUndoKey = null;
    noteUndoAt = 0;
    document.getElementById("ntTitle").value = snap.title;
    editingBlocks = (Array.isArray(snap.blocks) ? snap.blocks : []).map(noteCloneBlock);
    if (!editingBlocks.length) editingBlocks.push(noteNewTextBlock(""));
    noteCaretMemo = null;
    renderNoteBlocks();
    syncNoteUndoBtn();
    scheduleNoteAutosave(); // v2.1.3: 실행 취소 결과도 자동저장
    triggerHaptic(8);
    return true;
  }

  // ===== v2.1.3: 메모 자동저장 — 500ms debounce + 닫기(뒤로가기·완료·Escape) 시 즉시 flush =====
  // · 새 메모는 내용이 생긴 순간 한 번만 생성되고, 이후에는 같은 editingNoteId 로 계속 업데이트한다.
  // · 아무 내용도 쓰지 않고 닫으면 빈 메모를 만들지 않는다.
  let noteSaveTimer = 0;
  let noteDirty = false;
  let noteDraftBaseline = "";

  function noteEditorDraft() {
    const t = document.getElementById("ntTitle");
    const s = noteBlocksSummary(editingBlocks);
    return {
      title: t ? t.value : "",
      body: s.body,
      pinned: ntPinned,
      folderId: selectedNoteFolderId || null,
      toggles: s.toggles.map((x) => ({ id: x.id || "", title: String(x.title || ""), body: String(x.body || ""), open: x.open !== false })),
      blocks: s.blocks.map((b) => (b.type === "toggle"
        ? { id: b.id || "", type: "toggle", title: String(b.title || ""), body: String(b.body || ""), open: b.open !== false, marks: b.marks || [], links: b.links || [] }
        : { id: b.id || "", type: "text", text: String(b.text || ""), marks: b.marks || [], links: b.links || [] }))
    };
  }
  function noteDraftKey(d) { return JSON.stringify(d); }
  function noteDraftHasContent(d) {
    if (String(d.title || "").trim() || String(d.body || "").trim()) return true;
    return (d.toggles || []).some((t) => String(t.title || "").trim() || String(t.body || "").trim());
  }
  function cancelNoteAutosave() {
    clearTimeout(noteSaveTimer);
    noteSaveTimer = 0;
    noteDirty = false;
  }
  function writeNoteDraft(draft) {
    const wasNew = !editingNoteId;
    const id = editingNoteId || uid("note");
    let prev = null;
    if (editingNoteId) { try { prev = JSON.parse(localStorage.getItem(`note:${id}`) || "null"); } catch (_) {} }
    const nowTs = Date.now();
    const blocks = (Array.isArray(draft.blocks) ? draft.blocks : [])
      .map((b) => {
        if (b && b.type === "toggle") {
          const rawBody = String(b.body || "");
          const title = String(b.title || "").trim();
          const body = rawBody.trim();
          if (!title && !body) return null;
          // v2.1.24: 형광펜·링크는 저장 전에 허용 색·스킴만 남겨 정리하고 본문 길이에 맞춘다
          const rich = noteSliceRich(b.marks, b.links, rawBody, body);
          return { id: b.id || uid("tgl"), type: "toggle", title, body, open: b.open !== false, marks: noteCleanMarks(rich.marks, body.length), links: noteCleanLinks(rich.links, body.length) };
        }
        const text = String((b && b.text) || "");
        if (!text) return null;
        return { id: (b && b.id) || uid("blk"), type: "text", text, marks: noteCleanMarks(b && b.marks, text.length), links: noteCleanLinks(b && b.links, text.length) };
      })
      .filter(Boolean);
    const toggles = blocks
      .filter((b) => b.type === "toggle")
      .map((b) => ({ id: b.id, title: b.title, body: b.body, open: b.open, marks: b.marks || [], links: b.links || [] }));
    // v2.1.25: 색상 포인트 제거 — 새 메모에는 tint를 쓰지 않는다. 예전에 저장된 tint 값이 있으면 지우지 않고 그대로 보존
    const noteRecord = {
      title: String(draft.title || "").trim(),
      body: String(draft.body || "").trim(),
      pinned: !!draft.pinned,
      folderId: draft.folderId || null,
      toggles,
      blocks,
      createdAt: (prev && Number(prev.createdAt)) || nowTs,
      updatedAt: nowTs
    };
    if (prev && Object.prototype.hasOwnProperty.call(prev, "tint")) noteRecord.tint = prev.tint;
    localStorage.setItem(`note:${id}`, JSON.stringify(noteRecord));
    editingNoteId = id;
    noteDraftBaseline = noteDraftKey(draft);
    noteDirty = false;
    if (wasNew) {
      document.getElementById("noteSheetTitle").textContent = "메모 편집";
      document.getElementById("ntDeleteBtn").style.display = "block";
    }
    const dateLbl = document.getElementById("ntDateLabel");
    if (dateLbl) dateLbl.textContent = formatNoteStamp(nowTs);
    scheduleAutoGdriveBackup();
    return id;
  }
  function noteAutoSaveNow() {
    clearTimeout(noteSaveTimer);
    noteSaveTimer = 0;
    const sheet = document.getElementById("noteSheet");
    if (sheet && !sheet.classList.contains("open")) return false;
    const draft = noteEditorDraft();
    const key = noteDraftKey(draft);
    if (key === noteDraftBaseline) { noteDirty = false; return false; }
    if (!noteDraftHasContent(draft)) { noteDirty = false; return false; }
    writeNoteDraft(draft);
    return true;
  }
  function scheduleNoteAutosave() {
    noteDirty = true;
    clearTimeout(noteSaveTimer);
    noteSaveTimer = setTimeout(() => { noteSaveTimer = 0; noteAutoSaveNow(); }, 500);
  }

  function formatNoteStamp(ts) {
    const d = new Date(Number(ts) || Date.now());
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function setNoteOptionsOpen(open, focusSection) {
    const pop = document.getElementById("ntOptions");
    const bd = document.getElementById("ntOptionsBackdrop");
    const btn = document.getElementById("ntMoreBtn");
    if (!pop || !bd) return;
    if (open) setNoteToolPop(null); // v2.1.14: 설정 팝오버가 열리면 하단 도구 팝오버는 닫는다
    noteOptionsOpen = !!open;
    pop.hidden = !open;
    bd.hidden = !open;
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      pop.classList.remove("open");
      void pop.offsetWidth;
      pop.classList.add("open");
      refreshHapticOverlays();
      if (focusSection === "folder") {
        const chips = document.getElementById("ntFolderChips");
        if (chips && chips.scrollIntoView) {
          try { chips.scrollIntoView({ block: "nearest" }); } catch (_) {}
        }
      }
    } else {
      pop.classList.remove("open");
    }
  }

  function renderNoteQuickMeta() {
    const lbl = document.getElementById("ntFolderQuickLabel");
    if (lbl) lbl.textContent = selectedNoteFolderId ? noteFolderName(selectedNoteFolderId) : "미분류";
  }

  // ===== v2.1.14: 애플 메모 스타일 구분점(• ) · 숫자(1. ) 목록 =====
  // 텍스트 블록(.note-body-input)과 토글 본문(.note-toggle-body) 모두 같은 순수 함수 헬퍼로 동작한다.
  const NOTE_BULLET_PREFIX = "• ";

  function noteListLineStart(text, pos) {
    return text.lastIndexOf("\n", Math.max(0, pos - 1)) + 1;
  }
  function noteListLineEnd(text, pos) {
    const nl = text.indexOf("\n", pos);
    return nl === -1 ? text.length : nl;
  }
  function noteListParseLine(line) {
    const b = /^•( |$)/.exec(line);
    if (b) return { type: "bullet", num: 0, prefixLen: b[0].length };
    const n = /^(\d+)\.( |$)/.exec(line);
    if (n) return { type: "number", num: parseInt(n[1], 10), prefixLen: n[0].length };
    return { type: "none", num: 0, prefixLen: 0 };
  }
  function noteListPrevNumber(text, lineStart) {
    if (lineStart <= 0) return 0;
    const prevEnd = lineStart - 1;
    const prevStart = text.lastIndexOf("\n", prevEnd - 1) + 1;
    const info = noteListParseLine(text.slice(prevStart, prevEnd));
    return info.type === "number" ? info.num : 0;
  }
  function noteListRenumberFollowing(text, lineStart, startNum) {
    let out = text;
    let pos = lineStart;
    let num = startNum;
    while (pos < out.length) {
      const le = noteListLineEnd(out, pos);
      const line = out.slice(pos, le);
      const info = noteListParseLine(line);
      if (info.type !== "number") break;
      const newLine = `${num}. ` + line.slice(info.prefixLen);
      out = out.slice(0, pos) + newLine + out.slice(le);
      pos += newLine.length;
      if (out.charAt(pos) !== "\n") break;
      pos += 1;
      num += 1;
    }
    return out;
  }
  // 목록 메뉴(구분점 / 숫자) 선택 — 현재 커서가 있는 줄에 마커를 삽입·교체·해제(토글)
  function noteApplyListType(text, caret, type) {
    caret = Math.max(0, Math.min(Number(caret) || 0, text.length));
    const ls = noteListLineStart(text, caret);
    const le = noteListLineEnd(text, caret);
    const line = text.slice(ls, le);
    const info = noteListParseLine(line);
    const off = caret - ls;
    let newLine = line;
    let newCaret = caret;
    if (type === "bullet") {
      if (info.type === "bullet") {
        newLine = line.slice(info.prefixLen);
        newCaret = ls + Math.max(0, off - info.prefixLen);
      } else if (info.type === "number") {
        newLine = NOTE_BULLET_PREFIX + line.slice(info.prefixLen);
        newCaret = ls + Math.max(NOTE_BULLET_PREFIX.length, off - info.prefixLen + NOTE_BULLET_PREFIX.length);
      } else {
        newLine = NOTE_BULLET_PREFIX + line;
        newCaret = ls + off + NOTE_BULLET_PREFIX.length;
      }
    } else if (type === "number") {
      if (info.type === "number") {
        newLine = line.slice(info.prefixLen);
        newCaret = ls + Math.max(0, off - info.prefixLen);
      } else {
        const prevNum = noteListPrevNumber(text, ls);
        const marker = `${prevNum > 0 ? prevNum + 1 : 1}. `;
        if (info.type === "bullet") {
          newLine = marker + line.slice(info.prefixLen);
          newCaret = ls + Math.max(marker.length, off - info.prefixLen + marker.length);
        } else {
          newLine = marker + line;
          newCaret = ls + off + marker.length;
        }
      }
    } else {
      return { text, caret };
    }
    return { text: text.slice(0, ls) + newLine + text.slice(le), caret: Math.min(newCaret, ls + newLine.length) };
  }
  // Enter — 목록 줄이면 다음 줄에 마커 자동 삽입 + 번호 재정렬, 빈 목록 줄이면 마커를 지우고 목록 종료
  function noteApplyListEnter(text, caret) {
    caret = Math.max(0, Math.min(Number(caret) || 0, text.length));
    const ls = noteListLineStart(text, caret);
    const le = noteListLineEnd(text, caret);
    const line = text.slice(ls, le);
    const info = noteListParseLine(line);
    if (info.type === "none") return { text, caret, handled: false };
    if (caret < ls + info.prefixLen) return { text, caret, handled: false };
    const rest = line.slice(info.prefixLen);
    if (!rest.trim()) {
      return { text: text.slice(0, ls) + text.slice(le), caret: ls, handled: true };
    }
    const marker = info.type === "bullet" ? NOTE_BULLET_PREFIX : `${info.num + 1}. `;
    let out = text.slice(0, caret) + "\n" + marker + text.slice(caret);
    const newCaret = caret + 1 + marker.length;
    if (info.type === "number") {
      const nlAfter = out.indexOf("\n", newCaret);
      if (nlAfter !== -1) out = noteListRenumberFollowing(out, nlAfter + 1, info.num + 2);
    }
    return { text: out, caret: newCaret, handled: true };
  }
  // iOS Safari 폴백 — 한글 조합 직후 개행이 keydown 없이 input(insertLineBreak)으로 들어온 경우, 이미 삽입된 개행을 정리
  function noteApplyListLineBreak(text, caret) {
    caret = Math.max(0, Math.min(Number(caret) || 0, text.length));
    if (caret <= 0 || text.charAt(caret - 1) !== "\n") return { text, caret, handled: false };
    const nlPos = caret - 1;
    const ls = noteListLineStart(text, nlPos);
    const prevLine = text.slice(ls, nlPos);
    const info = noteListParseLine(prevLine);
    if (info.type === "none") return { text, caret, handled: false };
    const rest = prevLine.slice(info.prefixLen);
    if (!rest.trim()) {
      return { text: text.slice(0, ls) + text.slice(caret), caret: ls, handled: true };
    }
    const marker = info.type === "bullet" ? NOTE_BULLET_PREFIX : `${info.num + 1}. `;
    let out = text.slice(0, caret) + marker + text.slice(caret);
    if (info.type === "number") {
      const nlAfter = out.indexOf("\n", caret);
      if (nlAfter !== -1) out = noteListRenumberFollowing(out, nlAfter + 1, info.num + 2);
    }
    return { text: out, caret: caret + marker.length, handled: true };
  }

  let noteListLastField = null;
  // v2.1.16: 텍스트 블록은 .note-body-input, 토글 본문은 .note-toggle-body — 둘 다 목록(구분점·숫자) 대상
  function isNoteListField(el) {
    return !!el && !!el.classList && (el.classList.contains("note-body-input") || el.classList.contains("note-toggle-body"));
  }
  function noteFieldKind(el) {
    if (!el || !el.classList) return "";
    if (el.classList.contains("note-body-input")) return "text";
    if (el.classList.contains("note-toggle-title")) return "toggle-title";
    if (el.classList.contains("note-toggle-body")) return "toggle-body";
    return "";
  }
  function updateNoteCaretMemo(el) {
    if (!el || !el.dataset || !el.dataset.blockId) return;
    const kind = noteFieldKind(el);
    if (!kind) return;
    const len = String(el.value == null ? "" : el.value).length;
    const start = typeof el.selectionStart === "number" ? el.selectionStart : len;
    const end = typeof el.selectionEnd === "number" ? el.selectionEnd : start;
    noteCaretMemo = { blockId: el.dataset.blockId, field: kind, start, end };
  }
  function noteFieldEl(blockId, field) {
    const wrap = document.getElementById("ntBlocks");
    if (!wrap) return null;
    const list = wrap.querySelectorAll("textarea, input");
    for (let i = 0; i < list.length; i += 1) {
      if (list[i].dataset.blockId === blockId && list[i].dataset.noteField === field) return list[i];
    }
    return null;
  }
  function focusNoteBlockField(blockId, field, caret) {
    const el = noteFieldEl(blockId, field);
    if (!el) return false;
    try { el.focus({ preventScroll: true }); } catch (_) { try { el.focus(); } catch (_) {} }
    let pos = caret;
    if (pos == null || pos === "end") pos = String(el.value || "").length;
    pos = Math.max(0, Math.min(Number(pos) || 0, String(el.value || "").length));
    try { el.setSelectionRange(pos, pos); } catch (_) {}
    updateNoteCaretMemo(el);
    try {
      const sc = document.getElementById("notePageScroll");
      if (sc) {
        const sr = sc.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        if (r.bottom > sr.bottom - 16 || r.top < sr.top + 8) el.scrollIntoView({ block: "nearest" });
      }
    } catch (_) {}
    return true;
  }
  function bindNoteListTarget(el) {
    if (!el || el._noteListTargetBound) return;
    el._noteListTargetBound = true;
    const remember = () => { noteListLastField = el; updateNoteCaretMemo(el); };
    el.addEventListener("focus", remember);
    el.addEventListener("pointerdown", remember, { passive: true });
    el.addEventListener("click", remember);
    el.addEventListener("keyup", remember);
  }
  function noteListTargetField() {
    const ae = document.activeElement;
    if (isNoteListField(ae)) return ae;
    if (noteListLastField && document.contains(noteListLastField) && isNoteListField(noteListLastField)) return noteListLastField;
    return document.querySelector("#ntBlocks .note-body-input") || document.querySelector("#ntBlocks .note-toggle-body") || null;
  }
  // 목록 동작(메뉴 선택·Enter)은 한 번에 한 단계의 실행 취소가 되도록 변경 직전 상태를 정확히 쌓고 현재 상태로 커밋한다.
  function noteListApplyResult(el, res, preSnap) {
    noteUndoStack.push(preSnap || noteTakeSnap());
    if (noteUndoStack.length > 80) noteUndoStack.shift();
    const blk = noteBlockById(el.dataset.blockId);
    const prop = el.classList.contains("note-toggle-body") ? "body" : "text";
    const oldText = blk ? String(blk[prop] == null ? "" : blk[prop]) : "";
    el.value = res.text;
    try { el.setSelectionRange(res.caret, res.caret); } catch (_) {}
    if (blk) {
      blk[prop] = el.value;
      // v2.1.24: 목록 마커 삽입·제거로 글자가 밀린 만큼 형광펜·링크 범위도 함께 이동
      const pending = noteHlPending && noteHlPending.blockId === el.dataset.blockId && noteHlPending.field === prop ? noteHlPending.color : "";
      noteApplyShiftToBlock(blk, oldText, el.value, pending);
    }
    updateNoteCaretMemo(el);
    el._notePrevVal = el.value;
    autoGrowTextarea(el);
    el._notePrevVal = el.value;
    scheduleNoteMirrorUpdate(el);
    noteKeepFieldVisible(el);
    noteUndoCommit();
    scheduleNoteAutosave();
  }
  function bindNoteListField(el) {
    if (!el || el._noteListBound) return;
    el._noteListBound = true;
    el.addEventListener("compositionstart", () => { el._noteComposing = true; });
    el.addEventListener("compositionend", () => {
      el._noteComposing = false;
      el._noteCompositionEndAt = Date.now();
      // v2.1.24: 조합이 끝난 뒤 한 번만 줄 높이·미러·실행취소를 갱신 — 한글 입력 중 커서 버벅임 방지
      const bId = el.dataset.blockId;
      const key = `${el.classList.contains("note-toggle-body") ? "tgl-body" : "txt"}-${bId}`;
      noteUndoOnInput(key);
      autoGrowTextarea(el);
      scheduleNoteMirrorUpdate(el);
      updateNoteCaretMemo(el);
      scheduleNoteAutosave();
    });
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.isComposing || e.keyCode === 229 || el._noteComposing) return;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      if (start == null) return;
      const caret = start === end ? start : Math.min(start, end);
      const res = noteApplyListEnter(el.value, caret);
      if (!res.handled) return;
      e.preventDefault();
      el._noteEnterHandledAt = Date.now();
      noteListApplyResult(el, res);
    });
    el.addEventListener("input", (e) => {
      if (e.inputType !== "insertLineBreak") return;
      if (el._noteComposing || e.isComposing) return;
      if (el._noteEnterHandledAt && Date.now() - el._noteEnterHandledAt < 400) return;
      const caret = typeof el.selectionStart === "number" ? el.selectionStart : null;
      if (caret == null) return;
      const withBreak = el.value;
      const res = noteApplyListLineBreak(withBreak, caret);
      if (!res.handled) return;
      // 브라우저가 이미 넣은 개행을 빼고 Enter 직전 상태를 스냅샷으로 넘긴다
      const preText = withBreak.slice(0, caret - 1) + withBreak.slice(caret);
      el.value = preText;
      const preSnap = noteTakeSnap();
      noteListApplyResult(el, res, preSnap);
      if (e.stopImmediatePropagation) e.stopImmediatePropagation(); // 뒤이은 일반 input 핸들러가 같은 입력을 또 처리하지 않게
    });
  }
  function applyNoteListFromMenu(type) {
    const el = noteListTargetField();
    setNoteToolPop(null);
    if (!el) return;
    const before = el.value;
    const caret = typeof el.selectionStart === "number" ? el.selectionStart : before.length;
    const res = noteApplyListType(before, caret, type);
    if (res.text !== before) {
      noteListApplyResult(el, res);
      try { el.focus({ preventScroll: true }); } catch (_) { try { el.focus(); } catch (_) {} }
      try { el.setSelectionRange(res.caret, res.caret); } catch (_) {}
    } else {
      try { el.focus({ preventScroll: true }); } catch (_) { try { el.focus(); } catch (_) {} }
      try { el.setSelectionRange(res.caret, res.caret); } catch (_) {}
    }
    triggerHaptic(8);
  }

  // v2.1.24: 줄 높이 자동 조정 — 높이를 0으로 접어 잴 때 스크롤 영역(scrollTop)이 맨 위로 클램프되던 문제를 막는다.
  //   · 글자가 늘어날 때는 현재 높이를 유지한 채 scrollHeight 로만 키운다(접지 않음 → scrollTop 변화 없음).
  //   · 글자가 줄었거나 첫 렌더일 때만 잠깐 접어 재고, 곧바로 scrollTop 을 원래 위치로 되돌린다.
  function autoGrowTextarea(el) {
    if (!el) return;
    const sc = document.getElementById("notePageScroll");
    const keepTop = sc ? sc.scrollTop : 0;
    const oldH = el.offsetHeight || 0;
    const valLen = String(el.value || "").length;
    const prevLen = el._notePrevLen == null ? -1 : el._notePrevLen;
    let target = el.scrollHeight || 0;
    if (prevLen < 0 || valLen < prevLen || oldH === 0) {
      el.style.height = "0px";
      target = el.scrollHeight || 0;
    }
    el._notePrevLen = valLen;
    if (Math.abs(target - oldH) > 0.5 || el.style.height === "0px") el.style.height = `${target}px`;
    if (sc && sc.scrollTop !== keepTop) sc.scrollTop = keepTop;
  }

  // 커서가 있는 입력칸이 키보드 위 가시 영역 안에 오도록 스크롤 보정
  function noteKeepFieldVisible(el) {
    const sc = document.getElementById("notePageScroll");
    if (!sc || !el) return;
    const sr = sc.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const pad = 18;
    if (er.bottom > sr.bottom - pad) sc.scrollTop += er.bottom - (sr.bottom - pad);
    else if (er.top < sr.top + 8) sc.scrollTop -= (sr.top + 8) - er.top;
  }

  function growAllNoteTextareas() {
    document.querySelectorAll("#ntBlocks .note-body-input, #ntBlocks .note-toggle-body").forEach((ta) => autoGrowTextarea(ta));
  }

  // ===== v2.1.24: 형광펜 · 링크 입력 상태 =====
  // 현재 커서 자리에 형광펜 색을 켜 두면 그 뒤에 입력되는 글자에도 같은 색이 이어서 칠해진다.
  let noteHlPending = null; // { blockId, field, color }
  function notePendingColorFor(el) {
    if (!noteHlPending || !el || !el.dataset) return "";
    const prop = el.classList.contains("note-toggle-body") ? "body" : "text";
    return noteHlPending.blockId === el.dataset.blockId && noteHlPending.field === prop ? noteHlPending.color : "";
  }

  // textarea 뒤 미러 레이어에 형광펜 배경·링크 밑줄을 그린다(글자는 textarea 가 위에 그대로 보인다)
  function noteUpdateMirror(el) {
    if (!el) return;
    const wrap = el.closest ? el.closest(".note-input-wrap") : null;
    const mirror = wrap ? wrap.querySelector(".note-rich-bg") : null;
    if (!mirror) return;
    const blk = noteBlockById(el.dataset.blockId);
    if (!blk) return;
    const marks = Array.isArray(blk.marks) ? blk.marks : [];
    const links = Array.isArray(blk.links) ? blk.links : [];
    const has = (marks.length || links.length) && String(el.value || "").length > 0;
    if (!has) {
      if (mirror._html) { mirror._html = ""; mirror.innerHTML = ""; }
      mirror.style.display = "none";
      return;
    }
    mirror.style.display = "block";
    const html = noteMirrorHtml(el.value, marks, links);
    if (mirror._html !== html) { mirror._html = html; mirror.innerHTML = html; }
  }
  function scheduleNoteMirrorUpdate(el) {
    if (!el || el._mirrorRaf) return;
    el._mirrorRaf = requestAnimationFrame(() => {
      el._mirrorRaf = 0;
      noteUpdateMirror(el);
    });
  }

  // 입력 공통 처리 — 모델 평문 갱신 + 형광펜/링크 오프셋 이동 + (조합 중이 아니면) 실행취소·자동저장
  function noteFieldInput(el, blockId, prop) {
    const blk = noteBlockById(blockId);
    const prevVal = el._notePrevVal != null ? el._notePrevVal : el.value;
    if (blk) {
      const oldText = String(blk[prop] == null ? "" : blk[prop]);
      const newText = el.value;
      blk[prop] = newText;
      if (prop === "body" && blk.type === "toggle" && blk.open === false) blk.open = true;
      noteApplyShiftToBlock(blk, oldText, newText, notePendingColorFor(el));
    }
    if (!el._noteComposing) {
      noteUndoOnInput(`${prop === "body" ? "tgl-body" : "txt"}-${blockId}`);
      scheduleNoteAutosave();
    }
    autoGrowTextarea(el);
    updateNoteCaretMemo(el);
    if (!el._noteComposing) scheduleNoteMirrorUpdate(el);
    // 엔터(줄바꿈)로 줄이 늘었으면 새 줄이 키보드 아래로 숨지 않게 스크롤을 보정한다
    if (!el._noteComposing && el.value.length > prevVal.length && el.value.split("\n").length > prevVal.split("\n").length) {
      noteKeepFieldVisible(el);
    }
    el._notePrevVal = el.value;
  }

  // ----- v2.1.16: 텍스트 블록 textarea — 입력·커서 기억·빈 줄 Backspace 병합/삭제 -----
  function noteBindTextBlock(el) {
    const blockId = el.dataset.blockId;
    const remember = () => { updateNoteCaretMemo(el); };
    el.addEventListener("focus", remember);
    el.addEventListener("pointerdown", remember, { passive: true });
    el.addEventListener("click", remember);
    el.addEventListener("keyup", remember);
    el.addEventListener("select", remember);
    el.addEventListener("blur", remember);
    el.addEventListener("input", () => { noteFieldInput(el, blockId, "text"); });
    el.addEventListener("keydown", (e) => { noteHandleBlockBackspace(el, e); });
  }

  // v2.1.19: 토글 제목·본문 맨 앞 Backspace 공통 처리 — 빈 토글은 삭제, 내용이 있으면 일반 텍스트 블록으로 풀기
  //   unwrapCaret: 풀었을 때 커서 위치(제목 Backspace=0, 본문 Backspace=제목 길이 → 제목 자리로 이동)
  function noteToggleUnwrapOrDelete(idx, tb, unwrapCaret) {
    noteUndoPushCurrent();
    const title = String(tb.title || "");
    const body = String(tb.body || "");
    const text = title && body ? `${title}\n${body}` : (title || body);
    if (!text.trim()) {
      // 빈 토글: 블록 자체를 삭제하고 위 블록 끝으로 커서(위·아래가 텍스트면 \n으로 합침)
      editingBlocks.splice(idx, 1);
      const prev = editingBlocks[idx - 1];
      const next = editingBlocks[idx];
      let focus = null;
      if (prev && next && prev.type === "text" && next.type === "text") {
        const at = prev.text.length;
        const off = at + 1;
        prev.text = prev.text + "\n" + next.text;
        prev.marks = (prev.marks || []).concat((next.marks || []).map((m) => ({ ...m, s: m.s + off, e: m.e + off })));
        prev.links = (prev.links || []).concat((next.links || []).map((l) => ({ ...l, s: l.s + off, e: l.e + off })));
        editingBlocks.splice(idx, 1);
        focus = { blockId: prev.id, field: "text", caret: at };
      } else if (prev) {
        if (prev.type === "text") focus = { blockId: prev.id, field: "text", caret: prev.text.length };
        else if (prev.open !== false) focus = { blockId: prev.id, field: "toggle-body", caret: String(prev.body || "").length };
        else focus = { blockId: prev.id, field: "toggle-title", caret: String(prev.title || "").length };
      } else if (next) {
        if (next.type === "text") focus = { blockId: next.id, field: "text", caret: 0 };
        else focus = { blockId: next.id, field: "toggle-title", caret: 0 };
      } else {
        const nb = noteNewTextBlock("");
        editingBlocks.push(nb);
        focus = { blockId: nb.id, field: "text", caret: 0 };
      }
      renderNoteBlocks({ focus });
    } else {
      // 내용이 있는 토글: 내용을 잃지 않고 일반 텍스트 블록으로 풀어 그 자리에 남김
      const caret = Math.max(0, Math.min(Number(unwrapCaret) || 0, text.length));
      const off = title && body ? title.length + 1 : 0;
      const marks = (tb.marks || []).map((m) => ({ ...m, s: m.s + off, e: m.e + off }));
      const links = (tb.links || []).map((l) => ({ ...l, s: l.s + off, e: l.e + off }));
      editingBlocks.splice(idx, 1, { id: tb.id, type: "text", text, marks, links });
      renderNoteBlocks({ focus: { blockId: tb.id, field: "text", caret } });
    }
    noteUndoCommit();
    scheduleNoteAutosave();
    noteToggleHaptic(10);
  }

  // ----- 토글 본문 textarea -----
  function noteBindToggleBody(el) {
    const blockId = el.dataset.blockId;
    const remember = () => { updateNoteCaretMemo(el); };
    el.addEventListener("focus", remember);
    el.addEventListener("pointerdown", remember, { passive: true });
    el.addEventListener("click", remember);
    el.addEventListener("keyup", remember);
    el.addEventListener("select", remember);
    el.addEventListener("blur", remember);
    el.addEventListener("input", () => { noteFieldInput(el, blockId, "body"); });
    el.addEventListener("keydown", (e) => {
      // v2.1.19: 토글 본문 맨 앞에서 Backspace → 빈 토글은 삭제, 내용이 있으면 일반 텍스트 블록으로 풀고 제목 끝에 커서
      if (e.key !== "Backspace" || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.isComposing || e.keyCode === 229 || el._noteComposing) return;
      const s = el.selectionStart;
      const en = el.selectionEnd;
      if (s == null || s !== 0 || en !== 0) return;
      const idx = noteBlockIndexById(blockId);
      if (idx < 0) return;
      const tb = editingBlocks[idx];
      if (!tb || tb.type !== "toggle") return;
      e.preventDefault();
      noteToggleUnwrapOrDelete(idx, tb, String(tb.title || "").length);
    });
  }

  // ----- 토글 제목 input -----
  function noteBindToggleTitle(el) {
    const blockId = el.dataset.blockId;
    const remember = () => { updateNoteCaretMemo(el); };
    el.addEventListener("compositionstart", () => { el._noteComposing = true; });
    el.addEventListener("compositionend", () => {
      el._noteComposing = false;
      el._noteCompositionEndAt = Date.now();
      noteUndoOnInput(`tgl-title-${blockId}`);
      updateNoteCaretMemo(el);
      scheduleNoteAutosave();
    });
    el.addEventListener("focus", remember);
    el.addEventListener("pointerdown", remember, { passive: true });
    el.addEventListener("click", remember);
    el.addEventListener("keyup", remember);
    el.addEventListener("select", remember);
    el.addEventListener("blur", remember);
    el.addEventListener("input", () => {
      const b = noteBlockById(blockId);
      if (b && b.type === "toggle") b.title = el.value;
      if (!el._noteComposing) {
        noteUndoOnInput(`tgl-title-${blockId}`);
        scheduleNoteAutosave(); // v2.1.3: 토글 내용도 자동저장
      }
      updateNoteCaretMemo(el);
    });
    el.addEventListener("keydown", (e) => {
      // v2.1.18: 토글 제목 맨 앞에서 Backspace → 빈 토글은 삭제, 내용이 있으면 일반 텍스트 블록으로 풀기
      // (노션처럼 × 버튼 없이 키보드로만 토글을 지우거나 해제한다)
      if (e.key === "Backspace" && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.isComposing || e.keyCode === 229 || el._noteComposing) return;
        const s = el.selectionStart;
        const en = el.selectionEnd;
        if (s == null || s !== 0 || en !== 0) return;
        const idx = noteBlockIndexById(blockId);
        if (idx < 0) return;
        const tb = editingBlocks[idx];
        if (!tb || tb.type !== "toggle") return;
        e.preventDefault();
        noteToggleUnwrapOrDelete(idx, tb, 0);
        return;
      }
      if (e.key !== "Enter" || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.isComposing || e.keyCode === 229 || el._noteComposing) return;
      const b = noteBlockById(blockId);
      if (!b || b.type !== "toggle") return;
      e.preventDefault();
      const pos = String(b.body || "").length;
      if (b.open === false) {
        b.open = true;
        renderNoteBlocks({ focus: { blockId, field: "toggle-body", caret: pos } });
        scheduleNoteAutosave();
        return;
      }
      focusNoteBlockField(blockId, "toggle-body", pos);
    });
  }

  // ----- v2.1.16: 빈 텍스트 블록(또는 맨 앞)에서 Backspace — 빈 줄 삭제 · 위 텍스트 블록과 병합 -----
  function noteHandleBlockBackspace(el, e) {
    if (e.key !== "Backspace" || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.isComposing || e.keyCode === 229 || el._noteComposing) return;
    const s = el.selectionStart;
    const en = el.selectionEnd;
    if (s == null || s !== 0 || en !== 0) return;
    const id = el.dataset.blockId;
    const i = noteBlockIndexById(id);
    if (i <= 0) return;
    const b = editingBlocks[i];
    if (!b || b.type !== "text") return;
    const prev = editingBlocks[i - 1];
    if (!prev) return;
    e.preventDefault();
    noteUndoPushCurrent();
    if (b.text === "") {
      // 빈 텍스트 블록(빈 줄)은 통째로 삭제하고 위 블록 끝으로 커서 이동
      editingBlocks.splice(i, 1);
      if (prev.type === "text") {
        renderNoteBlocks({ focus: { blockId: prev.id, field: "text", caret: prev.text.length } });
      } else if (prev.open !== false) {
        renderNoteBlocks({ focus: { blockId: prev.id, field: "toggle-body", caret: prev.body.length } });
      } else {
        renderNoteBlocks({ focus: { blockId: prev.id, field: "toggle-title", caret: prev.title.length } });
      }
    } else if (prev.type === "text") {
      // 위 텍스트 블록과 병합 — 두 블록 사이의 줄바꿈 제거
      const at = prev.text.length;
      prev.text = prev.text + b.text;
      prev.marks = (prev.marks || []).concat((b.marks || []).map((m) => ({ ...m, s: m.s + at, e: m.e + at })));
      prev.links = (prev.links || []).concat((b.links || []).map((l) => ({ ...l, s: l.s + at, e: l.e + at })));
      editingBlocks.splice(i, 1);
      renderNoteBlocks({ focus: { blockId: prev.id, field: "text", caret: at } });
    } else {
      // 위가 토글 — 펼치고 토글 본문 끝에 이어 붙인다
      const at = prev.body.length;
      prev.body = prev.body + b.text;
      prev.marks = (prev.marks || []).concat((b.marks || []).map((m) => ({ ...m, s: m.s + at, e: m.e + at })));
      prev.links = (prev.links || []).concat((b.links || []).map((l) => ({ ...l, s: l.s + at, e: l.e + at })));
      prev.open = true;
      editingBlocks.splice(i, 1);
      renderNoteBlocks({ focus: { blockId: prev.id, field: "toggle-body", caret: at } });
    }
    noteUndoCommit();
    scheduleNoteAutosave();
    noteToggleHaptic(6);
  }

  // ----- v2.1.16: 인라인 블록 렌더 (텍스트 블록과 토글 블록이 한 흐름에 순서대로) -----
  function renderNoteBlocks(opts) {
    opts = opts || {};
    const wrap = document.getElementById("ntBlocks");
    if (!wrap) return;
    if (!editingBlocks.length) editingBlocks.push(noteNewTextBlock(""));
    const firstTextIdx = editingBlocks.findIndex((b) => b.type === "text");
    wrap.innerHTML = editingBlocks.map((b, i) => {
      if (b.type === "toggle") {
        const open = b.open !== false;
        const fresh = opts.freshId && b.id === opts.freshId;
        // v2.1.14: 노션 스타일 — 테두리·배경·그림자 없는 플랫 인라인 토글 (작은 단색 삼각형 + 투명 제목/본문)
        return `
        <div class="note-block note-block-toggle note-toggle-card ${open ? "" : "collapsed"}${fresh ? " is-new" : ""}" data-block-id="${esc(b.id)}">
          <div class="note-toggle-head">
            <button type="button" class="note-toggle-chev" data-tglchev="${esc(b.id)}" aria-expanded="${open ? "true" : "false"}" aria-label="${open ? "접기" : "펼치기"}"><span class="note-toggle-tri" aria-hidden="true"></span></button>
            <input type="text" class="note-toggle-title" data-block-id="${esc(b.id)}" data-note-field="toggle-title" data-tglfield="title" placeholder="토글 제목" value="${esc(b.title || "")}" autocomplete="off" autocorrect="off" enterkeyhint="next" aria-label="토글 제목">
          </div>
          <div class="note-toggle-body-wrap">
            <div class="note-toggle-body-inner">
              <div class="note-input-wrap">
                <div class="note-rich-bg" aria-hidden="true"></div>
                <textarea class="note-toggle-body" data-block-id="${esc(b.id)}" data-note-field="toggle-body" data-tglfield="body" placeholder="내용 입력" rows="1" aria-label="토글 내용">${esc(b.body || "")}</textarea>
              </div>
            </div>
          </div>
        </div>`;
      }
      const ph = i === 0 && i === firstTextIdx ? ' placeholder="내용"' : "";
      return `
        <div class="note-block note-block-text" data-block-id="${esc(b.id)}">
          <div class="note-input-wrap">
            <div class="note-rich-bg" aria-hidden="true"></div>
            <textarea class="note-body-input" data-block-id="${esc(b.id)}" data-note-field="text"${ph} rows="1" aria-label="내용" autocomplete="off" autocorrect="off">${esc(b.text || "")}</textarea>
          </div>
        </div>`;
    }).join("");

    // 토글 열기/닫기(삼각형 탭) — 제자리에서 접고 펴며 햅틱
    wrap.querySelectorAll(".note-toggle-chev").forEach((btn) => {
      btn.addEventListener("click", () => {
        const b = noteBlockById(btn.dataset.tglchev);
        if (!b || b.type !== "toggle") return;
        const nextOpen = b.open === false;
        b.open = nextOpen;
        const cardEl = btn.closest(".note-toggle-card");
        btn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
        btn.setAttribute("aria-label", nextOpen ? "접기" : "펼치기");
        if (cardEl) cardEl.classList.toggle("collapsed", !nextOpen);
        if (nextOpen && cardEl) {
          const ta = cardEl.querySelector(".note-toggle-body");
          if (ta) requestAnimationFrame(() => autoGrowTextarea(ta));
        }
        scheduleNoteAutosave(); // v2.1.3: 토글 접기/펴기도 자동저장
        noteToggleHaptic(8);
      });
    });

    // v2.1.18: 토글의 오른쪽 × 삭제 버튼은 제거 — 토글 제목 맨 앞에서 Backspace로 삭제/풀기

    // 텍스트 블록 textarea — 목록(구분점·숫자) 바인딩을 먼저 붙여 IME 폴백이 일반 input 핸들러보다 먼저 돌게 한다
    wrap.querySelectorAll("textarea.note-body-input").forEach((ta) => {
      bindNoteListField(ta);
      bindNoteListTarget(ta);
      ta._notePrevLen = null;
      noteBindTextBlock(ta);
      autoGrowTextarea(ta);
      noteUpdateMirror(ta);
    });
    // 토글 본문 textarea — 구분점·숫자 목록 기능 그대로
    wrap.querySelectorAll("textarea.note-toggle-body").forEach((ta) => {
      bindNoteListField(ta);
      bindNoteListTarget(ta);
      ta._notePrevLen = null;
      noteBindToggleBody(ta);
      autoGrowTextarea(ta);
      noteUpdateMirror(ta);
    });
    // 토글 제목 input
    wrap.querySelectorAll(".note-toggle-title").forEach((inp) => { noteBindToggleTitle(inp); });

    refreshHapticOverlays();
    if (opts.freshId) {
      const fresh = Array.from(wrap.querySelectorAll(".note-toggle-card")).find((el) => el.dataset.blockId === opts.freshId);
      if (fresh) fresh.addEventListener("animationend", () => fresh.classList.remove("is-new"), { once: true });
    }
    if (opts.focus) {
      focusNoteBlockField(opts.focus.blockId, opts.focus.field, opts.focus.caret);
    }
  }

  // 지금 커서가 있던 블록·필드 — 활성 입력칸 → 없으면 마지막 커서 기억
  function noteToggleInsertTarget() {
    const ae = document.activeElement;
    const kind = noteFieldKind(ae);
    if (kind && ae.dataset && ae.dataset.blockId && noteBlockById(ae.dataset.blockId)) {
      const len = String(ae.value || "").length;
      const start = typeof ae.selectionStart === "number" ? ae.selectionStart : len;
      const end = typeof ae.selectionEnd === "number" ? ae.selectionEnd : start;
      return { blockId: ae.dataset.blockId, field: kind, start, end };
    }
    if (noteCaretMemo && noteCaretMemo.blockId && noteBlockById(noteCaretMemo.blockId)) return { ...noteCaretMemo };
    return null;
  }

  // v2.1.16: 토글 추가 — 지금 커서가 있는 텍스트 블록의 "현재 줄 바로 아래"에 열린 토글 삽입.
  //   커서 뒤쪽에 다른 줄이 있으면 그 줄들은 토글 아래 새 텍스트 블록으로 자연스럽게 내려간다.
  function addNoteToggleFromMenu() {
    setNoteToolPop(null);
    noteUndoPushCurrent();
    const target = noteToggleInsertTarget();
    const newTog = { id: uid("tgl"), type: "toggle", title: "", body: "", open: true };
    let inserted = false;
    if (target) {
      const i = noteBlockIndexById(target.blockId);
      if (i >= 0) {
        const cur = editingBlocks[i];
        if (target.field === "text" && cur.type === "text") {
          const text = cur.text;
          const caret = Math.max(0, Math.min(Number(target.start) || 0, text.length));
          const lineEnd = noteListLineEnd(text, caret);
          const before = text.slice(0, lineEnd);
          const rest = lineEnd < text.length ? text.slice(lineEnd + 1) : "";
          const wasLast = i === editingBlocks.length - 1;
          const rep = [];
          if (before !== "") rep.push({ ...cur, text: before });
          rep.push(newTog);
          if (rest !== "") rep.push(noteNewTextBlock(rest)); // 커서 뒤쪽 남은 줄은 토글 아래 새 텍스트 블록으로
          else if (wasLast) rep.push(noteNewTextBlock("")); // 토글 아래에 아무 블록도 없을 때만 빈 탭 영역(진짜 1줄)
          editingBlocks.splice(i, 1, ...rep);
          inserted = true;
        } else {
          // 토글 제목·본문에서 눌렀을 때는 그 토글 바로 아래에 새 토글 삽입
          const wasLast = i === editingBlocks.length - 1;
          const rep = [newTog];
          if (wasLast) rep.push(noteNewTextBlock(""));
          editingBlocks.splice(i + 1, 0, ...rep);
          inserted = true;
        }
      }
    }
    if (!inserted) {
      const last = editingBlocks[editingBlocks.length - 1];
      if (last && last.type === "text" && last.text === "") editingBlocks.splice(editingBlocks.length - 1, 0, newTog, noteNewTextBlock(""));
      else editingBlocks.push(newTog, noteNewTextBlock(""));
    }
    renderNoteBlocks({ focus: { blockId: newTog.id, field: "toggle-title", caret: "end" }, freshId: newTog.id });
    noteUndoCommit();
    scheduleNoteAutosave(); // v2.1.3: 토글 추가도 자동저장
    noteToggleHaptic(10);
  }

  document.getElementById("ntTitle").addEventListener("input", () => { noteUndoOnInput("title"); scheduleNoteAutosave(); });

  // v2.1.16: 노션처럼 note-paper 아래 빈 영역을 눌러도 이어 쓰기 — 마지막 텍스트 블록으로 커서(없으면 새 텍스트 블록 추가)
  (function bindNoteBlankTap() {
    const scroller = document.getElementById("notePageScroll");
    if (!scroller) return;
    scroller.addEventListener("click", (e) => {
      const sheet = document.getElementById("noteSheet");
      if (!sheet || !sheet.classList.contains("open") || sheet.classList.contains("closing")) return;
      const t = e.target;
      if (!t || !t.closest) return;
      if (t.closest("input, textarea, button, .note-toggle-card, .note-toolbar, .note-kbd-bar, .note-options, .note-tool-pop, .note-date-line")) return;
      const tb = t.closest(".note-block-text");
      if (tb) {
        const b = noteBlockById(tb.dataset.blockId);
        if (b && b.type === "text") { focusNoteBlockField(b.id, "text", (b.text || "").length); updateNoteCaretMemo(noteFieldEl(b.id, "text")); return; }
      }
      const last = editingBlocks[editingBlocks.length - 1];
      if (last && last.type === "text") {
        focusNoteBlockField(last.id, "text", (last.text || "").length);
        updateNoteCaretMemo(noteFieldEl(last.id, "text"));
      } else {
        noteUndoPushCurrent();
        const nb = noteNewTextBlock("");
        editingBlocks.push(nb);
        renderNoteBlocks({ focus: { blockId: nb.id, field: "text", caret: 0 } });
        noteUndoCommit();
        scheduleNoteAutosave();
      }
      triggerHaptic(6);
    });
  })();

  function renderNoteFolderPicker() {
    const row = document.getElementById("ntFolderChips");
    if (!row) return;
    const folders = getNoteFolders();
    if (selectedNoteFolderId && !folders.some((f) => f.id === selectedNoteFolderId)) selectedNoteFolderId = null;
    const chip = (id, label, ic) => `<button type="button" class="cat-chip note-folder-chip ${selectedNoteFolderId === id ? "selected" : ""}" data-ntfolder="${id === null ? "none" : esc(id)}" aria-pressed="${selectedNoteFolderId === id ? "true" : "false"}">${ic}<span>${esc(label)}</span></button>`;
    row.innerHTML = chip(null, "미분류", ICONS.inbox) + folders.map((f) => chip(f.id, f.name, ICONS.folder)).join("")
      + `<button type="button" class="cat-chip folder-pick-add" id="ntFolderAddChip"><span class="folder-pick-plus" aria-hidden="true">+</span><span>새 폴더</span></button>`;
    row.querySelectorAll("[data-ntfolder]").forEach((b) => {
      b.addEventListener("click", () => {
        selectedNoteFolderId = b.dataset.ntfolder === "none" ? null : b.dataset.ntfolder;
        renderNoteFolderPicker();
        scheduleNoteAutosave(); // v2.1.3: 폴더 변경도 자동저장
        triggerHaptic(8);
      });
    });
    const addChip = document.getElementById("ntFolderAddChip");
    if (addChip) addChip.addEventListener("click", () => openFolderEdit(null, true));
    renderNoteQuickMeta();
    refreshHapticOverlays();
  }

  function openNoteSheet(id = null, data = null) {
    editingNoteId = id;
    noteSessionPrevRaw = id ? localStorage.getItem(`note:${id}`) : null; // v2.2.0: 저장 되돌리기 기준점
    document.getElementById("noteSheetTitle").textContent = id ? "메모 편집" : "새 메모";
    document.getElementById("ntTitle").value = data ? (data.title || "") : "";
    // v2.1.0: 가운데 작은 날짜·시각 (새 메모는 지금, 기존 메모는 마지막 저장 시각)
    noteEditingStamp = data ? (Number(data.updatedAt) || Number(data.createdAt) || Date.now()) : Date.now();
    const dateLbl = document.getElementById("ntDateLabel");
    if (dateLbl) dateLbl.textContent = formatNoteStamp(noteEditingStamp);
    selectedNoteFolderId = data && data.folderId && getNoteFolders().some((f) => f.id === data.folderId) ? data.folderId : null;
    setNotePin(data ? !!data.pinned : false);
    // v2.1.16: n.blocks 가 있으면 그 순서 그대로, 없으면 구형 n.body + n.toggles 를 블록으로 변환
    editingBlocks = noteBlocksFromData(data);
    if (!editingBlocks.length) editingBlocks.push(noteNewTextBlock(""));
    else if (editingBlocks[editingBlocks.length - 1].type === "toggle") editingBlocks.push(noteNewTextBlock("")); // 토글 아래 빈 탭 영역(진짜 1줄)
    noteCaretMemo = null;
    document.getElementById("ntDeleteBtn").style.display = id ? "block" : "none";
    renderNoteFolderPicker();
    renderNoteBlocks();
    setNoteOptionsOpen(false);
    closeNoteToolPopNow();
    noteKbReset();
    noteListLastField = null;
    noteHlPending = null;
    setNoteHlPop(false);
    noteLinkCtx = null;
    noteResetUndo();
    const sheet = document.getElementById("noteSheet");
    sheet._hideToken = (sheet._hideToken || 0) + 1;
    clearTimeout(sheet._closeTimer);
    sheet.classList.remove("closing", "swipe-closing");
    // v2.1.6: 이전 스와이프 뒤로가기 중 닫혔다가 다시 열린 경우에도 페이지 변형이 남지 않게 원복
    const notePageEl = sheet.querySelector(".note-page");
    if (notePageEl) {
      notePageEl.classList.remove("swipe-dragging");
      notePageEl.style.transition = "";
      notePageEl.style.transform = "";
    }
    sheet.classList.add("open");
    const scroller = document.getElementById("notePageScroll");
    if (scroller) scroller.scrollTop = 0;
    requestAnimationFrame(() => {
      growAllNoteTextareas();
      noteLastSnap = noteTakeSnap();
    });
    cancelNoteAutosave(); // v2.1.3: 새 편집 세션 — 이전 타이머 정리 후 현재 상태를 자동저장 기준점으로
    noteDraftBaseline = noteDraftKey(noteEditorDraft());
    refreshHapticOverlays();
  }

  function saveNoteFromEditor() {
    // v2.1.3: 완료 버튼도 자동저장과 같은 경로(writeNoteDraft)로 저장 — 같은 메모 ID 로만 업데이트
    clearTimeout(noteSaveTimer);
    noteSaveTimer = 0;
    const draft = noteEditorDraft();
    if (!noteDraftHasContent(draft)) { showToast("제목이나 내용을 입력해 주세요"); return false; }
    const wasNew = !editingNoteId;
    const prevRaw = noteSessionPrevRaw; // v2.2.0: 편집을 열 때의 원본
    writeNoteDraft(draft);
    const savedId = editingNoteId;
    setNoteOptionsOpen(false);
    closeSheet("noteSheet");
    renderNotes();
    triggerHaptic(12);
    showUndoToast(wasNew ? "메모를 저장했어요" : "메모를 수정했어요", () => {
      const nk = `note:${savedId}`;
      if (wasNew) localStorage.removeItem(nk);
      else restoreLocalRaw(nk, prevRaw);
      scheduleAutoGdriveBackup();
      renderNotes();
      undoDone(wasNew ? "메모 저장을 되돌렸어요" : "메모 수정을 되돌렸어요");
    });
    return true;
  }

  // v2.1.0: 상단 ‘완료’ 와 하단 원형 ‘완료’ 버튼 둘 다 저장
  ["ntSaveBtn", "ntSaveBtnBottom"].forEach((bid) => {
    const b = document.getElementById(bid);
    if (b) b.addEventListener("click", saveNoteFromEditor);
  });

  document.getElementById("ntDeleteBtn").addEventListener("click", () => {
    if (!editingNoteId) return;
    const key = `note:${editingNoteId}`;
    // v2.1.22: 메모 편집 시트 삭제도 ‘삭제할까요?’ 확인 창을 거친다
    openConfirmDelete({
      title: "삭제할까요?",
      onConfirm: () => {
        cancelNoteAutosave(); // v2.1.3: 삭제 직후 자동저장 타이머가 메모를 되살리지 않도록
        noteDraftBaseline = noteDraftKey(noteEditorDraft()); // 닫힐 때 flush 재저장 방지
        let title = "";
        try { title = JSON.parse(localStorage.getItem(key) || "{}").title || ""; } catch (_) {}
        const trashed = moveToTrash(key, "note", title);
        editingNoteId = null;
        setNoteOptionsOpen(false);
        closeSheet("noteSheet");
        renderNotes();
        triggerHaptic(14);
        showUndoToast("메모를 삭제했어요", trashed ? trashUndo(trashed.id) : null);
      }
    });
  });

  // ===== v2.1.0: 편집기 아이콘·옵션 팝오버·하단 도구 바 바인딩 =====
  (function bindNoteEditorChrome() {
    const setIc = (id, svg) => { const el = document.getElementById(id); if (el) el.innerHTML = svg; };
    setIc("ntBackIcon", ICONS.chevL);
    setIc("ntUndoIcon", ICONS.undo);
    setIc("ntMoreIcon", ICONS.dots);
    setIc("ntDoneIcon", ICONS.check);
    setIc("ntDoneIconBottom", ICONS.check);
    setIc("ntToolAddIcon", ICONS.plus);
    setIc("ntToolListIcon", ICONS.bulletList);
    setIc("ntPopBulletIc", ICONS.bulletList);
    setIc("ntPopNumberIc", ICONS.numberList);
    // v2.1.15: 키보드 포맷 바 아이콘 (구분점 • / 숫자 1. 은 글자 마크로 그린다)
    setIc("ntKbdHideIc", ICONS.keyboardDown);
    setIc("ntToolFolderIcon", ICONS.folder);
    // v2.1.24: 들여쓰기/내어쓰기 · 형광펜 · 링크 아이콘
    setIc("ntKbdOutdentIc", ICONS.outdent);
    setIc("ntKbdIndentIc", ICONS.indent);
    setIc("ntKbdHlIc", ICONS.highlight);
    setIc("ntKbdLinkIc", ICONS.link);
    setIc("ntToolOutdentIcon", ICONS.outdent);
    setIc("ntToolIndentIcon", ICONS.indent);
    setIc("ntToolHlIcon", ICONS.highlight);
    setIc("ntToolLinkIcon", ICONS.link);

    // v2.1.24: 서식 버튼은 pointerdown 에서 기본 동작(포커스 이동)을 막아 선택·커서·키보드를 유지한 채 실행한다
    function bindNoBlurBtn(id, fn) {
      const btn = document.getElementById(id);
      if (!btn) return;
      let lastRun = 0;
      btn.addEventListener("pointerdown", (e) => { e.preventDefault(); lastRun = Date.now(); fn(); }, { passive: false });
      btn.addEventListener("mousedown", (e) => { e.preventDefault(); }, { passive: false });
      btn.addEventListener("click", (e) => { if (Date.now() - lastRun < 500) return; fn(); });
    }
    const toggleHlPop = () => {
      const pop = document.getElementById("noteHlPop");
      const willOpen = !!(pop && pop.hidden);
      setNoteOptionsOpen(false);
      setNoteToolPop(null);
      setNoteHlPop(willOpen);
      triggerHaptic(8);
    };
    bindNoBlurBtn("ntKbdHlBtn", toggleHlPop);
    bindNoBlurBtn("ntToolHlBtn", toggleHlPop);
    bindNoBlurBtn("ntKbdLinkBtn", () => { setNoteHlPop(false); openNoteLinkDialog(); });
    bindNoBlurBtn("ntToolLinkBtn", () => { setNoteHlPop(false); openNoteLinkDialog(); });
    bindNoBlurBtn("ntKbdOutdentBtn", () => { setNoteHlPop(false); applyNoteIndentFromMenu("out"); });
    bindNoBlurBtn("ntToolOutdentBtn", () => { setNoteHlPop(false); applyNoteIndentFromMenu("out"); });
    bindNoBlurBtn("ntKbdIndentBtn", () => { setNoteHlPop(false); applyNoteIndentFromMenu("in"); });
    bindNoBlurBtn("ntToolIndentBtn", () => { setNoteHlPop(false); applyNoteIndentFromMenu("in"); });
    document.querySelectorAll("#noteHlPop [data-notehl]").forEach((b) => {
      b.addEventListener("pointerdown", (e) => e.preventDefault(), { passive: false });
      b.addEventListener("click", () => { noteApplyHighlight(b.dataset.notehl); setNoteHlPop(false); });
    });
    const hlOff = document.getElementById("noteHlOffBtn");
    if (hlOff) {
      hlOff.addEventListener("pointerdown", (e) => e.preventDefault(), { passive: false });
      hlOff.addEventListener("click", () => { noteApplyHighlight(null); setNoteHlPop(false); });
    }
    const hlBd = document.getElementById("noteHlPopBackdrop");
    if (hlBd) hlBd.addEventListener("click", () => setNoteHlPop(false));
    const linkOk = document.getElementById("noteLinkOkBtn");
    if (linkOk) linkOk.addEventListener("click", () => applyNoteLinkDialog(false));
    const linkCancel = document.getElementById("noteLinkCancelBtn");
    if (linkCancel) linkCancel.addEventListener("click", closeNoteLinkDialog);
    const linkRemove = document.getElementById("noteLinkRemoveBtn");
    if (linkRemove) linkRemove.addEventListener("click", () => applyNoteLinkDialog(true));
    const linkUrl = document.getElementById("noteLinkUrl");
    if (linkUrl) linkUrl.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); applyNoteLinkDialog(false); } });
    const linkTextInp = document.getElementById("noteLinkText");
    if (linkTextInp) linkTextInp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); applyNoteLinkDialog(false); } });
    // v2.1.14: + 추가 팝오버 / 목록 팝오버 버튼
    const addMenuBtn = document.getElementById("ntAddMenuBtn");
    if (addMenuBtn) addMenuBtn.addEventListener("click", () => {
      setNoteOptionsOpen(false);
      setNoteToolPop(noteToolPop === "add" ? null : "add");
      triggerHaptic(8);
    });
    const listMenuBtn = document.getElementById("ntListMenuBtn");
    if (listMenuBtn) listMenuBtn.addEventListener("click", () => {
      setNoteOptionsOpen(false);
      setNoteToolPop(noteToolPop === "list" ? null : "list");
      triggerHaptic(8);
    });
    const addToggleItem = document.getElementById("ntAddToggleItem");
    if (addToggleItem) addToggleItem.addEventListener("click", () => { addNoteToggleFromMenu(); });
    document.querySelectorAll("[data-listact]").forEach((b) => {
      b.addEventListener("click", () => { applyNoteListFromMenu(b.dataset.listact); });
    });
    const noteScroll = document.getElementById("notePageScroll");
    if (noteScroll) noteScroll.addEventListener("scroll", () => { if (noteToolPop) setNoteToolPop(null); }, { passive: true });
    document.addEventListener("keydown", (e) => {
      if ((e.key === "Escape" || e.key === "Esc") && noteToolPop) {
        // 팝오버만 닫는다 — 뒤에 등록된 전역 Escape 핸들러가 편집기까지 닫지 않게 막는다
        e.preventDefault();
        if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        setNoteToolPop(null);
      }
    });
    const noteSheetEl = document.getElementById("noteSheet");
    if (noteSheetEl) noteSheetEl.addEventListener("click", (e) => {
      if (!noteToolPop) return;
      const path = e.composedPath ? e.composedPath() : [];
      const keep = ["ntAddMenu", "ntListMenu", "ntAddMenuBtn", "ntListMenuBtn"]
        .map((id) => document.getElementById(id))
        .filter(Boolean);
      if (keep.some((el) => path.includes(el))) return;
      setNoteToolPop(null);
    });
    const moreBtn = document.getElementById("ntMoreBtn");
    if (moreBtn) moreBtn.addEventListener("click", () => {
      setNoteOptionsOpen(!noteOptionsOpen);
      triggerHaptic(8);
    });
    const undoBtn = document.getElementById("ntUndoBtn");
    if (undoBtn) undoBtn.addEventListener("click", () => { noteUndo(); });
    const folderQuick = document.getElementById("ntFolderQuickBtn");
    if (folderQuick) folderQuick.addEventListener("click", () => {
      setNoteOptionsOpen(true, "folder");
      triggerHaptic(8);
    });
    const bd = document.getElementById("ntOptionsBackdrop");
    if (bd) bd.addEventListener("click", () => setNoteOptionsOpen(false));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && noteOptionsOpen) setNoteOptionsOpen(false);
    });
    document.getElementById("noteSheet").addEventListener("click", (e) => {
      if (!noteOptionsOpen) return;
      const path = e.composedPath ? e.composedPath() : [];
      const pop = document.getElementById("ntOptions");
      const more = document.getElementById("ntMoreBtn");
      if (pop && path.includes(pop)) return;
      if (more && path.includes(more)) return;
      const t = e.target;
      if (t && t.closest && t.closest(".note-tool-btn")) return;
      setNoteOptionsOpen(false);
    });
  })();

  // ===== v2.1.24: 메모 들여쓰기/내어쓰기 · 형광펜(5색) · 하이퍼링크 =====
  const NOTE_INDENT_UNIT = "    ";

  // 현재 줄(또는 블록)을 좌우로 들여쓰기/내어쓰기 — 목록 마커(• , 1. ) 앞에 공백이 붙어 들여쓴 목록이 된다
  function noteApplyIndent(text, caret, dir) {
    caret = Math.max(0, Math.min(Number(caret) || 0, text.length));
    const ls = noteListLineStart(text, caret);
    const line = text.slice(ls, noteListLineEnd(text, caret));
    if (dir === "in") {
      const out = text.slice(0, ls) + NOTE_INDENT_UNIT + text.slice(ls);
      return { text: out, caret: caret + NOTE_INDENT_UNIT.length };
    }
    const m = /^( {1,4}|\t)/.exec(line);
    if (!m) return { text, caret };
    const cut = m[0].length;
    return { text: text.slice(0, ls) + text.slice(ls + cut), caret: Math.max(ls, caret - cut) };
  }
  function applyNoteIndentFromMenu(dir) {
    const el = noteListTargetField();
    if (!el) return;
    const before = el.value;
    const caret = typeof el.selectionStart === "number" ? el.selectionStart : before.length;
    const res = noteApplyIndent(before, caret, dir);
    if (res.text !== before) noteListApplyResult(el, res);
    try { el.focus({ preventScroll: true }); } catch (_) { try { el.focus(); } catch (_) {} }
    try { el.setSelectionRange(res.caret, res.caret); } catch (_) {}
    triggerHaptic(8);
  }

  // 지금 서식을 적용할 대상 필드와 선택 범위 — 포커스가 살아 있으면 그 선택, 아니면 마지막 커서 기억
  function noteSelectionForFormat() {
    const ae = document.activeElement;
    if (isNoteListField(ae) && ae.dataset && ae.dataset.blockId) {
      const len = String(ae.value || "").length;
      const s = typeof ae.selectionStart === "number" ? ae.selectionStart : len;
      const e = typeof ae.selectionEnd === "number" ? ae.selectionEnd : s;
      return { el: ae, blockId: ae.dataset.blockId, field: ae.classList.contains("note-toggle-body") ? "body" : "text", start: Math.min(s, e), end: Math.max(s, e) };
    }
    const el = noteListTargetField();
    if (!el) return null;
    const len = String(el.value || "").length;
    let s = len, e = len;
    if (noteCaretMemo && noteCaretMemo.blockId === el.dataset.blockId) {
      s = Math.max(0, Math.min(noteCaretMemo.start, len));
      e = Math.max(0, Math.min(noteCaretMemo.end, len));
      if (e < s) { const t = s; s = e; e = t; }
    }
    return { el, blockId: el.dataset.blockId, field: el.classList.contains("note-toggle-body") ? "body" : "text", start: s, end: e };
  }

  // 형광펜 적용 · 해제 — 선택 범위가 있으면 그 범위에, 없으면 이 자리부터 입력할 글자에 칠해지도록 대기
  function noteApplyHighlight(color) {
    const tgt = noteSelectionForFormat();
    if (!tgt) { showToast("메모 본문을 먼저 눌러 주세요"); return; }
    const blk = noteBlockById(tgt.blockId);
    if (!blk) return;
    const prop = tgt.field;
    const text = String(blk[prop] == null ? "" : blk[prop]);
    const s = Math.max(0, Math.min(tgt.start, text.length));
    const e = Math.max(0, Math.min(tgt.end, text.length));
    noteUndoPushCurrent();
    const cutOverlap = (list, rs, re) => {
      const next = [];
      (list || []).forEach((m) => {
        if (m.e <= rs || m.s >= re) { next.push(m); return; }
        if (m.s < rs) next.push({ ...m, e: rs });
        if (m.e > re) next.push({ ...m, s: re });
      });
      return next;
    };
    if (!color) {
      if (e > s) blk.marks = cutOverlap(blk.marks, s, e);
      else { blk.marks = []; noteHlPending = null; }
    } else if (e > s) {
      blk.marks = noteCleanMarks(cutOverlap(blk.marks, s, e).concat([{ t: "hl", c: color, s, e }]), text.length);
      noteHlPending = null;
    } else {
      const same = noteHlPending && noteHlPending.blockId === tgt.blockId && noteHlPending.field === tgt.field && noteHlPending.color === color;
      noteHlPending = same ? null : { blockId: tgt.blockId, field: tgt.field, color };
    }
    const el = noteFieldEl(tgt.blockId, noteFieldKind(tgt.el));
    if (el) {
      noteUpdateMirror(el);
      try { el.focus({ preventScroll: true }); } catch (_) {}
      try { el.setSelectionRange(s, e); } catch (_) {}
      updateNoteCaretMemo(el);
    }
    noteUndoCommit();
    scheduleNoteAutosave();
    triggerHaptic(10);
  }

  let noteLinkCtx = null;
  function openNoteLinkDialog() {
    const tgt = noteSelectionForFormat();
    if (!tgt) { showToast("메모 본문을 먼저 눌러 주세요"); return; }
    const blk = noteBlockById(tgt.blockId);
    if (!blk) return;
    const text = String(blk[tgt.field] == null ? "" : blk[tgt.field]);
    const links = blk.links || [];
    const existing = tgt.end > tgt.start
      ? links.find((l) => l.s <= tgt.start && l.e >= tgt.end)
      : links.find((l) => l.s <= tgt.start && tgt.start <= l.e);
    let existingRef = null;
    if (existing) existingRef = existing;
    noteLinkCtx = { ...tgt, existing: existingRef };
    setNoteHlPop(false);
    const disp = document.getElementById("noteLinkText");
    const url = document.getElementById("noteLinkUrl");
    if (existingRef) { disp.value = text.slice(existingRef.s, existingRef.e); url.value = existingRef.u; }
    else { disp.value = text.slice(tgt.start, tgt.end); url.value = ""; }
    document.getElementById("noteLinkRemoveBtn").hidden = !existingRef;
    const modal = document.getElementById("noteLinkModal");
    modal._hideToken = (modal._hideToken || 0) + 1;
    clearTimeout(modal._closeTimer);
    modal.classList.remove("closing");
    modal.classList.add("open");
    refreshHapticOverlays();
    triggerHaptic(8);
    setTimeout(() => { try { url.focus(); } catch (_) {} }, 160);
  }
  function closeNoteLinkDialog() {
    hideBackdrop(document.getElementById("noteLinkModal"));
    noteLinkCtx = null;
  }
  function applyNoteLinkDialog(remove) {
    const ctx = noteLinkCtx;
    if (!ctx) { closeNoteLinkDialog(); return; }
    const blk = noteBlockById(ctx.blockId);
    if (!blk) { closeNoteLinkDialog(); return; }
    const prop = ctx.field;
    const text = String(blk[prop] == null ? "" : blk[prop]);
    const fieldKind = noteFieldKind(ctx.el) || (prop === "body" ? "toggle-body" : "text");
    const el = noteFieldEl(ctx.blockId, fieldKind);
    if (remove) {
      const rs = ctx.existing ? ctx.existing.s : ctx.start, re = ctx.existing ? ctx.existing.e : Math.max(ctx.end, ctx.start + 1);
      noteUndoPushCurrent();
      blk.links = (blk.links || []).filter((l) => !(l.s < re && l.e > rs));
      if (el) { noteUpdateMirror(el); try { el.focus({ preventScroll: true }); } catch (_) {} }
      noteUndoCommit();
      scheduleNoteAutosave();
      closeNoteLinkDialog();
      triggerHaptic(12);
      showToast("링크를 해제했어요");
      return;
    }
    const url = safeNoteLinkUrl(document.getElementById("noteLinkUrl").value);
    if (!url) { showToast("https:// 로 시작하는 주소를 입력해 주세요"); return; }
    let disp = document.getElementById("noteLinkText").value.trim();
    if (!disp) disp = url.replace(/^mailto:/i, "");
    noteUndoPushCurrent();
    let repS, repE;
    if (ctx.existing) {
      const ex = ctx.existing;
      blk.links = (blk.links || []).filter((l) => !(l.s === ex.s && l.e === ex.e && l.u === ex.u));
      repS = ex.s; repE = ex.e;
    } else { repS = ctx.start; repE = ctx.end; }
    const newText = text.slice(0, repS) + disp + text.slice(repE);
    noteApplyShiftToBlock(blk, text, newText, "");
    blk[prop] = newText;
    blk.links = noteCleanLinks((blk.links || []).concat([{ u: url, s: repS, e: repS + disp.length }]), newText.length);
    if (el) {
      el.value = newText;
      el._notePrevVal = newText;
      el._notePrevLen = null;
      autoGrowTextarea(el);
      noteUpdateMirror(el);
      try { el.focus({ preventScroll: true }); } catch (_) {}
      try { el.setSelectionRange(repS + disp.length, repS + disp.length); } catch (_) {}
      updateNoteCaretMemo(el);
    }
    noteUndoCommit();
    scheduleNoteAutosave();
    closeNoteLinkDialog();
    triggerHaptic(12);
    showToast("링크를 넣었어요");
  }

  // 형광펜 팝오버 열기/닫기 — 키보드가 열려 있으면 포맷 바 아래, 아니면 하단 도구 바 위에 뜬다
  function setNoteHlPop(open) {
    const pop = document.getElementById("noteHlPop");
    const bd = document.getElementById("noteHlPopBackdrop");
    if (!pop || !bd) return;
    const sheet = document.getElementById("noteSheet");
    const kb = !!(sheet && sheet.classList.contains("note-kb-open"));
    pop.hidden = !open;
    bd.hidden = !open;
    pop.classList.toggle("at-top", kb);
    pop.classList.toggle("at-bottom", !kb);
    ["ntKbdHlBtn", "ntToolHlBtn"].forEach((id) => { const b = document.getElementById(id); if (b) b.setAttribute("aria-expanded", open ? "true" : "false"); });
    if (open) {
      pop.classList.remove("open");
      void pop.offsetWidth;
      pop.classList.add("open");
      refreshHapticOverlays();
    } else {
      pop.classList.remove("open");
    }
  }

  // ===== v2.1.15: 키보드가 올라와도 토글 · 구분점 · 숫자를 원탭으로 — 상단(.note-page-nav 바로 아래) 슬림 포맷 바 =====
  // · 하단 fixed 바는 iOS 키보드·액세서리 바(^ v ✓) 뒤로 밀리므로, 포맷 바를 .note-page-nav 바로 아래 flex 자식으로 둔다(스크롤 추적 없음 → 지터 0).
  // · 키보드가 올라오면 #noteSheet 에 .note-kb-open 을 켜고, .note-page 를 visualViewport 영역(top/height)에 맞춘다.
  //   → iOS가 페이지를 위로 패닝해 상단 바가 화면 밖으로 밀려나는 현상 없이, 포맷 바가 항상 보이는 영역 안에 남는다.
  // · 버튼은 pointerdown/mousedown 에서 preventDefault → 입력창 포커스·커서 위치 유지(키보드가 내려갔다 다시 올라오지 않음).
  let noteKbReset = () => {};
  (function bindNoteKeyboardBar() {
    const sheet = document.getElementById("noteSheet");
    const bar = document.getElementById("ntKbdBar");
    if (!sheet || !bar) return;
    const vv = window.visualViewport || null;
    const toggleBtn = document.getElementById("ntKbdToggleBtn");
    const bulletBtn = document.getElementById("ntKbdBulletBtn");
    const numberBtn = document.getElementById("ntKbdNumberBtn");
    const hideBtn = document.getElementById("ntKbdHideBtn");
    let kbFocus = false;
    let lastNoteEditorEl = null; // 마지막으로 포커스한 목록 적용 대상 편집 필드(.note-body-input 또는 .note-toggle-body)
    let rafId = 0;
    let blurTimer = 0;

    function isEditorField(el) {
      if (!el || !sheet.contains(el)) return false;
      if (el.id === "ntTitle") return true;
      return !!(el.classList && (el.classList.contains("note-body-input") || el.classList.contains("note-toggle-title") || el.classList.contains("note-toggle-body")));
    }
    function isListField(el) {
      return isNoteListField(el);
    }
    function vvKeyboardOpen() {
      if (!vv) return false;
      return ((window.innerHeight || 0) - vv.height) > 120;
    }
    function syncKbState() {
      rafId = 0;
      const sheetOpen = sheet.classList.contains("open") && !sheet.classList.contains("closing");
      const kb = sheetOpen && (kbFocus || vvKeyboardOpen());
      if (!kb) {
        sheet.classList.remove("note-kb-open");
        sheet._vvTop = sheet._vvLeft = sheet._vvWidth = sheet._vvHeight = undefined;
        ["--note-vv-top", "--note-vv-left", "--note-vv-width", "--note-vv-height"].forEach((p) => sheet.style.removeProperty(p));
        return;
      }
      if (!sheet.classList.contains("note-kb-open")) {
        sheet.classList.add("note-kb-open");
        closeNoteToolPopNow();
        if (noteOptionsOpen) setNoteOptionsOpen(false);
      }
      if (vv) {
        // v2.1.24: 값이 바뀐 변수만 쓴다 — 키보드 열린 채 스크롤할 때 같은 값을 매 프레임 덮어쓰지 않아 입력이 덜 버벅인다
        const vTop = `${Math.max(0, Math.round(vv.offsetTop || 0))}px`;
        const vLeft = `${Math.max(0, Math.round(vv.offsetLeft || 0))}px`;
        const vWidth = `${Math.round(vv.width || window.innerWidth || 390)}px`;
        const vHeight = `${Math.round(vv.height || window.innerHeight || 844)}px`;
        if (sheet._vvTop !== vTop) { sheet._vvTop = vTop; sheet.style.setProperty("--note-vv-top", vTop); }
        if (sheet._vvLeft !== vLeft) { sheet._vvLeft = vLeft; sheet.style.setProperty("--note-vv-left", vLeft); }
        if (sheet._vvWidth !== vWidth) { sheet._vvWidth = vWidth; sheet.style.setProperty("--note-vv-width", vWidth); }
        if (sheet._vvHeight !== vHeight) { sheet._vvHeight = vHeight; sheet.style.setProperty("--note-vv-height", vHeight); }
      }
    }
    function scheduleKbSync() {
      if (rafId) return;
      rafId = requestAnimationFrame(syncKbState);
    }

    sheet.addEventListener("focusin", (e) => {
      const t = e.target;
      if (!isEditorField(t)) return;
      kbFocus = true;
      if (isListField(t)) lastNoteEditorEl = t;
      clearTimeout(blurTimer);
      scheduleKbSync();
    });
    sheet.addEventListener("focusout", (e) => {
      if (!isEditorField(e.target)) return;
      clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        kbFocus = isEditorField(document.activeElement);
        scheduleKbSync();
      }, 60);
    });
    // 편집 필드를 직접 누른 경우에도 마지막 목록 대상 필드를 기억
    sheet.addEventListener("pointerdown", (e) => {
      const t = e.target && e.target.closest ? e.target.closest("#ntBlocks .note-body-input, #ntBlocks .note-toggle-body") : null;
      if (t && isListField(t)) lastNoteEditorEl = t;
    }, { passive: true, capture: true });

    if (vv) {
      vv.addEventListener("resize", () => { scheduleKbSync(); }, { passive: true });
      vv.addEventListener("scroll", () => { if (sheet.classList.contains("note-kb-open")) scheduleKbSync(); }, { passive: true });
    }
    window.addEventListener("orientationchange", () => { setTimeout(scheduleKbSync, 120); });
    // iOS PWA 복귀 시 visualViewport 값이 늦게 안정되는 경우를 한 번 더 맞춘다
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") scheduleKbSync(); });

    function noteKbListTarget() {
      const ae = document.activeElement;
      if (isListField(ae)) return ae;
      if (lastNoteEditorEl && document.contains(lastNoteEditorEl) && isListField(lastNoteEditorEl)) return lastNoteEditorEl;
      const f = noteListTargetField();
      return isListField(f) ? f : document.querySelector("#ntBlocks .note-body-input");
    }
    function noteKbApplyList(type) {
      const el = noteKbListTarget();
      if (!el) return;
      const before = el.value;
      const caret = typeof el.selectionStart === "number" ? el.selectionStart : before.length;
      const res = noteApplyListType(before, caret, type);
      if (res.text !== before) noteListApplyResult(el, res);
      if (document.activeElement !== el) {
        try { el.focus({ preventScroll: true }); } catch (_) { try { el.focus(); } catch (_) {} }
      }
      try { el.setSelectionRange(res.caret, res.caret); } catch (_) {}
      triggerHaptic(8);
    }
    // 포맷 버튼: pointerdown 에서 기본 동작(포커스 이동 → 키보드 내려감)을 막고 그 자리에서 실행.
    // click 은 기기·브라우저별 차이를 대비한 폴백(같은 탭이면 500ms 안에 pointerdown 이 이미 실행).
    function bindKbdFormatBtn(btn, fn) {
      if (!btn) return;
      let lastRun = 0;
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        lastRun = Date.now();
        fn();
      }, { passive: false });
      btn.addEventListener("mousedown", (e) => { e.preventDefault(); }, { passive: false });
      btn.addEventListener("click", (e) => {
        if (Date.now() - lastRun < 500) return;
        fn();
      });
    }
    bindKbdFormatBtn(toggleBtn, () => { addNoteToggleFromMenu(); });
    bindKbdFormatBtn(bulletBtn, () => { noteKbApplyList("bullet"); });
    bindKbdFormatBtn(numberBtn, () => { noteKbApplyList("number"); });
    if (hideBtn) hideBtn.addEventListener("click", () => {
      const ae = document.activeElement;
      if (ae && typeof ae.blur === "function") { try { ae.blur(); } catch (_) {} }
      kbFocus = false;
      triggerHaptic(6);
      scheduleKbSync();
    });

    noteKbReset = function noteKbResetImpl() {
      kbFocus = false;
      clearTimeout(blurTimer);
      sheet.classList.remove("note-kb-open");
      ["--note-vv-top", "--note-vv-left", "--note-vv-width", "--note-vv-height"].forEach((p) => sheet.style.removeProperty(p));
      setNoteHlPop(false);
    };
    refreshHapticOverlays();
  })();

  // ===== v2.1.6: 메모 전체 화면 편집기 — 왼쪽 가장자리 슬라이드 뒤로가기 (iOS 네이티브 스와이프) =====
  // · 화면 왼쪽 가장자리(clientX <= 36px)에서 시작해 오른쪽으로 미는 터치에만 반응해 편집기 안 다른 컨트롤·커서와 충돌하지 않는다.
  // · 가로 슬라이드로 판정(dx > 8px && |dx| > |dy|)되기 전에는 preventDefault 하지 않아 세로 스크롤(touch-action: pan-y)을 방해하지 않는다.
  // · 이동 중에는 .note-page 를 transform: translate3d(dx, 0, 0) 로만 움직인다(GPU 합성 전용, 이동 중에만 .swipe-dragging).
  // · 화면 폭 30% 이상 또는 빠른 플릭이면 기존 뒤로가기 버튼과 같은 hideBackdrop() 경로로 닫으며 미저장 내용을 즉시 자동 저장한다.
  // · 임계치 미만이면 --ease-smooth 로 부드럽게 원위치(translate3d(0, 0, 0))로 복귀한다.
  (function bindNoteSwipeBack() {
    const sheet = document.getElementById("noteSheet");
    const page = sheet ? sheet.querySelector(".note-page") : null;
    if (!sheet || !page) return;
    const EDGE_START = 36;        // 왼쪽 가장자리 시작 허용 폭(px)
    const H_SLOP = 8;             // 가로 슬라이드 판정 최소 이동(px)
    const CLOSE_RATIO = 0.30;     // 화면 폭 대비 닫힘 임계치
    const FLICK_VELOCITY = 0.5;   // px/ms — 짧게 밀어도 닫히는 플릭 속도
    const FLICK_MIN_DX = 24;      // 플릭으로 닫히는 최소 이동(px)
    const SETTLE_MS = 260;        // 원위치 복귀 transition(--dur-base 240ms) 정리 시점
    const st = { tracking: false, dragging: false, touchId: null, startX: 0, startY: 0, dx: 0, width: 0, lastX: 0, lastT: 0, vx: 0, raf: 0, pendingDx: 0 };
    let settleTimer = 0;
    let settleToken = 0;

    function applySwipeFrame() {
      st.raf = 0;
      page.style.transform = `translate3d(${st.pendingDx}px, 0, 0)`;
    }
    function pushSwipeDx(dx) {
      st.dx = dx;
      st.pendingDx = dx;
      if (!st.raf) st.raf = requestAnimationFrame(applySwipeFrame);
    }

    sheet.addEventListener("touchstart", (e) => {
      if (!sheet.classList.contains("open") || sheet.classList.contains("closing") || sheet.classList.contains("swipe-closing")) return;
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      if (t.clientX > EDGE_START) return; // 왼쪽 가장자리에서 시작한 터치만
      st.tracking = true;
      st.dragging = false;
      st.touchId = t.identifier;
      st.startX = t.clientX;
      st.startY = t.clientY;
      st.dx = 0;
      st.vx = 0;
      st.pendingDx = 0;
      st.width = page.getBoundingClientRect().width || window.innerWidth || 390;
      st.lastX = t.clientX;
      st.lastT = performance.now();
    }, { passive: true });

    sheet.addEventListener("touchmove", (e) => {
      if (!st.tracking) return;
      let t = null;
      for (let i = 0; i < e.touches.length; i += 1) {
        if (e.touches[i].identifier === st.touchId) { t = e.touches[i]; break; }
      }
      if (!t) t = e.touches[0];
      if (!t) return;
      const dx = t.clientX - st.startX;
      const dy = t.clientY - st.startY;
      if (!st.dragging) {
        // 세로로 더 움직였으면 스크롤에 맡기고 포기
        if (Math.abs(dy) > H_SLOP && Math.abs(dy) >= Math.abs(dx)) { st.tracking = false; return; }
        if (dx <= H_SLOP || Math.abs(dx) <= Math.abs(dy)) return; // 아직 가로 슬라이드 아님 → 브라우저 기본 동작(세로 스크롤) 유지
        st.dragging = true;
        settleToken += 1;            // 이전 원위치 복귀 정리 타이머 무효화
        clearTimeout(settleTimer);
        settleTimer = 0;
        page.classList.add("swipe-dragging");
        page.style.transition = "none";
        // 가로 판정에 쓴 첫 이동은 속도 계산에서 제외한다(터치시작→첫 move 간격이 짧으면 속도가 크게 튐)
        st.lastX = t.clientX;
        st.lastT = performance.now();
        st.vx = 0;
        triggerHaptic(6);
      }
      if (e.cancelable) e.preventDefault(); // 세로 스크롤·브라우저 가장자리 뒤로가기 제스처 차단
      if (dx <= 0) { pushSwipeDx(0); return; }
      const now = performance.now();
      const dt = now - st.lastT;
      if (dt >= 8) {
        const inst = Math.max(-4, Math.min(4, (t.clientX - st.lastX) / dt));
        st.vx = st.vx * 0.55 + inst * 0.45;
        st.lastX = t.clientX;
        st.lastT = now;
      }
      pushSwipeDx(Math.min(dx, st.width));
    }, { passive: false });

    function endSwipe() {
      if (!st.tracking) return;
      const wasDragging = st.dragging;
      st.tracking = false;
      st.dragging = false;
      st.touchId = null;
      if (!wasDragging) return;
      if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; }
      const dx = Math.max(0, st.dx);
      const width = st.width || window.innerWidth || 390;
      // 손을 합치 전에 멈춰 있다가 떼면 플릭으로 치지 않는다
      const vx = performance.now() - st.lastT > 120 ? 0 : st.vx;
      const quickFlick = vx >= FLICK_VELOCITY && dx >= FLICK_MIN_DX;
      const passed = dx >= width * CLOSE_RATIO || quickFlick;
      page.classList.remove("swipe-dragging");
      st.dx = 0;
      st.vx = 0;
      if (passed) {
        // 뒤로가기 버튼과 같은 경로로 닫기 — hideBackdrop 이 미저장 내용을 즉시 flush·목록 갱신 후 220ms 뒤 스타일 정리
        sheet.classList.add("swipe-closing");
        page.style.transition = "transform var(--dur-exit) var(--ease-smooth)";
        page.style.transform = `translate3d(${width}px, 0, 0)`;
        triggerHaptic(10);
        hideBackdrop(sheet);
      } else {
        // 임계치 미만 — --ease-smooth 로 부드럽게 원위치
        const token = (settleToken += 1);
        page.style.transition = "transform var(--dur-base) var(--ease-smooth)";
        page.style.transform = "translate3d(0, 0, 0)";
        settleTimer = setTimeout(() => {
          if (token !== settleToken) return;
          page.style.transition = "";
          page.style.transform = "";
        }, SETTLE_MS);
      }
    }
    sheet.addEventListener("touchend", endSwipe, { passive: true });
    sheet.addEventListener("touchcancel", endSwipe, { passive: true });
  })();

  // ===== v2.0.8: Integrated search (일정 · 할 일 · 일기 · 메모) =====
  const SEARCH_CATS = [
    { id: "event", label: "일정" },
    { id: "todo", label: "할 일" },
    { id: "diary", label: "일기" },
    { id: "note", label: "메모" }
  ];

  function searchNorm(s) {
    return String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  }

  function formatSearchStamp(d) {
    try { return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; } catch (_) { return ""; }
  }

  function highlightMatch(text, q) {
    const raw = String(text ?? "");
    const nq = String(q || "").toLowerCase();
    if (!nq) return esc(raw);
    const lower = raw.toLowerCase();
    let out = "";
    let i = 0;
    let guard = 0;
    while (i < raw.length && guard < 200) {
      guard += 1;
      const hit = lower.indexOf(nq, i);
      if (hit === -1) { out += esc(raw.slice(i)); break; }
      out += esc(raw.slice(i, hit)) + "<mark>" + esc(raw.slice(hit, hit + nq.length)) + "</mark>";
      i = hit + nq.length;
    }
    return out;
  }

  function dateKeyTs(key) {
    if (!key) return 0;
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d).getTime();
  }

  function buildSearchIndex() {
    const items = [];
    getAllEvents().forEach((ev) => {
      const repLabel = ev.repeat && EVENT_REPEAT_LABEL[ev.repeat] ? `${EVENT_REPEAT_LABEL[ev.repeat]} 반복` : "";
      items.push({
        cat: "event",
        id: `${ev.source}:${ev.event_id}`,
        date: ev.startKey,
        ts: dateKeyTs(ev.startKey),
        title: ev.title || "(제목 없음)",
        haystack: searchNorm([ev.title, ev.location, ev.notes, ev.calendar, repLabel].join(" ")),
        sub: [formatKoreanDate(ev.startKey), ev.all_day ? "하루 종일" : (ev.startTime || ""), ev.location, (ev.calendar || "내 일정") + (repLabel ? ` · ${repLabel}` : ""), ev.notes ? String(ev.notes).slice(0, 40) : ""].filter(Boolean).join(" · ")
      });
    });
    const todosAll = getAllTodos();
    todosAll.local.forEach((t) => {
      items.push({
        cat: "todo",
        id: t.id,
        date: t.due || "",
        ts: t.createdAt || dateKeyTs(t.due),
        title: t.title || "(제목 없음)",
        haystack: searchNorm([t.title, t.notes, t.list, (t.subtasks || []).map((s) => s.title).join(" ")].join(" ")),
        sub: [t.done ? "완료" : "진행 중", t.list || "개인", t.due ? formatKoreanDate(t.due) : "", t.dueTime || "", t.notes ? String(t.notes).slice(0, 40) : ""].filter(Boolean).join(" · ")
      });
    });
    todosAll.apple.forEach((t) => {
      items.push({
        cat: "todo",
        id: `apple:${t.id}`,
        date: t.due || "",
        ts: dateKeyTs(t.due),
        title: t.title || "(제목 없음)",
        haystack: searchNorm([t.title, t.notes, t.list].join(" ")),
        sub: [t.done ? "완료" : "진행 중", t.list || "미리알림", t.due ? formatKoreanDate(t.due) : ""].filter(Boolean).join(" · ")
      });
    });
    readPrefix("diary:").forEach(({ key, data }) => {
      const date = key.slice(6);
      const tags = Array.isArray(data.tags) ? data.tags : [];
      items.push({
        cat: "diary",
        id: date,
        date,
        ts: data.updatedAt || dateKeyTs(date),
        title: diaryTitleFor(date, data),
        haystack: searchNorm([data.title, data.body, tags.join(" "), date, formatKoreanDate(date)].join(" ")),
        sub: [formatKoreanDate(date), tags.length ? "#" + tags.join(" #") : ""].filter(Boolean).join(" · ")
      });
    });
    readPrefix("note:").forEach(({ key, data }) => {
      const id = key.slice(5);
      const bodyFlat = String(data.body || "").replace(/\s+/g, " ").trim();
      const tg = Array.isArray(data.toggles) ? data.toggles : [];
      const tgFlat = tg.map((t) => `${(t && t.title) || ""} ${(t && t.body) || ""}`).join(" ").replace(/\s+/g, " ").trim();
      const firstToggle = tg.find((t) => t && String(t.title || "").trim());
      items.push({
        cat: "note",
        id,
        date: "",
        ts: data.updatedAt || 0,
        title: data.title || (bodyFlat ? bodyFlat.slice(0, 24) : (firstToggle ? String(firstToggle.title).trim() : "(제목 없음)")),
        haystack: searchNorm([data.title, data.body, tgFlat].join(" ")),
        sub: [bodyFlat.slice(0, 60) || tgFlat.slice(0, 60), data.updatedAt ? formatSearchStamp(new Date(data.updatedAt)) : ""].filter(Boolean).join(" · ")
      });
    });
    return items;
  }

  function runGlobalSearch(query, cat) {
    const q = searchNorm(query);
    const index = buildSearchIndex();
    const pool = cat && cat !== "all" ? index.filter((x) => x.cat === cat) : index;
    const counts = { event: 0, todo: 0, diary: 0, note: 0 };
    pool.forEach((x) => { counts[x.cat] = (counts[x.cat] || 0) + 1; });
    if (!q) {
      const recent = [...pool].sort((a, b) => (b.ts || 0) - (a.ts || 0));
      return { query: "", results: recent, counts, isRecent: true };
    }
    const terms = q.split(" ").filter(Boolean);
    const results = pool.filter((x) => terms.every((t) => x.haystack.includes(t)));
    const score = (x) => {
      const title = x.title.toLowerCase();
      if (title === q) return 0;
      if (title.startsWith(q)) return 1;
      if (title.includes(q)) return 2;
      return 3;
    };
    results.sort((a, b) => score(a) - score(b) || (b.ts || 0) - (a.ts || 0));
    return { query: q, results, counts, isRecent: false };
  }

  function renderSearchGroup(cat, list, q, startIdx, totalCount) {
    const icon = cat.id === "event" ? ICONS.calendar : cat.id === "todo" ? ICONS.todo : cat.id === "diary" ? ICONS.diary : ICONS.notes;
    const shownCount = typeof totalCount === "number" ? totalCount : list.length;
    return `
      <div class="search-section" data-searchsection="${cat.id}">
        <div class="search-section-head">
          <span class="search-section-title">${cat.label}</span>
          <span class="search-section-count">${shownCount}건</span>
        </div>
        <div class="search-list">
          ${list.map((it, i) => `
            <button type="button" class="search-result" data-searchkind="${it.cat}" data-searchid="${esc(it.id)}" style="--i:${Math.min(9, startIdx + i)}">
              <span class="search-result-icon is-${it.cat}">${icon}</span>
              <span class="search-result-main">
                <span class="search-result-title">${highlightMatch(it.title, q)}</span>
                <span class="search-result-sub">${highlightMatch(it.sub || "", q)}</span>
              </span>
              <span class="search-result-chev">${ICONS.chevR}</span>
            </button>`).join("")}
        </div>
      </div>`;
  }

  function renderSearchResults() {
    const box = document.getElementById("searchResults");
    if (!box) return;
    const { results, counts, isRecent } = runGlobalSearch(searchQuery, searchCat);
    const q = searchNorm(searchQuery);
    const cats = searchCat === "all" ? SEARCH_CATS : SEARCH_CATS.filter((c) => c.id === searchCat);

    if (isRecent) {
      const totalAll = counts.event + counts.todo + counts.diary + counts.note;
      if (!totalAll) {
        box.innerHTML = `<div class="search-empty"><strong>아직 저장된 항목이 없어요.</strong><br>일정·할 일·일기·메모를 남기면 여기에서 한번에 찾을 수 있어요.</div>`;
        return;
      }
      let html = `<div class="search-summary-line">최근 항목 · 전체 ${totalAll}건 (일정 ${counts.event} · 할 일 ${counts.todo} · 일기 ${counts.diary} · 메모 ${counts.note})</div>`;
      let idx = 0;
      cats.forEach((c) => {
        const list = results.filter((r) => r.cat === c.id).slice(0, 4);
        if (!list.length) return;
        html += renderSearchGroup(c, list, "", idx, counts[c.id]);
        idx += list.length;
      });
      box.innerHTML = html;
      return;
    }

    if (!results.length) {
      const where = searchCat === "all" ? "일정·할 일·일기·메모" : (SEARCH_CATS.find((c) => c.id === searchCat) || {}).label;
      box.innerHTML = `<div class="search-empty"><strong>“${esc(q)}”</strong>에 해당하는 항목이 없어요.<br>${where}의 제목·내용·장소·태그에서 다시 찾아보세요.</div>`;
      return;
    }

    let html = `<div class="search-summary-line">검색 결과 ${results.length}건</div>`;
    let idx = 0;
    cats.forEach((c) => {
      const list = results.filter((r) => r.cat === c.id);
      if (!list.length) return;
      html += renderSearchGroup(c, list, q, idx);
      idx += list.length;
    });
    box.innerHTML = html;
  }

  function openSearchSheet() {
    const bd = document.getElementById("searchSheet");
    const inp = document.getElementById("globalSearchInput");
    if (!bd) return;
    searchQuery = "";
    searchCat = "all";
    if (inp) inp.value = "";
    document.querySelectorAll("#searchChips .search-chip").forEach((c) => {
      const on = c.dataset.searchcat === "all";
      c.classList.toggle("active", on);
      c.setAttribute("aria-selected", on ? "true" : "false");
    });
    const box = document.getElementById("searchResults");
    if (box) box.scrollTop = 0;
    bd.classList.remove("closing");
    bd.style.opacity = "";
    bd.classList.add("open");
    renderSearchResults();
    refreshHapticOverlays();
    setTimeout(() => { if (inp) { try { inp.focus({ preventScroll: true }); } catch (_) { inp.focus(); } } }, 70);
  }

  function closeSearchSheet() {
    closeSheet("searchSheet");
  }

  function handleSearchResultClick(kind, id) {
    closeSearchSheet();
    triggerHaptic(10);
    if (kind === "event") {
      const sep = String(id).indexOf(":");
      const source = id.slice(0, sep);
      const eventId = id.slice(sep + 1);
      const ev = getAllEvents().find((e) => e.event_id === eventId && e.source === source);
      if (!ev) { showToast("일정을 찾을 수 없어요"); return; }
      selectedDateKey = ev.startKey;
      syncViewToSelected();
      switchTab("calendar");
      renderCalendarAll();
      openEventSheet(ev);
    } else if (kind === "todo") {
      if (String(id).startsWith("apple:")) { switchTab("todo"); showToast("애플 미리알림은 이 웹앱에서 수정할 수 없어요"); return; }
      switchTab("todo");
      if (todoFilter !== "all") setTodoFilter("all");
      openTodoSheet(id);
    } else if (kind === "diary") {
      setDiaryView("list");
      switchTab("diary");
      setDiaryEditorOpen(true, id);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (kind === "note") {
      switchTab("notes");
      const raw = localStorage.getItem(`note:${id}`);
      if (raw) { try { openNoteSheet(id, JSON.parse(raw)); } catch (_) {} }
    }
  }

  const openSearchBtnEl2 = document.getElementById("openSearchBtn");
  if (openSearchBtnEl2) openSearchBtnEl2.addEventListener("click", openSearchSheet);
  const searchCloseBtnEl2 = document.getElementById("searchCloseBtn");
  if (searchCloseBtnEl2) searchCloseBtnEl2.addEventListener("click", closeSearchSheet);
  const globalSearchInputEl = document.getElementById("globalSearchInput");
  if (globalSearchInputEl) {
    globalSearchInputEl.addEventListener("input", () => {
      searchQuery = globalSearchInputEl.value;
      const box = document.getElementById("searchResults");
      if (box) box.scrollTop = 0;
      renderSearchResults();
    });
    globalSearchInputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const first = document.querySelector("#searchResults .search-result");
        if (first) first.click();
      }
    });
  }
  document.querySelectorAll("#searchChips .search-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      searchCat = chip.dataset.searchcat || "all";
      document.querySelectorAll("#searchChips .search-chip").forEach((c) => {
        const on = c === chip;
        c.classList.toggle("active", on);
        c.setAttribute("aria-selected", on ? "true" : "false");
      });
      const box = document.getElementById("searchResults");
      if (box) box.scrollTop = 0;
      renderSearchResults();
      triggerHaptic(8);
    });
  });
  const searchResultsEl = document.getElementById("searchResults");
  if (searchResultsEl) {
    searchResultsEl.addEventListener("click", (e) => {
      const row = e.target && e.target.closest ? e.target.closest("[data-searchkind]") : null;
      if (!row) return;
      handleSearchResultClick(row.dataset.searchkind, row.dataset.searchid);
    });
  }

  // Search panel drag-to-dismiss from the top grabber (Vaul-style rubber band)
  (function bindSearchDrag() {
    const bd = document.getElementById("searchSheet");
    const grab = document.getElementById("searchGrabber");
    const panel = bd ? bd.querySelector(".search-panel") : null;
    if (!bd || !grab || !panel) return;
    let active = false, startY = 0, dy = 0, pid = null, t0 = 0;
    grab.addEventListener("pointerdown", (e) => {
      if (!e.isPrimary) return;
      active = true; startY = e.clientY; dy = 0; pid = e.pointerId; t0 = performance.now();
      panel.classList.add("dragging");
      try { grab.setPointerCapture(pid); } catch (_) {}
    });
    grab.addEventListener("pointermove", (e) => {
      if (!active || e.pointerId !== pid) return;
      dy = e.clientY - startY;
      if (dy <= 0) return;
      panel.style.transform = `translate3d(0, ${dy * 0.86}px, 0)`;
      bd.style.opacity = String(Math.max(0.5, 1 - dy / 420));
      if (e.cancelable) e.preventDefault();
    });
    const end = () => {
      if (!active) return;
      active = false;
      const v = dy / Math.max(1, performance.now() - t0);
      const dismiss = dy >= 90 || (dy > 24 && v > 0.55);
      panel.style.transition = "transform var(--dur-base) var(--ease-out-quint)";
      bd.style.transition = "opacity var(--dur-base) var(--ease-out-quint)";
      if (dismiss) {
        panel.style.transform = `translate3d(0, ${Math.max(dy, 140)}px, 0)`;
        bd.style.opacity = "0";
        triggerHaptic(10);
        setTimeout(() => {
          panel.classList.remove("dragging");
          panel.style.transition = ""; panel.style.transform = "";
          bd.style.transition = ""; bd.style.opacity = "";
          bd.classList.remove("open", "closing");
        }, 260);
      } else {
        panel.style.transform = "";
        bd.style.opacity = "";
        setTimeout(() => {
          panel.classList.remove("dragging");
          panel.style.transition = "";
          bd.style.transition = "";
        }, 260);
      }
    };
    grab.addEventListener("pointerup", end);
    grab.addEventListener("pointercancel", end);
  })();

  // D-Day sort toggle (가까운 순 / 고정 우선)
  document.querySelectorAll("#ddaySortSeg .dday-sort-btn").forEach((btn) => {
    btn.addEventListener("click", () => setDdaySort(btn.dataset.ddaysort));
  });

  // FAB (v2.1.23: 일정 탭의 ‘+ 일정 추가’ 보조 버튼 제거 — 하단 + 버튼만 사용)
  document.getElementById("fabBtn").addEventListener("click", () => {
    if (activeTab === "calendar") openEventSheet(null);
    else if (activeTab === "todo") openTodoSheet(null);
    else if (activeTab === "notes") openNoteSheet(null, null);
  });

  // Sheet helpers — v2.0.7: Radix-style enter/exit + Vaul-style drag-to-dismiss + Escape + app depth
  function hideBackdrop(bd) {
    if (!bd || !bd.classList.contains("open") || bd.classList.contains("closing")) return;
    if (bd.id === "noteSheet") {
      // v2.1.6: 스와이프 닫힘이 아닌 경로(뒤로가기 버튼·Escape 등)로 닫을 때 진행 중이던 스와이프 변형은 즉시 원복
      // (스와이프 닫힘은 endSwipe 에서 inline transition·transform 을 건 뒤 hideBackdrop 을 부르므로 그대로 둔다)
      if (!bd.classList.contains("swipe-closing")) {
        const np = bd.querySelector(".note-page");
        if (np) { np.classList.remove("swipe-dragging"); np.style.transition = ""; np.style.transform = ""; }
      }
      // v2.1.3: 뒤로가기·닫기 버튼·Escape 직전 — 미저장 변경사항 즉시 저장 (빈 새 메모는 생성하지 않음)
      noteKbReset();
      clearTimeout(noteSaveTimer);
      noteSaveTimer = 0;
      if (noteDirty || noteDraftKey(noteEditorDraft()) !== noteDraftBaseline) noteAutoSaveNow();
      noteDirty = false;
      if (activeTab === "notes") renderNotes();
    }
    bd.classList.add("closing");
    bd._hideToken = (bd._hideToken || 0) + 1;
    const token = bd._hideToken;
    clearTimeout(bd._closeTimer);
    bd._closeTimer = setTimeout(() => {
      if (bd._hideToken !== token) return;
      bd.classList.remove("closing", "open");
      bd.style.opacity = "";
      bd.style.transition = "";
      if (bd.id === "noteSheet") {
        const np = bd.querySelector(".note-page");
        if (np) { np.classList.remove("swipe-dragging"); np.style.transition = ""; np.style.transform = ""; }
        bd.classList.remove("swipe-closing");
      }
    }, 220);
  }

  function closeSheet(id) {
    hideBackdrop(document.getElementById(id));
  }

  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => closeSheet(btn.dataset.close));
  });

  const sheetBackdrops = Array.from(document.querySelectorAll(".sheet-backdrop"));
  sheetBackdrops.forEach((bd) => {
    bd.addEventListener("click", (e) => {
      if (e.target === bd) hideBackdrop(bd);
    });
  });

  // Vaul-style iOS depth: html.sheet-open is true while any sheet/modal is open (Liquid Glass only in CSS).
  function syncSheetOpenClass() {
    document.documentElement.classList.toggle("sheet-open", !!document.querySelector(".sheet-backdrop.open"));
  }
  try {
    const sheetOpenObserver = new MutationObserver(syncSheetOpenClass);
    sheetBackdrops.forEach((bd) => sheetOpenObserver.observe(bd, { attributes: true, attributeFilter: ["class"] }));
  } catch (_) {}
  syncSheetOpenClass();

  // Drag-to-dismiss from the grabber / header / navbar: rubber-band resistance, backdrop fades with the pull,
  // closes past ~90px or a fast downward flick, otherwise springs back.
  (function bindSheetDrag() {
    const drag = { bd: null, sheet: null, pointerId: null, startY: 0, dy: 0, t0: 0, active: false, crossed: false };

    function zoneOf(target) {
      if (!target || !target.closest) return null;
      if (target.closest("button, a, input, textarea, select, label")) return null; // taps on controls stay taps
      return target.closest(".sheet-handle, .sheet-head, .sheet-navbar");
    }

    function damped(dy) {
      if (dy <= 0) return dy * 0.12; // tiny upward rubber band
      return dy * (0.86 - Math.min(dy, 320) / 320 * 0.30); // resistance grows with the pull
    }

    function onDown(e) {
      if (!e.isPrimary) return;
      const zone = zoneOf(e.target);
      if (!zone) return;
      const sheet = zone.closest(".sheet");
      const bd = zone.closest(".sheet-backdrop");
      if (!sheet || !bd || !bd.classList.contains("open") || bd.classList.contains("closing")) return;
      if (bd.id === "noteSheet") return; // v2.0.11: 전체 화면 메모 페이지는 끌어 내려 닫지 않는다
      drag.bd = bd; drag.sheet = sheet; drag.pointerId = e.pointerId;
      drag.startY = e.clientY; drag.dy = 0; drag.t0 = performance.now();
      drag.active = true; drag.crossed = false;
      try { zone.setPointerCapture(e.pointerId); } catch (_) {}
    }

    function onMove(e) {
      if (!drag.active || e.pointerId !== drag.pointerId) return;
      const dy = e.clientY - drag.startY;
      drag.dy = dy;
      if (!drag.sheet.classList.contains("dragging")) {
        if (dy < 4) return; // wait for a real downward pull
        drag.sheet.classList.add("dragging");
        drag.bd.classList.add("drag-pulling");
      }
      const visual = Math.max(-16, damped(dy));
      drag.sheet.style.transform = `translate3d(0, ${visual}px, 0)`;
      drag.bd.style.opacity = String(Math.max(0.35, 1 - Math.max(0, visual) / 340));
      if (!drag.crossed && dy >= 90) { drag.crossed = true; triggerHaptic(8); }
      if (e.cancelable) e.preventDefault();
    }

    function finishDrag(e) {
      if (!drag.active || (e && e.pointerId !== undefined && e.pointerId !== drag.pointerId)) return;
      drag.active = false;
      const sheet = drag.sheet, bd = drag.bd;
      if (!sheet || !bd || !sheet.classList.contains("dragging")) return;
      const dy = drag.dy;
      const velocity = dy / Math.max(1, performance.now() - drag.t0); // px/ms
      const dismiss = dy >= 90 || (dy > 24 && velocity > 0.55);
      bd.classList.remove("drag-pulling");
      if (dismiss) {
        sheet.style.transition = "transform var(--dur-exit) var(--ease-in-soft)";
        sheet.style.transform = `translate3d(0, ${Math.max(dy, 120) + sheet.offsetHeight}px, 0)`;
        bd.style.transition = "opacity var(--dur-exit) var(--ease-in-soft)";
        bd.style.opacity = "0";
        triggerHaptic(12);
        setTimeout(() => {
          sheet.classList.remove("dragging");
          sheet.style.transition = "";
          sheet.style.transform = "";
          bd.style.transition = "";
          bd.style.opacity = "";
          bd.classList.remove("open");
        }, 230);
      } else {
        sheet.style.transition = "transform var(--dur-slow) var(--ease-smooth)";
        bd.style.transition = "opacity var(--dur-base) var(--ease-out-quint)";
        sheet.style.transform = "";
        bd.style.opacity = "";
        setTimeout(() => {
          sheet.classList.remove("dragging");
          sheet.style.transition = "";
          bd.style.transition = "";
        }, 360);
      }
    }

    document.querySelectorAll(".sheet").forEach((sheet) => {
      sheet.addEventListener("pointerdown", onDown);
      sheet.addEventListener("pointermove", onMove);
      sheet.addEventListener("pointerup", finishDrag);
      sheet.addEventListener("pointercancel", finishDrag);
    });
  })();

  // Escape closes the topmost open modal / sheet (confirm dialog first, then the last opened sheet).
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" && e.key !== "Esc") return;
    if (noteCtxOpen) { closeNoteContextMenu(); e.preventDefault(); return; } // v2.0.11: 메모 컨텍스트 메뉴
    const confirm = document.getElementById("confirmDeleteModal");
    if (confirm && confirm.classList.contains("open")) { closeConfirmDelete(); e.preventDefault(); return; }
    const openBds = Array.from(document.querySelectorAll(".sheet-backdrop.open"));
    if (!openBds.length) return;
    hideBackdrop(openBds[openBds.length - 1]);
    e.preventDefault();
  });

  document.getElementById("openSyncBtn").addEventListener("click", () => {
    updateSyncUI();
    document.getElementById("syncSheet").classList.add("open");
    refreshHapticOverlays();
  });

  // 1-tap JSON backup export (Safari Share Sheet -> Google Drive / Files)
  document.getElementById("exportBackupBtn").addEventListener("click", () => {
    const data = JSON.stringify(getBackupPayload(), null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const a = document.createElement("a");
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    a.href = URL.createObjectURL(blob);
    a.download = `schedule-backup-${stamp}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    triggerHaptic(15);
    showToast("백업 파일을 만들었어요! Google Drive나 파일 앱에 저장하세요");
  });

  document.getElementById("importBackupBtn").addEventListener("click", () => {
    document.getElementById("importBackupFile").click();
  });

  document.getElementById("importBackupFile").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        // v2.1.13: 일반 파일 복원도 같은 항목은 중복으로 만들지 않고 없는 것만 추가한다.
        const stats = applyBackupPayload(JSON.parse(String(reader.result || "{}")), { mergeOnly: true });
        triggerHaptic(stats.added > 0 ? 18 : 12);
        showToast(formatRestoreFeedback(stats));
        // v2.1.17: 복원된 일정·할 일 중 Google 링크가 없는 항목을 바로 올린다(스로틀이면 다음 주기·복귀에 실행)
        if (stats.added > 0) autoSyncGoogle("restore");
      } catch (_) {
        showToast("백업 파일을 읽을 수 없어요");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  // ===== v2.0.5: Google Drive backup + 자동 저장 (cached access token, silent debounced upload) =====
  // Static-frontend-only GitHub Pages note:
  // A browser-only PWA cannot hold an offline OAuth Refresh Token — exchanging one requires a server
  // holding the client secret, so public frontend code only gets an access token (~1 hour from Google
  // Identity Services). We cache { access_token, expires_at } in localStorage with a 60s safety margin
  // and silently auto-save every change while that token is still valid. True multi-day background
  // backup would need a tiny backend token-exchange proxy (e.g. Cloudflare Worker) plus calendar triggers.
  const GDRIVE_TOKEN_CACHE_KEY = "cfg:gdriveTokenCache";
  const GDRIVE_AUTO_KEY = "cfg:gdriveAutoBackup";
  const GDRIVE_AUTO_DEBOUNCE_MS = 2500;
  const GDRIVE_TOKEN_SAFETY_MS = 60 * 1000;
  let gdriveToken = null;
  let gdriveTokenExpiresAt = 0;
  let gdriveAutoTimer = null;
  let gdriveAutoSaving = false;
  let gdriveAutoSaveAgain = false;

  // v2.0.7: combined Google scope (Drive appdata + Calendar events + Tasks) and the grant version flag
  const GOOGLE_SCOPES = "https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/tasks";
  const GOOGLE_SCOPE_VER = "cal-tasks-v1";

  // ===== v2.1.7: Cloudflare Worker 상시 동기화 중계 =====
  // 1시간짜리 access_token이 만료되면 Worker(/auth/refresh)가 refresh_token으로 조용히 새 토큰을 발급한다.
  // refresh_token은 Worker KV에만 있고, 앱은 랜덤 session_id(cfg:gdriveSessionId)만 보관한다.
  const SCHEDULE_WORKER_URL = "https://schedule-oauth-proxy.eunsaved-schedule.workers.dev";
  const GDRIVE_SESSION_KEY = "cfg:gdriveSessionId";
  const SESSION_ID_RE = /^[0-9a-f]{64}$/;
  let gdriveWorkerRefreshPromise = null;

  function getGdriveSessionId() {
    try {
      const sid = localStorage.getItem(GDRIVE_SESSION_KEY) || "";
      return SESSION_ID_RE.test(sid) ? sid : "";
    } catch (_) { return ""; }
  }

  function setGdriveSessionId(sid) {
    try {
      if (sid && SESSION_ID_RE.test(sid)) localStorage.setItem(GDRIVE_SESSION_KEY, sid);
      else localStorage.removeItem(GDRIVE_SESSION_KEY);
    } catch (_) {}
  }

  function isWorkerConnected() {
    return !!SCHEDULE_WORKER_URL && !!getGdriveSessionId();
  }

  // 팝업 없이 Worker에 새 access_token을 요청한다. 401(세션 폐기)이면 세션을 지우고 null.
  async function refreshViaWorker() {
    if (!SCHEDULE_WORKER_URL) return null;
    const sid = getGdriveSessionId();
    if (!sid) return null;
    if (gdriveWorkerRefreshPromise) return gdriveWorkerRefreshPromise;
    gdriveWorkerRefreshPromise = (async () => {
      try {
        const res = await fetch(`${SCHEDULE_WORKER_URL}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_id: sid })
        });
        if (res.status === 401) {
          setGdriveSessionId("");
          clearGdriveTokenCache();
          updateGdriveUI();
          return null;
        }
        if (!res.ok) return null;
        const data = await res.json();
        if (!data || typeof data.access_token !== "string") return null;
        cacheGdriveToken(data.access_token, data.expires_in);
        localStorage.setItem("cfg:googleScopeVer", GOOGLE_SCOPE_VER);
        localStorage.setItem("cfg:gdriveConnected", "1");
        updateGdriveUI();
        autoSyncGoogle("token-refresh"); // v2.1.9: 새 토큰 확보 직후 양방향 자동 동기화(push→pull)
        return data.access_token;
      } catch (_) {
        return null; // 오프라인·네트워크 오류 — 캐시 토큰이 살아 있으면 그대로 쓴다
      } finally {
        gdriveWorkerRefreshPromise = null;
      }
    })();
    return gdriveWorkerRefreshPromise;
  }

  // Worker /auth/start 팝업 → Google 동의 → Worker가 postMessage(session_id) → 자동 갱신 토큰 확보
  function connectViaWorker() {
    return new Promise((resolve, reject) => {
      if (!SCHEDULE_WORKER_URL) { reject(new Error("worker_unavailable")); return; }
      const st = document.getElementById("gdriveStatus");
      if (st) st.textContent = "연결 창에서 Google 계정을 허용해 주세요…";
      const popupUrl = `${SCHEDULE_WORKER_URL}/auth/start?ts=${Date.now()}`;
      let popup = null;
      try { popup = window.open(popupUrl, "schedule_google_connect", "width=500,height=680,popup=yes"); } catch (_) { popup = null; }
      if (!popup) { reject(new Error("팝업이 차단됐어요. 다시 시도해 주세요")); return; }
      let done = false;
      let poll = null;
      let timer = null;
      const cleanup = () => {
        window.removeEventListener("message", onMessage);
        if (poll) clearInterval(poll);
        if (timer) clearTimeout(timer);
      };
      const finish = async (sid) => {
        if (done) return;
        done = true;
        cleanup();
        try { popup.close(); } catch (_) {}
        setGdriveSessionId(sid);
        localStorage.setItem("cfg:gdriveConnected", "1");
        localStorage.setItem("cfg:googleScopeVer", GOOGLE_SCOPE_VER);
        const token = await refreshViaWorker();
        updateGdriveUI();
        if (token) resolve(token);
        else reject(new Error("Google 연결을 확인하지 못했어요. 다시 시도해 주세요"));
      };
      const onMessage = (e) => {
        if (e.origin !== SCHEDULE_WORKER_URL) return;
        const d = e.data;
        if (!d || d.type !== "schedule-oauth-session" || typeof d.session_id !== "string") return;
        finish(d.session_id);
      };
      window.addEventListener("message", onMessage);
      poll = setInterval(() => {
        if (popup && popup.closed && !done) {
          done = true;
          cleanup();
          reject(new Error("__cancelled__"));
        }
      }, 500);
      timer = setTimeout(() => {
        if (!done) {
          done = true;
          cleanup();
          try { popup.close(); } catch (_) {}
          reject(new Error("__cancelled__"));
        }
      }, 180000);
    });
  }

  // 다른 창(연결 팝업)이 같은 출처 저장소에 세션을 써 두면 storage 이벤트로 이어받는다.
  window.addEventListener("storage", (e) => {
    if (e.key === GDRIVE_SESSION_KEY && e.newValue && SESSION_ID_RE.test(e.newValue)) {
      localStorage.setItem("cfg:gdriveConnected", "1");
      localStorage.setItem("cfg:googleScopeVer", GOOGLE_SCOPE_VER);
      updateGdriveUI();
      refreshViaWorker().then(() => updateGdriveUI());
    }
  });

  // Worker 콜백이 postMessage를 못 보낸 경우(팝업에서 같은 출처 앱 페이지로 넘어온 경우) URL 해시의 세션을 주워 담는다.
  function consumeGdriveSessionFromHash() {
    try {
      const hash = String(location.hash || "");
      const m = hash.match(/[#&]gdrive_session=([0-9a-f]{64})/);
      if (!m) return "";
      const sid = m[1];
      setGdriveSessionId(sid);
      localStorage.setItem("cfg:gdriveConnected", "1");
      localStorage.setItem("cfg:googleScopeVer", GOOGLE_SCOPE_VER);
      const rest = hash.replace(/[#&]?gdrive_session=[0-9a-f]{64}/, "");
      try { history.replaceState(null, "", location.pathname + location.search + (rest && rest !== "#" ? rest : "")); } catch (_) {}
      return sid;
    } catch (_) { return ""; }
  }

  function gUnauthorizedError() {
    const e = new Error("Google 로그인이 만료됐어요. 다시 시도해 주세요.");
    e.unauthorized = true;
    return e;
  }

  function clearGdriveTokenCache() {
    gdriveToken = null;
    gdriveTokenExpiresAt = 0;
    try { localStorage.removeItem(GDRIVE_TOKEN_CACHE_KEY); } catch (_) {}
  }

  function cacheGdriveToken(accessToken, expiresInSec) {
    const ttlSec = Number(expiresInSec) > 0 ? Number(expiresInSec) : 3600;
    gdriveToken = accessToken;
    gdriveTokenExpiresAt = Date.now() + ttlSec * 1000;
    try {
      localStorage.setItem(GDRIVE_TOKEN_CACHE_KEY, JSON.stringify({ access_token: accessToken, expires_at: gdriveTokenExpiresAt, scope_ver: GOOGLE_SCOPE_VER }));
    } catch (_) {}
  }

  // Restores the cached token on page load if it still has > 60s of life left.
  function restoreGdriveTokenCache() {
    try {
      const raw = localStorage.getItem(GDRIVE_TOKEN_CACHE_KEY);
      if (!raw) return null;
      const cached = JSON.parse(raw);
      // v2.0.7: tokens cached by an older build (Drive-only scope) are invalidated until the user
      // grants Calendar + Tasks once through an explicit click.
      if (!cached || typeof cached.access_token !== "string" || typeof cached.expires_at !== "number" || cached.scope_ver !== GOOGLE_SCOPE_VER || !hasGoogleSyncScope()) {
        localStorage.removeItem(GDRIVE_TOKEN_CACHE_KEY);
        return null;
      }
      if (cached.expires_at - GDRIVE_TOKEN_SAFETY_MS <= Date.now()) {
        localStorage.removeItem(GDRIVE_TOKEN_CACHE_KEY); // expired — clear cleanly
        return null;
      }
      gdriveToken = cached.access_token;
      gdriveTokenExpiresAt = cached.expires_at;
      return gdriveToken;
    } catch (_) {
      try { localStorage.removeItem(GDRIVE_TOKEN_CACHE_KEY); } catch (_) {}
      return null;
    }
  }

  function getValidGdriveToken() {
    if (!hasGoogleSyncScope()) return null; // v2.0.7: a token without the cal-tasks-v1 grant is never reused
    if (gdriveToken && gdriveTokenExpiresAt - GDRIVE_TOKEN_SAFETY_MS > Date.now()) return gdriveToken;
    return restoreGdriveTokenCache(); // try the localStorage cache; drops expired entries
  }

  function isGdriveAutoOn() {
    return localStorage.getItem(GDRIVE_AUTO_KEY) !== "0"; // default ON when connected
  }

  function updateGdriveAutoUI() {
    const t = document.getElementById("gdriveAutoToggle");
    if (!t) return;
    const on = isGdriveAutoOn();
    t.classList.toggle("on", on);
    t.setAttribute("aria-pressed", String(on));
  }

  function loadGsiScript() {
    return new Promise((resolve, reject) => {
      if (window.google?.accounts?.oauth2) return resolve();
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Google 로그인 스크립트를 불러오지 못했어요"));
      document.head.appendChild(s);
    });
  }

  async function ensureGdriveToken() {
    // 1) A still-valid token (memory or localStorage cache) with the cal-tasks-v1 grant is reused without any popup.
    const cached = getValidGdriveToken();
    if (cached) return cached;
    // 2) v2.1.7: 상시 연결(Worker 세션)이 있으면 팝업 없이 자동 갱신.
    if (isWorkerConnected()) {
      const refreshed = await refreshViaWorker();
      if (refreshed) return refreshed;
      if (getGdriveSessionId()) throw new Error("Google과 연결하지 못했어요. 잠시 후 다시 시도해 주세요");
      // 401로 세션이 폐기됐으면 아래 재연결 절차로 내려간다.
    }
    // 3) v2.1.7: Worker OAuth로 연결해 refresh token을 확보한다(가장 먼저 시도). 팝업 차단·실패 시 기존 GIS로 폴백.
    if (SCHEDULE_WORKER_URL) {
      try {
        return await connectViaWorker();
      } catch (err) {
        if (err && err.message === "__cancelled__") {
          // 팝업이 닫혔을 때 같은 출처 저장소(storage 이벤트)로 세션이 들어왔을 수 있다.
          const sid = getGdriveSessionId();
          if (sid) {
            const token = await refreshViaWorker();
            if (token) return token;
          }
          throw new Error("Google 연결이 취소됐어요");
        }
        console.warn("[worker] 연결 실패, Google Identity Services로 재시도:", err && err.message);
      }
    }
    // 4) Otherwise ask Google Identity Services. 기본 Client ID는 코드에 내장(공개 값). 사용자가 따로 저장한 값이 있으면 우선.
    const cid = localStorage.getItem("cfg:googleClientId") || DEFAULT_GOOGLE_CLIENT_ID;
    if (!cid) {
      throw new Error("Google OAuth Client ID가 설정되지 않았어요.");
    }
    await loadGsiScript();
    const returning = localStorage.getItem("cfg:gdriveConnected") === "1";
    const hasScopeVer = hasGoogleSyncScope();
    return new Promise((resolve, reject) => {
      let retried = false;
      const client = google.accounts.oauth2.initTokenClient({
        client_id: cid,
        scope: GOOGLE_SCOPES,
        callback: (resp) => {
          if (resp.error) {
            // prompt:"" can fail with interaction_required when Google's session lapsed — retry once with consent UI.
            if (!retried && (resp.error === "interaction_required" || resp.error === "consent_required" || resp.error === "login_required")) {
              retried = true;
              client.requestAccessToken({ prompt: "consent" });
              return;
            }
            return reject(new Error(resp.error));
          }
          // If Google reports the granted scopes, make sure both new scopes were actually approved.
          if (typeof resp.scope === "string") {
            const granted = resp.scope.split(/\s+/).filter(Boolean);
            if (!granted.includes("https://www.googleapis.com/auth/calendar.events") || !granted.includes("https://www.googleapis.com/auth/tasks")) {
              return reject(new Error("캘린더·할 일 권한을 모두 허용해야 동기화할 수 있어요"));
            }
          }
          cacheGdriveToken(resp.access_token, resp.expires_in);
          localStorage.setItem("cfg:googleScopeVer", GOOGLE_SCOPE_VER); // v2.0.7: Calendar + Tasks scope granted
          setGdriveConnected(true); // 토큰 획득 = Google 연결됨 (배지 즉시 갱신 + 저장)
          updateGdriveUI();
          autoSyncGoogle("login"); // v2.1.9: OAuth 연결 직후 양방향 자동 동기화(push→pull, 즉시 1회 허용)
          resolve(resp.access_token);
        }
      });
      // v2.0.7: a user connected from an older build (no cal-tasks-v1 grant yet) always gets the consent screen
      // once on this explicit click so Google can ask for Calendar + Tasks. Returning scoped users skip it.
      client.requestAccessToken({ prompt: (!returning || !hasScopeVer) ? "consent" : "" });
    });
  }

  // ===== v2.1.12: Drive 백업 덮어쓰기 보호 + 이전 버전 복구 =====
  // 배경: 아이콘 재설치로 기기 localStorage가 0건이 된 상태에서 Google 연결→자동 동기화가
  // 빈 schedule-backup.json 으로 Drive 백업을 덮어쓴 사고가 있었다. 아래 세 가지로 막는다.
  //   1) 자동 동기화(pull)는 더 이상 Drive 백업을 자동 호출하지 않는다.
  //   2) 자동 백업은 Drive의 일기+메모가 기기보다 많으면 절대 덮어쓰지 않는다.
  //   3) 덮어쓰기 직전 기존 백업을 schedule-backup-prev.json 에 안전 복사해 둔다.
  const GDRIVE_BACKUP_NAME = "schedule-backup.json";
  const GDRIVE_PREV_NAME = "schedule-backup-prev.json";
  const GDRIVE_HISTORY_MAX_REVISIONS = 10;

  // 백업 payload 의 항목 개수(일정·할 일·일기·메모)를 센다.
  function countBackupCounts(payload) {
    const out = { ev: 0, todo: 0, diary: 0, note: 0, total: 0 };
    if (!payload || typeof payload !== "object" || !payload.items || typeof payload.items !== "object") return out;
    Object.keys(payload.items).forEach((k) => {
      const m = /^(ev|todo|diary|note):/.exec(k);
      if (!m || typeof payload.items[k] !== "string") return;
      out[m[1]] += 1;
      out.total += 1;
    });
    return out;
  }

  // 현재 기기(localStorage)의 항목 개수.
  // v2.2.0: 사용하지 않던 countLocalData() 제거 (현재 기기 항목 수는 getBackupPayload()+countBackupCounts()로 센다)
  function backupCountText(c) {
    return `일정 ${c.ev} · 할 일 ${c.todo} · 일기 ${c.diary} · 메모 ${c.note}`;
  }

  function backupItemsEqual(a, b) {
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
    const ak = Object.keys(a);
    const bk = Object.keys(b);
    if (ak.length !== bk.length) return false;
    for (let i = 0; i < ak.length; i++) {
      const k = ak[i];
      if (a[k] !== b[k]) return false;
    }
    return true;
  }

  function isRestorableBackupPayload(payload) {
    return countBackupCounts(payload).total > 0;
  }

  async function findGdriveFileByName(token, name) {
    const res = await fetch(
      "https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=" +
      encodeURIComponent(`name='${name}' and trashed=false`) + "&fields=files(id,name,modifiedTime,size)",
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.status === 401) throw gUnauthorizedError();
    if (!res.ok) throw new Error(`Drive 파일 조회 실패 (${res.status})`);
    const data = await res.json();
    return data.files?.[0] || null;
  }

  async function findGdriveBackupFile(token) {
    return findGdriveFileByName(token, GDRIVE_BACKUP_NAME);
  }

  async function fetchGdriveFileText(token, fileId) {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.status === 401) throw gUnauthorizedError();
    if (!res.ok) {
      const e = new Error(`Drive 파일 읽기 실패 (${res.status})`);
      e.status = res.status;
      throw e;
    }
    return await res.text();
  }

  async function writeGdriveNamedFile(token, existingFile, name, body) {
    let res;
    if (existingFile) {
      res = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFile.id)}?uploadType=media`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body
      });
    } else {
      const meta = { name, parents: ["appDataFolder"] };
      const form = new FormData();
      form.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
      form.append("file", new Blob([body], { type: "application/json" }));
      res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form
      });
    }
    if (res.status === 401) throw gUnauthorizedError();
    if (!res.ok) throw new Error(`업로드 실패 (${res.status})`);
    return res;
  }

  const gStatus = (msg) => {
    const el = document.getElementById("gdriveStatus");
    if (el) el.textContent = msg;
  };

  // Uploads (overwrite or first create) schedule-backup.json to the hidden appDataFolder.
  // opts.manual === true  → 사용자가 '백업' 버튼을 직접 누른 수동 백업
  // opts.force  === true  → 빈 기기 확인 모달에서 사용자가 '덮어쓰기'를 확인한 경우
  async function uploadGdriveBackup(token, opts = {}) {
    const o = opts || {};
    const manual = o.manual === true;
    const force = o.force === true;
    const payload = getBackupPayload();
    const body = JSON.stringify(payload);
    const local = countBackupCounts(payload);

    let existing = await findGdriveBackupFile(token);
    let existingRaw = "";
    let existingPayload = null;
    if (existing) {
      // v2.1.12: 덮어쓰기 전에 기존 백업 내용을 읽어 개수 보호·안전 복사에 쓴다.
      try {
        existingRaw = await fetchGdriveFileText(token, existing.id);
        try { existingPayload = JSON.parse(existingRaw); } catch (_) { existingPayload = null; }
      } catch (err) {
        if (err && err.unauthorized) throw err;
        if (err && err.status === 404) { existing = null; existingRaw = ""; existingPayload = null; }
        else {
          const e = new Error("기존 Google Drive 백업을 확인하지 못해 덮어쓰기를 멈췄어요");
          e.code = "backup-read-failed";
          throw e;
        }
      }
    }
    const drive = existingPayload ? countBackupCounts(existingPayload) : null;

    // v2.1.12 안전장치 1 — 자동 백업: Drive의 일기+메모가 기기보다 많으면 절대 덮어쓰지 않는다.
    if (!manual && !force && existing && drive) {
      const driveDN = drive.diary + drive.note;
      const localDN = local.diary + local.note;
      if (driveDN > localDN) {
        const e = new Error(`Drive 백업(일기 ${drive.diary}·메모 ${drive.note})이 기기(일기 ${local.diary}·메모 ${local.note})보다 많아 덮어쓰지 않았어요`);
        e.code = "backup-guard";
        e.drive = drive;
        e.local = local;
        throw e;
      }
    }

    // v2.1.12 안전장치 2 — 수동 백업: 기기가 완전히 비어 있고 Drive에 백업이 있으면 확인 전에는 덮어쓰지 않는다.
    if (manual && !force && existing && drive && local.total === 0 && drive.total > 0) {
      const e = new Error("기기의 일정·할 일·일기·메모가 모두 비어 있어요");
      e.code = "empty-local-confirm";
      e.drive = drive;
      e.local = local;
      throw e;
    }

    // v2.1.12: 항목이 이미 Drive 백업과 똑같으면 다시 쓰지 않는다(쓸데없는 덮어쓰기·prev 복사 방지).
    if (existing && existingPayload && existingPayload.items && backupItemsEqual(existingPayload.items, payload.items)) {
      const doneAt = new Date();
      markGdriveBackup(doneAt);
      return doneAt;
    }

    // v2.1.12 안전장치 3 — 덮어쓰기 직전 기존 백업을 schedule-backup-prev.json 에 안전 복사.
    if (existing && existingRaw) {
      try {
        const prevFile = await findGdriveFileByName(token, GDRIVE_PREV_NAME);
        await writeGdriveNamedFile(token, prevFile, GDRIVE_PREV_NAME, existingRaw);
      } catch (err) {
        if (err && err.unauthorized) throw err;
        const e = new Error("직전 백업을 안전하게 복사하지 못해 덮어쓰기를 멈췄어요");
        e.code = "prev-copy-failed";
        throw e;
      }
    }

    await writeGdriveNamedFile(token, existing, GDRIVE_BACKUP_NAME, body);
    const doneAt = new Date();
    markGdriveBackup(doneAt);
    return doneAt;
  }

  // ===== v2.1.12: Google Drive 이전 버전(revision) 조회·복원 =====
  async function fetchGdriveBackupRevisions(token, fileId) {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/revisions?fields=revisions(id,modifiedTime,size)`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.status === 401) throw gUnauthorizedError();
    if (res.status === 403 || res.status === 404) {
      const e = new Error("revisions_unavailable");
      e.code = "revisions-unavailable";
      e.status = res.status;
      throw e;
    }
    if (!res.ok) throw new Error(`이전 버전 조회 실패 (${res.status})`);
    const data = await res.json();
    const list = Array.isArray(data && data.revisions) ? data.revisions.slice() : [];
    list.sort((a, b) => String((b && b.modifiedTime) || "").localeCompare(String((a && a.modifiedTime) || "")));
    return list;
  }

  async function fetchGdriveRevisionPayload(token, fileId, revisionId) {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/revisions/${encodeURIComponent(revisionId)}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.status === 401) throw gUnauthorizedError();
    if (!res.ok) return null;
    try { return JSON.parse(await res.text()); } catch (_) { return null; }
  }

  // 최근 리비전(최대 10개) + schedule-backup-prev.json(안전 복사본)을 모아 돌려준다.
  // 빈 값·손상 JSON 은 후보에서 조용히 제외한다.
  async function collectGdriveBackupVersions(token) {
    const out = { versions: [], revisionsUnavailable: false, hasBackupFile: false };
    const file = await findGdriveBackupFile(token);
    if (!file) return out;
    out.hasBackupFile = true;

    let revisions = [];
    try {
      revisions = await fetchGdriveBackupRevisions(token, file.id);
    } catch (err) {
      if (err && err.unauthorized) throw err;
      out.revisionsUnavailable = true; // 403/404/실패 — 남은 버전이 없다고 정직하게 처리
    }
    for (const rev of revisions.slice(0, GDRIVE_HISTORY_MAX_REVISIONS)) {
      if (!rev || !rev.id) continue;
      let payload = null;
      try { payload = await fetchGdriveRevisionPayload(token, file.id, rev.id); }
      catch (err) { if (err && err.unauthorized) throw err; continue; }
      if (!isRestorableBackupPayload(payload)) continue; // 빈 값·손상 JSON 무시
      out.versions.push({
        kind: "revision",
        id: String(rev.id),
        modifiedTime: String(rev.modifiedTime || ""),
        counts: countBackupCounts(payload),
        payload
      });
    }

    try {
      const prevFile = await findGdriveFileByName(token, GDRIVE_PREV_NAME);
      if (prevFile && prevFile.id) {
        const raw = await fetchGdriveFileText(token, prevFile.id);
        let prevPayload = null;
        try { prevPayload = JSON.parse(raw); } catch (_) { prevPayload = null; }
        if (isRestorableBackupPayload(prevPayload)) {
          out.versions.push({
            kind: "prev",
            id: String(prevFile.id),
            modifiedTime: String(prevFile.modifiedTime || ""),
            counts: countBackupCounts(prevPayload),
            payload: prevPayload
          });
        }
      }
    } catch (err) {
      if (err && err.unauthorized) throw err;
      // 안전 복사본을 못 읽어도 리비전 목록은 그대로 보여 준다.
    }

    out.versions.sort((a, b) => String(b.modifiedTime || "").localeCompare(String(a.modifiedTime || "")));
    return out;
  }

  // Debounced auto-save: called after every data mutation (event / todo / diary / note / trash).
  // It NEVER opens a login popup — it only runs when a valid cached token already exists.
  function scheduleAutoGdriveBackup() {
    if (gdriveAutoTimer) clearTimeout(gdriveAutoTimer);
    gdriveAutoTimer = setTimeout(() => {
      gdriveAutoTimer = null;
      runAutoGdriveBackup();
    }, GDRIVE_AUTO_DEBOUNCE_MS);
  }

  async function runAutoGdriveBackup() {
    if (localStorage.getItem("cfg:gdriveConnected") !== "1") return;
    if (!isGdriveAutoOn()) return;
    const token = await getGoogleBgTokenAsync(); // v2.1.7: 만료 시 Worker로 조용히 자동 갱신
    if (!token) return; // token expired / never signed in → stay silent
    if (gdriveAutoSaving) { gdriveAutoSaveAgain = true; return; }
    gdriveAutoSaving = true;
    try {
      const doneAt = await uploadGdriveBackup(token);
      gStatus(`자동 저장됨 ${pad(doneAt.getHours())}:${pad(doneAt.getMinutes())}`);
      cloudAutoBackup(); // v2.2.0: Google Drive 저장 성공 시 Cloudflare에도 조용히 이중 저장
    } catch (err) {
      if (err && err.unauthorized) {
        clearGdriveTokenCache();
        gStatus("Google 로그인이 만료돼 자동 저장을 멈췄어요");
      } else if (err && (err.code === "backup-guard" || err.code === "prev-copy-failed" || err.code === "backup-read-failed")) {
        // v2.1.12: 덮어쓰기 보호로 멈춘 이유를 상태줄에 그대로 안내한다.
        gStatus(err.message);
        console.warn("[gdrive] 자동 백업 중단:", err.message);
      } else {
        gStatus("자동 저장에 실패했어요 — 연결 상태를 확인해 주세요");
      }
    } finally {
      gdriveAutoSaving = false;
      if (gdriveAutoSaveAgain) {
        gdriveAutoSaveAgain = false;
        scheduleAutoGdriveBackup();
      }
    }
  }

  document.getElementById("gdriveSaveBtn").addEventListener("click", async () => {
    try {
      gStatus("Google 계정 확인 중…");
      const token = await ensureGdriveToken();
      const doneAt = await uploadGdriveBackup(token, { manual: true }); // v2.1.12: 수동 백업 — 빈 기기 덮어쓰기 확인
      gStatus("Google Drive 백업 완료! " + doneAt.toLocaleTimeString("ko-KR"));
      cloudAutoBackup(); // v2.2.0: 수동 백업도 Cloudflare에 이중 저장
      triggerHaptic(18);
      showToast("Google Drive에 백업했어요!");
    } catch (err) {
      if (err && err.unauthorized) {
        clearGdriveTokenCache();
        gStatus("Google 로그인이 만료됐어요. 다시 눌러 주세요.");
        return;
      }
      if (err && err.code === "empty-local-confirm") {
        // v2.1.12: 기기가 완전히 빈 상태에서 Drive 백업을 지우지 않도록 한 번 더 확인한다.
        const d = err.drive || { ev: 0, todo: 0, diary: 0, note: 0 };
        gStatus("기기 데이터가 비어 있어 덮어쓰지 않았어요 — 확인 후 결정해 주세요");
        triggerHaptic(14);
        openConfirmDelete({
          title: "빈 데이터로 덮어쓸까요?",
          message: `기기의 일정·할 일·일기·메모가 모두 0건이에요. Google Drive에는 ${backupCountText(d)}이(가) 저장돼 있어요. 덮어쓰면 Drive 백업이 비워져요.`,
          confirmText: "덮어쓰기",
          onConfirm: async () => {
            try {
              gStatus("Google 계정 확인 중…");
              const token2 = await ensureGdriveToken();
              const doneAt = await uploadGdriveBackup(token2, { manual: true, force: true });
              gStatus("Google Drive 백업 완료! " + doneAt.toLocaleTimeString("ko-KR"));
              triggerHaptic(18);
              showToast("빈 데이터로 백업했어요");
            } catch (e2) {
              if (e2 && e2.unauthorized) {
                clearGdriveTokenCache();
                gStatus("Google 로그인이 만료됐어요. 다시 눌러 주세요.");
                return;
              }
              gStatus((e2 && e2.message) || "Google Drive 백업에 실패했어요");
            }
          }
        });
        return;
      }
      gStatus(err.message || "Google Drive 백업에 실패했어요");
    }
  });

  const gdriveUnlinkBtn = document.getElementById("gdriveUnlinkBtn");
  if (gdriveUnlinkBtn) gdriveUnlinkBtn.addEventListener("click", () => {
    // v2.1.7: Worker 세션도 함께 폐기(서버의 refresh token 삭제 요청)
    const sid = getGdriveSessionId();
    if (sid && SCHEDULE_WORKER_URL) {
      fetch(`${SCHEDULE_WORKER_URL}/auth/logout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sid })
      }).catch(() => {});
    }
    try {
      if (gdriveToken && window.google?.accounts?.oauth2?.revoke) google.accounts.oauth2.revoke(gdriveToken, () => {});
    } catch (_) {}
    setGdriveSessionId("");
    setGdriveConnected(false); // also clears cfg:gdriveTokenCache
    if (gdriveAutoTimer) { clearTimeout(gdriveAutoTimer); gdriveAutoTimer = null; }
    gStatus("연결을 해제했어요");
    triggerHaptic(8);
  });

  const gdriveAutoToggle = document.getElementById("gdriveAutoToggle");
  if (gdriveAutoToggle) gdriveAutoToggle.addEventListener("click", () => {
    const next = !isGdriveAutoOn();
    localStorage.setItem(GDRIVE_AUTO_KEY, next ? "1" : "0");
    updateGdriveAutoUI();
    triggerHaptic(10);
    if (next) {
      if (localStorage.getItem("cfg:gdriveConnected") !== "1") {
        gStatus("먼저 Google Drive에 백업하면 자동 저장이 켜져요");
      } else if (!getValidGdriveToken()) {
        gStatus("백업을 누르면 자동 저장이 시작돼요");
      } else {
        gStatus("자동 저장을 켰어요");
        scheduleAutoGdriveBackup();
      }
    } else {
      if (gdriveAutoTimer) { clearTimeout(gdriveAutoTimer); gdriveAutoTimer = null; }
      gStatus("자동 저장을 껐어요");
    }
  });

  document.getElementById("gdriveLoadBtn").addEventListener("click", async () => {
    try {
      gStatus("Google Drive 백업 찾는 중…");
      const token = await ensureGdriveToken();
      const existing = await findGdriveBackupFile(token);
      if (!existing) throw new Error("Google Drive에 저장된 백업이 아직 없어요");
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${existing.id}?alt=media`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.status === 401) throw gUnauthorizedError();
      if (!res.ok) throw new Error(`불러오기 실패 (${res.status})`);
      let parsed = null;
      try { parsed = await res.json(); } catch (_) { parsed = null; }
      // v2.1.12: 빈 값·손상 백업으로 '복원 완료 0건'을 띄우지 않고 이전 버전 안내로 돌린다.
      if (!isRestorableBackupPayload(parsed)) {
        gStatus("Google Drive 백업이 비어 있어요 — '이전 버전 찾기'로 되돌릴 수 있어요");
        return;
      }
      // v2.1.13: Google Drive 복원도 같은 항목은 중복으로 만들지 않고 없는 것만 추가한다.
      const stats = applyBackupPayload(parsed, { mergeOnly: true });
      const msg = formatRestoreFeedback(stats);
      gStatus(`Google Drive에서 ${msg}`);
      triggerHaptic(stats.added > 0 ? 18 : 12);
      showToast(msg);
      // v2.1.17: 복원된 일정·할 일 중 Google 링크가 없는 항목을 바로 올린다
      if (stats.added > 0) autoSyncGoogle("restore");
    } catch (err) {
      if (err && err.unauthorized) {
        clearGdriveTokenCache();
        gStatus("Google 로그인이 만료됐어요. 다시 눌러 주세요.");
        return;
      }
      gStatus(err.message || "불러오기에 실패했어요");
    }
  });

  // ===== v2.1.12: '이전 버전 찾기' UI — Google Drive 리비전·안전 복사본 목록에서 골라 복원 =====
  const gdriveHistoryBtn = document.getElementById("gdriveHistoryBtn");
  const gdriveHistoryPanel = document.getElementById("gdriveHistoryPanel");
  const gdriveHistoryList = document.getElementById("gdriveHistoryList");
  const gdriveHistoryRestoreBtn = document.getElementById("gdriveHistoryRestoreBtn");
  const gdriveHistoryCloseBtn = document.getElementById("gdriveHistoryCloseBtn");
  let gdriveHistoryVersions = [];
  let gdriveHistorySelected = -1;
  let gdriveHistoryBusy = false;

  function formatRevisionTime(iso) {
    const d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return "시각 정보 없음";
    try {
      return d.toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
    } catch (_) { return d.toLocaleString("ko-KR"); }
  }

  function setGdriveHistoryEmpty(text) {
    if (!gdriveHistoryList) return;
    gdriveHistoryList.innerHTML = "";
    const el = document.createElement("div");
    el.className = "gdrive-history-empty";
    el.textContent = text;
    gdriveHistoryList.appendChild(el);
  }

  function renderGdriveHistory(result) {
    if (!gdriveHistoryList) return;
    gdriveHistoryList.innerHTML = "";
    gdriveHistorySelected = -1;
    if (gdriveHistoryRestoreBtn) { gdriveHistoryRestoreBtn.hidden = true; gdriveHistoryRestoreBtn.disabled = true; }
    if (result && result.revisionsUnavailable) {
      const note = document.createElement("div");
      note.className = "gdrive-history-note";
      note.textContent = "이 Drive에서는 버전 기록을 제공하지 않아 안전 복사본만 보여요";
      gdriveHistoryList.appendChild(note);
    }
    gdriveHistoryVersions.forEach((v, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gdrive-rev-item";
      btn.dataset.revIndex = String(idx);
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", "false");
      const head = document.createElement("span");
      head.className = "gdrive-rev-head";
      const time = document.createElement("span");
      time.className = "gdrive-rev-time";
      time.textContent = formatRevisionTime(v.modifiedTime);
      head.appendChild(time);
      if (v.kind === "prev") {
        const tag = document.createElement("span");
        tag.className = "gdrive-rev-tag";
        tag.textContent = "안전 복사본";
        head.appendChild(tag);
      }
      const counts = document.createElement("span");
      counts.className = "gdrive-rev-counts";
      counts.textContent = backupCountText(v.counts);
      btn.appendChild(head);
      btn.appendChild(counts);
      btn.addEventListener("click", () => selectGdriveHistory(idx));
      gdriveHistoryList.appendChild(btn);
    });
  }

  function selectGdriveHistory(idx) {
    const v = gdriveHistoryVersions[idx];
    if (!v || !gdriveHistoryList) return;
    gdriveHistorySelected = idx;
    Array.from(gdriveHistoryList.querySelectorAll(".gdrive-rev-item")).forEach((el, i) => {
      const on = i === idx;
      el.classList.toggle("selected", on);
      el.setAttribute("aria-selected", String(on));
    });
    if (gdriveHistoryRestoreBtn) {
      gdriveHistoryRestoreBtn.hidden = false;
      gdriveHistoryRestoreBtn.disabled = false;
      gdriveHistoryRestoreBtn.textContent = "이 버전으로 복원";
    }
    triggerHaptic(8);
  }

  async function loadGdriveHistory() {
    if (gdriveHistoryBusy) return;
    gdriveHistoryBusy = true;
    if (gdriveHistoryPanel) gdriveHistoryPanel.hidden = false;
    if (gdriveHistoryBtn) { gdriveHistoryBtn.disabled = true; gdriveHistoryBtn.setAttribute("aria-expanded", "true"); gdriveHistoryBtn.setAttribute("aria-busy", "true"); }
    gdriveHistoryVersions = [];
    gdriveHistorySelected = -1;
    if (gdriveHistoryRestoreBtn) { gdriveHistoryRestoreBtn.hidden = true; gdriveHistoryRestoreBtn.disabled = true; }
    setGdriveHistoryEmpty("Google Drive에 남은 이전 버전을 찾는 중…");
    try {
      gStatus("이전 버전 찾는 중…");
      const token = await ensureGdriveToken();
      const result = await collectGdriveBackupVersions(token);
      gdriveHistoryVersions = result.versions || [];
      if (!gdriveHistoryVersions.length) {
        renderGdriveHistory(null);
        setGdriveHistoryEmpty(result.hasBackupFile ? "Google Drive에 남은 이전 버전이 없어요" : "Google Drive에 저장된 백업이 아직 없어요");
        gStatus(result.hasBackupFile ? "이전 버전이 없어요" : "저장된 백업이 없어요");
      } else {
        renderGdriveHistory(result);
        gStatus(`이전 버전 ${gdriveHistoryVersions.length}개를 찾았어요`);
      }
      triggerHaptic(12);
    } catch (err) {
      if (err && err.unauthorized) {
        clearGdriveTokenCache();
        gStatus("Google 로그인이 만료됐어요. 다시 눌러 주세요.");
      } else {
        gStatus(err.message || "이전 버전을 확인하지 못했어요");
        setGdriveHistoryEmpty((err && err.message) || "이전 버전을 확인하지 못했어요");
      }
    } finally {
      gdriveHistoryBusy = false;
      if (gdriveHistoryBtn) { gdriveHistoryBtn.disabled = false; gdriveHistoryBtn.removeAttribute("aria-busy"); }
    }
  }

  if (gdriveHistoryBtn) gdriveHistoryBtn.addEventListener("click", () => {
    loadGdriveHistory(); // 열려 있으면 최신 목록으로 다시 찾는다
  });

  if (gdriveHistoryCloseBtn) gdriveHistoryCloseBtn.addEventListener("click", () => {
    if (gdriveHistoryPanel) gdriveHistoryPanel.hidden = true;
    if (gdriveHistoryBtn) gdriveHistoryBtn.setAttribute("aria-expanded", "false");
  });

  if (gdriveHistoryRestoreBtn) gdriveHistoryRestoreBtn.addEventListener("click", () => {
    const v = gdriveHistoryVersions[gdriveHistorySelected];
    if (!v) return;
    if (!isRestorableBackupPayload(v.payload)) {
      gStatus("이 버전은 내용이 비어 있어 복원할 수 없어요");
      return;
    }
    try {
      // v2.1.13: 이전 버전 복원은 항상 mergeOnly — 키가 달라도 같은 내용이면 추가하지 않는다.
      // 기존 일정·할 일·일기·메모는 지우지 않고 없는 항목만 안전하게 추가한다.
      const stats = applyBackupPayload(v.payload, { mergeOnly: true });
      const msg = formatRestoreFeedback(stats);
      gStatus(`이전 버전에서 ${msg}`);
      triggerHaptic(stats.added > 0 ? 18 : 12);
      showToast(msg);
      // v2.1.17: 복원된 일정·할 일 중 Google 링크가 없는 항목을 바로 올린다
      if (stats.added > 0) autoSyncGoogle("restore");
      if (gdriveHistoryPanel) gdriveHistoryPanel.hidden = true;
      if (gdriveHistoryBtn) gdriveHistoryBtn.setAttribute("aria-expanded", "false");
    } catch (err) {
      gStatus((err && err.message) || "이 버전은 복원하지 못했어요");
    }
  });

  // ===== v2.2.0: Cloudflare 이중 자동 백업 (Google Drive와 별도 · 최근 30일 스냅샷) =====
  // Worker의 기존 OAuth 세션(session_id)을 그대로 보안 자격으로 쓴다. refresh_token은 여전히 Worker KV에만 있다.
  // Worker가 아직 재배포 전이면 404/미지원 응답 → 조용히 ‘서버 업데이트 대기’ 상태로만 표시하고 절대 오류를 띄우지 않는다.
  let cloudBackupUnsupported = false;
  let cloudBackupSaving = false;
  let cloudSnapshots = [];
  let cloudSelected = -1;
  let cloudListBusy = false;

  function cloudAutoBackup(opts) {
    const api = window.ScheduleCloudBackup;
    const sid = getGdriveSessionId();
    if (!api || !sid) { updateCloudBackupUI(); return Promise.resolve(false); }
    if (cloudBackupUnsupported && !(opts && opts.retry)) return Promise.resolve(false);
    if (cloudBackupSaving) return Promise.resolve(false);
    cloudBackupSaving = true;
    return api.save(sid, getBackupPayload(), { force: !!(opts && opts.force) }).then((res) => {
      if (res && res.unsupported) {
        cloudBackupUnsupported = true;
        updateCloudBackupUI();
        return false;
      }
      if (res && res.ok) {
        cloudBackupUnsupported = false;
        try { localStorage.setItem("cfg:cloudLastBackup", formatBackupStamp(new Date())); } catch (_) {}
        updateCloudBackupUI();
        return true;
      }
      if (res && (res.error === "empty_rejected" || res.error === "backup_shrunk")) {
        console.warn("[cloud] 스냅샷 보호로 저장을 건너뜀:", res.error);
      }
      return false;
    }).catch(() => false).then((v) => { cloudBackupSaving = false; return v; });
  }

  function updateCloudBackupUI() {
    const badge = document.getElementById("cloudBackupBadge");
    const txt = document.getElementById("cloudBackupBadgeText");
    const note = document.getElementById("cloudBackupNote");
    if (!badge || !txt) return;
    const hasSession = !!getGdriveSessionId();
    badge.classList.toggle("on", hasSession && !cloudBackupUnsupported);
    badge.classList.toggle("off", !hasSession || cloudBackupUnsupported);
    txt.textContent = !hasSession ? "대기" : (cloudBackupUnsupported ? "업데이트 대기" : "이중 저장 중");
    if (note) {
      note.textContent = !hasSession
        ? "Google을 상시 연결하면 Google Drive와 별도로 최근 30일 스냅샷을 조용히 이중 저장해요."
        : (cloudBackupUnsupported
          ? "Worker가 아직 새 백업 기능으로 재배포되지 않았어요 — 재배포되면 자동으로 켜져요."
          : "Google Drive와 별도로 최근 30일 스냅샷을 조용히 이중 저장해요.");
    }
  }

  const cloudBackupListBtn = document.getElementById("cloudBackupListBtn");
  const cloudBackupPanel = document.getElementById("cloudBackupPanel");
  const cloudBackupListEl = document.getElementById("cloudBackupList");
  const cloudBackupRestoreBtn = document.getElementById("cloudBackupRestoreBtn");
  const cloudBackupCloseBtn = document.getElementById("cloudBackupCloseBtn");

  function setCloudListEmpty(text) {
    if (!cloudBackupListEl) return;
    cloudBackupListEl.innerHTML = "";
    const el = document.createElement("div");
    el.className = "gdrive-history-empty";
    el.textContent = text;
    cloudBackupListEl.appendChild(el);
  }

  function renderCloudSnapshots() {
    if (!cloudBackupListEl) return;
    cloudBackupListEl.innerHTML = "";
    cloudSelected = -1;
    if (cloudBackupRestoreBtn) { cloudBackupRestoreBtn.hidden = true; cloudBackupRestoreBtn.disabled = true; }
    cloudSnapshots.forEach((s, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gdrive-rev-item";
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", "false");
      const head = document.createElement("span");
      head.className = "gdrive-rev-head";
      const time = document.createElement("span");
      time.className = "gdrive-rev-time";
      time.textContent = formatRevisionTime(new Date(s.createdAt || 0).toISOString());
      head.appendChild(time);
      const counts = document.createElement("span");
      counts.className = "gdrive-rev-counts";
      counts.textContent = backupCountText(s.counts || {});
      btn.appendChild(head);
      btn.appendChild(counts);
      btn.addEventListener("click", () => selectCloudSnapshot(idx));
      cloudBackupListEl.appendChild(btn);
    });
  }

  function selectCloudSnapshot(idx) {
    const v = cloudSnapshots[idx];
    if (!v || !cloudBackupListEl) return;
    cloudSelected = idx;
    Array.from(cloudBackupListEl.querySelectorAll(".gdrive-rev-item")).forEach((el, i) => {
      const on = i === idx;
      el.classList.toggle("selected", on);
      el.setAttribute("aria-selected", String(on));
    });
    if (cloudBackupRestoreBtn) {
      cloudBackupRestoreBtn.hidden = false;
      cloudBackupRestoreBtn.disabled = false;
      cloudBackupRestoreBtn.textContent = "이 스냅샷으로 복원";
    }
    triggerHaptic(8);
  }

  async function loadCloudSnapshots() {
    if (cloudListBusy) return;
    cloudListBusy = true;
    if (cloudBackupPanel) cloudBackupPanel.hidden = false;
    if (cloudBackupListBtn) { cloudBackupListBtn.disabled = true; cloudBackupListBtn.setAttribute("aria-expanded", "true"); }
    cloudSnapshots = [];
    cloudSelected = -1;
    if (cloudBackupRestoreBtn) { cloudBackupRestoreBtn.hidden = true; cloudBackupRestoreBtn.disabled = true; }
    setCloudListEmpty("Cloudflare에 저장된 스냅샷을 찾는 중…");
    try {
      const api = window.ScheduleCloudBackup;
      const sid = getGdriveSessionId();
      if (!api || !sid) {
        setCloudListEmpty("Google을 상시 연결하면 Cloudflare 백업 스냅샷을 볼 수 있어요");
        updateCloudBackupUI();
        return;
      }
      const res = await api.list(sid);
      if (res && res.unsupported) {
        cloudBackupUnsupported = true;
        updateCloudBackupUI();
        renderCloudSnapshots();
        setCloudListEmpty("Cloudflare 백업 서버가 아직 업데이트 전이에요 — Worker를 재배포하면 여기에 스냅샷이 표시돼요");
        return;
      }
      if (!res || !res.ok) {
        renderCloudSnapshots();
        setCloudListEmpty(res && res.error === "reauth_required" ? "Cloudflare 세션이 만료됐어요 — Google을 다시 연결해 주세요" : "지금은 Cloudflare 스냅샷을 불러오지 못했어요");
        return;
      }
      cloudBackupUnsupported = false;
      updateCloudBackupUI();
      cloudSnapshots = res.snapshots || [];
      renderCloudSnapshots();
      if (!cloudSnapshots.length) setCloudListEmpty("아직 Cloudflare에 저장된 스냅샷이 없어요");
      triggerHaptic(12);
    } catch (_) {
      cloudSnapshots = [];
      renderCloudSnapshots();
      setCloudListEmpty("지금은 Cloudflare 스냅샷을 불러오지 못했어요");
    } finally {
      cloudListBusy = false;
      if (cloudBackupListBtn) cloudBackupListBtn.disabled = false;
    }
  }

  if (cloudBackupListBtn) cloudBackupListBtn.addEventListener("click", () => { loadCloudSnapshots(); });
  if (cloudBackupCloseBtn) cloudBackupCloseBtn.addEventListener("click", () => {
    if (cloudBackupPanel) cloudBackupPanel.hidden = true;
    if (cloudBackupListBtn) cloudBackupListBtn.setAttribute("aria-expanded", "false");
  });
  if (cloudBackupRestoreBtn) cloudBackupRestoreBtn.addEventListener("click", async () => {
    const meta = cloudSnapshots[cloudSelected];
    const api = window.ScheduleCloudBackup;
    const sid = getGdriveSessionId();
    if (!meta || !api || !sid) return;
    cloudBackupRestoreBtn.disabled = true;
    try {
      const res = await api.get(sid, meta.id);
      const payload = res && res.ok && res.snapshot ? res.snapshot.payload : null;
      if (!isRestorableBackupPayload(payload)) {
        setCloudListEmpty("이 스냅샷은 내용이 비어 있어 복원할 수 없어요");
        return;
      }
      const stats = applyBackupPayload(payload, { mergeOnly: true }); // 기존 데이터는 지우지 않고 없는 항목만 추가
      const msg = formatRestoreFeedback(stats);
      triggerHaptic(stats.added > 0 ? 18 : 12);
      showToast(msg);
      if (stats.added > 0) autoSyncGoogle("restore");
      if (cloudBackupPanel) cloudBackupPanel.hidden = true;
      if (cloudBackupListBtn) cloudBackupListBtn.setAttribute("aria-expanded", "false");
    } catch (_) {
      setCloudListEmpty("이 스냅샷은 복원하지 못했어요");
    } finally {
      cloudBackupRestoreBtn.disabled = false;
    }
  });

  // ===== v2.0.7: Google Calendar + Google Tasks sync =====
  // Calendar API: primary calendar events (POST / PATCH / DELETE + list pull)
  // Tasks API: @default task list (POST / PATCH / DELETE + list pull)
  // Background pushes (create / edit / done toggle / delete) NEVER open a Google login popup: they only run
  // while a valid cached token with the cal-tasks-v1 grant (Drive + calendar.events + tasks) exists.
  // The explicit "지금 동기화" / Drive buttons call ensureGdriveToken(), which asks for consent once when the
  // stored grant came from an older build (cfg:googleScopeVer !== "cal-tasks-v1").
  const GCAL_API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
  const GTASKS_API = "https://tasks.googleapis.com/tasks/v1/lists/@default/tasks";
  const GCAL_TZ = "Asia/Seoul";

  function hasGoogleSyncScope() {
    return localStorage.getItem("cfg:googleScopeVer") === GOOGLE_SCOPE_VER;
  }
  function isGcalSyncOn() { return localStorage.getItem("cfg:gcalSync") !== "0"; } // default ON
  function isGtasksSyncOn() { return localStorage.getItem("cfg:gtasksSync") !== "0"; } // default ON

  // The only token source for background pushes (returns null instead of opening any login UI).
  function getGoogleBgToken() {
    if (!hasGoogleSyncScope()) return null;
    return getValidGdriveToken();
  }

  // v2.1.7: 백그라운드 푸시·자동 백업용 — 캐시 토큰이 만료됐으면 팝업 없이 Worker로 자동 갱신한다.
  async function getGoogleBgTokenAsync() {
    const cached = getGoogleBgToken();
    if (cached) return cached;
    if (isWorkerConnected() && (hasGoogleSyncScope() || localStorage.getItem("cfg:gdriveConnected") === "1")) {
      return await refreshViaWorker();
    }
    return null;
  }

  // ===== v2.1.9: pull이 편집 중·방금 바꾼 로컬 항목을 덮어쓰지 않게 하는 보호 장치 =====
  // 1) 이 항목의 push(syncTodoToGoogle/syncEventToGoogle)가 진행 중이거나 끝난 지 10초 이내면
  //    아직 Google 응답이 예전 상태일 수 있으므로 pull 병합에서 건너뛴다(완료 토글 직후 되돌림 방지).
  // 2) 편집 시트(todoSheet/eventSheet)가 그 항목을 열고 있으면 저장 전 입력값이 있으므로 건너뛴다.
  const GOOGLE_PULL_LOCAL_GRACE_MS = 10 * 1000;
  const googleLocalPushCount = Object.create(null);
  const googleLocalPushAt = Object.create(null);

  function googleLocalPushKey(prefix, id) { return `${prefix}:${id}`; }
  function markGoogleLocalPushStart(prefix, id) {
    const k = googleLocalPushKey(prefix, id);
    googleLocalPushCount[k] = (googleLocalPushCount[k] || 0) + 1;
    googleLocalPushAt[k] = Date.now();
  }
  function markGoogleLocalPushEnd(prefix, id) {
    const k = googleLocalPushKey(prefix, id);
    googleLocalPushCount[k] = Math.max(0, (googleLocalPushCount[k] || 0) - 1);
    googleLocalPushAt[k] = Date.now();
  }
  function isGoogleLocalEditRecent(prefix, id) {
    const k = googleLocalPushKey(prefix, id);
    if ((googleLocalPushCount[k] || 0) > 0) return true;
    const at = googleLocalPushAt[k] || 0;
    return at > 0 && (Date.now() - at) < GOOGLE_PULL_LOCAL_GRACE_MS;
  }
  function isGoogleLocalItemBeingEdited(prefix, id) {
    try {
      const sheetId = prefix === "todo" ? "todoSheet" : (prefix === "ev" ? "eventSheet" : "");
      if (!sheetId) return false;
      const sheet = document.getElementById(sheetId);
      if (!sheet || !sheet.classList || !sheet.classList.contains("open")) return false;
      const editingId = prefix === "todo" ? editingTodoId : editingEventId;
      return !!editingId && editingId === id;
    } catch (_) { return false; }
  }
  function isGoogleLocalItemProtected(prefix, id) {
    return isGoogleLocalEditRecent(prefix, id) || isGoogleLocalItemBeingEdited(prefix, id);
  }

  function updateGoogleSyncUI() {
    const gc = document.getElementById("gcalSyncToggle");
    if (gc) { const on = isGcalSyncOn(); gc.classList.toggle("on", on); gc.setAttribute("aria-pressed", String(on)); }
    const gt = document.getElementById("gtasksSyncToggle");
    if (gt) { const on = isGtasksSyncOn(); gt.classList.toggle("on", on); gt.setAttribute("aria-pressed", String(on)); }
    const hint = document.getElementById("googleScopeHint");
    const connected = localStorage.getItem("cfg:gdriveConnected") === "1";
    if (hint) {
      hint.style.display = (connected && !hasGoogleSyncScope()) ? "block" : "none";
    }
    // v2.1.4: 긴 안내 문구는 시트에서 제거 — 호환용 요소는 숨김 상태로 비워 둔다
    const note = document.getElementById("googleConnNote");
    if (note) {
      note.textContent = "";
      note.hidden = true;
    }
  }

  // ---- Payload builders ----
  function buildEventRrule(ev) {
    if (!ev || !ev.repeat || !EVENT_REPEAT_LABEL[ev.repeat]) return "";
    const freq = { daily: "DAILY", weekly: "WEEKLY", monthly: "MONTHLY", yearly: "YEARLY" }[ev.repeat];
    if (!freq) return "";
    let rule = `RRULE:FREQ=${freq}`;
    const until = ev.repeatUntil || "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(until)) {
      const stamp = until.replace(/-/g, "");
      rule += ev.all_day ? `;UNTIL=${stamp}` : `;UNTIL=${stamp}T145959Z`; // timed: 23:59:59 KST in UTC
    }
    return rule;
  }

  function buildGcalPayload(ev, forPatch) {
    const payload = {
      summary: ev.title || "",
      location: ev.location || "",
      description: ev.notes || ""
    };
    if (ev.all_day) {
      // All-day events use an EXCLUSIVE end date in Google Calendar (end = last day + 1).
      payload.start = { date: ev.startDate };
      payload.end = { date: addDaysKey(ev.endDate || ev.startDate, 1) };
    } else {
      payload.start = { dateTime: `${ev.startDate}T${ev.startTime || "10:00"}:00`, timeZone: GCAL_TZ };
      payload.end = { dateTime: `${ev.endDate || ev.startDate}T${ev.endTime || "11:00"}:00`, timeZone: GCAL_TZ };
    }
    // v2.0.8: repeating events → RRULE (clear the rule on PATCH when repeat was turned off)
    const rrule = buildEventRrule(ev);
    if (rrule) payload.recurrence = [rrule];
    else if (forPatch) payload.recurrence = [];
    return payload;
  }

  function buildGtaskPayload(todo, forPatch) {
    const payload = {
      title: todo.title || "",
      notes: todo.notes || "",
      status: todo.done ? "completed" : "needsAction"
    };
    if (todo.due) payload.due = `${todo.due}T00:00:00.000Z`;
    else if (forPatch) payload.due = null; // clearing a due date in Google Tasks requires null on PATCH
    return payload;
  }

  // ---- Authenticated fetch (401 → drop the cached token) ----
  async function googleApiFetch(token, url, opts = {}) {
    const headers = Object.assign(
      { Authorization: `Bearer ${token}` },
      opts.body ? { "Content-Type": "application/json" } : {},
      opts.headers || {}
    );
    const res = await fetch(url, { ...opts, headers });
    if (res.status === 401) {
      clearGdriveTokenCache();
      throw gUnauthorizedError();
    }
    return res;
  }

  // ---- Google Calendar pushes ----
  async function gcalCreateEvent(evId, token) {
    const key = `ev:${evId}`;
    let ev = null;
    try { ev = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { ev = null; }
    if (!ev) return false;
    const res = await googleApiFetch(token, GCAL_API, { method: "POST", body: JSON.stringify(buildGcalPayload(ev)) });
    if (!res.ok) { console.warn("[gcal] create failed", res.status); return false; }
    const data = await res.json();
    if (!data || !data.id) return false;
    // Re-read before writing so an edit made while the request was in flight is not clobbered.
    let latest = null;
    try { latest = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { latest = null; }
    const target = (latest && typeof latest === "object") ? latest : ev;
    target.gcalId = data.id;
    localStorage.setItem(key, JSON.stringify(target));
    return true;
  }

  async function gcalPatchEvent(evId, token, gcalId) {
    const key = `ev:${evId}`;
    let ev = null;
    try { ev = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { ev = null; }
    if (!ev) return false;
    const res = await googleApiFetch(token, `${GCAL_API}/${encodeURIComponent(gcalId)}`, { method: "PATCH", body: JSON.stringify(buildGcalPayload(ev, true)) });
    if (res.status === 404 || res.status === 410) return gcalCreateEvent(evId, token); // gone in Google → re-create
    if (!res.ok) { console.warn("[gcal] patch failed", res.status); return false; }
    return true;
  }

  async function syncEventToGoogle(evId) {
    if (!isGcalSyncOn()) return false;
    // v2.1.8: 기존 항목 자동 업로드가 진행 중이면 끝난 뒤 최신 gcalId로 판단한다(같은 항목 중복 POST 방지)
    if (googlePushInFlight && googlePushPromise) { try { await googlePushPromise; } catch (_) {} if (!isGcalSyncOn()) return false; }
    const token = await getGoogleBgTokenAsync();
    if (!token) return false;
    markGoogleLocalPushStart("ev", evId); // v2.1.9: push 중·직후 pull이 방금 편집한 항목을 되돌리지 않게
    try {
      let ev = null;
      try { ev = JSON.parse(localStorage.getItem(`ev:${evId}`) || "null"); } catch (_) { ev = null; }
      if (!ev) return false;
      if (ev.gcalId) return await gcalPatchEvent(evId, token, ev.gcalId);
      return await gcalCreateEvent(evId, token);
    } catch (_) {
      return false; // silent in the background (401 already dropped the cached token)
    } finally {
      markGoogleLocalPushEnd("ev", evId);
    }
  }

  async function deleteEventFromGoogle(gcalId) {
    if (!gcalId || !isGcalSyncOn()) return false;
    const token = await getGoogleBgTokenAsync();
    if (!token) return false;
    try {
      const res = await googleApiFetch(token, `${GCAL_API}/${encodeURIComponent(gcalId)}`, { method: "DELETE" });
      if (res.status === 404 || res.status === 410) return true; // already deleted in Google
      if (!res.ok) { console.warn("[gcal] delete failed", res.status); return false; }
      return true;
    } catch (_) {
      return false;
    }
  }

  // ---- Google Tasks pushes ----
  async function gtaskCreateTodo(todoId, token) {
    const key = `todo:${todoId}`;
    let todo = null;
    try { todo = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { todo = null; }
    if (!todo) return false;
    const res = await googleApiFetch(token, GTASKS_API, { method: "POST", body: JSON.stringify(buildGtaskPayload(todo, false)) });
    if (!res.ok) { console.warn("[gtasks] create failed", res.status); return false; }
    const data = await res.json();
    if (!data || !data.id) return false;
    let latest = null;
    try { latest = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { latest = null; }
    const target = (latest && typeof latest === "object") ? latest : todo;
    target.gtaskId = data.id;
    localStorage.setItem(key, JSON.stringify(target));
    return true;
  }

  async function gtaskPatchTodo(todoId, token, gtaskId) {
    const key = `todo:${todoId}`;
    let todo = null;
    try { todo = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { todo = null; }
    if (!todo) return false;
    const res = await googleApiFetch(token, `${GTASKS_API}/${encodeURIComponent(gtaskId)}`, { method: "PATCH", body: JSON.stringify(buildGtaskPayload(todo, true)) });
    if (res.status === 404 || res.status === 410) return gtaskCreateTodo(todoId, token); // gone in Google → re-create
    if (!res.ok) { console.warn("[gtasks] patch failed", res.status); return false; }
    return true;
  }

  async function syncTodoToGoogle(todoId) {
    if (!isGtasksSyncOn()) return false;
    // v2.1.8: 기존 항목 자동 업로드가 진행 중이면 끝난 뒤 최신 gtaskId로 판단한다(같은 항목 중복 POST 방지)
    if (googlePushInFlight && googlePushPromise) { try { await googlePushPromise; } catch (_) {} if (!isGtasksSyncOn()) return false; }
    const token = await getGoogleBgTokenAsync();
    if (!token) return false;
    markGoogleLocalPushStart("todo", todoId); // v2.1.9: push 중·직후 pull이 방금 토글·편집한 항목을 되돌리지 않게
    try {
      let todo = null;
      try { todo = JSON.parse(localStorage.getItem(`todo:${todoId}`) || "null"); } catch (_) { todo = null; }
      if (!todo) return false;
      if (todo.gtaskId) return await gtaskPatchTodo(todoId, token, todo.gtaskId);
      return await gtaskCreateTodo(todoId, token);
    } catch (_) {
      return false;
    } finally {
      markGoogleLocalPushEnd("todo", todoId);
    }
  }

  async function deleteTodoFromGoogle(gtaskId) {
    if (!gtaskId || !isGtasksSyncOn()) return false;
    const token = await getGoogleBgTokenAsync();
    if (!token) return false;
    try {
      const res = await googleApiFetch(token, `${GTASKS_API}/${encodeURIComponent(gtaskId)}`, { method: "DELETE" });
      if (res.status === 404 || res.status === 410) return true;
      if (!res.ok) { console.warn("[gtasks] delete failed", res.status); return false; }
      return true;
    } catch (_) {
      return false;
    }
  }

  // ---- Pull (Google → local upsert by gcalId / gtaskId, never duplicates) ----
  // Google dateTime values may carry any offset; local events are always Asia/Seoul wall time.
  function kstDateParts(isoStr) {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return null;
    const k = new Date(d.getTime() + 9 * 3600 * 1000);
    return {
      date: `${k.getUTCFullYear()}-${pad(k.getUTCMonth() + 1)}-${pad(k.getUTCDate())}`,
      time: `${pad(k.getUTCHours())}:${pad(k.getUTCMinutes())}`
    };
  }

  function stableGoogleLocalId(prefix, remoteId) {
    return prefix + String(remoteId).replace(/[^A-Za-z0-9_-]/g, "_");
  }

  function findLocalKeyByField(prefix, field, remoteId) {
    const hit = readPrefix(prefix).find(({ data }) => data && data[field] === remoteId);
    return hit ? hit.key : null;
  }

  function parseGcalRecurrence(list) {
    if (!Array.isArray(list)) return { repeat: "", repeatUntil: "" };
    const rule = list.find((r) => typeof r === "string" && /FREQ=/.test(r));
    if (!rule) return { repeat: "", repeatUntil: "" };
    const freq = (rule.match(/FREQ=([A-Z]+)/) || [])[1] || "";
    const repeat = { DAILY: "daily", WEEKLY: "weekly", MONTHLY: "monthly", YEARLY: "yearly" }[freq] || "";
    let repeatUntil = "";
    const u = (rule.match(/UNTIL=([0-9TZ]+)/) || [])[1] || "";
    if (u.length >= 8) {
      const y = u.slice(0, 4), m = u.slice(4, 6), d = u.slice(6, 8);
      if (u.endsWith("Z") && u.length >= 16) {
        const dt = new Date(`${y}-${m}-${d}T${u.slice(9, 11)}:${u.slice(11, 13)}:${u.slice(13, 15)}Z`);
        const k = new Date(dt.getTime() + 9 * 3600 * 1000); // KST date
        repeatUntil = `${k.getUTCFullYear()}-${pad(k.getUTCMonth() + 1)}-${pad(k.getUTCDate())}`;
      } else {
        repeatUntil = `${y}-${m}-${d}`;
      }
    }
    return { repeat, repeatUntil };
  }

  function mapGoogleEventToLocal(g) {
    const st = g.start || {};
    const en = g.end || {};
    const rec = parseGcalRecurrence(g.recurrence);
    if (st.date) {
      const startDate = String(st.date).slice(0, 10);
      let endDate = en.date ? addDaysKey(String(en.date).slice(0, 10), -1) : startDate; // Google end date is exclusive
      if (endDate < startDate) endDate = startDate;
      return { title: g.summary || "(제목 없음)", location: g.location || "", notes: g.description || "", all_day: true, startDate, endDate, startTime: "10:00", endTime: "11:00", repeat: rec.repeat, repeatUntil: rec.repeatUntil };
    }
    if (!st.dateTime) return null;
    const s = kstDateParts(st.dateTime);
    if (!s) return null;
    const e = en.dateTime ? kstDateParts(en.dateTime) : null;
    let endDate = e ? e.date : s.date;
    if (endDate < s.date) endDate = s.date;
    return { title: g.summary || "(제목 없음)", location: g.location || "", notes: g.description || "", all_day: false, startDate: s.date, endDate, startTime: s.time, endTime: e ? e.time : s.time, repeat: rec.repeat, repeatUntil: rec.repeatUntil };
  }

  // v2.1.9: pull은 이제 숫자 대신 변경 통계를 반환한다.
  // { count, added, updated, unchanged, skipped, changed } — 실제로 값이 바뀐 항목만 localStorage에 쓰고,
  // changed=false면 호출자가 화면을 다시 그리지 않는다(스크롤·입력 중 깜빡임 방지).
  async function pullGoogleCalendarEvents(token) {
    // v2.1.18: seenIds = 이번 pull에서 확인된 Google Event ID(취소된 이벤트 제외) — 오래된 gcalId 판별용
    const stats = { count: 0, added: 0, updated: 0, unchanged: 0, skipped: 0, changed: false, seenIds: new Set(), complete: true };
    const SYNC_FIELDS = ["title", "location", "notes", "all_day", "startDate", "endDate", "startTime", "endTime", "repeat", "repeatUntil"];
    const nowMs = Date.now();
    const timeMin = new Date(nowMs - 90 * 86400000).toISOString();
    const timeMax = new Date(nowMs + 180 * 86400000).toISOString();
    // v2.0.8: singleEvents=false → recurring masters come back with their RRULE (we expand repeats locally)
    const url = `${GCAL_API}?singleEvents=false&maxResults=250&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`;
    const res = await googleApiFetch(token, url, { method: "GET" });
    if (res.status === 403) throw new Error("Google 캘린더 권한이 부족해요. '지금 동기화'를 다시 눌러 권한을 허용해 주세요");
    if (!res.ok) throw new Error(`Google 캘린더 불러오기 실패 (${res.status})`);
    const data = await res.json();
    const items = Array.isArray(data.items) ? data.items : [];
    items.forEach((g) => {
      if (!g || g.status === "cancelled" || !g.id) return;
      stats.seenIds.add(String(g.id)); // v2.1.18: 취소되지 않은 실제 이벤트 ID만 기록
      const mapped = mapGoogleEventToLocal(g);
      if (!mapped) return;
      const existingKey = findLocalKeyByField("ev:", "gcalId", g.id);
      if (existingKey) {
        const localId = existingKey.slice(3);
        if (isGoogleLocalItemProtected("ev", localId)) { stats.skipped += 1; stats.count += 1; return; } // v2.1.9: 편집 중·방금 저장한 항목 보호
        let ex = null;
        try { ex = JSON.parse(localStorage.getItem(existingKey) || "null"); } catch (_) { ex = null; }
        const prev = ex || {};
        const merged = { ...prev, ...mapped, calendar: prev.calendar || "개인", gcalId: g.id };
        const differs = SYNC_FIELDS.some((f) => {
          const a = prev[f] === undefined || prev[f] === null ? (f === "all_day" ? false : "") : prev[f];
          const b = merged[f] === undefined || merged[f] === null ? (f === "all_day" ? false : "") : merged[f];
          return a !== b;
        });
        if (differs) {
          localStorage.setItem(existingKey, JSON.stringify(merged));
          stats.updated += 1;
          stats.changed = true;
        } else {
          stats.unchanged += 1;
        }
      } else {
        const key = `ev:${stableGoogleLocalId("gc_", g.id)}`;
        if (!localStorage.getItem(key)) { // never overwrite an unrelated local-only event that happens to share the key
          localStorage.setItem(key, JSON.stringify({
            title: mapped.title, location: mapped.location, notes: mapped.notes,
            all_day: mapped.all_day, startDate: mapped.startDate, endDate: mapped.endDate,
            startTime: mapped.startTime, endTime: mapped.endTime,
            repeat: mapped.repeat || "", repeatUntil: mapped.repeatUntil || "",
            calendar: "개인", gcalId: g.id, createdAt: Date.now()
          }));
          stats.added += 1;
          stats.changed = true;
        } else {
          stats.unchanged += 1;
        }
      }
      stats.count += 1;
    });
    return stats;
  }

  // v2.1.9: nextPageToken을 최대 5페이지(500건)까지 따라가 완료된 항목을 놓치지 않는다.
  // status === "completed" → done: true, "needsAction" → done: false.
  // done이 false→true / true→false로 바뀐 건수를 doneCompleted / doneReopened로 돌려준다.
  async function pullGoogleTasks(token) {
    // v2.1.18: seenIds = 이번 pull에서 확인된 Google Task ID(deleted 제외), complete = 모든 페이지 정상 완료 여부
    const stats = { count: 0, added: 0, updated: 0, unchanged: 0, skipped: 0, doneCompleted: 0, doneReopened: 0, pages: 0, changed: false, seenIds: new Set(), complete: true };
    const MAX_PAGES = 5;
    const SYNC_FIELDS = ["title", "notes", "due", "done"];
    let pageToken = "";
    for (let page = 0; page < MAX_PAGES; page++) {
      const url = `${GTASKS_API}?showCompleted=true&showHidden=true&maxResults=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
      const res = await googleApiFetch(token, url, { method: "GET" });
      if (res.status === 403) throw new Error("Google Tasks 권한이 부족해요. '지금 동기화'를 다시 눌러 권한을 허용해 주세요");
      if (!res.ok) {
        if (page === 0) throw new Error(`Google Tasks 불러오기 실패 (${res.status})`);
        console.warn("[gtasks] 추가 페이지 불러오기 실패", res.status);
        stats.complete = false; // v2.1.18: 목록이 완전하지 않으면 오래된 ID 판별(reconcile)을 하지 않는다
        break;
      }
      const data = await res.json();
      stats.pages += 1;
      const items = Array.isArray(data.items) ? data.items : [];
      items.forEach((t) => {
        if (!t || !t.id || t.deleted) return;
        stats.seenIds.add(String(t.id)); // v2.1.18: 삭제되지 않은 실제 Task ID만 기록
        const title = String(t.title || "").trim();
        if (!title) return; // hidden / empty completed leftovers carry no title
        const mapped = { title, notes: t.notes || "", due: t.due ? String(t.due).slice(0, 10) : "", done: t.status === "completed" };
        const existingKey = findLocalKeyByField("todo:", "gtaskId", t.id);
        if (existingKey) {
          const localId = existingKey.slice(5);
          if (isGoogleLocalItemProtected("todo", localId)) { stats.skipped += 1; stats.count += 1; return; } // v2.1.9: 편집 중·방금 토글한 항목 보호
          let ex = null;
          try { ex = JSON.parse(localStorage.getItem(existingKey) || "null"); } catch (_) { ex = null; }
          const prev = ex || {};
          const merged = {
            ...prev,
            ...mapped,
            // local-only fields stay as they are
            list: prev.list || "개인",
            priority: prev.priority || "mid",
            flagged: !!prev.flagged,
            subtasks: Array.isArray(prev.subtasks) ? prev.subtasks : [],
            repeat: prev.repeat || "none",
            dueTime: prev.dueTime || "",
            createdAt: prev.createdAt || Date.now(),
            gtaskId: t.id
          };
          const prevDone = !!prev.done;
          const differs = SYNC_FIELDS.some((f) => {
            if (f === "done") return prevDone !== mapped.done;
            return (prev[f] || "") !== (mapped[f] || "");
          });
          if (differs) {
            if (prevDone !== mapped.done) {
              if (mapped.done) stats.doneCompleted += 1;
              else stats.doneReopened += 1;
            }
            localStorage.setItem(existingKey, JSON.stringify(merged));
            stats.updated += 1;
            stats.changed = true;
          } else {
            stats.unchanged += 1;
          }
        } else {
          const key = `todo:${stableGoogleLocalId("gt_", t.id)}`;
          if (!localStorage.getItem(key)) {
            localStorage.setItem(key, JSON.stringify({
              ...mapped,
              dueTime: "", list: "개인", priority: "mid", repeat: "none",
              flagged: false, subtasks: [], createdAt: Date.now(), gtaskId: t.id
            }));
            stats.added += 1;
            stats.changed = true;
          } else {
            stats.unchanged += 1;
          }
        }
        stats.count += 1;
      });
      pageToken = data.nextPageToken ? String(data.nextPageToken) : "";
      if (!pageToken) break;
      if (page === MAX_PAGES - 1) stats.complete = false; // v2.1.18: 페이지 상한 도달 — 남은 페이지가 있어 seenIds가 완전하지 않다
    }
    return stats;
  }

  // ===== v2.1.18: 오래된/사라진 Google 연동 ID 자동 복구(reconcile) =====
  // 이전 백업 복원 등으로 로컬에 예전 gcalId / gtaskId 가 남아 있으면 pushMissingGoogleItems()는 "ID가 이미 있다"고
  // 보고 건너뛰고, pull 은 그 ID가 Google 목록에 없으니 아무것도 못 한다(캘린더 0건 · 할 일 0건).
  // 그래서 pull 목록(seenIds)에 없지만 ID가 남아 있는 항목만 개별 GET으로 Google에 직접 확인한다.
  //   · 404 / 410 / status:"cancelled" / deleted:true → 정말 사라진 ID → 그 ID를 지우고 최신 로컬 내용으로 재업로드
  //   · 200 이고 살아 있음 → 다른 날짜 범위일 뿐 실제로 Google에 있으므로 절대 건드리지 않는다(중복 생성 방지)
  //   · 401 → 상위로 throw(토큰 갱신·중단 흐름), 그 외 오류 → 건너뛰고 다음 동기화에서 재시도
  // pullGoogleSync 의 googlePullInFlight 락 안에서 실행해 같은 항목이 중복 POST 되지 않는다.
  const GOOGLE_RECONCILE_MAX_PER_SYNC = 30;

  async function reconcileStaleGoogleLinks(token, calStats, taskStats) {
    const out = {
      calOn: isGcalSyncOn(), tasksOn: isGtasksSyncOn(),
      calLocalTotal: 0, taskLocalTotal: 0,
      calConfirmedSeen: 0, taskConfirmedSeen: 0,
      calStale: 0, taskStale: 0,
      calReuploaded: 0, taskReuploaded: 0,
      calKeptAlive: 0, taskKeptAlive: 0,
      calFailed: 0, taskFailed: 0
    };

    // ---- 일정 (ev:*) ----
    if (out.calOn) {
      const all = readPrefix("ev:").filter(({ data }) => !isGoogleLocalItemTrashed(data) && String(data.title || "").trim());
      out.calLocalTotal = all.length;
      const seen = calStats && calStats.seenIds instanceof Set ? calStats.seenIds : null;
      if (seen && calStats.complete !== false) {
        all.forEach(({ data }) => { if (data.gcalId && seen.has(String(data.gcalId))) out.calConfirmedSeen += 1; });
        const candidates = all
          .filter(({ data }) => data.gcalId && !seen.has(String(data.gcalId)))
          .slice(0, GOOGLE_RECONCILE_MAX_PER_SYNC);
        for (const { key, data } of candidates) {
          const localId = key.slice(3);
          if (isGoogleLocalItemProtected("ev", localId)) continue; // 방금 편집·저장 중인 항목은 다른 push 와 겹치지 않게 건너뛴다
          const gcalId = String(data.gcalId);
          let stale = false;
          try {
            const res = await googleApiFetch(token, `${GCAL_API}/${encodeURIComponent(gcalId)}`, { method: "GET" });
            if (res.status === 404 || res.status === 410) {
              stale = true;
            } else if (res.ok) {
              let remote = null;
              try { remote = await res.json(); } catch (_) { remote = null; }
              if (remote && remote.status === "cancelled") stale = true;
              else { out.calKeptAlive += 1; continue; } // Google에 살아 있음 → 그대로 유지
            } else {
              out.calFailed += 1; // 5xx·기타 오류 → 건너뛰고 다음 동기화에서 재시도
              continue;
            }
          } catch (err) {
            if (err && err.unauthorized) throw err; // 401: 상위 토큰 갱신/중단 흐름
            out.calFailed += 1;
            continue;
          }
          if (!stale) continue;
          // 최신 로컬을 다시 읽어(race 방지) 그 사이 gcalId가 바뀌지 않았을 때만 지우고 즉시 재업로드
          let fresh = null;
          try { fresh = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { fresh = null; }
          if (!fresh || isGoogleLocalItemTrashed(fresh) || String(fresh.gcalId || "") !== gcalId || !String(fresh.title || "").trim()) continue;
          delete fresh.gcalId;
          localStorage.setItem(key, JSON.stringify(fresh));
          out.calStale += 1;
          try {
            const ok = await gcalCreateEvent(localId, token); // 성공 시 같은 로컬 항목에 새 gcalId를 즉시 저장
            if (ok) out.calReuploaded += 1;
            else out.calFailed += 1;
          } catch (err) {
            if (err && err.unauthorized) throw err;
            out.calFailed += 1;
          }
        }
      }
    }

    // ---- 할 일 (todo:*) ----
    if (out.tasksOn) {
      const all = readPrefix("todo:").filter(({ data }) => !isGoogleLocalItemTrashed(data) && String(data.title || "").trim());
      out.taskLocalTotal = all.length;
      const seen = taskStats && taskStats.seenIds instanceof Set ? taskStats.seenIds : null;
      if (seen && taskStats.complete !== false) {
        all.forEach(({ data }) => { if (data.gtaskId && seen.has(String(data.gtaskId))) out.taskConfirmedSeen += 1; });
        const candidates = all
          .filter(({ data }) => data.gtaskId && !seen.has(String(data.gtaskId)))
          .slice(0, GOOGLE_RECONCILE_MAX_PER_SYNC);
        for (const { key, data } of candidates) {
          const localId = key.slice(5);
          if (isGoogleLocalItemProtected("todo", localId)) continue;
          const gtaskId = String(data.gtaskId);
          let stale = false;
          try {
            const res = await googleApiFetch(token, `${GTASKS_API}/${encodeURIComponent(gtaskId)}`, { method: "GET" });
            if (res.status === 404 || res.status === 410) {
              stale = true;
            } else if (res.ok) {
              let remote = null;
              try { remote = await res.json(); } catch (_) { remote = null; }
              if (remote && remote.deleted === true) stale = true;
              else { out.taskKeptAlive += 1; continue; } // Google에 살아 있음 → 그대로 유지
            } else {
              out.taskFailed += 1;
              continue;
            }
          } catch (err) {
            if (err && err.unauthorized) throw err;
            out.taskFailed += 1;
            continue;
          }
          if (!stale) continue;
          let fresh = null;
          try { fresh = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { fresh = null; }
          if (!fresh || isGoogleLocalItemTrashed(fresh) || String(fresh.gtaskId || "") !== gtaskId || !String(fresh.title || "").trim()) continue;
          delete fresh.gtaskId;
          localStorage.setItem(key, JSON.stringify(fresh));
          out.taskStale += 1;
          try {
            const ok = await gtaskCreateTodo(localId, token); // 성공 시 같은 로컬 항목에 새 gtaskId를 즉시 저장
            if (ok) out.taskReuploaded += 1;
            else out.taskFailed += 1;
          } catch (err) {
            if (err && err.unauthorized) throw err;
            out.taskFailed += 1;
          }
        }
      }
    }

    return out;
  }

  // ===== v2.1.8: 연결 전부터 기기에 있던 일정·할 일을 Google로 올리는(push) 경로 =====
  // ev:* 중 gcalId 없는 항목 / todo:* 중 gtaskId 없는 항목(휴지통은 trash:* 로 빠져 있음)을
  // 하나씩 Google에 만들고 돌려받은 id를 같은 로컬 항목에 저장한다. id가 생기면 다음 실행·pull에서
  // 다시 올리지 않으므로 중복이 생기지 않는다.
  // 자동 실행(연결 직후 · 앱 실행 · 앱 복귀)과 "지금 동기화" 버튼이 같은 경로를 쓰며,
  // googlePushInFlight 플래그로 두 번 겹쳐 불려도 POST가 겹치지 않게 한다.
  let googlePushInFlight = false;
  let googlePushPromise = null;

  function isGoogleLocalItemTrashed(data) {
    return !data || typeof data !== "object" || data.deletedAt != null || data.trashed === true || data.inTrash === true;
  }

  function pushMissingGoogleItems(token) {
    if (googlePushInFlight && googlePushPromise) return googlePushPromise;
    googlePushInFlight = true;
    googlePushPromise = (async () => {
      const calOn = isGcalSyncOn();
      const tasksOn = isGtasksSyncOn();
      let calCreated = 0, calFailed = 0, taskCreated = 0, taskFailed = 0;

      if (calOn) {
        const pending = readPrefix("ev:")
          .filter(({ data }) => !isGoogleLocalItemTrashed(data) && !data.gcalId && String(data.title || "").trim())
          .sort((a, b) => {
            const da = `${a.data.startDate || ""} ${a.data.startTime || "00:00"}`;
            const db = `${b.data.startDate || ""} ${b.data.startTime || "00:00"}`;
            if (da !== db) return da < db ? -1 : 1;
            return (a.data.createdAt || 0) - (b.data.createdAt || 0);
          });
        for (const { key } of pending) {
          // POST 직전에 다시 읽어 확인: 그 사이 저장 푸시나 다른 실행이 gcalId를 달아 뒀으면 건너뛴다.
          let fresh = null;
          try { fresh = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { fresh = null; }
          if (!fresh || isGoogleLocalItemTrashed(fresh) || fresh.gcalId) continue;
          try {
            const ok = await gcalCreateEvent(key.slice(3), token); // 성공 시 같은 로컬 항목에 gcalId를 즉시 저장
            if (ok) calCreated += 1;
            else { calFailed += 1; console.warn("[gcal] 기존 일정 업로드 실패", key); }
          } catch (err) {
            if (err && err.unauthorized) throw err;
            calFailed += 1;
            console.warn("[gcal] 기존 일정 업로드 오류", key, err && err.message);
          }
        }
      }

      if (tasksOn) {
        const pending = readPrefix("todo:")
          .filter(({ data }) => !isGoogleLocalItemTrashed(data) && !data.gtaskId && String(data.title || "").trim())
          .sort((a, b) => (a.data.createdAt || 0) - (b.data.createdAt || 0));
        for (const { key } of pending) {
          let fresh = null;
          try { fresh = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { fresh = null; }
          if (!fresh || isGoogleLocalItemTrashed(fresh) || fresh.gtaskId) continue;
          try {
            const ok = await gtaskCreateTodo(key.slice(5), token); // 성공 시 같은 로컬 항목에 gtaskId를 즉시 저장
            if (ok) taskCreated += 1;
            else { taskFailed += 1; console.warn("[gtasks] 기존 할 일 업로드 실패", key); }
          } catch (err) {
            if (err && err.unauthorized) throw err;
            taskFailed += 1;
            console.warn("[gtasks] 기존 할 일 업로드 오류", key, err && err.message);
          }
        }
      }

      return { calOn, tasksOn, calCreated, calFailed, taskCreated, taskFailed };
    })().finally(() => {
      googlePushInFlight = false;
      googlePushPromise = null;
    });
    return googlePushPromise;
  }

  // ===== v2.1.9: 자동 양방향 동기화(push → pull) =====
  // 팝업 없이 조용히: 기존 항목을 올리고(push) 바로 이어서 Google의 변경(완료 표시·되돌림·제목·메모·날짜 등)을
  // 가져온다(pull). 실패해도 다음 복귀·주기 실행·"지금 동기화"에서 다시 시도한다.
  // 자동 실행은 직전 자동 동기화에서 60초가 지나야 다시 돈다(단, OAuth 연결 직후 "login"은 즉시 1회 허용).
  // v2.1.17: 캐시 토큰(약 1시간)이 만료돼도 '상시 연결됨'(Cloudflare Worker 세션)이면 getGoogleBgTokenAsync()로
  //   팝업 없이 새 access token을 받아 push→pull까지 끝까지 진행한다. (전에는 getValidGdriveToken()이 없으면 바로
  //   null을 반환해 1시간 뒤부터 자동 동기화가 멈췄다 — Google 캘린더에 일정이 안 보이던 원인)
  // googleSyncInFlight: 자동 동기화 전체(push+pull+토큰 갱신) 겹침 방지, googlePullInFlight: pull 자체 겹침 방지.
  const GOOGLE_AUTO_SYNC_INTERVAL_MS = 60 * 1000;
  let googleSyncInFlight = false;
  let googleSyncPromise = null;
  let googleAutoSyncLastAt = 0;
  let lastGoogleAutoSyncStats = null;

  function autoSyncGoogle(reason) {
    if (googleSyncInFlight && googleSyncPromise) return googleSyncPromise;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return Promise.resolve(null);
    if (!isGcalSyncOn() && !isGtasksSyncOn()) return Promise.resolve(null);
    if (localStorage.getItem("cfg:gdriveConnected") !== "1") return Promise.resolve(null);
    const nowMs = Date.now();
    if (reason !== "login" && nowMs - googleAutoSyncLastAt < GOOGLE_AUTO_SYNC_INTERVAL_MS) return Promise.resolve(null);
    googleAutoSyncLastAt = nowMs;
    googleSyncInFlight = true;
    googleSyncPromise = (async () => {
      try {
        // 1) 유효한 캐시 토큰이 있으면 그대로, 없으면 Worker로 조용히 갱신(팝업 없음).
        let token = getValidGdriveToken() || await getGoogleBgTokenAsync();
        if (!token) {
          // 상시 연결이 아니거나 Worker 갱신마저 실패(세션 폐기·오프라인) — 팝업 없이 상태 표시만 갱신
          try { updateGdriveUI(); } catch (_) {}
          if (reason !== "login") console.info(`[google] 자동 동기화(${reason}) — 사용할 수 있는 토큰 없음`);
          return null;
        }
        let push, res;
        try {
          push = await pushMissingGoogleItems(token);
          res = await pullGoogleSync(token, { auto: true });
        } catch (err) {
          if (!(err && err.unauthorized)) throw err;
          // 2) 만료 시각은 남았는데 Google이 401을 준 경우: 캐시 토큰을 비우고 상시 연결이면 한 번만 새로 받아 재시도.
          clearGdriveTokenCache();
          const fresh = await getGoogleBgTokenAsync();
          if (!fresh) throw err;
          token = fresh;
          push = await pushMissingGoogleItems(token);
          res = await pullGoogleSync(token, { auto: true });
        }
        lastGoogleAutoSyncStats = { reason, at: Date.now(), push, pull: res };
        const parts = [];
        if (push && push.calCreated) parts.push(`캘린더 +${push.calCreated}건 업로드`);
        if (push && push.taskCreated) parts.push(`할 일 +${push.taskCreated}건 업로드`);
        // v2.1.18: 사라진 gcalId/gtaskId를 404 등으로 확인해 다시 올린 건수
        if (res && res.calReuploaded) parts.push(`캘린더 +${res.calReuploaded}건 복구 업로드`);
        if (res && res.taskReuploaded) parts.push(`할 일 +${res.taskReuploaded}건 복구 업로드`);
        if (res && res.doneCompleted) parts.push(`완료 처리 +${res.doneCompleted}`);
        if (res && res.doneReopened) parts.push(`완료 해제 ${res.doneReopened}`);
        if (res && res.calAdded) parts.push(`캘린더 새 일정 +${res.calAdded}`);
        if (res && res.calUpdated) parts.push(`캘린더 변경 ${res.calUpdated}`);
        if (res && res.taskAdded) parts.push(`할 일 새 항목 +${res.taskAdded}`);
        if (res && res.taskUpdated) parts.push(`할 일 변경 ${res.taskUpdated}`);
        // v2.1.18: pull 0건인데 앱 일정이 확인되지 않을 때(다른 계정·숨긴 캘린더 등) 친절한 진단 한 줄
        if (res && res.calDiag) parts.push(res.calDiag);
        if (parts.length) {
          console.info(`[google] 자동 동기화(${reason}) — ${parts.join(" · ")}`);
          try { gStatus(`자동 동기화됨 ${pad(new Date().getHours())}:${pad(new Date().getMinutes())} — ${parts.join(" · ")}`); } catch (_) {}
        }
        if (res && res.errors && res.errors.length) console.warn(`[google] 자동 동기화 일부 실패(${reason})`, res.errors[0]);
        return { push, pull: res };
      } catch (err) {
        if (err && err.unauthorized) {
          clearGdriveTokenCache(); // 401: 캐시 토큰만 비우고 조용히 종료(팝업 없음)
          try { updateGdriveUI(); } catch (_) {}
        } else {
          console.warn(`[google] 자동 동기화 실패(${reason})`, err && err.message);
        }
        return null;
      } finally {
        googleSyncInFlight = false;
        googleSyncPromise = null;
      }
    })();
    return googleSyncPromise;
  }

  let googlePullInFlight = false;
  let googlePullPromise = null;

  function pullGoogleSync(token, opts = {}) {
    if (googlePullInFlight && googlePullPromise) return googlePullPromise;
    googlePullInFlight = true;
    googlePullPromise = (async () => {
      let calStats = { count: 0, added: 0, updated: 0, skipped: 0, changed: false, seenIds: new Set(), complete: false };
      let taskStats = { count: 0, added: 0, updated: 0, skipped: 0, doneCompleted: 0, doneReopened: 0, changed: false, seenIds: new Set(), complete: false };
      const errors = [];
      if (isGcalSyncOn()) {
        try { calStats = await pullGoogleCalendarEvents(token); }
        catch (err) { if (err && err.unauthorized) throw err; errors.push(err.message || "캘린더 동기화에 실패했어요"); }
      }
      if (isGtasksSyncOn()) {
        try { taskStats = await pullGoogleTasks(token); }
        catch (err) { if (err && err.unauthorized) throw err; errors.push(err.message || "할 일 동기화에 실패했어요"); }
      }
      // v2.1.18: pull 목록에 없지만 gcalId/gtaskId 가 남은 항목을 개별 GET으로 확인해,
      // 정말 사라진 ID(404/410/cancelled/deleted)만 안전하게 재업로드한다.
      // googlePullInFlight 락 안에서 실행되므로 동시 호출이 같은 항목을 두 번 POST 하지 않는다.
      let reconcile = null;
      const needCalReconcile = isGcalSyncOn() && !!calStats.complete && calStats.seenIds instanceof Set;
      const needTaskReconcile = isGtasksSyncOn() && !!taskStats.complete && taskStats.seenIds instanceof Set;
      if (needCalReconcile || needTaskReconcile) {
        try {
          reconcile = await reconcileStaleGoogleLinks(token, calStats, taskStats);
        } catch (err) {
          if (err && err.unauthorized) throw err; // 401 → 상위 토큰 갱신/중단 흐름
          errors.push((err && err.message) || "Google 연동 복구에 실패했어요");
        }
      }
      const calChanged = !!calStats.changed;
      const taskChanged = !!taskStats.changed;
      const reuploadedChanged = !!(reconcile && (reconcile.calReuploaded > 0 || reconcile.taskReuploaded > 0));
      const changed = calChanged || taskChanged;
      // v2.1.9: 실제로 추가·변경된 종류만 다시 그린다(스크롤·입력 중 화면 깜빡임 방지)
      if (calChanged) renderCalendarAll();
      if (taskChanged) renderTodos();
      if (changed || reuploadedChanged || !opts.auto) { updateSyncUI(); updateGoogleSyncUI(); }
      // v2.1.18 진단: pull 결과 캘린더 0건인데 앱에는 일정이 남아 있고, reconcile 후에도 확인된 건이 부족하면
      // (200으로 살아있는 이벤트가 다른 날짜·숨긴 캘린더에 있거나, 다른 Google 계정일 수 있음) 상태줄에 알린다.
      let calDiag = "";
      if (reconcile && isGcalSyncOn() && calStats.complete && calStats.count === 0) {
        const localN = reconcile.calLocalTotal || 0;
        const confirmedN = Math.min(localN, (reconcile.calConfirmedSeen || 0) + (reconcile.calReuploaded || 0));
        if (localN > 0 && confirmedN < localN) {
          calDiag = `앱 일정 ${localN}건 중 ${confirmedN}건만 확인됨 — 다른 Google 계정인지 확인`;
        }
      }
      // v2.1.12: 여기서 Drive 백업(scheduleAutoGdriveBackup)을 자동 예약하지 않는다.
      // 캘린더·할 일 pull 과 Drive 백업 덮어쓰기를 분리 — 빈 기기가 백업을 지우는 사고의 원인이었다.
      return {
        cal: calStats.count, tasks: taskStats.count, calOn: isGcalSyncOn(), tasksOn: isGtasksSyncOn(), errors,
        calAdded: calStats.added || 0, calUpdated: calStats.updated || 0, calSkipped: calStats.skipped || 0, calChanged,
        taskAdded: taskStats.added || 0, taskUpdated: taskStats.updated || 0, taskSkipped: taskStats.skipped || 0, taskChanged,
        doneCompleted: taskStats.doneCompleted || 0, doneReopened: taskStats.doneReopened || 0,
        // v2.1.18: 오래된 연동 ID 복구 결과
        calReuploaded: reconcile ? reconcile.calReuploaded : 0,
        taskReuploaded: reconcile ? reconcile.taskReuploaded : 0,
        calStale: reconcile ? reconcile.calStale : 0,
        taskStale: reconcile ? reconcile.taskStale : 0,
        calKeptAlive: reconcile ? reconcile.calKeptAlive : 0,
        taskKeptAlive: reconcile ? reconcile.taskKeptAlive : 0,
        calLocalTotal: reconcile ? reconcile.calLocalTotal : 0,
        calDiag,
        reuploaded: reuploadedChanged,
        changed, unchanged: !changed
      };
    })().finally(() => {
      googlePullInFlight = false;
      googlePullPromise = null;
    });
    return googlePullPromise;
  }

  // ---- Sync sheet controls (계정 · 백업) ----
  const gcalSyncToggle = document.getElementById("gcalSyncToggle");
  if (gcalSyncToggle) gcalSyncToggle.addEventListener("click", () => {
    const next = !isGcalSyncOn();
    localStorage.setItem("cfg:gcalSync", next ? "1" : "0");
    updateGoogleSyncUI();
    triggerHaptic(10);
    gStatus(next ? "Google 캘린더 연동을 켰어요" : "Google 캘린더 연동을 껐어요");
  });

  const gtasksSyncToggle = document.getElementById("gtasksSyncToggle");
  if (gtasksSyncToggle) gtasksSyncToggle.addEventListener("click", () => {
    const next = !isGtasksSyncOn();
    localStorage.setItem("cfg:gtasksSync", next ? "1" : "0");
    updateGoogleSyncUI();
    triggerHaptic(10);
    gStatus(next ? "Google Tasks 연동을 켰어요" : "Google Tasks 연동을 껐어요");
  });

  const googlePullSyncBtn = document.getElementById("googlePullSyncBtn");
  if (googlePullSyncBtn) googlePullSyncBtn.addEventListener("click", async () => {
    if (googlePullSyncBtn.disabled) return;
    googlePullSyncBtn.disabled = true;
    try {
      gStatus("Google 계정 확인 중…");
      const token = await ensureGdriveToken(); // explicit click → may show consent once for the cal-tasks-v1 grant
      updateGdriveUI();
      gStatus("Google 동기화 중…");
      const push = await pushMissingGoogleItems(token); // v2.1.8: 기존 로컬 일정·할 일을 Google로 먼저 올림
      const res = await pullGoogleSync(token);
      let backedUp = false;
      let backupNote = "";
      if (isGdriveAutoOn()) {
        // v2.1.12: 이 백업은 자동 백업으로 취급되어 개수 보호(backup-guard)를 거친다.
        // 보호로 멈추면 조용히 삼키지 않고 상태줄에 알린다.
        try { await uploadGdriveBackup(token); backedUp = true; }
        catch (err) {
          if (err && err.unauthorized) throw err;
          backupNote = err && err.code === "backup-guard" ? "Drive 백업 건너뜀" : "Drive 백업 실패";
          console.warn("[gdrive] 동기화 후 백업 건너뜀:", err && err.message);
        }
      }
      const uploads = [];
      if (push.calOn && push.calCreated > 0) uploads.push(`캘린더 +${push.calCreated}건 업로드`);
      if (push.tasksOn && push.taskCreated > 0) uploads.push(`할 일 +${push.taskCreated}건 업로드`);
      // v2.1.18: 사라진 연동 ID를 확인해 다시 올린 건수도 투명하게 표시
      if (res.calReuploaded > 0) uploads.push(`캘린더 +${res.calReuploaded}건 복구 업로드`);
      if (res.taskReuploaded > 0) uploads.push(`할 일 +${res.taskReuploaded}건 복구 업로드`);
      const uploadPrefix = uploads.length ? `${uploads.join(" · ")} · ` : "";
      const calPart = res.calOn ? `캘린더 ${res.cal}건` : "캘린더 꺼짐";
      const taskPart = res.tasksOn ? `할 일 ${res.tasks}건` : "Tasks 꺼짐";
      // v2.1.9: Google에서 완료/되돌림한 건수를 상태줄에 표시
      const doneParts = [];
      if (res.doneCompleted > 0) doneParts.push(`완료 ${res.doneCompleted}건 반영`);
      if (res.doneReopened > 0) doneParts.push(`완료 해제 ${res.doneReopened}건 반영`);
      const doneSuffix = doneParts.length ? ` (${doneParts.join(" · ")})` : "";
      const pushErrors = [];
      if (push.calOn && push.calFailed > 0) pushErrors.push(`캘린더 ${push.calFailed}건 업로드 실패`);
      if (push.tasksOn && push.taskFailed > 0) pushErrors.push(`할 일 ${push.taskFailed}건 업로드 실패`);
      const allErrors = pushErrors.concat(res.errors || []);
      const diagSuffix = res.calDiag ? ` · ${res.calDiag}` : "";
      if (allErrors.length) {
        gStatus(`${uploadPrefix}${calPart} · ${taskPart} — ${allErrors[0]}${diagSuffix}`);
      } else {
        gStatus(`${uploadPrefix}${calPart} · ${taskPart}${doneSuffix} 동기화됨${backedUp ? " · Drive 백업 완료" : (backupNote ? ` · ${backupNote}` : "")}${diagSuffix}`);
        if (backedUp) cloudAutoBackup(); // v2.2.0: 동기화 후 백업도 Cloudflare에 이중 저장
        triggerHaptic(18);
        const reuploadCount = (res.calReuploaded || 0) + (res.taskReuploaded || 0);
        showToast(reuploadCount > 0 ? `사라진 Google 연동 ${reuploadCount}건을 복구해 다시 올렸어요`
          : (uploads.length ? "기존 항목을 Google에 올리고 동기화를 마쳤어요"
          : (res.doneCompleted > 0 ? `Google에서 완료한 할 일 ${res.doneCompleted}건을 반영했어요` : "Google 동기화를 마쳤어요")));
      }
      updateGdriveUI();
    } catch (err) {
      if (err && err.unauthorized) {
        clearGdriveTokenCache();
        gStatus("Google 로그인이 만료됐어요. 다시 눌러 주세요.");
      } else {
        gStatus(err.message || "Google 동기화에 실패했어요");
      }
    } finally {
      googlePullSyncBtn.disabled = false;
    }
  });

  // Restore a cached token on page load (so returning within ~1h keeps auto-saving seamlessly).
  consumeGdriveSessionFromHash(); // v2.1.7: Worker 팝업 콜백 해시(#gdrive_session=…) 회수
  restoreGdriveTokenCache();
  updateGdriveAutoUI();
  updateGoogleSyncUI();
  updateGdriveUI();
  // v2.1.17: 상시 연결(Worker 세션)이면 캐시 토큰이 만료돼 있어도 autoSyncGoogle이 조용히 갱신해
  // push→pull까지 진행한다(팝업 없음). 연결 전이거나 토큰이 없으면 autoSyncGoogle이 바로 빠져나온다.
  autoSyncGoogle("app-load");
  // 5분마다 조용히 양방향 동기화(push→pull)한다(화면이 보일 때·연결돼 있을 때만).
  setInterval(() => {
    if (document.visibilityState !== "visible") return;
    autoSyncGoogle("interval");
  }, 5 * 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    autoSyncGoogle("resume"); // v2.1.9: 앱 복귀 시(직전 자동 동기화 60초 경과 후) push→pull
  });

  // v2.1.2: 상태바/theme-color 메타 동기화 — 수조(liquid)·기본(mono)·베리(berry)·민트 초코(mintchoco)·수박(rosegreen)은 순백 #FFFFFF, 레트로는 기존 레트로 톤(#f3f6fc) 유지
  const THEME_COLOR_BY_THEME = { liquid: "#FFFFFF", mono: "#FFFFFF", berry: "#FFFFFF", mintchoco: "#FFFFFF", rosegreen: "#FFFFFF", retro: "#f3f6fc" };
  // v2.1.15: 테마 6종 — 기본(mono) · 수조(liquid) · 베리(berry, 핑크 #F4569B/#FECBEA) · 민트 초코(mintchoco, 민트 #6CCCB1 · 초코 #473007 · 크림 #F6F8ED) · 수박(rosegreen, 로즈 블러시 #FE8991 · 헌터 그린 #00471F) · 레트로(retro)
  function normalizeTheme(theme) {
    if (theme === "retro") return "retro";
    if (theme === "mono") return "mono";
    if (theme === "berry") return "berry";
    if (theme === "mintchoco") return "mintchoco";
    if (theme === "rosegreen") return "rosegreen";
    return "liquid";
  }
  function syncThemeColorMeta(theme) {
    const th = normalizeTheme(theme);
    try {
      const m = document.querySelector('meta[name="theme-color"]');
      if (m) m.setAttribute("content", THEME_COLOR_BY_THEME[th]);
    } catch (_) {}
  }
  function applyTheme(theme) {
    const th = normalizeTheme(theme);
    const root = document.documentElement;
    const prevTheme = root.getAttribute("data-theme");
    root.setAttribute("data-theme", th);
    // v2.1.25: 테마가 실제로 바뀔 때만 새 배경 베일이 부드럽게 걷히는 크로스페이드 (테마 색값은 그대로)
    let reduceMotion = false;
    try { reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (_) {}
    if (prevTheme && prevTheme !== th && !reduceMotion) {
      root.classList.remove("theme-fade");
      void root.offsetWidth;
      root.classList.add("theme-fade");
      clearTimeout(applyTheme._fadeTimer);
      applyTheme._fadeTimer = setTimeout(() => root.classList.remove("theme-fade"), 300);
    }
    try { localStorage.setItem("cfg:theme", th); } catch (_) {}
    document.querySelectorAll("[data-theme-opt]").forEach((b) => {
      const on = b.dataset.themeOpt === th;
      b.classList.toggle("selected", on);
      b.setAttribute("aria-checked", String(on));
    });
    syncThemeColorMeta(th);
    return th;
  }
  const THEME_TOAST_TEXT = { liquid: "수조 테마를 적용했어요", mono: "기본 테마를 적용했어요", berry: "베리 테마를 적용했어요", mintchoco: "민트 초코 테마를 적용했어요", rosegreen: "수박 테마를 적용했어요", retro: "레트로 테마를 적용했어요" };

  // Initial render
  normalizeDiaryStorage(); // v2.0.10: 옛 다중 신호등 데이터를 하루 1개로 정리
  purgeExpiredTrash();
  updateGdriveAutoUI();
  loadDiaryDate(todayKey);
  renderCalendarAll();
  renderTodos();
  renderDiary();
  renderNotes();
  updateTrashBadge();
  updateCalNavLabels();
  syncDdaySortUI();
  updateSyncUI(false);

  let savedTab = "calendar";
  try {
    const t = sessionStorage.getItem("activeTab");
    if (t && TAB_ORDER.includes(t)) savedTab = t;
  } catch (_) {}
  switchTab(savedTab);
  setDiaryView(diaryView);
  refreshHapticOverlays();

  // ===== v2.0.0 Theme (수조 liquid / 기본 mono / Retro) + Week Timeline (IMG_0891) =====
  try {
    const savedTheme = normalizeTheme(localStorage.getItem("cfg:theme") || "liquid");
    document.documentElement.setAttribute("data-theme", savedTheme);
    document.querySelectorAll("[data-theme-opt]").forEach((b) => {
      const on = b.dataset.themeOpt === savedTheme;
      b.classList.toggle("selected", on);
      b.setAttribute("aria-checked", String(on));
    });
    syncThemeColorMeta(savedTheme);
  } catch (_) {}

  document.querySelectorAll("[data-theme-opt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (isTapGuardBlocking()) return; // v2.1.21: 설정 목록 스크롤 드래그 끝의 클릭 무시
      iosHapticPulse(); // v2.1.21: .theme-card 햅틱 오버레이 제거(스크롤 우선) → 탭 햅틱 대체 경로
      const th = applyTheme(btn.dataset.themeOpt);
      triggerHaptic(10);
      showToast(THEME_TOAST_TEXT[th] || THEME_TOAST_TEXT.liquid);
    });
  });

  // ===== v2.1.17: 폰트 선택 (기본 SUIT + 손글씨 7종) =====
  // html[data-font] + CSS 변수 --font 로 앱 전체(버튼·입력칸·시트 포함)에 적용되고 cfg:font 에 저장된다.
  // SUIT는 속성 없음(= suit) — 기존 좁은 자간 그대로, 손글씨 7종은 CSS에서 자간을 풀어 준다.
  // v2.1.20: 가나다 순 → 영문(SUIT) (표준 한국어 localeCompare("ko") 순서). 온글잎 류류체는 삭제.
  const FONT_OPTIONS = [
    { id: "polfairness", name: "그리운 경찰공평체" },
    { id: "mongtori", name: "그리운 몽토리체" },
    { id: "sejonggeulggot", name: "세종글꽃체" },
    { id: "omyu", name: "오뮤 다예쁨체" },
    { id: "parkdahyun", name: "온글잎 박다현체" },
    { id: "corncorn", name: "온글잎 콘콘체" },
    { id: "rixwatermelon", name: "Rix X 수박양" },
    { id: "suit", name: "SUIT" }
  ];
  const FONT_STORAGE_KEY = "cfg:font";
  function applyFont(fontId) {
    // v2.1.20: 삭제된 폰트(예: 저장된 "ryuryu")나 알 수 없는 값은 안전하게 기본 "suit"로 fallback
    const id = FONT_OPTIONS.some((f) => f.id === fontId) ? fontId : "suit";
    if (id === "suit") document.documentElement.removeAttribute("data-font");
    else document.documentElement.setAttribute("data-font", id);
    try { localStorage.setItem(FONT_STORAGE_KEY, id); } catch (_) {}
    document.querySelectorAll("[data-font-opt]").forEach((b) => {
      const on = b.dataset.fontOpt === id;
      b.classList.toggle("selected", on);
      b.setAttribute("aria-checked", String(on));
    });
    const chosen = FONT_OPTIONS.find((f) => f.id === id) || FONT_OPTIONS[0];
    // v2.2.1: 설정 '폰트' 카드의 현재 폰트 이름도 즉시 갱신(텍스트 + 그 폰트의 글꼴 클래스)
    const cur = document.getElementById("fontCurrentName");
    if (cur) {
      cur.textContent = chosen.name;
      FONT_OPTIONS.forEach((o) => cur.classList.remove(`font-face-${o.id}`));
      cur.classList.add(`font-face-${chosen.id}`);
    }
    return chosen;
  }
  document.querySelectorAll(".font-option-check").forEach((el) => { el.innerHTML = ICONS.check; });
  try { applyFont(localStorage.getItem(FONT_STORAGE_KEY) || "suit"); } catch (_) { applyFont("suit"); }
  // v2.2.1: 설정 '폰트' 카드(변경) → 8종 폰트 선택 시트를 연다 (목록은 #fontSheet 안)
  const fontPickBtn = document.getElementById("fontPickBtn");
  if (fontPickBtn) fontPickBtn.addEventListener("click", () => {
    if (isTapGuardBlocking()) return; // 설정 목록 스크롤 드래그 끝의 클릭 무시
    iosHapticPulse(); // .font-card-btn 은 햅틱 오버레이에서 제외 → 탭 햅틱 대체 경로
    document.getElementById("fontSheet").classList.add("open");
    refreshHapticOverlays();
  });
  document.querySelectorAll("[data-font-opt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (isTapGuardBlocking()) return; // v2.1.21: 폰트 목록 스크롤 드래그 끝의 클릭 무시
      iosHapticPulse(); // v2.1.21: .font-option 햅틱 오버레이 제거(스크롤 우선) → 탭 햅틱 대체 경로
      const f = applyFont(btn.dataset.fontOpt);
      if (document.fonts && document.fonts.ready) { try { document.fonts.ready.catch(() => {}); } catch (_) {} }
      triggerHaptic(8);
      showToast(`${f.name} 폰트를 적용했어요`);
    });
  });

  // v2.0.4: Settings → 휴지통 sheet
  const sTrashBtn = document.getElementById("settingsOpenTrashBtn");
  if (sTrashBtn) sTrashBtn.addEventListener("click", () => {
    if (isTapGuardBlocking()) return; // v2.1.21: 설정 목록 스크롤 드래그 끝의 클릭 무시
    iosHapticPulse(); // v2.1.21: button.settings-row 햅틱 오버레이 제거 → 탭 햅틱 대체 경로
    purgeExpiredTrash();
    renderTrash();
    updateTrashBadge();
    document.getElementById("trashSheet").classList.add("open");
    refreshHapticOverlays();
  });

  document.getElementById("trashEmptyBtn").addEventListener("click", () => {
    const items = getTrashItems();
    if (!items.length) return;
    openConfirmDelete({
      title: "휴지통의 모든 항목을 영구 삭제할까요?",
      message: "모든 항목이 영구 삭제되며 되돌릴 수 없어요.",
      confirmText: "비우기",
      onConfirm: () => {
        items.forEach((it) => localStorage.removeItem(`trash:${it.id}`));
        renderTrash();
        updateTrashBadge();
        scheduleAutoGdriveBackup(); // v2.0.5: trash emptied
        triggerHaptic(14);
        showToast("휴지통을 비웠어요");
      }
    });
  });

  const PASTEL_PALETTE = [
    { bg: "rgba(47,124,246,0.12)", badge: "#2f7cf6", dot: "#2f7cf6" },
    { bg: "rgba(245,158,11,0.14)", badge: "#f59e0b", dot: "#f59e0b" },
    { bg: "rgba(20,184,154,0.13)", badge: "#14b89a", dot: "#14b89a" },
    { bg: "rgba(242,85,107,0.13)", badge: "#f2556b", dot: "#f2556b" },
    { bg: "rgba(124,92,255,0.13)", badge: "#7c5cff", dot: "#7c5cff" }
  ];

  // v2.1.24: 주(타임라인) 일정 사이 시간 간격 계산
  function hmToMinutes(hm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || "").trim());
    if (!m) return null;
    const h = Number(m[1]), mi = Number(m[2]);
    if (h > 24 || mi > 59 || (h === 24 && mi > 0)) return null;
    return h * 60 + mi;
  }
  function formatGapMinutes(mins) {
    const h = Math.floor(mins / 60), m = mins % 60;
    if (h && m) return `${h}시간 ${m}분`;
    if (h) return `${h}시간`;
    return `${m}분`;
  }

  function renderWeekView() {
    const all = getAllEvents();
    const [sy, sm, sd] = selectedDateKey.split("-").map(Number);
    const baseDt = new Date(sy, sm - 1, sd);
    const mondayOffset = (baseDt.getDay() + 6) % 7;
    const wkStart = new Date(sy, sm - 1, sd - mondayOffset);
    const labels = ["월", "화", "수", "목", "금", "토", "일"];

    const strip = document.getElementById("weekStrip");
    if (strip) {
      let html = "";
      for (let i = 0; i < 7; i++) {
        const dt = new Date(wkStart.getFullYear(), wkStart.getMonth(), wkStart.getDate() + i);
        const key = localDateKey(dt);
        const hol = holidayOf(key); // v2.2.0: 주 뷰 날짜 타일에도 공휴일 이름
        const cls = [
          "week-day-tile",
          key === selectedDateKey ? "selected" : "",
          i === 5 ? "sat" : "",
          i === 6 ? "sun" : "",
          hol ? "has-holiday" : ""
        ].filter(Boolean).join(" ");
        const wkAria = hol ? ` aria-label="${labels[i]} ${dt.getDate()}일 ${esc(hol.name)}" title="${esc(hol.name)}"` : "";
        html += `<button type="button" class="${cls}" data-wkday="${key}"${wkAria}>
          <span class="wd-label">${labels[i]}</span>
          <span class="wd-num">${dt.getDate()}</span>
          ${hol ? `<span class="wd-holiday">${esc(hol.label)}</span>` : ""}
        </button>`;
      }
      strip.innerHTML = html;
      strip.querySelectorAll("[data-wkday]").forEach((b) => {
        b.addEventListener("click", () => {
          if (isTapGuardBlocking()) return; // v2.0.5: scroll/drag gestures never select a date
          selectedDateKey = b.dataset.wkday;
          syncViewToSelected();
          renderCalendarAll();
          triggerHaptic(8);
        });
      });
    }

    // v2.0.8: expand repeating events across this week only
    const wkStartKey = localDateKey(wkStart);
    const wkEndKey = localDateKey(new Date(wkStart.getFullYear(), wkStart.getMonth(), wkStart.getDate() + 6));
    const weekAll = expandEventsInRange(all, wkStartKey, wkEndKey);
    const dayEvs = eventsOnDate(weekAll, selectedDateKey).sort((a, b) => (a.startTime || "99:99").localeCompare(b.startTime || "99:99"));
    document.getElementById("weekSummaryTitle").textContent = selectedDateKey === todayKey ? "오늘" : formatKoreanDate(selectedDateKey);
    document.getElementById("weekSummarySub").textContent = dayEvs.length ? `총 ${dayEvs.length}개의 일정이 있어요` : "예정된 일정이 없어요";

    const tl = document.getElementById("weekTimeline");
    if (!dayEvs.length) {
      tl.innerHTML = `<div class="empty-state glass" style="margin-top:6px;">이날 일정이 비어 있어요.<br>오른쪽 아래 + 버튼으로 추가해 보세요.</div>`;
      refreshHapticOverlays();
      return;
    }

    const nowHM = `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
    // v2.1.24: 일정과 일정 사이 빈 시간 간격을 시각화 — 실제 간격(분)에 비례하되 너무 길지 않게 높이를 제한한 'N시간 간격' 배지
    const rowsHtml = [];
    dayEvs.forEach((ev, idx) => {
      const p = PASTEL_PALETTE[idx % PASTEL_PALETTE.length];
      const tRange = ev.all_day ? "하루 종일" : (ev.startTime && ev.endTime ? `${ev.startTime} - ${ev.endTime}` : (ev.startTime || "시간 미정"));
      const isNow = selectedDateKey === todayKey && !ev.all_day && ev.startTime && ev.endTime && nowHM >= ev.startTime && nowHM <= ev.endTime;
      rowsHtml.push(`<div class="tl-row" data-tlparity="${idx % 2 === 0 ? "odd" : "even"}">
        <div class="tl-axis">
          <span class="tl-time">${esc(ev.all_day ? "종일" : (ev.startTime || "--:--"))}</span>
          ${isNow ? `<span class="tl-now-pill">지금</span>` : ""}
          <span class="tl-dots" style="color:${p.dot};"></span>
        </div>
        <div class="tl-card" style="background:${p.bg};" data-tlev="${esc(ev.event_id)}" data-src="${ev.source}">
          <div style="min-width:0;">
            <div class="tl-card-title">${esc(ev.title)}</div>
            <div class="tl-card-time">${esc(tRange)}${ev.location ? " · " + esc(ev.location) : ""}${ev.repeat && EVENT_REPEAT_LABEL[ev.repeat] ? " · " + EVENT_REPEAT_LABEL[ev.repeat] : ""}</div>
          </div>
        </div>
      </div>`);
      const next = dayEvs[idx + 1];
      if (next && !ev.all_day && !next.all_day) {
        const endMin = hmToMinutes(ev.endTime || ev.startTime);
        const nextMin = hmToMinutes(next.startTime);
        if (endMin != null && nextMin != null && nextMin > endMin) {
          const gapMin = nextMin - endMin;
          const gapH = Math.max(34, Math.min(96, Math.round(30 + Math.min(gapMin, 480) * 0.22)));
          rowsHtml.push(`<div class="tl-gap" style="--gap-h:${gapH}px">
            <div class="tl-gap-axis"><span class="tl-gap-line" aria-hidden="true"></span></div>
            <div class="tl-gap-body"><span class="tl-gap-pill">${esc(formatGapMinutes(gapMin))} 간격</span></div>
          </div>`);
        }
      }
    });
    tl.innerHTML = rowsHtml.join("");

    tl.querySelectorAll("[data-tlev]").forEach((card) => {
      card.addEventListener("click", () => {
        const ev = dayEvs.find((e) => e.event_id === card.dataset.tlev && e.source === card.dataset.src);
        if (ev) openEventSheet(ev);
      });
    });
    refreshHapticOverlays();
  }

  document.querySelectorAll("#calViewSeg .cal-view-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      calView = btn.dataset.calview;
      document.querySelectorAll("#calViewSeg .cal-view-btn").forEach((b) => b.classList.toggle("active", b === btn));
      document.getElementById("monthViewWrap").style.display = calView === "month" ? "block" : "none";
      document.getElementById("twoWeekWrap").style.display = calView === "twoweek" ? "block" : "none";
      document.getElementById("weekViewWrap").style.display = calView === "week" ? "block" : "none";
      if (calView === "twoweek") {
        twoWeekStartKey = weekStartKey(selectedDateKey);
        syncViewToSelected();
      } else if (calView === "week") {
        syncViewToSelected();
      }
      updateCalNavLabels();
      renderCalendarAll();
      // v2.1.25: 월 · 2주 · 주 보기를 바꿀 때 새 보기 요소가 물결처럼 떠오른다
      playRise(document.getElementById(calView === "month" ? "monthViewWrap" : calView === "twoweek" ? "twoWeekWrap" : "weekViewWrap"), 950);
      triggerHaptic(8);
    });
  });

  // Liquid Glass UI v4.0 pointer-origin optical press light bloom + dock rubbery edge stretch
  document.addEventListener("pointerdown", (e) => {
    const surface = e.target.closest(".glass, .dock, .sync-btn");
    if (!surface) return;
    const rect = surface.getBoundingClientRect();
    surface.style.setProperty("--px", `${((e.clientX - rect.left) / Math.max(rect.width, 1)) * 100}%`);
    surface.style.setProperty("--py", `${((e.clientY - rect.top) / Math.max(rect.height, 1)) * 100}%`);
    surface.style.setProperty("--bloom", "1");
    const clear = () => surface.style.setProperty("--bloom", "0");
    window.addEventListener("pointerup", clear, { once: true });
    window.addEventListener("pointercancel", clear, { once: true });
  }, { passive: true });

  // ===== v2.0.10: buttery dock lens motion =====
  // - Plain taps NEVER touch the lens transition (v2.0.9 disabled it on every pointerdown, so the lens
  //   snapped hard instead of gliding).
  // - The transition is switched off only once a real horizontal drag passes the 8px slop.
  // - pointermove is rAF-throttled and writes only transform (translate3d) so the lens stays on the GPU.
  // - Right-edge overshoot uses (rawIdx - 4) (was - 3, which over-stretched past the last tab).
  const dockEl = document.querySelector(".dock");
  if (dockEl) {
    const lens = document.getElementById("dockLens");
    const DOCK_DRAG_SLOP = 8;
    const dock = {
      pending: false, active: false, startX: 0, startY: 0, startIdx: 0, dockWidth: 1,
      dx: 0, raf: 0, pointerId: null, suppressClickUntil: 0
    };
    const lensX = (idx) => `translate3d(${idx * 100}%, 0, 0)`;
    // v2.1.17: 4탭 독(일정 · 할 일 · 일기 · 메모) — 탭 수는 TAB_ORDER.length(4)를 그대로 따른다
    const dockTabCount = () => Math.max(1, TAB_ORDER.length);
    const applyDockFrame = () => {
      dock.raf = 0;
      if (!dock.active) return;
      const dx = dock.dx;
      const count = dockTabCount();
      const lastIdx = count - 1;
      const tabW = dock.dockWidth / count;
      const rawIdx = dock.startIdx + dx / tabW;
      if (rawIdx < 0) {
        const pull = Math.max(-18, rawIdx * tabW * 0.24);
        dockEl.style.transform = `translate3d(${pull * 0.55}px, 0, 0) scaleX(${1 + Math.abs(pull) / 320})`;
        lens.style.transform = lensX(0);
      } else if (rawIdx > lastIdx) {
        const pull = Math.min(18, (rawIdx - lastIdx) * tabW * 0.24);
        dockEl.style.transform = `translate3d(${pull * 0.55}px, 0, 0) scaleX(${1 + Math.abs(pull) / 320})`;
        lens.style.transform = lensX(lastIdx);
      } else {
        dockEl.style.transform = "";
        lens.style.transform = lensX(rawIdx);
      }
    };
    const startDockDrag = () => {
      if (dock.active) return;
      dock.active = true;
      dockEl.classList.add("dragging");
      lens.style.transition = "none"; // only after the gesture is provably a drag
      triggerHaptic(8);
    };
    dockEl.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      dock.pending = true;
      dock.active = false;
      dock.pointerId = e.pointerId == null ? null : e.pointerId;
      dock.startX = e.clientX;
      dock.startY = e.clientY;
      dock.dx = 0;
      dock.startIdx = Math.max(0, TAB_ORDER.indexOf(activeTab));
      dock.dockWidth = dockEl.getBoundingClientRect().width || 1;
    }, { passive: true });
    window.addEventListener("pointermove", (e) => {
      if (!dock.pending && !dock.active) return;
      if (dock.pointerId !== null && e.pointerId !== dock.pointerId) return;
      const dx = e.clientX - dock.startX;
      const dy = e.clientY - dock.startY;
      if (!dock.active) {
        if (Math.abs(dx) < DOCK_DRAG_SLOP || Math.abs(dx) < Math.abs(dy)) return;
        startDockDrag();
      }
      dock.dx = dx;
      if (!dock.raf) dock.raf = requestAnimationFrame(applyDockFrame);
    }, { passive: true });
    const endDockDrag = (e) => {
      if (!dock.pending && !dock.active) return;
      const wasActive = dock.active;
      dock.pending = false;
      dock.active = false;
      dock.pointerId = null;
      if (dock.raf) { cancelAnimationFrame(dock.raf); dock.raf = 0; }
      if (!wasActive) return; // plain tap → let the button click glide the lens with the CSS transition untouched
      dock.suppressClickUntil = performance.now() + 380;
      dockEl.classList.remove("dragging");
      const dx = e && typeof e.clientX === "number" ? e.clientX - dock.startX : dock.dx;
      const count = dockTabCount();
      const tabW = dock.dockWidth / count;
      const curIdx = Math.max(0, TAB_ORDER.indexOf(activeTab));
      const targetIdx = Math.max(0, Math.min(count - 1, Math.round(dock.startIdx + dx / tabW)));
      lens.style.transition = ""; // restore the CSS var(--dur-sheet) glide before moving again
      if (Math.abs(dx) > 18 && targetIdx !== curIdx) {
        triggerHaptic(10);
        switchTab(TAB_ORDER[targetIdx]);
      } else {
        lens.style.transform = lensX(curIdx);
      }
      if (dockEl.style.transform) {
        dockEl.style.transition = "transform var(--dur-sheet) var(--ease-smooth)";
        dockEl.style.transform = "";
        setTimeout(() => { dockEl.style.transition = ""; }, 440);
      }
    };
    window.addEventListener("pointerup", endDockDrag, { passive: true });
    window.addEventListener("pointercancel", endDockDrag, { passive: true });
    // A drag that finished on the dock must not also fire the button click (which would re-switch tabs).
    dockEl.addEventListener("click", (e) => {
      if (performance.now() < dock.suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
    }, true);
  }

  // ===== v2.1.25: ‘지금 동기화’ 아이콘 감속 회전 (Tiny Motions #22 Refresh) =====
  document.addEventListener("click", (e) => {
    const btn = e.target && e.target.closest ? e.target.closest(".sync-now-btn") : null;
    if (!btn) return;
    const ic = btn.querySelector("svg");
    if (!ic) return;
    ic.classList.remove("spin-fx");
    void ic.getBoundingClientRect();
    ic.classList.add("spin-fx");
    ic.addEventListener("animationend", () => ic.classList.remove("spin-fx"), { once: true });
  });
})();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      try { reg.update(); } catch (_) {}
      // v2.0.11: 앱을 다시 열 때마다 새 sw.js를 확인해 network-first 정책이 빠르게 반영되게 한다
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') { try { reg.update(); } catch (_) {} }
      });
    }).catch(() => {});
  });
}
