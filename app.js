const SUPABASE_URL = "https://ixlborrpajsbkrqbwypr.supabase.co";
const SUPABASE_KEY = "sb_publishable_UCnW3AtfYYNe6tcLO8e1qw_MkriuN8X";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const PARTNER_PALETTE = [
  { bg: "#dbeafe", fg: "#1e40af", border: "#93c5fd" },
  { bg: "#dcfce7", fg: "#166534", border: "#86efac" },
  { bg: "#fef3c7", fg: "#92400e", border: "#fcd34d" },
  { bg: "#fce7f3", fg: "#9d174d", border: "#f9a8d4" },
  { bg: "#ede9fe", fg: "#5b21b6", border: "#c4b5fd" },
  { bg: "#ffedd5", fg: "#9a3412", border: "#fdba74" },
  { bg: "#cffafe", fg: "#155e75", border: "#67e8f9" },
  { bg: "#f3e8ff", fg: "#6b21a8", border: "#d8b4fe" },
  { bg: "#ecfccb", fg: "#3f6212", border: "#bef264" },
  { bg: "#ffe4e6", fg: "#9f1239", border: "#fda4af" },
  { bg: "#e0e7ff", fg: "#3730a3", border: "#a5b4fc" },
  { bg: "#ccfbf1", fg: "#115e59", border: "#5eead4" },
  { bg: "#fef9c3", fg: "#854d0e", border: "#fde047" },
  { bg: "#fae8ff", fg: "#86198f", border: "#f0abfc" },
  { bg: "#e2e8f0", fg: "#334155", border: "#94a3b8" },
  { bg: "#fee2e2", fg: "#991b1b", border: "#fca5a5" },
];

const state = {
  tab: "available",
  search: "",
  sets: [],
  rentals: [],
  removeSets: [],
  removeLogs: [],
  partners: [],
  mesItems: [],
  editors: [],
  selectedSetIds: new Set(),
  bulkSetIds: [],
  user: null,
  editorName: "",
  isEditor: false,
  isAdmin: false,
  removeSubtab: "available",
  removeReturnLogId: null,
  remReturnCalYear: new Date().getFullYear(),
  remReturnCalMonth: new Date().getMonth(),
  ganapSets: [],
  ganapItems: [],
  ganapLoaded: false,
  ganapSelected: null,
  ganapEdit: false,
  ganapDraft: null,
  ganapDeletedIds: [],
  ganapFilter: { q: "", itemCode: "", itemName: "", itemSpec: "", l: "", m: "", s: "" },
  returnCalYear: new Date().getFullYear(),
  returnCalMonth: new Date().getMonth(),
  returnOutDate: "",
};

const $ = (id) => document.getElementById(id);

function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function diffDays(fromStr, toStr = todayStr()) {
  const a = new Date(fromStr + "T00:00:00");
  const b = new Date(toStr + "T00:00:00");
  return Math.floor((b - a) / 86400000);
}

function formatOutDate(r) {
  const d=String(r.out_date||"").slice(5); return r.out_label ? `${r.out_label} (${d})` : d;
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getPartnerColor(name) {
  const key = String(name || "").trim().toLowerCase();
  if (!key || key === "-") return null;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return PARTNER_PALETTE[(h >>> 0) % PARTNER_PALETTE.length];
}

function renderPartnerBadge(name) {
  const clean = String(name || "").trim();
  if (!clean || clean === "-") return "-";
  const c = getPartnerColor(clean);
  if (!c) return escapeHtml(clean);
  const safeAttr = escapeHtml(clean).replace(/'/g, "&#39;");
  return `<button type="button" class="partner-pill" style="background:${c.bg};color:${c.fg};border-color:${c.border}" onclick="filterByPartner('${safeAttr}')" title="이 거래처로 검색">${`<span class="partner-dot" style="background:${c.fg}"></span>`}${escapeHtml(clean)}</button>`;
}

window.filterByPartner = function (name) {
  const next = state.search.trim() === name ? "" : name;
  state.search = next;
  $("searchInput").value = next;
  render();
};

function cleanWorkerName(name) {
  return String(name || "").replace(/\[PHOTO:[^\]]+\]/g, "").replace(/\[NOPHOTO\]/g, "").trim();
}
function workerPhotoUrl(name) {
  const raw = String(name || "");
  if (raw.includes("[NOPHOTO]")) return "";
  const m = raw.match(/\[PHOTO:([^\]]+)\]/);
  if (m) return m[1];
  const clean = cleanWorkerName(raw);
  const row = (state.editors || []).find((e) => cleanWorkerName(e.name) === clean && !String(e.name || "").includes("[NOPHOTO]"));
  const m2 = row ? String(row.name || "").match(/\[PHOTO:([^\]]+)\]/) : null;
  return m2 ? m2[1] : "";
}
window._outPhotoRegistry = [];
window.showOutPhotos = function (idx) {
  const entry = window._outPhotoRegistry[idx];
  if (!entry) return;
  $("removeCompTitle").textContent = entry.title || "출고 사진";
  $("removeCompBody").innerHTML = `<div class="muted-text">출고 사진 ${entry.urls.length}장</div>` +
    entry.urls.map((u) => `<img src="${escapeHtml(u)}" style="width:100%;border-radius:8px;margin:4px 0 12px" />`).join("") +
    (entry.backType ? `<button type="button" class="btn btn-outline" style="width:100%" onclick="openStatPopup('${entry.backType}')">목록으로</button>` : "");
  openModal("removeCompModal");
};
function workerCell(name, outPhotoUrls, backType) {
  const clean = cleanWorkerName(name) || "-";
  const urls = (outPhotoUrls || []).filter(Boolean);
  if (!urls.length || clean === "-") return escapeHtml(clean);
  const idx = window._outPhotoRegistry.push({ urls, title: `출고 사진 · ${clean}`, backType: backType || "" }) - 1;
  return `<a class="worker-photo-link" href="#" onclick="showOutPhotos(${idx});return false;" title="출고 사진 보기">${escapeHtml(clean)}</a>`;
}
function defaultWorkerName() {
  if (state.editorName) return cleanWorkerName(state.editorName);
  const email = state.user?.email || "";
  return email ? email.split("@")[0] : "";
}

function formatUsageItem(it) {
  const code = String(it.code || "").trim() || "-";
  const name = String(it.name || "").trim() || "-";
  const spec = String(it.spec || "").trim() || "-";
  const qty = it.qty == null || it.qty === "" ? "-" : `${it.qty}개`;
  return `[${code}] ${name} / ${spec} / ${qty}`;
}

function formatUsageText(r) {
  const items = Array.isArray(r.usage_items) ? r.usage_items : [];
  if (items.length > 0) {
    return items.map((it) => formatUsageItem(it)).join(", ");
  }
  return r.usage_summary || "-";
}

async function fetchAllRows(table, orderCol) {
  const pageSize = 1000;
  let from = 0;
  let all = [];
  while (true) {
    const { data, error } = await sb
      .from(table)
      .select("*")
      .order(orderCol)
      .range(from, from + pageSize - 1);
    if (error) {
      console.error(table, error);
      break;
    }
    if (!data || data.length === 0) break;
    all = all.concat(data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

// Reusable custom autocomplete
function attachAutocomplete(inputEl, listEl, getSuggestions, onSelect) {
  let activeIdx = -1;
  let currentItems = [];

  function hide() {
    listEl.classList.add("hidden");
    listEl.innerHTML = "";
    activeIdx = -1;
    currentItems = [];
  }

  function show() {
    const q = inputEl.value.trim();
    currentItems = getSuggestions(q);
    if (!currentItems.length) {
      hide();
      return;
    }
    activeIdx = -1;
    listEl.innerHTML = currentItems
      .map(
        (it, i) => `<div class="ac-item" data-idx="${i}">
          <div class="ac-main">
            <span class="ac-title">${escapeHtml(it.label)}</span>
            ${it.sub ? `<span class="ac-sub">${escapeHtml(it.sub)}</span>` : ""}
          </div>
          ${it.tag ? `<span class="ac-tag">${escapeHtml(it.tag)}</span>` : ""}
        </div>`
      )
      .join("");
    listEl.classList.remove("hidden");
  }

  listEl.addEventListener("mousedown", (e) => {
    const itemEl = e.target.closest(".ac-item");
    if (!itemEl) return;
    e.preventDefault();
    const item = currentItems[Number(itemEl.dataset.idx)];
    if (item) {
      onSelect(item);
      hide();
    }
  });

  inputEl.addEventListener("input", show);
  inputEl.addEventListener("focus", show);
  inputEl.addEventListener("blur", () => setTimeout(hide, 120));
  inputEl.addEventListener("keydown", (e) => {
    if (listEl.classList.contains("hidden")) return;
    const els = listEl.querySelectorAll(".ac-item");
    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIdx = Math.min(activeIdx + 1, els.length - 1);
      els.forEach((el, i) => el.classList.toggle("active", i === activeIdx));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIdx = Math.max(activeIdx - 1, 0);
      els.forEach((el, i) => el.classList.toggle("active", i === activeIdx));
    } else if (e.key === "Enter" && activeIdx >= 0) {
      e.preventDefault();
      const item = currentItems[activeIdx];
      if (item) {
        onSelect(item);
        hide();
      }
    } else if (e.key === "Escape") {
      hide();
    }
  });
}

function getPartnerSuggestions(q) {
  const ql = q.toLowerCase();
  const seen = new Set();
  const out = [];

  // Recent rental / remove partners first
  const recentNames = [];
  for (const r of state.rentals) {
    if (r.partner_name) recentNames.push(r.partner_name.trim());
  }
  for (const l of state.removeLogs) {
    if (l.partner_name) recentNames.push(l.partner_name.trim());
  }
  for (const name of recentNames) {
    const k = name.toLowerCase();
    if (seen.has(k)) continue;
    if (!ql || k.includes(ql)) {
      seen.add(k);
      out.push({ value: name, label: name, sub: "최근 사용 거래처", tag: "최근" });
      if (out.length >= 6 && !ql) break;
    }
  }

  for (const p of state.partners) {
    const k = p.name.trim().toLowerCase();
    if (seen.has(k)) continue;
    if (
      !ql ||
      k.includes(ql) ||
      (p.code && p.code.toLowerCase().includes(ql)) ||
      (p.biz_type && p.biz_type.toLowerCase().includes(ql))
    ) {
      seen.add(k);
      out.push({
        value: p.name,
        label: p.name,
        sub: `${p.code || ""}${p.biz_type ? " · " + p.biz_type : ""}`,
        tag: "MES",
      });
      if (out.length >= 14) break;
    }
  }
  return out;
}

function getSearchSuggestions(q) {
  const ql = q.toLowerCase();
  const out = [];
  const seen = new Set();

  // 1. Partners in rentals + MES partners
  const partnerPool = new Set();
  for (const r of state.rentals) if (r.partner_name) partnerPool.add(r.partner_name.trim());
  for (const l of state.removeLogs) if (l.partner_name) partnerPool.add(l.partner_name.trim());
  for (const name of partnerPool) {
    if (!ql || name.toLowerCase().includes(ql)) {
      const k = "p:" + name.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ value: name, label: name, sub: "수불 이력 거래처", tag: "거래처" });
      }
    }
    if (out.length >= 5) break;
  }

  if (ql) {
    for (const p of state.partners) {
      if (p.name.toLowerCase().includes(ql)) {
        const k = "p:" + p.name.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ value: p.name, label: p.name, sub: p.biz_type || p.code, tag: "MES거래처" });
        }
      }
      if (out.length >= 9) break;
    }
  }

  // 2. Sets
  for (const s of state.sets) {
    if (!ql || s.name.toLowerCase().includes(ql)) {
      const k = "s:" + s.name.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ value: s.name, label: s.name, sub: s.note || "세트명", tag: "세트" });
      }
    }
    if (out.length >= 12) break;
  }

  // 3. Used items / MES items (사용량 자동완성)
  for (const r of state.rentals) {
    const items = Array.isArray(r.usage_items) ? r.usage_items : [];
    for (const it of items) {
      const nm = (it.name || "").trim();
      if (nm && (!ql || nm.toLowerCase().includes(ql) || (it.code || "").toLowerCase().includes(ql))) {
        const k = "u:" + nm.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ value: nm, label: nm, sub: `${it.code || ""} ${it.spec || ""}`.trim(), tag: "사용량" });
        }
      }
    }
  }

  if (ql) {
    for (const it of state.mesItems) {
      if (it.name.toLowerCase().includes(ql) || it.code.toLowerCase().includes(ql)) {
        const k = "u:" + it.name.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ value: it.name, label: it.name, sub: `${it.code} · ${it.category}`, tag: "MES품목" });
        }
      }
      if (out.length >= 16) break;
    }
  }

  return out.slice(0, 15);
}

function getMesItemSuggestions(q) {
  const ql = q.toLowerCase();
  const out = [];
  for (const it of state.mesItems) {
    if (
      !ql ||
      it.name.toLowerCase().includes(ql) ||
      it.code.toLowerCase().includes(ql) ||
      (it.specs && it.specs.toLowerCase().includes(ql))
    ) {
      out.push({
        value: it.name,
        label: it.name,
        sub: `${it.code}${it.specs ? " · " + it.specs.slice(0, 45) : ""}`,
        tag: it.category || "품목",
        raw: it,
      });
      if (out.length >= 15) break;
    }
  }
  return out;
}

function updateToolbarVisibility() {
  const isRemove = state.tab === "remove";
  const isGanap = state.tab === "ganap";
  document.querySelectorAll(".editor-only").forEach((el) => {
    const isSetOnly = el.classList.contains("set-tab-only");
    const isRemOnly = el.classList.contains("remove-tab-only");
    if (!state.isEditor) {
      el.classList.add("hidden");
    } else if (isSetOnly) {
      el.classList.toggle("hidden", isRemove || isGanap);
    } else if (isRemOnly) {
      el.classList.toggle("hidden", !isRemove);
    } else {
      el.classList.remove("hidden");
    }
  });
  document.querySelectorAll(".admin-only").forEach((el) => {
    el.classList.toggle("hidden", !state.isAdmin);
  });
}

async function refreshAuth() {
  const { data } = await sb.auth.getSession();
  state.user = data.session?.user ?? null;
  state.isEditor = false;
  state.isAdmin = false;
  state.editors = [];
  state.editorName = "";

  if (state.user) {
    const { data: wl } = await sb.from("editor_whitelist").select("*").order("created_at");
    if (wl) {
      state.editors = wl;
      const myRow = wl.find(
        (e) => e.email.toLowerCase() === (state.user.email || "").toLowerCase()
      );
      if (myRow) {
        state.isEditor = true;
        state.isAdmin = myRow.role === "admin";
        state.editorName = cleanWorkerName(myRow.name);
      }
    }
  }

  const badge = $("roleBadge");
  const btnAuth = $("btnAuth");

  if (!state.user) {
    badge.textContent = "읽기 전용";
    badge.className = "badge badge-readonly";
    btnAuth.textContent = "입력자 로그인";
    state.selectedSetIds.clear();
  } else if (state.isAdmin) {
    badge.textContent = `관리자 · ${(state.user.email === "rmagustjr@gmail.com" ? "Elon K" : state.user.email)}`;
    badge.className = "badge badge-admin";
    btnAuth.textContent = "로그아웃";
  } else if (state.isEditor) {
    badge.textContent = `입력 권한 · ${(state.user.email === "rmagustjr@gmail.com" ? "Elon K" : state.user.email)}`;
    badge.className = "badge badge-editor";
    btnAuth.textContent = "로그아웃";
  } else {
    badge.textContent = `읽기 전용 · ${(state.user.email === "rmagustjr@gmail.com" ? "Elon K" : state.user.email)}`;
    badge.className = "badge badge-warn";
    btnAuth.textContent = "로그아웃";
    state.selectedSetIds.clear();
  }

  const pi=$("profileImg"); const myRow2=state.user?state.editors.find(e=>e.email.toLowerCase()===(state.user.email||"").toLowerCase()):null; const myName=myRow2?String(myRow2.name||""):""; const my=myName.includes("[NOPHOTO]")?null:((myName.match(/\[PHOTO:([^\]]+)\]/)||[])[1]||(state.user&&["rmagustjr@gmail.com","alstjq6041@orthotech.co.kr"].includes(state.user.email)?"profile.jpg":null)); if(pi&&my) pi.src=my; if(pi) pi.style.display=my?"inline-block":"none";
  updateToolbarVisibility();
}

async function loadData() {
  try{const c=JSON.parse(localStorage.getItem("setCache")||"null");if(c&&!state.sets.length){state.sets=c.sets;state.rentals=c.rentals;state.removeSets=c.removeSets;state.removeLogs=c.removeLogs;render();}}catch(e){}
  $("loadingBar").classList.remove("hidden");
  const [setsRes, rentalsRes, remRes, remLogRes, mesItemsData] = await Promise.all([
    sb.from("sets").select("*").order("sort_order").order("name"),
    sb.from("rentals").select("*").order("out_date", { ascending: true }),
    sb.from("remove_sets").select("*").order("sort_order").order("name"),
    sb.from("remove_set_logs").select("*").order("tx_date", { ascending: false }).order("created_at", { ascending: false }),
    Promise.resolve(state.mesItems),
  ]);

  if (setsRes.error) console.error(setsRes.error);
  if (rentalsRes.error) console.error(rentalsRes.error);
  if (remRes.error) console.error(remRes.error);
  if (remLogRes.error) console.error(remLogRes.error);

  state.sets = setsRes.data || [];
  state.rentals = rentalsRes.data || [];
  state.removeSets = remRes.data || [];
  state.removeLogs = remLogRes.data || [];
  state.mesItems = mesItemsData || [];

  $("loadingBar").classList.add("hidden");
  try{localStorage.setItem("setCache",JSON.stringify({sets:state.sets,rentals:state.rentals,removeSets:state.removeSets,removeLogs:state.removeLogs}));}catch(e){}
  render();
  const rl=$("requesterList"); if(rl){const names=[...new Set([...['강미정', '금현석', '김경', '김경민', '김광태', '김대식', '김동우', '김민섭', '김상훈', '나연우', '남민혁', '성민기', '성환영', '안효정', '여주현', '원유옥', '원유옥-1', '유성희', '이상용', '이원건', '이준희', '이현정', '이희원', '장의근', '장재준', '장현준', '장효진', '정은지', '정한솔', '정한솔', '조광준'],...state.rentals.map(r=>requesterOf(r.memo)).filter(x=>x&&x!=="-")])]; rl.innerHTML=names.map(n=>`<option value="${escapeHtml(n)}">`).join("");}
  if(!state.mesItems.length) fetchAllRows("mes_items","code").then(d=>state.mesItems=d||[]);
  if(!state.partners.length) fetchAllRows("partners","name").then(d=>state.partners=d||[]);
}

function getComputedViews() {
  const setMap = new Map(state.sets.map((s) => [s.id, s]));
  const activeRentals = state.rentals
    .filter((r) => !r.in_date)
    .map((r) => ({
      ...r,
      setName: setMap.get(r.set_id)?.name || "(삭제된 세트)",
      days: diffDays(r.out_date),
    }));

  const activeSetIds = new Set(activeRentals.map((r) => r.set_id));

  const lastHistoryBySet = new Map();
  const pastRentals = state.rentals
    .filter((r) => r.in_date)
    .map((r) => {
      const days = Math.max(0, diffDays(r.out_date, r.in_date));
      return {
        ...r,
        setName: setMap.get(r.set_id)?.name || "(삭제된 세트)",
        days,
        usageText: formatUsageText(r),
      };
    })
    .sort((a, b) => (b.in_date || "").localeCompare(a.in_date || "") || (b.out_date || "").localeCompare(a.out_date || ""));

  for (const h of pastRentals) {
    if (!lastHistoryBySet.has(h.set_id)) lastHistoryBySet.set(h.set_id, h);
  }

  const availableSets = state.sets
    .filter((s) => s.is_active && !activeSetIds.has(s.id))
    .map((s) => {
      const last = lastHistoryBySet.get(s.id);
      return {
        ...s,
        lastPartner: last ? last.partner_name : "-",
        lastInDate: last ? last.in_date : "-",
      };
    });

  const availIds = new Set(availableSets.map((s) => s.id));
  for (const id of [...state.selectedSetIds]) {
    if (!availIds.has(id)) state.selectedSetIds.delete(id);
  }

  const rentedList = [...activeRentals].sort((a, b) => a.out_date.localeCompare(b.out_date));
  const removeOverdue = state.removeLogs
    .filter((l) => l.tx_type === "OUT" && !l.in_date && diffDays(l.tx_date) >= 7)
    .map((l) => ({
      id: l.id, isRemove: true,
      setName: `${state.removeSets.find((x) => x.id === l.remove_set_id)?.name || "(삭제된 품목)"} (리무브)`,
      partner_name: l.partner_name, out_date: l.tx_date, out_worker: l.worker_name,
      days: diffDays(l.tx_date), memo: l.note,
    }));
  const overdueList = [...rentedList.filter((r) => r.days >= 7), ...removeOverdue]
    .sort((a, b) => String(a.out_date).localeCompare(String(b.out_date)));

  return { availableSets, rentedList, overdueList, pastRentals };
}

function getRemoveViews() {
  const remMap = new Map(state.removeSets.map((r) => [r.id, r]));
  const logs = state.removeLogs.map((l) => ({
    ...l,
    itemName: remMap.get(l.remove_set_id)?.name || "(삭제된 품목)",
  }));
  const activeOut = logs
    .filter((l) => l.tx_type === "OUT" && !l.in_date)
    .map((l) => ({ ...l, days: diffDays(l.tx_date) }))
    .sort((a, b) => a.tx_date.localeCompare(b.tx_date));
  const history = logs
    .filter((l) => l.tx_type === "IN" || (l.tx_type === "OUT" && l.in_date))
    .sort(
      (a, b) =>
        (b.in_date || b.tx_date || "").localeCompare(a.in_date || a.tx_date || "") ||
        (b.tx_date || "").localeCompare(a.tx_date || "")
    );
  const available = state.removeSets.filter((r) => (r.base_stock ?? 0) > 0);
  return { available, activeOut, history };
}

// ----------------------------------------------------------------
// 가납SET 관리 (mes_sets / mes_set_items)
// ----------------------------------------------------------------
async function ensureGanapLoaded(force = false) {
  if (state.ganapLoaded && !force) return;
  const [sets, items] = await Promise.all([
    fetchAllRows("mes_sets", "set_cd"),
    fetchAllRows("mes_set_items", "id"),
  ]);
  state.ganapSets = (sets || []).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.set_cd).localeCompare(String(b.set_cd)));
  state.ganapItems = items || [];
  state.ganapLoaded = true;
  populateGanapFilters();
}

function populateGanapFilters() {
  const uniq = (key) => Array.from(new Set(state.ganapSets.map((s) => String(s[key] || "").trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));
  const fill = (selId, values, placeholder) => {
    const el = $(selId);
    if (!el) return;
    const cur = el.value;
    el.innerHTML = `<option value="">${placeholder}</option>` + values.map((v) => `<option value="${escapeHtml(v).replace(/"/g, "&quot;")}">${escapeHtml(v)}</option>`).join("");
    el.value = values.includes(cur) ? cur : "";
  };
  fill("ganapLenL", uniq("len_l_nm"), "대분류 전체");
  fill("ganapLenM", uniq("len_m_nm"), "중분류 전체");
  fill("ganapLenS", uniq("len_s_nm"), "소분류 전체");
}

function ganapItemsOf(setCd) {
  return state.ganapItems
    .filter((it) => it.set_cd === setCd)
    .slice()
    .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0) || String(a.item_cd).localeCompare(String(b.item_cd)));
}

function filteredGanapSets() {
  const f = state.ganapFilter;
  let sets = state.ganapSets.filter((s) => {
    if (f.l && (s.len_l_nm || "") !== f.l) return false;
    if (f.m && (s.len_m_nm || "") !== f.m) return false;
    if (f.s && (s.len_s_nm || "") !== f.s) return false;
    const q = f.q.trim().toLowerCase();
    if (q && !String(s.set_cd || "").toLowerCase().includes(q) && !String(s.set_nm || "").toLowerCase().includes(q)) return false;
    return true;
  });
  const ic = f.itemCode.trim().toLowerCase();
  const inm = f.itemName.trim().toLowerCase();
  const isp = f.itemSpec.trim().toLowerCase();
  if (ic || inm || isp) {
    const match = new Set();
    for (const it of state.ganapItems) {
      if (ic && !String(it.item_cd || "").toLowerCase().includes(ic)) continue;
      if (inm && !String(it.item_nm || "").toLowerCase().includes(inm)) continue;
      if (isp && !String(it.item_size || "").toLowerCase().includes(isp)) continue;
      match.add(it.set_cd);
    }
    sets = sets.filter((s) => match.has(s.set_cd));
  }
  return sets;
}

function renderGanap() {
  if (state.tab !== "ganap") return;
  const rows = filteredGanapSets();
  $("ganapCount").textContent = `${rows.length}개 SET`;
  $("ganapSetBody").innerHTML = rows
    .map((s) => {
      const sel = s.set_cd === state.ganapSelected ? " ganap-selected" : "";
      const safe = escapeHtml(s.set_cd).replace(/'/g, "&#39;");
      return `<tr class="${sel}" onclick="selectGanapSet('${safe}')">
        <td><strong>${escapeHtml(s.set_cd)}</strong></td>
        <td>${escapeHtml(s.set_nm)}</td>
        <td>${escapeHtml(s.item_type_nm || s.item_type || "")}</td>
        <td>${escapeHtml(s.len_l_nm)}</td>
        <td>${escapeHtml(s.len_m_nm)}</td>
        <td>${escapeHtml(s.len_s_nm)}</td>
        <td>${escapeHtml(s.month_av_nm || s.month_av_count || "")}</td>
        <td>${s.prd_count ?? 0}</td>
      </tr>`;
    })
    .join("");
  $("ganapEmpty").classList.toggle("hidden", rows.length > 0);
  renderGanapDetail();
}

function renderGanapDetail() {
  const s = state.ganapSets.find((x) => x.set_cd === state.ganapSelected);
  $("ganapDetail").classList.toggle("hidden", !s);
  $("ganapDetailEmpty").classList.toggle("hidden", !!s);
  $("ganapDetailEmpty").textContent = state.ganapSets.length ? "왼쪽 목록에서 SET를 선택하세요." : "가납SET 데이터를 불러오는 중...";
  if (!s) return;

  const editing = !!state.ganapEdit && state.isEditor;
  $("ganapSetCd").value = s.set_cd;
  $("ganapSetNm").value = s.set_nm || "";
  $("ganapApplyDate").value = s.apply_date || "";
  $("ganapEndDate").value = s.end_date || "";
  $("ganapRemark").value = s.remark || "";
  ["ganapSetNm", "ganapApplyDate", "ganapEndDate", "ganapRemark"].forEach((id) => {
    $(id).readOnly = !editing;
  });
  $("ganapApplyDate").placeholder = editing ? "YYYY-MM-DD" : "";
  $("ganapEndDate").placeholder = editing ? "YYYY-MM-DD" : "";

  const viewerCanEdit = state.isEditor;
  $("btnGanapEdit").classList.toggle("hidden", !viewerCanEdit || editing);
  $("btnGanapDeleteSet").classList.toggle("hidden", !viewerCanEdit || editing);
  $("btnGanapSave").classList.toggle("hidden", !editing);
  $("btnGanapCancel").classList.toggle("hidden", !editing);
  $("btnGanapAddRow").classList.toggle("hidden", !editing);
  $("ganapDelTh").classList.toggle("hidden", !editing);

  const rows = editing && state.ganapDraft ? state.ganapDraft : ganapItemsOf(s.set_cd);
  const body = $("ganapItemBody");
  if (editing) {
    body.innerHTML = rows
      .map(
        (it, idx) => `<tr>
          <td style="width:52px"><input type="number" data-idx="${idx}" data-field="seq" value="${it.seq ?? idx}" /></td>
          <td><input type="text" data-idx="${idx}" data-field="item_cd" value="${escapeHtml(it.item_cd || "")}" /></td>
          <td><input type="text" data-idx="${idx}" data-field="item_nm" value="${escapeHtml(it.item_nm || "")}" /></td>
          <td><input type="text" data-idx="${idx}" data-field="item_size" value="${escapeHtml(it.item_size || "")}" /></td>
          <td style="width:56px"><input type="text" data-idx="${idx}" data-field="item_unit" value="${escapeHtml(it.item_unit || "")}" /></td>
          <td style="width:64px"><input type="number" data-idx="${idx}" data-field="ba_quant" value="${it.ba_quant ?? 0}" /></td>
          <td style="width:56px"><input type="text" data-idx="${idx}" data-field="expendable" value="${escapeHtml(it.expendable || "")}" /></td>
          <td style="width:46px"><button type="button" class="btn btn-sm btn-ghost" onclick="ganapRemoveRow(${idx})">&times;</button></td>
        </tr>`
      )
      .join("");
  } else {
    body.innerHTML = rows
      .map(
        (it, idx) => `<tr>
          <td>${idx + 1}</td>
          <td><strong>${escapeHtml(it.item_cd || "")}</strong></td>
          <td>${escapeHtml(it.item_nm || "")}</td>
          <td>${escapeHtml(it.item_size || "")}</td>
          <td>${escapeHtml(it.item_unit || "")}</td>
          <td>${it.ba_quant ?? 0}</td>
          <td>${String(it.expendable || "") === "1" ? "예" : ""}</td>
        </tr>`
      )
      .join("");
  }
  const totalQty = rows.reduce((sum, it) => sum + (Number(it.ba_quant) || 0), 0);
  $("ganapItemCount").textContent = `품목 수 ${rows.length}종`;
  $("ganapTotalQty").textContent = `총 수량 ${totalQty}`;
}

window.selectGanapSet = function (setCd) {
  state.ganapSelected = setCd;
  state.ganapEdit = false;
  state.ganapDraft = null;
  state.ganapDeletedIds = [];
  renderGanap();
  const set = state.ganapSets.find((x) => x.set_cd === setCd);
  if (!set) return;
  const items = ganapItemsOf(setCd);
  const totalQty = items.reduce((sum, it) => sum + (Number(it.ba_quant) || 0), 0);
  $("removeCompTitle").textContent = `${set.set_nm || setCd} 구성`;
  $("removeCompBody").innerHTML = `
    <div class="return-info-box"><strong>${escapeHtml(set.set_cd)}</strong><span>${escapeHtml(set.set_nm || "")}</span><span class="muted-text">품목 ${items.length}종 · 총 수량 ${totalQty}</span></div>
    <div class="comp-list">${items.map((it, i) => `<div class="comp-row"><span class="comp-no">${i + 1}</span><span class="comp-main"><strong>${escapeHtml(it.item_cd || "")}</strong><small>${escapeHtml(it.item_nm || "")} ${escapeHtml(it.item_size || "")}</small></span><span class="comp-qty">${it.ba_quant ?? ""}${escapeHtml(it.item_unit || "")}</span></div>`).join("")}</div>`;
  openModal("removeCompModal");
};

window.ganapRemoveRow = function (idx) {
  if (!state.ganapDraft) return;
  const row = state.ganapDraft[idx];
  if (!row) return;
  if (row.id) state.ganapDeletedIds.push(row.id);
  state.ganapDraft.splice(idx, 1);
  renderGanapDetail();
};

$("ganapItemBody").addEventListener("input", (e) => {
  const t = e.target;
  if (!t || !t.dataset || t.dataset.field == null) return;
  const idx = Number(t.dataset.idx);
  if (!state.ganapDraft || !state.ganapDraft[idx]) return;
  const field = t.dataset.field;
  if (field === "ba_quant" || field === "seq" || field === "ins_medical_charge") {
    state.ganapDraft[idx][field] = t.value === "" ? 0 : Number(t.value);
  } else {
    state.ganapDraft[idx][field] = t.value;
  }
});

$("btnGanapEdit").addEventListener("click", () => {
  if (!state.ganapSelected || !state.isEditor) return;
  state.ganapEdit = true;
  state.ganapDeletedIds = [];
  state.ganapDraft = ganapItemsOf(state.ganapSelected).map((it) => ({ ...it }));
  renderGanapDetail();
});

$("btnGanapCancel").addEventListener("click", () => {
  state.ganapEdit = false;
  state.ganapDraft = null;
  state.ganapDeletedIds = [];
  renderGanapDetail();
});

$("btnGanapAddRow").addEventListener("click", () => {
  if (!state.ganapEdit || !state.ganapDraft) return;
  const maxSeq = state.ganapDraft.reduce((m, it) => Math.max(m, Number(it.seq) || 0), -1);
  state.ganapDraft.push({ id: null, set_cd: state.ganapSelected, seq: maxSeq + 1, item_cd: "", item_nm: "", item_size: "", item_unit: "ea", ba_quant: 1, ins_code: "", ins_medical_charge: 0, expendable: "" });
  renderGanapDetail();
});

$("btnGanapSave").addEventListener("click", async () => {
  const setCd = state.ganapSelected;
  if (!setCd || !state.ganapEdit || !state.ganapDraft) return;
  const s = state.ganapSets.find((x) => x.set_cd === setCd);
  if (!s) return;
  $("btnGanapSave").disabled = true;
  try {
    const setPayload = {
      set_nm: $("ganapSetNm").value.trim(),
      apply_date: $("ganapApplyDate").value.trim(),
      end_date: $("ganapEndDate").value.trim(),
      remark: $("ganapRemark").value.trim(),
      prd_count: state.ganapDraft.length,
      updated_at: new Date().toISOString(),
    };
    const { error: setErr } = await sb.from("mes_sets").update(setPayload).eq("set_cd", setCd);
    if (setErr) throw setErr;
    if (state.ganapDeletedIds.length) {
      const { error: delErr } = await sb.from("mes_set_items").delete().in("id", state.ganapDeletedIds);
      if (delErr) throw delErr;
    }
    for (let i = 0; i < state.ganapDraft.length; i++) {
      const it = state.ganapDraft[i];
      const payload = {
        set_cd: setCd,
        seq: Number(it.seq) || i,
        item_cd: String(it.item_cd || "").trim(),
        item_nm: String(it.item_nm || "").trim(),
        item_size: String(it.item_size || "").trim(),
        item_unit: String(it.item_unit || "").trim(),
        ba_quant: Number(it.ba_quant) || 0,
        ins_code: String(it.ins_code || "").trim(),
        ins_medical_charge: Number(it.ins_medical_charge) || 0,
        expendable: String(it.expendable || "").trim(),
        updated_at: new Date().toISOString(),
      };
      if (it.id) {
        const { error } = await sb.from("mes_set_items").update(payload).eq("id", it.id);
        if (error) throw error;
      } else {
        const { error } = await sb.from("mes_set_items").insert(payload);
        if (error) throw error;
      }
    }
    state.ganapEdit = false;
    state.ganapDraft = null;
    state.ganapDeletedIds = [];
    await ensureGanapLoaded(true);
    renderGanap();
  } catch (err) {
    alert("저장 실패: " + (err.message || err));
  } finally {
    $("btnGanapSave").disabled = false;
  }
});

$("btnGanapDeleteSet").addEventListener("click", async () => {
  const setCd = state.ganapSelected;
  if (!setCd || !state.isEditor) return;
  if (!confirm(`가납SET [${setCd}]와 구성 품목을 삭제할까요?`)) return;
  const { error } = await sb.from("mes_sets").delete().eq("set_cd", setCd);
  if (error) {
    alert("삭제 실패: " + error.message);
    return;
  }
  state.ganapSelected = null;
  state.ganapEdit = false;
  await ensureGanapLoaded(true);
  renderGanap();
});

$("btnGanapNewSet").addEventListener("click", () => {
  if (!state.isEditor) return;
  $("ganapNewSetCd").value = "";
  $("ganapNewSetNm").value = "";
  $("ganapNewItemTypeNm").value = "의료기기";
  $("ganapNewLenL").value = "";
  $("ganapNewLenM").value = "";
  $("ganapNewLenS").value = "";
  $("ganapNewMonthAv").value = "무제한";
  $("ganapNewApply").value = "";
  $("ganapNewEnd").value = "";
  $("ganapNewRemark").value = "";
  $("ganapSetError").classList.add("hidden");
  openModal("ganapSetModal");
});

$("ganapSetForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("ganapSetError").classList.add("hidden");
  const set_cd = $("ganapNewSetCd").value.trim();
  const set_nm = $("ganapNewSetNm").value.trim();
  if (!set_cd || !set_nm) {
    $("ganapSetError").textContent = "SET코드와 SET명을 입력하세요.";
    $("ganapSetError").classList.remove("hidden");
    return;
  }
  if (state.ganapSets.some((s) => s.set_cd === set_cd)) {
    $("ganapSetError").textContent = "이미 등록된 SET코드입니다.";
    $("ganapSetError").classList.remove("hidden");
    return;
  }
  const maxOrder = state.ganapSets.reduce((m, s) => Math.max(m, s.sort_order || 0), 0);
  const { error } = await sb.from("mes_sets").insert({
    set_cd,
    set_nm,
    item_type: "",
    item_type_nm: $("ganapNewItemTypeNm").value.trim(),
    len_l: "",
    len_l_nm: $("ganapNewLenL").value.trim(),
    len_m: "",
    len_m_nm: $("ganapNewLenM").value.trim(),
    len_s: "",
    len_s_nm: $("ganapNewLenS").value.trim(),
    month_av_count: "0",
    month_av_nm: $("ganapNewMonthAv").value.trim(),
    prd_count: 0,
    apply_date: $("ganapNewApply").value.trim(),
    end_date: $("ganapNewEnd").value.trim(),
    remark: $("ganapNewRemark").value.trim(),
    sort_order: maxOrder + 1,
  });
  if (error) {
    $("ganapSetError").textContent = "등록 실패: " + error.message;
    $("ganapSetError").classList.remove("hidden");
    return;
  }
  closeModal("ganapSetModal");
  await ensureGanapLoaded(true);
  state.ganapSelected = set_cd;
  state.ganapEdit = true;
  state.ganapDeletedIds = [];
  state.ganapDraft = [];
  renderGanap();
});

function wireGanapFilter() {
  const map = [
    ["ganapQ", "q"],
    ["ganapItemCode", "itemCode"],
    ["ganapItemName", "itemName"],
    ["ganapItemSpec", "itemSpec"],
  ];
  map.forEach(([id, key]) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener("input", () => {
      state.ganapFilter[key] = el.value;
      renderGanap();
    });
  });
  const selMap = [
    ["ganapLenL", "l"],
    ["ganapLenM", "m"],
    ["ganapLenS", "s"],
  ];
  selMap.forEach(([id, key]) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener("change", () => {
      state.ganapFilter[key] = el.value;
      renderGanap();
    });
  });
  $("btnGanapReset").addEventListener("click", () => {
    state.ganapFilter = { q: "", itemCode: "", itemName: "", itemSpec: "", l: "", m: "", s: "" };
    ["ganapQ", "ganapItemCode", "ganapItemName", "ganapItemSpec"].forEach((id) => {
      if ($(id)) $(id).value = "";
    });
    ["ganapLenL", "ganapLenM", "ganapLenS"].forEach((id) => {
      if ($(id)) $(id).value = "";
    });
    renderGanap();
  });
}

function filterBySearch(rows, keys) {
  const q = state.search.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((row) =>
    keys.some((k) => String(row[k] || "").toLowerCase().includes(q))
  );
}

function updateBulkBar() {
  const show = state.isEditor && state.tab === "available" && state.selectedSetIds.size > 0;
  $("bulkBar").classList.toggle("hidden", !show);
  if (show) {
    $("bulkCountText").textContent = `${state.selectedSetIds.size}개 세트 선택됨`;
  }
}

function render() {
  const { availableSets, rentedList, overdueList, pastRentals } = getComputedViews();
  const remViews = getRemoveViews();

  $("countAvailable").textContent = `${availableSets.length + remViews.available.length}개`;
  const tca = $("tabCountAvailable"); if (tca) tca.textContent = availableSets.length;
  const tcr = $("tabCountRented"); if (tcr) tcr.textContent = rentedList.length;
  $("countRented").textContent = `${rentedList.length + remViews.activeOut.length}개`;
  $("countOverdue").textContent = `${overdueList.length}개`;
  $("countHistory").textContent = `${pastRentals.length + remViews.history.length}건`;

  
// 상단 통계 카드 클릭 -> 한줄 목록 팝업 + 엑셀 변환
let statPopupRows = [];
let statPopupTitle = "";
window.openStatPopup = function (type,from,to,q) {
  const v = getComputedViews();
  let rows = [];
  if (type === "available") {
    statPopupTitle = "전체 대여가능 세트";
    rows = [...v.availableSets.map((s) => ({ 세트명: s.name, 업체명: s.lastPartner || "-", 출고일: "", 출고자: "", 비고: s.lastInDate && s.lastInDate !== "-" ? `최근 반납 ${s.lastInDate}` : "" })), ...getRemoveViews().available.map((x) => ({ 세트명: `${x.name} (리무브)`, 업체명: "-", 출고일: "", 출고자: "", 비고: `재고 ${x.base_stock}개` }))];
  } else {
    const list = type === "rented" ? v.rentedList : type === "overdue" ? v.overdueList : v.pastRentals;
    statPopupTitle = type === "rented" ? "전체 대여중인 세트" : type === "overdue" ? "전체 대여 7일 이상" : "전체 이전 대여 이력";
    rows = list.map((r) => ({ 세트명: r.setName, 업체명: r.partner_name || "-", 요청자: requesterOf(r.memo), 출고일: r.out_date || "", 출고자: cleanWorkerName(r.out_worker) || "-", 출고자Raw: r.out_worker || "", 출고사진: photoUrlsFromMemo(r.memo, "OUT_PHOTO"), 비고: type === "history" ? `반납 ${r.in_date || ""}` : `${r.days}일째` }));
    const rv = getRemoveViews();
    if (type === "rented") rows.push(...rv.activeOut.map((l) => ({ 세트명: `${l.itemName} (리무브)`, 업체명: l.partner_name || "-", 출고일: l.tx_date || "", 출고자: cleanWorkerName(l.worker_name) || "-", 출고자Raw: l.worker_name || "", 출고사진: photoUrlsFromMemo(l.note, "OUT_PHOTO"), 비고: `${l.days}일째` })));
    if (type === "history") rows.push(...rv.history.map((l) => ({ 세트명: `${l.itemName} (리무브)`, 업체명: l.partner_name || "-", 출고일: l.tx_date || "", 출고자: cleanWorkerName(l.worker_name) || "-", 출고자Raw: l.worker_name || "", 출고사진: photoUrlsFromMemo(l.note, "OUT_PHOTO"), 비고: `반납 ${l.in_date || l.tx_date || ""}` })));
  }
  if(q) rows=rows.filter(r=>(r.세트명+r.업체명).toLowerCase().includes(q.toLowerCase()));
  if(from||to) rows=rows.filter(r=>(!from||r.출고일>=from)&&(!to||r.출고일<=to));
  if(type!=="available") rows.sort((a,b)=>String(a.출고일||"9999-12-31").localeCompare(String(b.출고일||"9999-12-31"))||a.세트명.localeCompare(b.세트명));
  statPopupRows = rows;
  $("removeCompTitle").textContent = `${statPopupTitle} (${rows.length}건)`;
  $("removeCompBody").innerHTML = `
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:8px">${type === "history" ? `<input type="search" id="histQ" placeholder="세트명·업체명 검색" value="${q||''}" style="flex:1;min-width:130px"><input type="date" id="histFrom" value="${from||''}" style="flex:1;min-width:110px"><span>~</span><input type="date" id="histTo" value="${to||''}" style="flex:1;min-width:110px"><button type="button" class="btn btn-sm btn-outline" onclick="openStatPopup('history',document.getElementById('histFrom').value,document.getElementById('histTo').value,document.getElementById('histQ').value.trim())">조회</button><button type="button" class="btn btn-sm btn-outline" onclick="openOverdueReport()">장기 미반납 업체별</button>` : ""}<button type="button" class="btn btn-sm btn-primary" onclick="downloadStatExcel()">엑셀로 변환</button></div>
    <table class="stat-table stat-popup-table"><thead><tr><th>세트명</th><th>업체명</th><th>요청자</th><th>출고일</th><th>출고자</th><th>${type === "history" ? "반납일" : "경과일"}</th></tr></thead>
    <tbody>${rows.map((r) => `<tr class="${r.세트명.includes("(리무브)") ? "remove-row" : ""}"><td><strong>${escapeHtml(r.세트명)}</strong></td><td class="c-partner">${escapeHtml(r.업체명)}</td><td>${escapeHtml(r.요청자||"-")}</td><td class="c-date">${escapeHtml(r.출고일 || "-")}</td><td>${workerCell(r.출고자Raw||r.출고자, r.출고사진, type)}</td><td><span class="badge badge-danger">${escapeHtml(String(r.비고 || "-").replace(/^반납 \d{4}-/, "반납 "))}</span></td></tr>`).join("") || '<tr><td colspan="6">없음</td></tr>'}</tbody></table>`;
  openModal("removeCompModal");
};
window.downloadStatExcel = function () {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(statPopupRows.map(({출고자Raw, 출고사진, ...rest}) => rest)), statPopupTitle.slice(0, 31));
  XLSX.writeFile(wb, `${statPopupTitle}_${todayStr()}.xlsx`);
};

let overdueReportRows = [];
window.openOverdueReport = function (from,to) {
  const items = state.rentals.map((r) => {
    const days = Math.max(0, diffDays(r.out_date, r.in_date || todayStr()));
    return { inworker: cleanWorkerName(r.in_worker)||"-", inworkerRaw: r.in_worker||"", worker: cleanWorkerName(r.out_worker)||"-", workerRaw: r.out_worker||"", outPhotos: photoUrlsFromMemo(r.memo, "OUT_PHOTO"), req: requesterOf(r.memo), partner: r.partner_name || "-", setName: state.sets.find((x) => x.id === r.set_id)?.name || "-", out: r.out_date || "-", inn: r.in_date || "미반납", days };
  }).filter((x) => x.days >= 7 && (!from || x.out >= from) && (!to || x.out <= to));
  const counts = {};
  items.forEach((x) => counts[x.partner] = (counts[x.partner] || 0) + 1);
  items.sort((a, b) => counts[b.partner] - counts[a.partner] || a.partner.localeCompare(b.partner) || b.days - a.days);
  overdueReportRows = items.map((x) => ({ 업체명: x.partner, 총횟수: counts[x.partner], 세트명: x.setName, 요청자: x.req, 출고자: x.worker, 출고자Raw: x.workerRaw, 출고사진: x.outPhotos || [], 출고일: x.out, 반납일: x.inn, 입고자: x.inworker, 입고자Raw: x.inworkerRaw, 경과일: x.days }));
  $("removeCompTitle").textContent = "7일 이상 장기 미반납 업체별";
  $("removeCompBody").innerHTML = `
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><input type="date" id="overFrom" value="${from||''}" style="flex:1;min-width:120px"><span>~</span><input type="date" id="overTo" value="${to||''}" style="flex:1;min-width:120px"><button type="button" class="btn btn-sm btn-outline" onclick="openOverdueReport(document.getElementById('overFrom').value,document.getElementById('overTo').value)">조회</button><button type="button" class="btn btn-sm btn-primary" onclick="downloadOverdueExcel()">엑셀로 변환</button></div>
    <table class="stat-table"><thead><tr><th>업체명</th><th>총횟수</th><th>세트명</th><th>요청자</th><th>출고일</th><th>출고자</th><th>반납일</th><th>입고자</th><th>경과일</th></tr></thead>
    <tbody>${overdueReportRows.map((r) => `<tr><td style="color:#2563eb;font-weight:800">${escapeHtml(r.업체명)}</td><td><span class="badge badge-danger">${r.총횟수}회</span></td><td><strong>${escapeHtml(r.세트명)}</strong></td><td>${escapeHtml(r.요청자)}</td><td class="c-date">${escapeHtml(String(r.출고일).slice(5))}</td><td>${workerCell(r.출고자Raw||r.출고자, r.출고사진)}</td><td>${escapeHtml(r.반납일==="미반납"?"미반납":String(r.반납일).slice(5))}</td><td>${workerCell(r.입고자Raw||r.입고자)}</td><td><span class="badge badge-danger">${r.경과일}일</span></td></tr>`).join("") || '<tr><td colspan="9">없음</td></tr>'}</tbody></table>`;
  openModal("removeCompModal");
};
window.downloadOverdueExcel = function () {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(overdueReportRows.map(({출고자Raw, 입고자Raw, 출고사진, ...rest}) => rest)), "장기미반납업체별");
  XLSX.writeFile(wb, `장기미반납업체별_${todayStr()}.xlsx`);
};
document.querySelectorAll(".stat-card").forEach((card) => {
  card.addEventListener("click", () => openStatPopup(card.dataset.tab));
});

document.querySelectorAll(".tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.tab === state.tab || (t.dataset.tab === "set" && ["available", "rented"].includes(state.tab)));
  });
  const isSetTab = ["available", "rented"].includes(state.tab);
  $("setSubTabs")?.classList.toggle("hidden", !isSetTab);
  document.querySelectorAll("[data-stab]").forEach((b) => {
    b.classList.toggle("active", b.dataset.stab === state.tab);
  });

  const isRemoveTab = state.tab === "remove";
  $("removeSubTabs").classList.toggle("hidden", !isRemoveTab);
  $("btnOverdueReport")?.classList.toggle("hidden", state.tab !== "history");
  $("remCountAvailable").textContent = remViews.available.length;
  $("remCountRented").textContent = remViews.activeOut.length;
  $("remCountHistory").textContent = remViews.history.length;
  document.querySelectorAll(".subtab").forEach((b) => {
    b.classList.toggle("active", b.dataset.rtab === state.removeSubtab);
  });

  const isGanapTab = state.tab === "ganap";
  $("mainTableWrap").classList.toggle("hidden", isGanapTab);
  $("ganapTab").classList.toggle("hidden", !isGanapTab);
  if (isGanapTab) {
    ensureGanapLoaded().then(renderGanap);
  }

  updateToolbarVisibility();
  updateBulkBar();

  const thead = $("tableHead");
  const tbody = $("tableBody");
  const empty = $("emptyState");
  thead.innerHTML = "";
  tbody.innerHTML = "";

  $("removeLogsSection").classList.add("hidden");

  let rows = [];

  if (state.tab === "available") {
    rows = filterBySearch(availableSets, ["name", "lastPartner", "note"]);
    const allChecked = rows.length > 0 && rows.every((s) => state.selectedSetIds.has(s.id));
    thead.innerHTML = `<tr>
      ${
        state.isEditor
          ? `<th></th>`
          : ""
      }
      <th>세트명</th><th>상태</th><th>최근</th>
      ${state.isEditor ? "<th>작업</th>" : ""}
    </tr>`;
    tbody.innerHTML = rows
      .map(
        (s, idx) => `<tr>
        ${
          state.isEditor
            ? `<td><input class="row-checkbox" type="checkbox" ${state.selectedSetIds.has(s.id) ? "checked" : ""} onchange="toggleSetSelection('${s.id}', this.checked)" /></td>`
            : ""
        }
        <td><strong>${escapeHtml(s.name)}</strong></td>
        <td><span class="badge badge-editor">대여가능</span></td>
        <td><button class="btn btn-sm btn-outline" onclick="showLastInfo('${escapeHtml(s.name)}','${escapeHtml(s.lastPartner || "-")}','${escapeHtml(s.lastInDate || "-")}')">최근</button></td>
        ${
          state.isEditor
            ? `<td><button class="btn btn-sm btn-primary" onclick="openNewRentalForSet('${s.id}')">출고</button></td>`
            : ""
        }
      </tr>`
      )
      .join("");
    if (state.isEditor) {
      const chkAll = $("chkAllSets");
      if (chkAll) {
        chkAll.addEventListener("change", (e) => {
          for (const s of rows) {
            if (e.target.checked) state.selectedSetIds.add(s.id);
            else state.selectedSetIds.delete(s.id);
          }
          render();
        });
      }
    }
  } else if (state.tab === "rented" || state.tab === "overdue") {
    const source = state.tab === "overdue" ? overdueList : rentedList;
    rows = filterBySearch(source, ["setName", "partner_name", "memo", "out_worker"]);
    thead.innerHTML = `<tr>
      <th>세트명</th><th>거래처</th><th>요청자</th><th>출고일</th><th>출고자</th><th>경과일</th>
      ${state.isEditor ? "<th>작업</th>" : ""}
    </tr>`;
    tbody.innerHTML = rows
      .map((r, idx) => {
        const isOver = r.days >= 7;
        const pc = getPartnerColor(r.partner_name);
        const accentStyle = pc ? `style="--partner-accent:${pc.border}"` : "";
        return `<tr class="has-partner-accent ${isOver ? "row-overdue" : ""}" ${accentStyle}>
          <td><strong>${escapeHtml(r.setName)}</strong></td>
          <td>${escapeHtml(r.partner_name || "-")}</td><td>${escapeHtml(requesterOf(r.memo))}</td>
          <td>${escapeHtml(formatOutDate(r))}</td><td>${workerCell(r.out_worker, photoUrlsFromMemo(r.memo, "OUT_PHOTO"))}</td>
          <td><span class="badge ${isOver ? "badge-danger" : "badge-ok"}">${r.days}일째</span>${photoBtn(r)}</td>
          ${
            state.isEditor
              ? `<td>
                  ${r.isRemove
                    ? `<button class="btn btn-sm btn-outline" onclick="openRemoveReturnModal('${r.id}')">반납</button>`
                    : `<button class="btn btn-sm btn-outline" onclick="openReturnModal('${r.id}')">반납</button>
                  <button class="btn btn-sm btn-ghost" onclick="openEditRental('${r.id}')">수정</button>`}
                </td>`
              : ""
          }
        </tr>`;
      })
      .join("");
  } else if (state.tab === "history") {
    rows = filterBySearch(pastRentals, ["setName", "partner_name", "usageText", "memo", "out_worker", "in_worker"]);
    thead.innerHTML = `<tr>
      <th>세트명</th><th>거래처</th><th>요청자</th><th>출고일</th><th>출고자</th><th>입고일</th><th>입고자</th><th>사용량</th>
      ${state.isEditor ? "<th>작업</th>" : ""}
    </tr>`;
    tbody.innerHTML = rows
      .map((r, idx) => {
        const pc = getPartnerColor(r.partner_name);
        const accentStyle = pc ? `style="--partner-accent:${pc.border}"` : "";
        return `<tr class="has-partner-accent" ${accentStyle}>
        <td><strong>${escapeHtml(r.setName)}</strong></td>
        <td>${escapeHtml(r.partner_name || "-")}</td><td>${escapeHtml(requesterOf(r.memo))}</td>
        <td>${escapeHtml(formatOutDate(r))}</td><td>${workerCell(r.out_worker, photoUrlsFromMemo(r.memo, "OUT_PHOTO"))}</td>
        <td>${escapeHtml(String(r.in_date||"").slice(5))}</td><td>${workerCell(r.in_worker)}</td>
        <td><button class="btn btn-sm btn-outline" onclick="showUsageInfo('${escapeHtml(r.setName)}','${escapeHtml(r.partner_name || '-')}','${escapeHtml(r.usageText || '-')}')">사용량</button>${photoBtn(r)}</td>
        ${
          state.isEditor
            ? `<td><button class="btn btn-sm btn-ghost" onclick="openEditRental('${r.id}')">수정</button></td>`
            : ""
        }
      </tr>`;
      })
      .join("");
  } else if (state.tab === "remove") {
    if (!state.ganapLoaded) ensureGanapLoaded().then(() => { if (state.tab === "remove") render(); });
    const sub = state.removeSubtab;
    if (sub === "manage") {
      rows = filterBySearch(state.removeSets, ["name", "note"]);
      thead.innerHTML = `<tr><th>번호</th><th>품목명</th><th>재고 수량</th><th>비고</th><th>작업</th></tr>`;
      tbody.innerHTML = rows.map((item, idx) => `<tr>
          <td>${idx + 1}</td>
          <td><input type="text" id="remName-${item.id}" value="${escapeHtml(item.name)}" style="width:100%;min-width:140px" /></td>
          <td><input type="number" min="0" id="remStock-${item.id}" value="${item.base_stock ?? 0}" style="width:80px" /></td>
          <td><input type="text" id="remNote-${item.id}" value="${escapeHtml(item.note || "")}" style="width:100%;min-width:100px" /></td>
          <td><button class="btn btn-sm btn-primary" onclick="saveRemoveItem('${item.id}')">저장</button></td>
        </tr>`).join("");
    } else if (sub === "rented") {
      rows = filterBySearch(remViews.activeOut, ["itemName", "partner_name", "worker_name", "note"]);
      thead.innerHTML = `<tr>
        <th>품목명</th><th>거래처</th><th>요청자</th><th>출고일</th><th>출고자</th><th>경과일</th><th>수량</th>
        ${state.isEditor ? "<th>작업</th>" : ""}
      </tr>`;
      tbody.innerHTML = rows
        .map((l, idx) => {
          const isOver = l.days >= 7;
          const pc = getPartnerColor(l.partner_name);
          const accentStyle = pc ? `style="--partner-accent:${pc.border}"` : "";
          return `<tr class="has-partner-accent ${isOver ? "row-overdue" : ""}" ${accentStyle}>
          <td><button type="button" class="item-name-link" onclick="openRemoveComposition('${l.remove_set_id}')">${escapeHtml(l.itemName)}</button></td>
          <td>${escapeHtml(l.partner_name || "-")}</td><td>${escapeHtml(requesterOf(l.note))}</td>
          <td>${escapeHtml(String(l.tx_date||"").slice(5))}</td><td>${workerCell(l.worker_name, photoUrlsFromMemo(l.note, "OUT_PHOTO"))}</td>
          <td><span class="badge ${isOver ? "badge-danger" : "badge-ok"}">${l.days}일째</span></td>
          <td>${l.qty}개</td>
          ${
            state.isEditor
              ? `<td>
                  <button class="btn btn-sm btn-outline" onclick="openRemoveReturnModal('${l.id}')">반납</button>
                  <button class="btn btn-sm btn-ghost" onclick="cancelRemoveTx('${l.id}')">취소</button>
                </td>`
              : ""
          }
        </tr>`;
        })
        .join("");
    } else if (sub === "history") {
      rows = filterBySearch(remViews.history, ["itemName", "partner_name", "worker_name", "in_worker", "note"]);
      thead.innerHTML = `<tr>
        <th>품목명</th><th>거래처</th><th>요청자</th><th>출고일</th><th>출고자</th><th>반납일</th><th>입고자</th><th>수량</th>
        ${state.isEditor ? "<th>작업</th>" : ""}
      </tr>`;
      tbody.innerHTML = rows
        .map((l, idx) => {
          const pc = getPartnerColor(l.partner_name);
          const accentStyle = pc ? `style="--partner-accent:${pc.border}"` : "";
          const kindBadge =
            l.tx_type === "IN"
              ? `<span class="badge badge-editor">입고 (+)</span>`
              : `<span class="badge badge-ok">반납 완료</span>`;
          return `<tr class="has-partner-accent" ${accentStyle}>
          <td><button type="button" class="item-name-link" onclick="openRemoveComposition('${l.remove_set_id}')">${escapeHtml(l.itemName)}</button></td>
          <td>${escapeHtml(l.partner_name || "-")}</td><td>${escapeHtml(requesterOf(l.note))}</td>
          <td>${escapeHtml(String(l.tx_date||"").slice(5))}</td><td>${workerCell(l.worker_name, photoUrlsFromMemo(l.note, "OUT_PHOTO"))}</td>
          <td>${escapeHtml(String(l.in_date||"-").slice(5))}</td><td>${workerCell(l.in_worker)}</td>
          <td>${l.qty}개</td>
          ${
            state.isEditor
              ? `<td><button class="btn btn-sm btn-danger-outline" onclick="cancelRemoveTx('${l.id}')">취소</button></td>`
              : ""
          }
        </tr>`;
        })
        .join("");
    } else {
      rows = filterBySearch(remViews.available, ["name", "note"]);
      thead.innerHTML = `<tr>
        <th>품목명</th><th>수량</th>
        ${state.isEditor ? "<th>작업</th>" : ""}
      </tr>`;
      tbody.innerHTML = rows
        .map(
          (item, idx) => `<tr>
          <td><button type="button" class="item-name-link" onclick="openRemoveComposition('${item.id}')">${escapeHtml(item.name)}</button><div class="comp-qty-sub">${compQtyText(item.name)}</div></td>
          <td><strong>${item.base_stock ?? 0}개</strong></td>
          ${
            state.isEditor
              ? `<td>
                  <button class="btn btn-sm btn-primary" onclick="openRemoveTxModal('${item.id}', 'OUT')">출고</button>
                </td>`
              : ""
          }
        </tr>`
        )
        .join("");
    }
  }

  empty.classList.toggle("hidden", rows.length > 0);
}



const REMOVE_COMP={"CHS": [["IP30-10", "Screw Driver", "Ø3.5mm", 1], ["IP30-28", "Lag Screw Inserter", "-", 1], ["IP30-29", "Lag Screw Driver", "-", 1], ["IP30-30", "Removal Driver", "-", 1], ["IS16-07", "Gudie Pin", "Ø6.5mm (2.9 Out Dia.)", 3]], "Large Tibia": [["IS08-01", "Screw Driver Handle", "-", 1], ["IS03-H25", "Screw Driver Shaft", "Hex2.5", 1], ["IS05-T15", "Screw Driver Shaft", "T15", 1]], "Large Femur": [["IS08-01", "Screw Driver Handle", "-", 1], ["IS03-H35", "Screw Driver Shaft", "Hex. 3.5", 1], ["IS05-T25", "Screw Driver Shaft", "T25", 1]], "HTO": [["IS08-01", "Screw Driver Handle", "-", 1], ["IP50-12", "Insert Holder", "Ø4.0mm", 1], ["IS03-H35", "Screw Driver Shaft", "Hex. 3.5", 1], ["IS05-T25", "Screw Driver Shaft", "T25", 1], ["IS03-H25", "Screw Driver Shaft", "Hex2.5", 1]], "HTO 구형": [["IS14-05", "Driver", "Ø4.0mm (2.5 Hexa)", 1], ["IS15-03", "Power Driver", "Ø5.0mm (3.5 Hexa)", 1], ["IP30-10", "Screw Driver", "Ø3.5mm", 1], ["IP50-12", "Insert Holder", "Ø4.0mm", 1], ["C577", "Insert Holder", "Ø3.0mm", 1]], "PFN Nail 신형": [["IN51-02", "Guide Wire", "Ø3.0", 3], ["IN51-18", "Spanner", "-", 1], ["IN51-33", "Flexible Driver", "-", 1], ["IN51-39", "Distal Locking Screw Driver", "-", 1], ["IN51-41", "Lag Screw Extractor", "-", 1], ["IN51-42", "Extractor Hammer", "-", 1], ["IN51-43", "Remove Connecting Screw", "-", 1], ["IN51-44", "Nail Extractor", "-", 1], ["IN51-52", "Locking End Cap Driver", "-", 1], ["IN51-32", "Lag Screw Driver", "-", 1]], "Tibia(Femur) Nail 1": [["IN75-10", "Extractor Large Bolt", "-", 1], ["IN75-11", "Wrench Spanner", "-", 2], ["IN75-12", "Slide Hammer", "-", 1], ["IN75-23", "Driver", "-", 1]], "mini": [["IS03-02", "Driver - Pick Up Handle", "2.0 Cross Screw Only", 1], ["IS40-03", "Driver - Pick Up Tip", "Mini-2.0 Cross Screw Only", 1]], "VPS 3.2": [["C0002", "Guide Pin", "Ø3.2", 2], ["C0004", "Screw Driver Shaft", "Ø3.2", 1], ["IS08-01", "Screw Driver Handle", "-", 1]], "VPS 4.0": [["C0012", "Guide Pin", "Ø4.0", 2], ["C0014", "Screw Driver Shaft", "Ø4.0", 1], ["IS08-01", "Screw Driver Handle", "-", 1]], "VPS5.0/6.0": [["C0022", "Guide Pin", "Ø5.0/6.0", 2], ["C0024", "Screw Driver Shaft", "Ø5.0/6.0", 1], ["IS08-01", "Screw Driver Handle", "-", 1]], "4.0CCS": [["IS14-02", "Cannulated Driver", "Ø4.0mm (2.5 Hexa)", 1], ["IS14-03", "Power Driver", "Ø4.0mm (2.5 Hexa)", 1], ["IS14-07", "Gudie Pin", "Ø4.0mm (1.4 Out Dia.)", 2]], "5.0CCS": [["IS15-02", "Cannulated Driver", "Ø5.0mm (3.5 Hexa)", 1], ["IS15-03", "Power Driver", "Ø5.0mm (3.5 Hexa)", 1], ["IS15-07", "Gudie Pin", "Ø5.0mm (2.0 Out Dia.)", 2]], "6.5CCS": [["IS16-02", "Cannulated Driver", "Ø6.5mm (5.0 Hexa)", 1], ["IS16-03", "Power Driver", "Ø6.5mm (5.0 Hexa)", 1], ["IS16-07", "Gudie Pin", "Ø6.5mm (2.9 Out Dia.)", 2]], "Radius": [["IP20-16", "Screw Driver-ST", "HEX 2.0mm", 1]], "Small": [["IP20-17", "Screw Driver-ST", "HEX 2.5mm", 1]], "Small Novel": [["IP20-17", "Screw Driver-ST", "HEX 2.5mm", 1]], "Small Novle": [["IP20-17", "Screw Driver-ST", "HEX 2.5mm", 1]], "EF Wrist": [["C346", "T-Wrench", "Ø4.0", 1]], "EF mini": [["C309", "T-Wrench", "Ø3.0mm", 1]], "Spine 구형": [["C616", "Screw Driver", "-", 1], ["C624", "Rod Holder", "-", 1], ["C628", "Power Holder", "-", 1], ["C633", "Cross Link Driver", "-", 1], ["C634", "Driver", "-", 1], ["C635", "Driver", "-", 1], ["C636", "Final Mono Screw Driver", "-", 1]], "Elbow": [["IS05-T8.32", "Screw Driver Shaft", "T8", 1], ["IS05-T15.32", "Screw Driver Shaft", "T15", 1], ["IS04-H20.32", "Cannulated Screw Driver Shaft", "Hexa 2.0 (Elbow)", 1], ["IS04-H25.32", "Cannulated Screw Driver Shaft", "Hexa 2.5 (Elbow)", 1], ["IS08-04", "Screw Driver Handle", "I Compact (Elbow)", 1]], "Spine 신형": [["IS60-11", "Rod Power Holder", "-", 1], ["IS60-27", "Torque T-Handle", "-", 1], ["IS60-01", "HANDLE-T", "-", 1], ["IS60-T30L", "T30 DRIVER SHAFT", "-", 2], ["IS60-22", "Rod Holder", "-", 1], ["IS60-T20", "T20 DRIVER SHAFT", "-", 1]]};
function compQtyText(name){if(name==="Screw Driver Handle")return "공용 기구 IS08-01";const items=REMOVE_COMP[name];if(!items)return "";return `구성품 ${items.length}종 · 총 ${items.reduce((a,i)=>a+i[3],0)}개`;}

// 리무브세트 구성 보기: 품목명 -> 가납SET(Remove/Removal) 매핑
const REMOVE_SET_MAP = {
  "4.0CCS": "OTS-CCS40.03",
  "5.0CCS": "OTS-CCS50.03",
  "6.5CCS": "OTS-CCS60.03",
  "HTO": "OTS-HTOT.03",
  "HTO 구형": "OTS-HTOT.03",
  "Tibia(Femur) Nail 1": "OTS-NAIL.01",
  "PFN Nail 신형": "OTS-PFNR.02",
  "Radius": "OTS-RADIUS02",
  "Small": "OTS-Small Novle.03",
  "Small Novel": "OTS-Small Novle.03",
  "Large Tibia": "OTS-TIBIA.05",
  "Large Femur": "OTS-FEMUR.03",
  "EF mini": "OTS-EF MINI.02",
  "EF Wrist": "OTS-EF WRIST.02",
  "CHS": "OTS-CHS.03",
  "Spine 구형": "OTS-SPINE.01",
  "Spine 신형": "OTS-SPINE.01",
  "mini": "OTS-MINI.03",
  "VPS 3.2": "OTS-VPS.03",
  "VPS 4.0": "OTS-VPS.06",
  "VPS5.0/6.0": "OTS-VPS.09",
  "Elbow": "OTS-ELBOW.02",
};
window.openRemoveComposition = async function (removeSetId) {
  const item = state.removeSets.find((r) => r.id === removeSetId);
  const title = $("removeCompTitle");
  const body = $("removeCompBody");
  title.textContent = item ? `${item.name} 구성` : "리무브세트 구성";
  body.innerHTML = `<div class="empty-state">구성을 불러오는 중...</div>`;
  openModal("removeCompModal");
  await ensureGanapLoaded();
  if (item && item.name === COMMON_HANDLE_NAME) {
    body.innerHTML = `<div class="return-info-box"><strong>${COMMON_HANDLE_CODE}</strong><span>Screw Driver Handle</span><span class="muted-text">공용 기구 · 현재 재고 ${item.base_stock ?? 0}개</span></div><div class="empty-state">구성에 IS08-01이 포함된 리무브세트가 출고되면 자동으로 함께 출고되고, 반납 시 자동으로 돌아옵니다.</div>`;
    return;
  }
  const items = item ? REMOVE_COMP[item.name] : null;
  if (!items) { body.innerHTML = `<div class="empty-state">이 품목에 연결된 구성이 없습니다.</div>`; return; }
  const totalQty = items.reduce((sum,it)=>sum+it[3],0);
  body.innerHTML = `<div class="return-info-box"><strong>${escapeHtml(item.name)}</strong><span class="muted-text">품목 ${items.length}종 · 총 수량 ${totalQty}</span></div><div class="comp-list">${items.map((it,i)=>`<div class="comp-row"><span class="comp-no">${i+1}</span><span class="comp-main"><strong>${escapeHtml(it[0])}</strong><small>${escapeHtml(it[1])} ${escapeHtml(it[2])}</small></span><span class="comp-qty">${it[3]}</span></div>`).join("")}</div>`;
};

function renderRemoveLogs() {
  const remMap = new Map(state.removeSets.map((r) => [r.id, r]));
  const enriched = state.removeLogs.map((l) => ({
    ...l,
    itemName: remMap.get(l.remove_set_id)?.name || "(삭제된 품목)",
  }));
  const filtered = filterBySearch(enriched, ["itemName", "partner_name", "note", "created_by"]);

  $("removeLogsCount").textContent = `${filtered.length}건`;
  $("removeLogsEmpty").classList.toggle("hidden", filtered.length > 0);
  $("removeLogsBody").innerHTML = filtered
    .map((l) => {
      const pc = getPartnerColor(l.partner_name);
      const accentStyle = pc ? `style="--partner-accent:${pc.border}"` : "";
      return `<tr class="has-partner-accent" ${accentStyle}>
      <td>${escapeHtml(String(l.tx_date||"").slice(5))}</td>
      <td><span class="badge ${l.tx_type === "IN" ? "badge-editor" : "badge-warn"}">${l.tx_type === "IN" ? "입고 (+)" : "출고 (-)"}</span></td>
      <td><button type="button" class="item-name-link" onclick="openRemoveComposition('${l.remove_set_id}')">${escapeHtml(l.itemName)}</button><div class="comp-qty-sub">${compQtyText(l.itemName)}</div></td>
      <td>${l.qty}개</td>
      <td>${renderPartnerBadge(l.partner_name)}</td>
      <td>${escapeHtml(l.note || "-")}</td>
      <td>${escapeHtml(l.created_by || "-")}</td>
      ${
        state.isEditor
          ? `<td><button class="btn btn-sm btn-danger-outline" onclick="cancelRemoveTx('${l.id}')">취소</button></td>`
          : ""
      }
    </tr>`;
    })
    .join("");
}

window.toggleSetSelection = function (setId, checked) {
  if (checked) state.selectedSetIds.add(setId);
  else state.selectedSetIds.delete(setId);
  updateBulkBar();
};

function openModal(id) {
  $(id).classList.remove("hidden");
}
function closeModal(id) {
  $(id).classList.add("hidden");
}

document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => closeModal(btn.dataset.close));
});
document.querySelectorAll(".modal-backdrop").forEach((bd) => {
  bd.addEventListener("click", () => bd.closest(".modal").classList.add("hidden"));
});

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.tab = btn.dataset.tab === "set" ? (state.lastSetSubtab || "available") : btn.dataset.tab;
    render();
  });
});
document.querySelectorAll("[data-stab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.tab = btn.dataset.stab;
    state.lastSetSubtab = btn.dataset.stab;
    render();
  });
});

$("searchInput").addEventListener("input", (e) => {
  state.search = e.target.value;
  render();
});

// Auth UI
$("btnAuth").addEventListener("click", async () => {
  if (state.user) {
    await sb.auth.signOut();
    await refreshAuth();
    render();
  } else {
    $("authError").classList.add("hidden");
    openModal("authModal");
  }
});

$("authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("authError").classList.add("hidden");
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    $("authError").textContent = "로그인 실패: " + error.message;
    $("authError").classList.remove("hidden");
    return;
  }
  closeModal("authModal");
  await refreshAuth();
  render();
});

$("btnSignUp").addEventListener("click", async () => {
  $("authError").classList.add("hidden");
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;
  if (!email || password.length < 6) {
    $("authError").textContent = "이메일과 6자 이상 비밀번호를 입력하세요.";
    $("authError").classList.remove("hidden");
    return;
  }
  const { data, error } = await sb.auth.signUp({ email, password });
  if (error) {
    $("authError").textContent = "가입 실패: " + error.message;
    $("authError").classList.remove("hidden");
    return;
  }
  if (!data.session) {
    $("authError").textContent = "인증 메일이 발송되었습니다. 메일함에서 링크를 누른 뒤 로그인하세요.";
    $("authError").classList.remove("hidden");
    return;
  }
  closeModal("authModal");
  await refreshAuth();
  render();
});

// Return modal: interactive calendar & MES usage rows
function renderReturnCalendar() {
  const cal = $("returnCalendar");
  const y = state.returnCalYear;
  const m = state.returnCalMonth;
  const selected = $("returnInDate").value;
  const today = todayStr();

  const firstDow = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();

  let html = `
    <div class="mini-cal-head">
      <button type="button" class="mini-cal-nav" id="calPrevBtn">&lsaquo;</button>
      <span class="mini-cal-title">${y}년 ${m + 1}월</span>
      <button type="button" class="mini-cal-nav" id="calNextBtn">&rsaquo;</button>
    </div>
    <div class="mini-cal-grid">
      <div class="mini-cal-dow sun">일</div>
      <div class="mini-cal-dow">월</div>
      <div class="mini-cal-dow">화</div>
      <div class="mini-cal-dow">수</div>
      <div class="mini-cal-dow">목</div>
      <div class="mini-cal-dow">금</div>
      <div class="mini-cal-dow sat">토</div>
  `;

  for (let i = 0; i < firstDow; i++) {
    html += `<button type="button" class="mini-cal-day" disabled></button>`;
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const cls = ["mini-cal-day"];
    if (ds === today) cls.push("is-today");
    if (ds === state.returnOutDate) cls.push("is-outdate");
    if (ds === selected) cls.push("is-selected");
    html += `<button type="button" class="${cls.join(" ")}" data-date="${ds}">${d}</button>`;
  }
  html += `</div>`;
  cal.innerHTML = html;

  $("calPrevBtn").addEventListener("click", () => {
    state.returnCalMonth -= 1;
    if (state.returnCalMonth < 0) {
      state.returnCalMonth = 11;
      state.returnCalYear -= 1;
    }
    renderReturnCalendar();
  });
  $("calNextBtn").addEventListener("click", () => {
    state.returnCalMonth += 1;
    if (state.returnCalMonth > 11) {
      state.returnCalMonth = 0;
      state.returnCalYear += 1;
    }
    renderReturnCalendar();
  });
  cal.querySelectorAll("[data-date]").forEach((btn) => {
    btn.addEventListener("click", () => {
      $("returnInDate").value = btn.dataset.date;
      renderReturnCalendar();
    });
  });
}

function addUsageRow(init = {}) {
  const container = $("returnUsageRows");
  const row = document.createElement("div");
  row.className = "usage-row";
  row.innerHTML = `
    <div class="ac-wrap ac-full">
      <input type="text" class="usage-code-input" autocomplete="off" placeholder="품번 검색..." value="${escapeHtml(init.code || "")}" />
      <div class="ac-list hidden"></div>
    </div>
    <div class="ac-wrap ac-full">
      <input type="text" class="usage-item-input" autocomplete="off" placeholder="품명 검색..." value="${escapeHtml(init.name || "")}" />
      <div class="ac-list hidden"></div>
    </div>
    <input type="text" class="usage-spec-input" placeholder="규격" value="${escapeHtml(init.spec || "")}" />
    <input type="number" class="usage-qty-input" min="1" value="${init.qty || 1}" />
    <button type="button" class="usage-del-btn" title="삭제">&times;</button>
  `;
  container.appendChild(row);

  const codeInput = row.querySelector(".usage-code-input");
  const nameInput = row.querySelector(".usage-item-input");
  const specInput = row.querySelector(".usage-spec-input");
  const codeAcList = codeInput.parentElement.querySelector(".ac-list");
  const nameAcList = nameInput.parentElement.querySelector(".ac-list");

  function applyPicked(picked) {
    const raw = picked.raw || {};
    if (raw.code) codeInput.value = raw.code;
    if (raw.name) nameInput.value = raw.name;
    if (raw.specs) {
      const specs = String(raw.specs)
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
      specInput.value = specs[0] || "";
      specInput.placeholder = specs.slice(0, 3).join(", ") || "규격";
    }
  }

  attachAutocomplete(codeInput, codeAcList, getMesItemSuggestions, applyPicked);
  attachAutocomplete(nameInput, nameAcList, getMesItemSuggestions, applyPicked);

  // 품번을 직접 입력해 정확히 일치하는 MES 품목이 있으면 품명·규격을 채워 준다
  codeInput.addEventListener("change", () => {
    const v = codeInput.value.trim();
    if (!v) return;
    const hit = state.mesItems.find((it) => (it.code || "").toLowerCase() === v.toLowerCase());
    if (hit) {
      if (!nameInput.value.trim()) nameInput.value = hit.name || "";
      if (!specInput.value.trim() && hit.specs) specInput.value = String(hit.specs).split("|")[0].trim();
    }
  });

  row.querySelector(".usage-del-btn").addEventListener("click", () => row.remove());
}

window.openReturnModal = function (rentalId) {
  const r = state.rentals.find((x) => x.id === rentalId);
  if (!r) return;
  const setObj = state.sets.find((s) => s.id === r.set_id);

  $("returnRentalId").value = r.id;
  $("returnInfoBox").innerHTML = `
    <strong>${escapeHtml(setObj?.name || "(세트)")}</strong>
    ${renderPartnerBadge(r.partner_name)}
    <span class="muted-text">출고일: ${escapeHtml(formatOutDate(r))}</span>
  `;

  const today = todayStr();
  $("returnInDate").value = today;
  const [yy, mm] = today.split("-").map(Number);
  state.returnCalYear = yy;
  state.returnCalMonth = mm - 1;
  state.returnOutDate = r.out_date;
  renderReturnCalendar();

  $("returnUsageRows").innerHTML = "";
  const existing = Array.isArray(r.usage_items) ? r.usage_items : [];
  if (existing.length > 0) {
    existing.forEach((it) => addUsageRow(it));
  } else {
    addUsageRow();
  }

  $("returnMemo").value = cleanMemo(r.memo)==="-"?"":cleanMemo(r.memo); if($("returnRequester")) $("returnRequester").value=requesterOf(r.memo)==="-"?"":requesterOf(r.memo);
  const outPhotos = photoUrlsFromMemo(r.memo, "OUT_PHOTO");
  $("returnOutPhoto").innerHTML = outPhotos.length ? `<div class="muted-text">출고 사진 ${outPhotos.length}장</div>` + outPhotos.map((u) => `<img src="${u}" style="width:100%;border-radius:8px;margin-top:4px" />`).join("") : "";
  $("returnPhoto").value = "";
  $("returnChecklist").innerHTML = "";
  if (setObj) {
    ensureGanapLoaded().then(() => {
      const cd = setGanapCd(setObj);
      if (!cd) { $("returnChecklist").innerHTML = `<div class="muted-text">가납SET이 연결되지 않아 구성품 체크리스트가 없습니다.</div>`; return; }
      const items = ganapItemsOf(cd);
      $("returnChecklist").innerHTML = `<div class="usage-header"><span>구성품 체크리스트 (남은 수량 입력 → 사용량 자동 계산)</span><button type="button" id="btnAiFill" class="btn btn-sm btn-primary" onclick="aiFillRemaining()">AI로 남은 수량 채우기</button></div>
        <table class="stat-table"><thead><tr><th>품번</th><th>품목명</th><th>기본</th><th>남은 수량</th></tr></thead><tbody>
        ${items.map((it, i) => `<tr><td>${escapeHtml(it.item_cd || "")}</td><td>${escapeHtml(it.item_nm || "")} ${escapeHtml(it.item_size || "")}</td><td>${it.ba_quant ?? 0}</td>
        <td><input type="number" min="0" class="check-remaining" data-idx="${i}" value="${it.ba_quant ?? 0}" style="width:70px" /></td></tr>`).join("")}
        </tbody></table>`;
      $("returnChecklist").dataset.items = JSON.stringify(items.map((it) => ({ code: it.item_cd || "", name: it.item_nm || "", spec: it.item_size || "", base: Number(it.ba_quant) || 0 })));
    });
  }
  $("returnInWorker").value = r.in_worker || defaultWorkerName();
  $("returnError").classList.add("hidden");
  openModal("returnModal");
};
window.quickReturn = window.openReturnModal;

$("returnInDate").addEventListener("change", (e) => {
  if (e.target.value) {
    const [yy, mm] = e.target.value.split("-").map(Number);
    state.returnCalYear = yy;
    state.returnCalMonth = mm - 1;
    renderReturnCalendar();
  }
});

$("btnReturnToday").addEventListener("click", () => {
  const t = todayStr();
  $("returnInDate").value = t;
  const [yy, mm] = t.split("-").map(Number);
  state.returnCalYear = yy;
  state.returnCalMonth = mm - 1;
  renderReturnCalendar();
});

$("btnAddUsageRow").addEventListener("click", () => addUsageRow());

$("returnForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("returnError").classList.add("hidden");

  const id = $("returnRentalId").value;
  const in_date = $("returnInDate").value;
  let memo = $("returnMemo").value.trim(); const rreq=$("returnRequester")?.value.trim(); if(rreq) memo=`[REQ:${rreq}] ${memo}`.trim();

  if (!in_date) {
    $("returnError").textContent = "반납일을 선택하세요.";
    $("returnError").classList.remove("hidden");
    return;
  }

  const usage_items = [];
  $("returnUsageRows").querySelectorAll(".usage-row").forEach((row) => {
    const code = row.querySelector(".usage-code-input").value.trim();
    const name = row.querySelector(".usage-item-input").value.trim();
    const spec = row.querySelector(".usage-spec-input").value.trim();
    const qty = parseInt(row.querySelector(".usage-qty-input").value, 10) || 1;
    if (code || name) usage_items.push({ code, name, spec, qty });
  });

  try {
    const checkItems = JSON.parse($("returnChecklist").dataset.items || "[]");
    document.querySelectorAll(".check-remaining").forEach((input) => {
      const it = checkItems[Number(input.dataset.idx)];
      const remaining = parseInt(input.value, 10) || 0;
      const used = it.base - remaining;
      if (used > 0 && !usage_items.some((u) => u.code === it.code && u.spec === it.spec)) {
        usage_items.push({ code: it.code, name: it.name, spec: it.spec, qty: used });
      }
    });
  } catch (e) {}
  const usage_summary = usage_items.map((it) => formatUsageItem(it)).join(", ");
  const in_worker = $("returnInWorker").value.trim();
  const origRental = state.rentals.find((x) => x.id === id);
  let finalMemo = memo;
  const keptTags = String(origRental?.memo || "").match(/\[(OUT|IN)_PHOTO:[^\]]+\]/g) || [];
  try {
    const photoUrls = await uploadRentalPhotos([...$("returnPhoto").files,...$("returnPhotoCam").files], "in");
    photoUrls.forEach((u) => keptTags.push(`[IN_PHOTO:${u}]`));
  } catch (err) {
    $("returnError").textContent = err.message;
    $("returnError").classList.remove("hidden");
    return;
  }
  finalMemo = `${memo} ${keptTags.join(" ")}`.trim();

  const { error } = await sb
    .from("rentals")
    .update({
      in_date,
      memo: finalMemo,
      usage_items,
      usage_summary,
      in_worker,
      updated_by: state.user?.email || "",
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    $("returnError").textContent = "반납 저장 실패: " + error.message;
    $("returnError").classList.remove("hidden");
    return;
  }

  closeModal("returnModal");
  await loadData();
  window._lastInPhotos=keptTags.filter(t=>t.startsWith("[IN_PHOTO:")).map(t=>t.slice(10,-1));showUsageShare(origRental?.partner_name, usage_items, state.sets.find((x) => x.id === origRental?.set_id)?.name);
});






async function sharePhotosText(urls, text) {
  try { await navigator.clipboard.writeText(text); } catch (e) {}
  if (urls.length && navigator.canShare) {
    const files = [];
    for (let i = 0; i < urls.length; i++) {
      const blob = await (await fetch(urls[i])).blob();
      files.push(new File([blob], `set-photo-${i + 1}.jpg`, { type: blob.type || "image/jpeg" }));
    }
    if (navigator.canShare({ files })) { await navigator.share({ files, title: text, text }); return; }
  }
  if (navigator.share) { await navigator.share({ text }); return; }
  alert("복사됐어요. 카톡에 붙여넣으세요.");
}
window.shareOutText = async function () {
  try { await sharePhotosText(window._lastOutPhotos || [], window._lastOutText || ""); }
  catch (e) { if (e.name !== "AbortError") alert("공유 실패: " + e.message); }
};
window.shareUsageText = async function () {
  try { await sharePhotosText(window._lastInPhotos || [], window._lastUsageText || ""); }
  catch (e) { if (e.name !== "AbortError") alert("공유 실패: " + e.message); }
};
function showUsageShare(partner, items, setName) {
  const lines = items.length
    ? items.map((it) => `${it.code || "-"} | ${it.name || "-"} | ${it.spec || "-"} | ${it.qty}개`)
    : ["사용량 없음"];
  window._lastUsageText = `[세트 반납 사용량]\n업체명: ${partner || "-"}\n세트명: ${setName || "-"}\n품번 | 품명 | 규격 | 수량\n${lines.join("\n")}`;
  const rows = items.map((it) => `<tr>
    <td style="color:#2563eb;font-weight:700">${escapeHtml(it.code || "-")}</td>
    <td style="color:#059669">${escapeHtml(it.name || "-")}</td>
    <td style="color:#d97706;font-weight:700">${escapeHtml(it.spec || "-")}</td>
    <td style="color:#dc2626;font-weight:800">${it.qty}개</td></tr>`).join("");
  $("removeCompTitle").textContent = "반납 사용량";
  $("removeCompBody").innerHTML = `
    <div style="font-size:16px;font-weight:800;margin-bottom:8px">업체명: ${escapeHtml(partner || "-")}<br>세트명: ${escapeHtml(setName || "-")}</div>
    ${items.length ? `<table class="stat-table"><thead><tr><th>품번</th><th>품명</th><th>규격</th><th>수량</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="empty-state">사용량 없음</div>'}
    <button type="button" class="btn btn-primary" style="width:100%;margin-top:12px" onclick="shareUsageText()">카카오톡으로 공유</button>`;
  openModal("removeCompModal");
}
// AI(Gemini) 키 관리: 최대 4명, 이 기기에만 저장
function loadAiKeys() {
  try { return JSON.parse(localStorage.getItem("aiKeys") || "[]"); } catch { return []; }
}
$("btnAiKeys").addEventListener("click", () => {
  const keys = loadAiKeys();
  $("removeCompTitle").textContent = "AI 키 관리 (최대 4명)";
  $("removeCompBody").innerHTML = `
    <div class="muted-text" style="margin-bottom:8px">각자 발급받은 Gemini API 키를 등록하세요. 키는 이 기기에만 저장돼요.</div>
    ${[0,1,2,3].map((i) => `<div class="comp-row">
      <input type="text" id="aiName-${i}" placeholder="이름" value="${escapeHtml(keys[i]?.name || "")}" style="flex:0 0 90px" />
      <input type="password" id="aiKey-${i}" placeholder="Gemini API 키" value="${escapeHtml(keys[i]?.key || "")}" style="flex:1;min-width:0" />
      <label style="font-size:12px"><input type="radio" name="aiActive" value="${i}" ${keys[i]?.active ? "checked" : ""} /> 사용</label>
      <button type="button" class="btn btn-sm btn-outline" onclick="clearAiKey(${i})">삭제</button>
    </div>`).join("")}
    <button type="button" class="btn btn-primary" style="width:100%;margin-top:12px" onclick="saveAiKeys()">저장</button>`;
  openModal("removeCompModal");
});
window.clearAiKey = function (i) {
  document.getElementById(`aiName-${i}`).value = "";
  document.getElementById(`aiKey-${i}`).value = "";
};
window.saveAiKeys = function () {
  const active = document.querySelector('input[name="aiActive"]:checked')?.value;
  const keys = [0,1,2,3].map((i) => ({
    name: document.getElementById(`aiName-${i}`).value.trim(),
    key: document.getElementById(`aiKey-${i}`).value.trim(),
    active: String(i) === active,
  })).filter((k) => k.key);
  if (keys.length && !keys.some((k) => k.active)) keys[0].active = true;
  localStorage.setItem("aiKeys", JSON.stringify(keys));
  closeModal("removeCompModal");
  alert(`AI 키 ${keys.length}개가 저장됐어요.`);
};
function activeAiKey() {
  const keys = loadAiKeys();
  return keys.find((k) => k.active)?.key || keys[0]?.key || "";
}

window.aiCheckOutPhoto = async function () {
  const files = [...$("rentalPhoto").files,...$("rentalPhotoCam").files];
  if (!files.length) { alert("출고 사진을 먼저 선택하세요."); return; }
  const set = state.sets.find((x) => String(x.id) === String($("rentalSetId").value));
  const cd = set ? setGanapCd(set) : "";
  if (!cd) { alert("이 세트에 가납SET이 연결되어 있지 않아요."); return; }
  await ensureGanapLoaded();
  const items = ganapItemsOf(cd);
  if (!items.length) { alert("구성품이 없습니다."); return; }
  const allKeys = loadAiKeys();
  const ordered = [...allKeys.filter((k) => k.active), ...allKeys.filter((k) => !k.active)];
  if (!ordered.length) { alert("먼저 'AI 키 관리'에서 Gemini API 키를 등록하세요."); return; }
  const btn = $("btnAiCheckOut"); btn.disabled = true; btn.textContent = "AI 확인 중...";
  try {
    const imgParts = await filesToImageParts(files);
    const list = items.map((it, i) => ({ idx: i, code: it.item_cd, name: it.item_nm, spec: it.item_size, base: Number(it.ba_quant) || 0 }));
    const prompt = `출고 전 세트 사진입니다. 구성품 목록(JSON): ${JSON.stringify(list)} 각 품목마다 사진에서 보이는 개수(found)를 세어주세요. 스크류 랙은 길이별 행으로 되어 있고 행마다 보통 3개씩 꽂혀 있습니다. 빈 구멍은 없는 것으로 세고, 스크류 머리가 보이는 것만 세세요. 여러 장 사진이 있으면 같은 부품을 중복으로 세지 말고 가장 잘 보이는 사진 기준으로 세세요.  주의: 와셔(Washer)는 스크류 머리 아래에 끼워진 넓은 링 모양 부품으로, 스크류 랙 아래쪽 행(긴 길이 행)에 스크류와 함께 꽂혀 있습니다. 와셔 품목은 스크류 개수와 별개로, 스크류 머리보다 넓게 퍼진 둥근 테두리(링)가 보이는 개수를 따로 세세요. 링이 스크류 머리에 가려 일부만 보여도 와셔 1개로 세세요. JSON 배열로만 답하세요. 형식: [{"idx":0,"found":2}]`;
    let json = null, lastErr = "";
    for (const k of ordered) {
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(k.key)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ generationConfig:{temperature:0,thinkingConfig:{thinkingBudget:512}}, contents: [{ parts: [{ text: prompt }, ...imgParts] }] }),
      });
      json = await resp.json();
      if (resp.ok) break;
      lastErr = json.error?.message || "AI 호출 실패"; json = null;
    }
    if (!json) throw new Error(lastErr);
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    const arr = JSON.parse(text.match(/\[[\s\S]*\]/)[0]);
    const missing = [];
    arr.forEach((r) => { const it = list[r.idx]; if (it && (parseInt(r.found,10)||0) < it.base) missing.push(`${it.code} ${it.name} ${it.spec||""} 기준 ${it.base}개 / 사진 ${parseInt(r.found,10)||0}개`); });
    $("aiCheckOutResult").innerHTML = missing.length
      ? `<div style="color:#dc2626;font-weight:700">빠진 것 같아요 (${missing.length}종)</div>` + missing.map((m) => `<div style="font-size:13px">${escapeHtml(m)}</div>`).join("")
      : `<div style="color:#059669;font-weight:800">빠진 구성품이 없어 보여요.</div>`;
  } catch (err) {
    alert("AI 확인 실패: " + err.message);
  } finally { btn.disabled = false; btn.textContent = "AI로 빠진 구성품 확인"; }
};
// 반납 사진 AI 인식으로 남은 수량 채우기
window.aiFillRemaining = async function () {
  const allKeys = loadAiKeys();
  const orderedKeys = [...allKeys.filter((k) => k.active), ...allKeys.filter((k) => !k.active)];
  if (!orderedKeys.length) { alert("먼저 'AI 키 관리'에서 Gemini API 키를 등록하세요."); return; }
  const files = [...$("returnPhoto").files,...$("returnPhotoCam").files];
  if (!files.length) { alert("입고 사진을 먼저 선택하세요."); return; }
  const items = JSON.parse($("returnChecklist").dataset.items || "[]");
  if (!items.length) { alert("구성품 체크리스트가 없습니다."); return; }
  const btn = $("btnAiFill"); btn.disabled = true; btn.textContent = "AI 인식 중...";
  try {
    const imgParts = await filesToImageParts(files);
    const prompt = `사진 속 세트 구성품의 남은 수량을 세어주세요. 구성품 목록(JSON): ${JSON.stringify(items.map((it,i)=>({idx:i,code:it.code,name:it.name,spec:it.spec,base:it.base})))} 각 품목마다 사진에서 보이는 개수(remaining)를 세어주세요. 스크류 랙은 길이별 행으로 되어 있고 행마다 보통 3개씩 꽂혀 있습니다. 빈 구멍은 없는 것으로 세고, 스크류 머리가 보이는 것만 세세요. 여러 장 사진이 있으면 같은 부품을 중복으로 세지 말고 가장 잘 보이는 사진 기준으로 세세요.  주의: 와셔(Washer)는 스크류 머리 아래에 끼워진 넓은 링 모양 부품으로, 스크류 랙 아래쪽 행(긴 길이 행)에 스크류와 함께 꽂혀 있습니다. 와셔 품목은 스크류 개수와 별개로, 스크류 머리보다 넓게 퍼진 둥근 테두리(링)가 보이는 개수를 따로 세세요. 링이 스크류 머리에 가려 일부만 보여도 와셔 1개로 세세요. JSON 배열로만 답하세요. 형식: [{"idx":0,"remaining":2}]`;
    let json = null; let lastErr = "";
    for (const entry of orderedKeys) {
      let resp;
      try {
        resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(entry.key)}`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ generationConfig:{temperature:0,thinkingConfig:{thinkingBudget:512}}, contents: [{ parts: [{ text: prompt }, ...imgParts] }] }),
        });
      } catch (e) { lastErr = e.message; continue; }
      json = await resp.json().catch(() => null);
      if (resp.ok && json) {
        // 성공한 키를 사용 중으로 바꿔 다음 호출 때 한도 끝난 키를 다시 거치지 않게 한다
        const saved = loadAiKeys().map((k) => ({ ...k, active: k.key === entry.key }));
        localStorage.setItem("aiKeys", JSON.stringify(saved));
        break;
      }
      lastErr = json?.error?.message || "AI 호출 실패";
      // 한도 초과(429)뿐 아니라 키 오류(400/401/403)도 다음 키로 넘어간다
      if (![400, 401, 403, 429].includes(resp.status) && !/quota|rate|api key/i.test(lastErr)) throw new Error(lastErr);
      json = null;
    }
    if (!json) throw new Error(/not valid|API key/i.test(lastErr) ? "등록된 API 키가 올바르지 않아요. AI 키 관리에서 키를 다시 복사해 넣으세요." : "등록된 모든 키의 무료 한도가 끝났어요. 내일 다시 시도하세요. (" + lastErr + ")");
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    const arr = JSON.parse(text.match(/\[[\s\S]*\]/)[0]);
    arr.forEach((r) => {
      const input = document.querySelector(`.check-remaining[data-idx="${r.idx}"]`);
      if (input) input.value = Math.max(0, parseInt(r.remaining, 10) || 0);
    });
    alert("AI가 남은 수량을 채웠어요. 눈으로 확인 후 저장하세요.");
  } catch (err) {
    alert("AI 인식 실패: " + err.message);
  } finally {
    btn.disabled = false; btn.textContent = "AI로 남은 수량 채우기";
  }
};

// 사진 업로드 (Supabase Storage: rental-photos 버킷)
async function uploadRentalPhoto(file, prefix) {
  if (!file) return "";
  const bmp = (file.type==="image/gif"||/\.gif$/i.test(file.name)) ? null : await createImageBitmap(file).catch(() => null);
  let blob = file;
  if (bmp) {
    const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
    blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.8));
  }
  const form = new FormData();
  form.append("file", blob);
  form.append("upload_preset", "set_photos");
  form.append("folder", `set-inventory/${prefix}`);
  const resp = await fetch("https://api.cloudinary.com/v1_1/kl3zrzmx/image/upload", { method: "POST", body: form });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok || !json.secure_url) throw new Error("사진 저장 실패: " + (json.error?.message || resp.status));
  return json.secure_url;
}


window.shareRentalPhoto = async function (rentalId) {
  const r = state.rentals.find((x) => x.id === rentalId);
  const urls = [...photoUrlsFromMemo(r?.memo, "OUT_PHOTO"), ...photoUrlsFromMemo(r?.memo, "IN_PHOTO")];
  const set = state.sets.find((x) => x.id === r?.set_id);
  const text = `[세트 출고]
업체명: ${r?.partner_name || "-"}
세트명: ${set?.name || "-"}
출고일자: ${r?.out_date || "-"}`;
  try { await sharePhotosText(urls, text); }
  catch (e) { if (e.name !== "AbortError") alert("공유 실패: " + e.message); }
};
window.showRentalPhotos = function (rentalId) {
  const r = state.rentals.find((x) => x.id === rentalId);
  if (!r) return;
  const outs = photoUrlsFromMemo(r.memo, "OUT_PHOTO");
  const inns = photoUrlsFromMemo(r.memo, "IN_PHOTO");
  const out = outs[0] || ""; const inn = inns[0] || "";
  $("removeCompTitle").textContent = "출고·입고 사진";
  $("removeCompBody").innerHTML = `
    ${outs.length ? `<div class="muted-text">출고 사진 ${outs.length}장</div>` + outs.map((u) => `<img src="${u}" style="width:100%;border-radius:8px;margin:4px 0 12px" />`).join("") : ""}
    ${inns.length ? `<div class="muted-text">입고 사진 ${inns.length}장</div>` + inns.map((u) => `<img src="${u}" style="width:100%;border-radius:8px;margin:4px 0" />`).join("") : ""}
    ${!out && !inn ? '<div class="empty-state">저장된 사진이 없습니다.</div>' : `<button type="button" class="btn btn-primary" style="width:100%" onclick="shareRentalPhoto('${rentalId}')">카카오톡으로 공유</button>`}`;
  openModal("removeCompModal");
};
function photoBtn(r) {
  if (!r || r.isRemove) return "";
  const has = photoUrlFromMemo(r.memo, "OUT_PHOTO") || photoUrlFromMemo(r.memo, "IN_PHOTO");
  return has ? ` <button class="btn btn-sm btn-primary" onclick="showRentalPhotos('${r.id}')">사진</button>` : "";
}
function requesterOf(memo){const m=String(memo||"").match(/\[REQ:([^\]]+)\]/);return m?m[1]:"-";}
function cleanMemo(memo) {
  return String(memo || "").replace(/\[(OUT|IN)_PHOTO:[^\]]+\]/g, "").replace(/\[GANAP:[^\]]+\]/g, "").replace(/\[REQ:[^\]]+\]/g,"").trim() || "-";
}
function photoUrlsFromMemo(memo, tag) {
  return [...String(memo || "").matchAll(new RegExp(`\\[${tag}:([^\\]]+)\\]`, "g"))].map((m) => m[1]);
}
async function uploadRentalPhotos(files, prefix) {
  const urls = [];
  for (const f of files) { const u = await uploadRentalPhoto(f, prefix); if (u) urls.push(u); }
  return urls;
}
async function filesToImageParts(files) {
  const parts = [];
  for (const file of files) {
    const dataUrl = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file); });
    parts.push({ inline_data: { mime_type: file.type || "image/jpeg", data: String(dataUrl).split(",")[1] } });
  }
  return parts;
}
function photoUrlFromMemo(memo, tag) {
  const m = String(memo || "").match(new RegExp(`\\[${tag}:([^\\]]+)\\]`));
  return m ? m[1] : "";
}

// Rental modal (single & bulk)
function populateSetSelect(selectedSetId = null, allowAll = false) {
  const { availableSets } = getComputedViews();
  const list = allowAll ? state.sets.filter((s) => s.is_active) : availableSets;
  $("rentalSetId").innerHTML = list
    .map((s) => `<option value="${s.id}" ${s.id === selectedSetId ? "selected" : ""}>${escapeHtml(s.name)}</option>`)
    .join("");
}

window.openNewRentalForSet = function (setId = null) {
  state.bulkSetIds = [];
  $("rentalModalTitle").textContent = "출고(대여) 등록";
  $("rentalId").value = "";
  $("rentalSingleSetField").classList.remove("hidden");
  $("rentalBulkSetsField").classList.add("hidden");
  $("rentalInDateField").classList.remove("hidden");
  $("rentalUsageSummaryField").classList.add("hidden");
  $("rentalSetId").disabled = false;
  populateSetSelect(setId, false);
  $("rentalPartner").value = "";
  $("rentalOutDate").value = todayStr();
  $("rentalInDate").value = "";
  $("rentalUsageSummary").value = "";
  $("rentalMemo").value = "";
  $("rentalOutWorker").value = defaultWorkerName();
  $("btnDeleteRental").classList.add("hidden");
  $("rentalError").classList.add("hidden");
  openModal("rentalModal");
  setTimeout(() => $("rentalPartner").focus(), 50);
};

function openBulkRentalModal() {
  const ids = [...state.selectedSetIds];
  if (ids.length === 0) return;
  if (ids.length === 1) {
    openNewRentalForSet(ids[0]);
    return;
  }
  state.bulkSetIds = ids;
  const setMap = new Map(state.sets.map((s) => [s.id, s]));
  $("rentalModalTitle").textContent = `선택 세트 일괄 출고 (${ids.length}개)`;
  $("rentalId").value = "";
  $("rentalSingleSetField").classList.add("hidden");
  $("rentalBulkSetsField").classList.remove("hidden");
  $("rentalInDateField").classList.add("hidden");
  $("rentalUsageSummaryField").classList.add("hidden");
  $("rentalBulkCount").textContent = ids.length;
  $("rentalBulkTags").innerHTML = ids
    .map((id) => `<span class="tag-chip">${escapeHtml(setMap.get(id)?.name || id)}</span>`)
    .join("");
  $("rentalPartner").value = "";
  $("rentalOutDate").value = todayStr();
  $("rentalInDate").value = "";
  $("rentalUsageSummary").value = "";
  $("rentalMemo").value = "";
  $("rentalOutWorker").value = defaultWorkerName();
  $("btnDeleteRental").classList.add("hidden");
  $("rentalError").classList.add("hidden");
  openModal("rentalModal");
  setTimeout(() => $("rentalPartner").focus(), 50);
}

$("btnBulkOut").addEventListener("click", openBulkRentalModal);
$("btnBulkClear").addEventListener("click", () => {
  state.selectedSetIds.clear();
  render();
});

window.openEditRental = function (rentalId) {
  const r = state.rentals.find((x) => x.id === rentalId);
  if (!r) return;
  state.bulkSetIds = [];
  $("rentalModalTitle").textContent = "수불 내역 수정";
  $("rentalId").value = r.id;
  $("rentalSingleSetField").classList.remove("hidden");
  $("rentalBulkSetsField").classList.add("hidden");
  $("rentalInDateField").classList.remove("hidden");
  $("rentalUsageSummaryField").classList.remove("hidden");
  populateSetSelect(r.set_id, true);
  $("rentalSetId").disabled = false;
  $("rentalPartner").value = r.partner_name;
  $("rentalOutDate").value = r.out_date;
  $("rentalInDate").value = r.in_date || "";
  $("rentalUsageSummary").value = r.usage_summary || "";
  $("rentalMemo").value = cleanMemo(r.memo)==="-"?"":cleanMemo(r.memo); if($("rentalRequester")) $("rentalRequester").value=requesterOf(r.memo)==="-"?"":requesterOf(r.memo);
  $("rentalOutWorker").value = r.out_worker || defaultWorkerName();
  $("btnDeleteRental").classList.remove("hidden");
  $("rentalError").classList.add("hidden");
  openModal("rentalModal");
};

$("btnNewRental").addEventListener("click", () => openNewRentalForSet(null));

$("rentalForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("rentalError").classList.add("hidden");

  const id = $("rentalId").value;
  const partner_name = $("rentalPartner").value.trim();
  const out_date = $("rentalOutDate").value;
  const in_date = $("rentalInDate").value || null;
  const usage_summary = $("rentalUsageSummary").value.trim();
  let memo = $("rentalMemo").value.trim(); const req=$("rentalRequester")?.value.trim(); if(req) memo=`[REQ:${req}] ${memo}`.trim();
  const out_worker = $("rentalOutWorker").value.trim();
  try {
    const photoUrls = await uploadRentalPhotos([...$("rentalPhoto").files,...$("rentalPhotoCam").files], "out");
    if (photoUrls.length) memo = `${memo} ${photoUrls.map((u) => `[OUT_PHOTO:${u}]`).join(" ")}`.trim();
  } catch (err) {
    $("rentalError").textContent = err.message;
    $("rentalError").classList.remove("hidden");
    return;
  }

  if (!partner_name || !out_date) {
    $("rentalError").textContent = "거래처와 출고일을 입력하세요.";
    $("rentalError").classList.remove("hidden");
    return;
  }

  let res;
  if (id) {
    const set_id = $("rentalSetId").value;
    res = await sb
      .from("rentals")
      .update({ set_id, partner_name, out_date, in_date, usage_summary, memo, out_worker, updated_by: state.user?.email || "", updated_at: new Date().toISOString() })
      .eq("id", id);
  } else if (state.bulkSetIds.length > 1) {
    const rows = state.bulkSetIds.map((set_id) => ({
      set_id,
      partner_name,
      out_date,
      in_date: null,
      memo,
      out_worker,
      updated_by: state.user?.email || "",
    }));
    res = await sb.from("rentals").insert(rows);
  } else {
    const set_id = $("rentalSetId").value;
    if (!set_id) {
      $("rentalError").textContent = "출고할 세트를 선택하세요.";
      $("rentalError").classList.remove("hidden");
      return;
    }
    res = await sb.from("rentals").insert({ set_id, partner_name, out_date, in_date, memo, out_worker, updated_by: state.user?.email || "" });
  }

  if (res.error) {
    $("rentalError").textContent = "저장 실패: " + res.error.message;
    $("rentalError").classList.remove("hidden");
    return;
  }

  const shareSetIds = state.bulkSetIds.length > 1 ? [...state.bulkSetIds] : [$("rentalSetId").value];
  state.selectedSetIds.clear();
  state.bulkSetIds = [];
  closeModal("rentalModal");
  await loadData();
  if (!id) {
    const names = shareSetIds.map((sid) => state.sets.find((x) => x.id === sid)?.name || "-").join(", ");
    window._lastOutText = `[세트 출고]\n업체명: ${partner_name}\n세트명: ${names}\n출고일자: ${out_date}`;
    window._lastOutPhotos = photoUrlsFromMemo(memo, "OUT_PHOTO");
    $("removeCompTitle").textContent = "세트 출고";
    $("removeCompBody").innerHTML = `<pre style="white-space:pre-wrap;font-size:15px;line-height:1.6">${escapeHtml(window._lastOutText)}</pre>
      <button type="button" class="btn btn-primary" style="width:100%;margin-top:12px" onclick="shareOutText()">카카오톡으로 공유</button>`;
    openModal("removeCompModal");
  }
});

$("btnDeleteRental").addEventListener("click", async () => {
  const id = $("rentalId").value;
  if (!id || !confirm("이 수불 이력을 삭제할까요?")) return;
  const { error } = await sb.from("rentals").delete().eq("id", id);
  if (error) {
    $("rentalError").textContent = "삭제 실패: " + error.message;
    $("rentalError").classList.remove("hidden");
    return;
  }
  closeModal("rentalModal");
  await loadData();
});

// Add new set
$("btnNewSet").addEventListener("click", () => {
  $("newSetName").value = "";
  $("newSetNote").value = "";
  $("setError").classList.add("hidden");
  openModal("setModal");
});

$("setForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("setError").classList.add("hidden");
  const name = $("newSetName").value.trim();
  const note = $("newSetNote").value.trim();
  const maxOrder = state.sets.reduce((m, s) => Math.max(m, s.sort_order || 0), 0);
  const { error } = await sb.from("sets").insert({ name, note, sort_order: maxOrder + 1 });
  if (error) {
    $("setError").textContent = "추가 실패: " + error.message;
    $("setError").classList.remove("hidden");
    return;
  }
  closeModal("setModal");
  await loadData();
});


// 공용 기구 Screw Driver Handle (IS08-01) 자동 출고/반납 연동
const COMMON_HANDLE_NAME = "Screw Driver Handle";
const COMMON_HANDLE_CODE = "IS08-01";
async function compositionHasCommonHandle(item) {
  if (!item || item.name === COMMON_HANDLE_NAME) return false;
  await ensureGanapLoaded();
  const setCd = REMOVE_SET_MAP[item.name];
  if (!setCd) return false;
  return ganapItemsOf(setCd).some((it) => String(it.item_cd || "").trim().toUpperCase() === COMMON_HANDLE_CODE);
}
function commonHandleItem() {
  return state.removeSets.find((r) => r.name === COMMON_HANDLE_NAME) || null;
}
async function autoHandleOut(parentItem, qty, partner_name, tx_date, worker_name) {
  const handle = commonHandleItem();
  if (!handle) return;
  await sb.from("remove_set_logs").insert({
    remove_set_id: handle.id, tx_type: "OUT", qty, partner_name, tx_date,
    note: `자동 출고 (${parentItem.name} 출고 연동, ${COMMON_HANDLE_CODE})`,
    worker_name, in_worker: "", in_date: null, created_by: state.user?.email || "",
  });
  await sb.from("remove_sets")
    .update({ base_stock: Math.max(0, (handle.base_stock ?? 0) - qty), updated_at: new Date().toISOString() })
    .eq("id", handle.id);
}
async function autoHandleReturn(parentItem, qty, partner_name, in_date, in_worker) {
  const handle = commonHandleItem();
  if (!handle) return;
  const autoLog = state.removeLogs.find((l) =>
    l.remove_set_id === handle.id && l.tx_type === "OUT" && !l.in_date &&
    String(l.note || "").includes(parentItem.name) &&
    (l.partner_name || "") === (partner_name || ""));
  if (autoLog) {
    await sb.from("remove_set_logs").update({ in_date, in_worker }).eq("id", autoLog.id);
  }
  await sb.from("remove_sets")
    .update({ base_stock: (handle.base_stock ?? 0) + qty, updated_at: new Date().toISOString() })
    .eq("id", handle.id);
}


window.saveRemoveItem = async function (id) {
  const name = document.getElementById(`remName-${id}`)?.value.trim();
  const base_stock = parseInt(document.getElementById(`remStock-${id}`)?.value, 10);
  const note = document.getElementById(`remNote-${id}`)?.value.trim() || "";
  if (!name) { alert("품목명을 입력하세요."); return; }
  if (Number.isNaN(base_stock) || base_stock < 0) { alert("재고 수량은 0 이상이어야 합니다."); return; }
  const { error } = await sb.from("remove_sets")
    .update({ name, base_stock, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) { alert("저장 실패: " + error.message); return; }
  await loadData();
  alert("저장됐어요.");
};


// 대여세트 <-> 가납SET 연결
function setGanapCd(set) {
  if (set.ganap_set_cd) return set.ganap_set_cd;
  const m = String(set.note || "").match(/\[GANAP:([^\]]+)\]/);
  return m ? m[1] : "";
}
function suggestGanapCd(setName) {
  const base = String(setName).replace(/[-_ ]?\d+$/, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!base) return "";
  const hit = state.ganapSets.find((g) => {
    const cd = String(g.set_cd).toLowerCase().replace(/[^a-z0-9]/g, "");
    const nm = String(g.set_nm || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    return cd.includes(base) || nm.includes(base);
  });
  return hit ? hit.set_cd : "";
}
$("btnSetGanapLink").addEventListener("click", async () => {
  await ensureGanapLoaded();
  $("removeCompTitle").textContent = "대여세트 가납SET 연결";
  const datalist = `<datalist id="ganapList">${state.ganapSets.map((g) => `<option value="${escapeHtml(g.set_cd)}">${escapeHtml(g.set_nm || "")}</option>`).join("")}</datalist>`;
  const labelOf = (cd) => cd || "";
  $("removeCompBody").innerHTML = `
    <div class="muted-text" style="margin-bottom:8px">세트마다 가납SET 코드를 검색해서 선택하세요. 전체 ${state.ganapSets.length}개가 등록돼 있어요.</div>${datalist}
    <div class="comp-list">${state.sets.filter((x) => x.is_active).map((set) => `
      <div class="comp-row"><span class="comp-main"><strong>${escapeHtml(set.name)}</strong></span>
      <input id="link-${set.id}" list="ganapList" placeholder="코드 검색 (예: CCS)" value="${escapeHtml(labelOf(setGanapCd(set) || suggestGanapCd(set.name)))}" style="flex:1;min-width:0" /></div>`).join("")}</div>
    <button type="button" class="btn btn-primary" style="width:100%;margin-top:12px" onclick="saveSetGanapLinks()">연결 저장</button>`;
  openModal("removeCompModal");
});
window.saveSetGanapLinks = async function () {
  const changed = [];
  for (const set of state.sets.filter((x) => x.is_active)) {
    const cd = (document.getElementById(`link-${set.id}`)?.value || "").split("·")[0].trim();
    if (cd && !state.ganapSets.some((g) => g.set_cd === cd)) { alert(`${set.name}: 등록되지 않은 가납SET 코드예요 (${cd})`); return; }
    if (cd === setGanapCd(set)) continue;
    if (cd && !state.ganapSets.some((g) => g.set_cd === cd)) {
      alert(`${set.name}: '${cd}'는 등록된 가납SET 코드가 아니에요. 목록에서 선택해 주세요.`);
      return;
    }
    const first = await sb.from("sets").update({ ganap_set_cd: cd || null }).eq("id", set.id).select("id,ganap_set_cd");
    if (!first.error && !(first.data && first.data.length)) {
      alert("저장 권한이 없어 연결이 저장되지 않았어요. 입력자 로그인 상태를 확인하세요.");
      return;
    }
    if (first.error) {
      const note = String(set.note || "").replace(/\[GANAP:[^\]]+\]\s?/, "");
      const res = await sb.from("sets").update({ note: cd ? `[GANAP:${cd}] ${note}`.trim() : note }).eq("id", set.id).select("id,note");
      if (res.error) { alert("저장 실패: " + res.error.message); return; }
      if (!(res.data && res.data.length)) { alert("저장 권한이 없어 연결이 저장되지 않았어요. 입력자 로그인 상태를 확인하세요."); return; }
    }
    changed.push({ id: set.id, name: set.name, cd });
  }
  closeModal("removeCompModal");
  await loadData();
  const failed = changed.filter((c) => {
    const saved = state.sets.find((x) => String(x.id) === String(c.id));
    return !saved || setGanapCd(saved) !== c.cd;
  });
  if (failed.length) {
    alert(`연결이 저장되지 않은 세트: ${failed.map((c) => c.name).join(", ")}`);
    return;
  }
  const check = await sb.from("sets").select("name,note").eq("is_active", true);
  const saved = (check.data || []).filter((x) => /\[GANAP:/.test(x.note || "")).length;
  alert(`연결이 저장됐어요. (연결된 세트 ${saved}개)`);
};

// Remove set 입출고
window.openRemoveTxModal = function (itemId = null, txType = "OUT") {
  $("removeTxItemId").innerHTML = state.removeSets
    .map(
      (r) =>
        `<option value="${r.id}" ${r.id === itemId ? "selected" : ""}>${escapeHtml(r.name)} (현재 ${r.base_stock ?? 0}개)</option>`
    )
    .join("");
  document.querySelectorAll('input[name="removeTxType"]').forEach((el) => {
    el.checked = el.value === txType;
  });
  $("removeTxQty").value = 1;
  $("removeTxPartner").value = "";
  $("removeTxDate").value = todayStr();
  $("removeTxWorker").value = defaultWorkerName();
  $("removeTxNote").value = ""; if($("removeTxRequester")) $("removeTxRequester").value="";
  $("removeTxPhoto").value = "";
  $("removeTxError").classList.add("hidden");
  openModal("removeTxModal");
  setTimeout(() => $("removeTxPartner").focus(), 50);
};

$("btnNewRemoveTx").addEventListener("click", () => openRemoveTxModal(null, "OUT"));

$("removeTxForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("removeTxError").classList.add("hidden");

  const remove_set_id = $("removeTxItemId").value;
  const tx_type = document.querySelector('input[name="removeTxType"]:checked')?.value || "OUT";
  const qty = parseInt($("removeTxQty").value, 10);
  const partner_name = $("removeTxPartner").value.trim();
  const tx_date = $("removeTxDate").value;
  const worker_name = $("removeTxWorker").value.trim();
  let note = $("removeTxNote").value.trim(); const mreq=$("removeTxRequester")?.value.trim(); if(mreq) note=`[REQ:${mreq}] ${note}`.trim();
  let removePhotoUrls = [];
  try {
    removePhotoUrls = await uploadRentalPhotos([...$("removeTxPhoto").files,...$("removeTxPhotoCam").files], tx_type === "OUT" ? "out" : "in");
    if (removePhotoUrls.length) note = `${note} ${removePhotoUrls.map((u) => `[${tx_type}_PHOTO:${u}]`).join(" ")}`.trim();
  } catch (err) {
    $("removeTxError").textContent = err.message;
    $("removeTxError").classList.remove("hidden");
    return;
  }

  const item = state.removeSets.find((r) => r.id === remove_set_id);
  if (!item) {
    $("removeTxError").textContent = "품목을 선택하세요.";
    $("removeTxError").classList.remove("hidden");
    return;
  }
  if (!qty || qty <= 0) {
    $("removeTxError").textContent = "수량은 1개 이상이어야 합니다.";
    $("removeTxError").classList.remove("hidden");
    return;
  }
  const currentStock = item.base_stock ?? 0;
  if (tx_type === "OUT" && qty > currentStock) {
    $("removeTxError").textContent = `현재 재고(${currentStock}개)보다 많이 출고할 수 없습니다.`;
    $("removeTxError").classList.remove("hidden");
    return;
  }

  const hasHandle = tx_type === "OUT" ? await compositionHasCommonHandle(item) : false;
  if (hasHandle) {
    const handle = commonHandleItem();
    if (!handle || (handle.base_stock ?? 0) < qty) {
      $("removeTxError").textContent = `Screw Driver Handle(${COMMON_HANDLE_CODE}) 재고가 부족합니다. 현재 ${handle?.base_stock ?? 0}개`;
      $("removeTxError").classList.remove("hidden");
      return;
    }
  }
  const nextQty = tx_type === "IN" ? currentStock + qty : currentStock - qty;
  const { error: logErr } = await sb.from("remove_set_logs").insert({
    remove_set_id,
    tx_type,
    qty,
    partner_name,
    tx_date,
    note,
    worker_name,
    in_worker: "",
    in_date: null,
    created_by: state.user?.email || "",
  });
  if (logErr) {
    $("removeTxError").textContent = "이력 저장 실패: " + logErr.message;
    $("removeTxError").classList.remove("hidden");
    return;
  }

  const { error: updErr } = await sb
    .from("remove_sets")
    .update({ base_stock: nextQty, updated_at: new Date().toISOString() })
    .eq("id", remove_set_id);
  if (updErr) {
    $("removeTxError").textContent = "재고 반영 실패: " + updErr.message;
    $("removeTxError").classList.remove("hidden");
    return;
  }

  if (hasHandle) await autoHandleOut(item, qty, partner_name, tx_date, worker_name);
  closeModal("removeTxModal");
  await loadData();
  window._lastOutText = `[리무브세트 ${tx_type === "OUT" ? "출고" : "입고"}]\n업체명: ${partner_name || "-"}\n세트명: ${item.name}\n${tx_type === "OUT" ? "출고" : "입고"}일자: ${tx_date}`;
  window._lastOutPhotos = removePhotoUrls;
  $("removeCompTitle").textContent = `리무브세트 ${tx_type === "OUT" ? "출고" : "입고"}`;
  $("removeCompBody").innerHTML = `<pre style="white-space:pre-wrap;font-size:15px;line-height:1.6">${escapeHtml(window._lastOutText)}</pre>
    <button type="button" class="btn btn-primary" style="width:100%;margin-top:12px" onclick="shareOutText()">카카오톡으로 공유</button>`;
  openModal("removeCompModal");
});

window.cancelRemoveTx = async function (logId) {
  const log = state.removeLogs.find((l) => l.id === logId);
  const item = state.removeSets.find((r) => r.id === log?.remove_set_id);
  if (!log || !item) return;
  const isActiveOut = log.tx_type === "OUT" && !log.in_date;
  const isReturnedOut = log.tx_type === "OUT" && !!log.in_date;
  const actionLabel = log.tx_type === "IN" ? "입고" : isActiveOut ? "출고(대여중)" : "반납완료 출고";
  const effectText = isActiveOut
    ? `재고를 ${log.qty}개 되돌립니다`
    : isReturnedOut
    ? "이미 반납되어 재고 변동은 없습니다"
    : `재고에서 ${log.qty}개를 차감합니다`;
  if (!confirm(`[${item.name}] ${log.tx_date} ${actionLabel} ${log.qty}개 내역을 취소할까요? (${effectText})`)) {
    return;
  }
  const currentStock = item.base_stock ?? 0;
  let restoredQty = currentStock;
  if (isActiveOut) restoredQty = currentStock + log.qty;
  else if (log.tx_type === "IN") restoredQty = Math.max(0, currentStock - log.qty);
  const { error: delErr } = await sb.from("remove_set_logs").delete().eq("id", logId);
  if (delErr) {
    alert("취소 실패: " + delErr.message);
    return;
  }
  if (isActiveOut && await compositionHasCommonHandle(item)) {
    await autoHandleReturn(item, log.qty, log.partner_name, todayStr(), defaultWorkerName());
  }
  if (restoredQty !== currentStock) {
    const { error: updErr } = await sb
      .from("remove_sets")
      .update({ base_stock: restoredQty, updated_at: new Date().toISOString() })
      .eq("id", item.id);
    if (updErr) alert("재고 복원 실패: " + updErr.message);
  }
  await loadData();
};

// Remove-set return modal (calendar date pick + worker)
function renderRemoveReturnCalendar() {
  const cal = $("removeReturnCalendar");
  const y = state.remReturnCalYear;
  const m = state.remReturnCalMonth;
  const selected = $("removeReturnDate").value;
  const today = todayStr();

  const firstDow = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();

  let html = `
    <div class="mini-cal-head">
      <button type="button" class="mini-cal-nav" id="remCalPrevBtn">&lsaquo;</button>
      <span class="mini-cal-title">${y}년 ${m + 1}월</span>
      <button type="button" class="mini-cal-nav" id="remCalNextBtn">&rsaquo;</button>
    </div>
    <div class="mini-cal-grid">
      <div class="mini-cal-dow sun">일</div>
      <div class="mini-cal-dow">월</div>
      <div class="mini-cal-dow">화</div>
      <div class="mini-cal-dow">수</div>
      <div class="mini-cal-dow">목</div>
      <div class="mini-cal-dow">금</div>
      <div class="mini-cal-dow sat">토</div>
  `;
  for (let i = 0; i < firstDow; i++) {
    html += `<button type="button" class="mini-cal-day" disabled></button>`;
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const cls = ["mini-cal-day"];
    if (ds === today) cls.push("is-today");
    if (ds === selected) cls.push("is-selected");
    html += `<button type="button" class="${cls.join(" ")}" data-date="${ds}">${d}</button>`;
  }
  html += `</div>`;
  cal.innerHTML = html;

  $("remCalPrevBtn").addEventListener("click", () => {
    state.remReturnCalMonth -= 1;
    if (state.remReturnCalMonth < 0) {
      state.remReturnCalMonth = 11;
      state.remReturnCalYear -= 1;
    }
    renderRemoveReturnCalendar();
  });
  $("remCalNextBtn").addEventListener("click", () => {
    state.remReturnCalMonth += 1;
    if (state.remReturnCalMonth > 11) {
      state.remReturnCalMonth = 0;
      state.remReturnCalYear += 1;
    }
    renderRemoveReturnCalendar();
  });
  cal.querySelectorAll("[data-date]").forEach((btn) => {
    btn.addEventListener("click", () => {
      $("removeReturnDate").value = btn.dataset.date;
      renderRemoveReturnCalendar();
    });
  });
}

window.openRemoveReturnModal = function (logId) {
  const log = state.removeLogs.find((l) => l.id === logId);
  if (!log || log.tx_type !== "OUT" || log.in_date) return;
  const item = state.removeSets.find((r) => r.id === log.remove_set_id);
  state.removeReturnLogId = log.id;
  $("removeReturnLogId").value = log.id;
  $("removeReturnInfoBox").innerHTML = `
    <strong>${escapeHtml(item?.name || "(삭제된 품목)")}</strong>
    ${renderPartnerBadge(log.partner_name)}
    <span class="muted-text">출고일: ${escapeHtml(log.tx_date)}</span>
    <span class="muted-text">대여 수량: ${log.qty}개</span>
    <span class="muted-text">작업자: ${workerCell(log.worker_name)}</span>
  `;
  const today = todayStr();
  $("removeReturnDate").value = today;
  const [yy, mm] = today.split("-").map(Number);
  state.remReturnCalYear = yy;
  state.remReturnCalMonth = mm - 1;
  renderRemoveReturnCalendar();
  $("removeReturnWorker").value = defaultWorkerName();
  $("removeReturnNote").value = "";
  $("removeReturnError").classList.add("hidden");
  openModal("removeReturnModal");
};

$("removeReturnDate").addEventListener("change", (e) => {
  if (e.target.value) {
    const [yy, mm] = e.target.value.split("-").map(Number);
    state.remReturnCalYear = yy;
    state.remReturnCalMonth = mm - 1;
    renderRemoveReturnCalendar();
  }
});

$("btnRemoveReturnToday").addEventListener("click", () => {
  const t = todayStr();
  $("removeReturnDate").value = t;
  const [yy, mm] = t.split("-").map(Number);
  state.remReturnCalYear = yy;
  state.remReturnCalMonth = mm - 1;
  renderRemoveReturnCalendar();
});

$("removeReturnForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("removeReturnError").classList.add("hidden");
  const logId = $("removeReturnLogId").value;
  const in_date = $("removeReturnDate").value;
  const in_worker = $("removeReturnWorker").value.trim();
  const noteInput = $("removeReturnNote").value.trim();
  if (!in_date) {
    $("removeReturnError").textContent = "반납일을 선택하세요.";
    $("removeReturnError").classList.remove("hidden");
    return;
  }
  const log = state.removeLogs.find((l) => l.id === logId);
  const item = state.removeSets.find((r) => r.id === log?.remove_set_id);
  if (!log || log.in_date) {
    $("removeReturnError").textContent = "이미 반납된 건이거나 존재하지 않는 이력입니다.";
    $("removeReturnError").classList.remove("hidden");
    return;
  }
  const payload = { in_date, in_worker };
  if (noteInput) payload.note = noteInput;
  const { error } = await sb.from("remove_set_logs").update(payload).eq("id", logId);
  if (error) {
    $("removeReturnError").textContent = "반납 저장 실패: " + error.message;
    $("removeReturnError").classList.remove("hidden");
    return;
  }
  if (item) {
    const nextStock = (item.base_stock ?? 0) + log.qty;
    const { error: updErr } = await sb
      .from("remove_sets")
      .update({ base_stock: nextStock, updated_at: new Date().toISOString() })
      .eq("id", item.id);
    if (updErr) {
      $("removeReturnError").textContent = "재고 복원 실패: " + updErr.message;
      $("removeReturnError").classList.remove("hidden");
      return;
    }
  }
  if (item && await compositionHasCommonHandle(item)) {
    await autoHandleReturn(item, log.qty, log.partner_name, in_date, in_worker);
  }
  closeModal("removeReturnModal");
  await loadData();
});

// Remove-set sub tab switching
document.querySelectorAll("[data-rtab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.removeSubtab = btn.dataset.rtab;
    render();
  });
});

// Add new remove set item
$("btnNewRemoveItem").addEventListener("click", () => {
  $("newRemoveName").value = "";
  $("newRemoveQty").value = 0;
  $("newRemoveNote").value = "";
  $("removeItemError").classList.add("hidden");
  openModal("removeItemModal");
});

$("removeItemForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("removeItemError").classList.add("hidden");
  const name = $("newRemoveName").value.trim();
  const base_stock = parseInt($("newRemoveQty").value, 10) || 0;
  const maxOrder = state.removeSets.reduce((m, s) => Math.max(m, s.sort_order || 0), 0);
  const { error } = await sb.from("remove_sets").insert({ name, base_stock, sort_order: maxOrder + 1 });
  if (error) {
    $("removeItemError").textContent = "추가 실패: " + error.message;
    $("removeItemError").classList.remove("hidden");
    return;
  }
  closeModal("removeItemModal");
  await loadData();
});

// Admin user management (Edge Function: admin-users)
async function callAdminApi(payload) {
  const { data: sessionData } = await sb.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error("로그인이 필요합니다.");
  const res = await fetch(`${SUPABASE_URL}/functions/v1/admin-users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      apikey: SUPABASE_KEY,
    },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `요청 실패 (${res.status})`);
  return json;
}

async function loadAdminUsers() {
  $("adminError").classList.add("hidden");
  $("adminUsersBody").innerHTML = `<tr><td colspan="5" class="muted-text">불러오는 중...</td></tr>`;
  try {
    const { users } = await callAdminApi({ action: "list" });
    state.editors = users;
    $("adminUsersBody").innerHTML = users
      .map((u) => {
        const isRootAdmin = u.email.toLowerCase() === "rmagustjr@gmail.com";
        const roleBadge =
          u.role === "admin"
            ? `<span class="badge badge-admin">관리자</span>`
            : `<span class="badge badge-editor">입력자</span>`;
        const accountBadge = u.has_account
          ? `<span class="badge badge-ok">생성됨</span>`
          : `<span class="badge badge-readonly">미가입</span>`;
        return `<tr>
          <td><strong>${escapeHtml(cleanWorkerName(u.name))}</strong><br><label class="btn btn-sm btn-outline">사진 교체<input type="file" accept="image/*" style="display:none" onchange="adminSetPhoto('${escapeHtml(u.email)}',this)"></label><label style="display:block"><input type="checkbox" ${String(u.name||"").includes("[NOPHOTO]")?"":"checked"} onchange="adminTogglePhoto('${escapeHtml(u.email)}',this.checked)"> 사진 보이기</label></td>
          <td>${escapeHtml(u.email)}</td>
          <td>${roleBadge}</td>
          <td>${accountBadge}</td>
          <td>
            ${
              u.has_account
                ? `<button class="btn btn-sm btn-outline" onclick="adminResetPw('${escapeHtml(u.email)}')">비번 변경</button>`
                : ""
            }
            ${
              !isRootAdmin
                ? `<button class="btn btn-sm btn-ghost" onclick="adminToggleRole('${escapeHtml(u.email)}', '${u.role === "admin" ? "editor" : "admin"}')">${u.role === "admin" ? "입력자로" : "관리자로"}</button>
                   <button class="btn btn-sm btn-danger-outline" onclick="adminDeleteUser('${u.id}', '${escapeHtml(u.email)}')">삭제</button>`
                : `<span class="muted-text">기본 관리자</span>`
            }
          </td>
        </tr>`;
      })
      .join("");
  } catch (err) {
    $("adminError").textContent = err.message;
    $("adminError").classList.remove("hidden");
    $("adminUsersBody").innerHTML = "";
  }
}

$("btnAdminPanel").addEventListener("click", () => {
  $("adminCreateMsg").textContent = "";
  $("adminError").classList.add("hidden");
  openModal("adminModal");
  loadAdminUsers();
});

$("adminCreateForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("adminError").classList.add("hidden");
  $("adminCreateMsg").textContent = "계정 생성 중...";
  const email = $("adminNewEmail").value.trim();
  const name = $("adminNewName").value.trim();
  const password = $("adminNewPassword").value;
  const role = $("adminNewRole").value;
  try {
    await callAdminApi({ action: "create", email, name, password, role });
    $("adminNewEmail").value = "";
    $("adminNewName").value = "";
    $("adminNewPassword").value = "";
    $("adminCreateMsg").textContent = `${email} 계정이 생성되었습니다.`;
    await loadAdminUsers();
    await refreshAuth();
  } catch (err) {
    $("adminCreateMsg").textContent = "";
    $("adminError").textContent = err.message;
    $("adminError").classList.remove("hidden");
  }
});

window.adminResetPw = async function (email) {
  const pw = prompt(`${email} 계정의 새 비밀번호(6자 이상)를 입력하세요.`);
  if (!pw) return;
  if (pw.length < 6) {
    alert("비밀번호는 6자 이상이어야 합니다.");
    return;
  }
  try {
    await callAdminApi({ action: "reset_password", email, password: pw });
    alert(`${email} 비밀번호가 변경되었습니다.`);
  } catch (err) {
    alert("변경 실패: " + err.message);
  }
};

window.adminToggleRole = async function (email, nextRole) {
  try {
    await callAdminApi({ action: "update_role", email, role: nextRole });
    await loadAdminUsers();
  } catch (err) {
    alert("권한 변경 실패: " + err.message);
  }
};

window.adminDeleteUser = async function (id, email) {
  if (!confirm(`${email} 계정의 권한과 아이디를 삭제할까요?`)) return;
  try {
    await callAdminApi({ action: "delete", id, email, deleteAuth: true });
    await loadAdminUsers();
  } catch (err) {
    alert("삭제 실패: " + err.message);
  }
};

// Excel export per active menu
$("btnExportExcel").addEventListener("click", () => {
  const { availableSets, rentedList, overdueList, pastRentals } = getComputedViews();
  const remViews = getRemoveViews();
  const today = todayStr();
  const wb = XLSX.utils.book_new();
  let filename = `세트수불_${today}.xlsx`;

  if (state.tab === "ganap") {
    const sets = filteredGanapSets();
    const setData = sets.map((s, i) => ({
      번호: i + 1,
      SET코드: s.set_cd,
      SET명: s.set_nm,
      품목유형: s.item_type_nm || s.item_type || "",
      대분류: s.len_l_nm || "",
      중분류: s.len_m_nm || "",
      소분류: s.len_s_nm || "",
      월단기횟수: s.month_av_nm || s.month_av_count || "",
      품목수: s.prd_count ?? 0,
      적용일자: s.apply_date || "",
      종료일자: s.end_date || "",
      비고: s.remark || "",
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(setData), "가납SET목록");
    const sel = state.ganapSets.find((x) => x.set_cd === state.ganapSelected);
    if (sel) {
      const items = ganapItemsOf(sel.set_cd).map((it, i) => ({
        순번: i + 1,
        품번: it.item_cd || "",
        품목명: it.item_nm || "",
        규격: it.item_size || "",
        단위: it.item_unit || "",
        기본수량: it.ba_quant ?? 0,
        보험코드: it.ins_code || "",
        보험수가: it.ins_medical_charge ?? 0,
        소모품: String(it.expendable || "") === "1" ? "예" : "",
      }));
      const sheetName = ("SET구성_" + sel.set_cd).replace(/[\\\/\?\*\[\]:]/g, "_").slice(0, 31);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(items), sheetName);
    }
    filename = `가납SET관리_${today}.xlsx`;
  } else if (state.tab === "available") {
    const data = filterBySearch(availableSets, ["name", "lastPartner", "note"]).map((s, i) => ({
      번호: i + 1,
      세트명: s.name,
      상태: "대여가능",
      최근거래처: s.lastPartner,
      최근반납일: s.lastInDate,
      비고: s.note || "",
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "대여가능세트");
    filename = `대여가능세트_${today}.xlsx`;
  } else if (state.tab === "rented") {
    const data = filterBySearch(rentedList, ["setName", "partner_name", "memo", "out_worker"]).map((r, i) => ({
      번호: i + 1,
      세트명: r.setName,
      거래처: r.partner_name,
      출고일: r.out_date,
      출고표기: r.out_label || "",
      출고자: cleanWorkerName(r.out_worker),
      경과일: r.days,
      비고: r.memo || "",
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "대여중인세트");
    filename = `대여중인세트_${today}.xlsx`;
  } else if (state.tab === "overdue") {
    const data = filterBySearch(overdueList, ["setName", "partner_name", "memo", "out_worker"]).map((r, i) => ({
      번호: i + 1,
      세트명: r.setName,
      거래처: r.partner_name,
      출고일: r.out_date,
      출고표기: r.out_label || "",
      출고자: cleanWorkerName(r.out_worker),
      경과일: r.days,
      비고: r.memo || "",
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "7일이상세트");
    filename = `7일이상_장기대여세트_${today}.xlsx`;
  } else if (state.tab === "history") {
    const data = filterBySearch(pastRentals, ["setName", "partner_name", "usageText", "memo", "out_worker", "in_worker"]).map((r, i) => ({
      번호: i + 1,
      세트명: r.setName,
      거래처: r.partner_name,
      출고일: r.out_date,
      입고일: r.in_date,
      대여기간일수: r.days,
      사용량: r.usageText === "-" ? "" : r.usageText,
      출고자: cleanWorkerName(r.out_worker),
      반납자: cleanWorkerName(r.in_worker),
      비고: r.memo || "",
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "이전대여이력");
    filename = `이전대여이력_${today}.xlsx`;
  } else if (state.tab === "remove") {
    const sub = state.removeSubtab;
    if (sub === "rented") {
      const data = filterBySearch(remViews.activeOut, ["itemName", "partner_name", "worker_name", "note"]).map((l, i) => ({
        번호: i + 1,
        품목명: l.itemName,
        거래처: l.partner_name || "",
        출고일: l.tx_date,
        경과일: l.days,
        대여수량: l.qty,
        작업자: cleanWorkerName(l.worker_name),
        비고: l.note || "",
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "리무브세트_대여중");
      filename = `리무브세트_대여중_${today}.xlsx`;
    } else if (sub === "history") {
      const data = filterBySearch(remViews.history, ["itemName", "partner_name", "worker_name", "in_worker", "note"]).map((l, i) => ({
        번호: i + 1,
        출고일: l.tx_date,
        반납일: l.in_date || "",
        구분: l.tx_type === "IN" ? "입고" : "반납완료",
        품목명: l.itemName,
        수량: l.qty,
        거래처: l.partner_name || "",
        작업자: cleanWorkerName(l.worker_name),
        반납자: cleanWorkerName(l.in_worker),
        비고: l.note || "",
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "리무브세트_이전이력");
      filename = `리무브세트_이전이력_${today}.xlsx`;
    } else {
      const data = filterBySearch(remViews.available, ["name", "note"]).map((item, i) => ({
        번호: i + 1,
        품목명: item.name,
        대여가능수량: item.base_stock ?? 0,
        비고: item.note || "",
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "리무브세트_대여가능");
      filename = `리무브세트_대여가능_${today}.xlsx`;
    }
  }

  XLSX.writeFile(wb, filename);
});

// Wire autocompletes
attachAutocomplete($("searchInput"), $("searchAcList"), getSearchSuggestions, (picked) => {
  $("searchInput").value = picked.value;
  state.search = picked.value;
  render();
});
attachAutocomplete($("rentalPartner"), $("rentalPartnerAcList"), getPartnerSuggestions, (picked) => {
  $("rentalPartner").value = picked.value;
});
attachAutocomplete($("removeTxPartner"), $("removeTxPartnerAcList"), getPartnerSuggestions, (picked) => {
  $("removeTxPartner").value = picked.value;
});

// Init
(async function init() {
  wireGanapFilter();
  await refreshAuth();
  await loadData();
})();

// Mobile: label table cells with their column header for card layout
(function labelTableCells() {
  function labelAll() {
    document.querySelectorAll("table.data-table").forEach((table) => {
      const heads = Array.from(table.querySelectorAll("thead th")).map((th) => th.textContent.trim());
      table.querySelectorAll("tbody tr").forEach((tr) => {
        Array.from(tr.children).forEach((td, i) => {
          if (heads[i]) td.setAttribute("data-label", heads[i]);
        });
      });
    });
  }
  const obs = new MutationObserver(() => { obs.disconnect(); labelAll(); obs.observe(document.body, { childList: true, subtree: true }); });
  obs.observe(document.body, { childList: true, subtree: true });
  labelAll();
})();

$("btnMore")?.addEventListener("click", (e) => { e.stopPropagation(); $("moreMenu").classList.toggle("hidden"); });
document.addEventListener("click", (e) => { if (!e.target.closest(".more-wrap")) $("moreMenu")?.classList.add("hidden"); });

window.showLastInfo=function(name,partner,date){$("removeCompTitle").textContent=name;$("removeCompBody").innerHTML=`<div style="font-size:16px;line-height:2">최근 거래처: <b>${partner}</b><br>최근 반납일: <b>${date}</b></div>`;openModal("removeCompModal");};

window.showUsageInfo=function(name,partner,usage){$("removeCompTitle").textContent=name+" 사용량";$("removeCompBody").innerHTML=`<div style="font-size:15px;line-height:1.8">거래처: <b>${partner}</b><br>${usage.split(",").map(x=>x.trim()).join("<br>")}</div>`;openModal("removeCompModal");};

["rentalPhoto","returnPhoto","removeTxPhoto"].forEach(id=>{[id,id+"Cam"].forEach(x=>{const el=$(x);if(el)el.addEventListener("change",()=>{const n=$(id).files.length+$(id+"Cam").files.length;$(id+"Count").textContent=n?`선택된 사진 ${n}장`:"";});});});

window.adminSetPhoto=async function(email,input){const f=input.files[0]; if(!f)return; try{const url=await uploadRentalPhoto(f,"profile"); const row=state.editors.find(e=>e.email===email); const base=String(row?row.name:"").replace(/\[PHOTO:[^\]]+\]/g,"").replace("[NOPHOTO]","").trim(); const {error}=await sb.from("editor_whitelist").update({name:base+" [PHOTO:"+url+"]"}).eq("email",email); if(error) throw error; alert("사진이 교체됐어요."); await refreshAuth(); loadAdminUsers();}catch(e){alert("사진 교체 실패: "+e.message);}};
window.adminTogglePhoto=async function(email,on){try{const row=state.editors.find(e=>e.email===email); let nm=String(row?row.name:"").replace("[NOPHOTO]","").trim(); if(!on) nm=nm+" [NOPHOTO]"; const {error}=await sb.from("editor_whitelist").update({name:nm}).eq("email",email); if(error) throw error; await refreshAuth();}catch(e){alert("변경 실패: "+e.message);}};
