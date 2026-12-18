const SUPABASE_URL = "https://ixlborrpajsbkrqbwypr.supabase.co";
const SUPABASE_KEY = "sb_publishable_UCnW3AtfYYNe6tcLO8e1qw_MkriuN8X";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const state = {
  tab: "available",
  search: "",
  sets: [],
  rentals: [],
  removeSets: [],
  removeLogs: [],
  editors: [],
  selectedSetIds: new Set(),
  bulkSetIds: [],
  user: null,
  isEditor: false,
  isAdmin: false,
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
  return r.out_label ? `${r.out_label} (${r.out_date})` : r.out_date;
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function updateToolbarVisibility() {
  const isRemove = state.tab === "remove";
  document.querySelectorAll(".editor-only").forEach((el) => {
    const isSetOnly = el.classList.contains("set-tab-only");
    const isRemOnly = el.classList.contains("remove-tab-only");
    if (!state.isEditor) {
      el.classList.add("hidden");
    } else if (isSetOnly) {
      el.classList.toggle("hidden", isRemove);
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
    badge.textContent = `관리자 · ${state.user.email}`;
    badge.className = "badge badge-admin";
    btnAuth.textContent = "로그아웃";
  } else if (state.isEditor) {
    badge.textContent = `입력 권한 · ${state.user.email}`;
    badge.className = "badge badge-editor";
    btnAuth.textContent = "로그아웃";
  } else {
    badge.textContent = `읽기 전용 · ${state.user.email}`;
    badge.className = "badge badge-warn";
    btnAuth.textContent = "로그아웃";
    state.selectedSetIds.clear();
  }

  updateToolbarVisibility();
}

async function loadData() {
  $("loadingBar").classList.remove("hidden");
  const [setsRes, rentalsRes, remRes, remLogRes] = await Promise.all([
    sb.from("sets").select("*").order("sort_order").order("name"),
    sb.from("rentals").select("*").order("out_date", { ascending: true }),
    sb.from("remove_sets").select("*").order("sort_order").order("name"),
    sb.from("remove_set_logs").select("*").order("tx_date", { ascending: false }).order("created_at", { ascending: false }),
  ]);

  if (setsRes.error) console.error(setsRes.error);
  if (rentalsRes.error) console.error(rentalsRes.error);
  if (remRes.error) console.error(remRes.error);
  if (remLogRes.error) console.error(remLogRes.error);

  state.sets = setsRes.data || [];
  state.rentals = rentalsRes.data || [];
  state.removeSets = remRes.data || [];
  state.removeLogs = remLogRes.data || [];

  // Auto-populate partner autocomplete datalist
  const partners = new Set();
  for (const r of state.rentals) {
    if (r.partner_name) partners.add(r.partner_name.trim());
  }
  for (const l of state.removeLogs) {
    if (l.partner_name) partners.add(l.partner_name.trim());
  }
  $("partnerDatalist").innerHTML = [...partners]
    .sort((a, b) => a.localeCompare(b, "ko"))
    .map((p) => `<option value="${escapeHtml(p)}"></option>`)
    .join("");

  $("loadingBar").classList.add("hidden");
  render();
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

  // Clean up any stale selections that are no longer available
  const availIds = new Set(availableSets.map((s) => s.id));
  for (const id of [...state.selectedSetIds]) {
    if (!availIds.has(id)) state.selectedSetIds.delete(id);
  }

  const rentedList = [...activeRentals].sort((a, b) => a.out_date.localeCompare(b.out_date));
  const overdueList = rentedList.filter((r) => r.days >= 7);

  return { availableSets, rentedList, overdueList, pastRentals };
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

  $("countAvailable").textContent = `${availableSets.length}개`;
  $("countRented").textContent = `${rentedList.length}개`;
  $("countOverdue").textContent = `${overdueList.length}개`;
  $("countHistory").textContent = `${pastRentals.length}건`;

  document.querySelectorAll(".tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.tab === state.tab);
  });

  updateToolbarVisibility();
  updateBulkBar();

  const thead = $("tableHead");
  const tbody = $("tableBody");
  const empty = $("emptyState");
  thead.innerHTML = "";
  tbody.innerHTML = "";

  $("removeLogsSection").classList.toggle("hidden", state.tab !== "remove");

  let rows = [];

  if (state.tab === "available") {
    rows = filterBySearch(availableSets, ["name", "lastPartner", "note"]);
    const allChecked = rows.length > 0 && rows.every((s) => state.selectedSetIds.has(s.id));
    thead.innerHTML = `<tr>
      ${
        state.isEditor
          ? `<th><input id="chkAllSets" class="row-checkbox" type="checkbox" ${allChecked ? "checked" : ""} title="전체 선택" /></th>`
          : ""
      }
      <th>번호</th><th>세트명</th><th>상태</th><th>최근 거래처</th><th>최근 반납일</th><th>비고</th>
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
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(s.name)}</strong></td>
        <td><span class="badge badge-editor">대여가능</span></td>
        <td>${escapeHtml(s.lastPartner)}</td>
        <td>${escapeHtml(s.lastInDate)}</td>
        <td>${escapeHtml(s.note || "-")}</td>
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
    rows = filterBySearch(source, ["setName", "partner_name", "memo"]);
    thead.innerHTML = `<tr>
      <th>번호</th><th>세트명</th><th>거래처 / 병원</th><th>출고일</th><th>경과일</th><th>비고</th>
      ${state.isEditor ? "<th>작업</th>" : ""}
    </tr>`;
    tbody.innerHTML = rows
      .map((r, idx) => {
        const isOver = r.days >= 7;
        return `<tr class="${isOver ? "row-overdue" : ""}">
          <td>${idx + 1}</td>
          <td><strong>${escapeHtml(r.setName)}</strong></td>
          <td>${escapeHtml(r.partner_name)}</td>
          <td>${escapeHtml(formatOutDate(r))}</td>
          <td><span class="badge ${isOver ? "badge-danger" : "badge-ok"}">${r.days}일째</span></td>
          <td>${escapeHtml(r.memo || "-")}</td>
          ${
            state.isEditor
              ? `<td>
                  <button class="btn btn-sm btn-outline" onclick="quickReturn('${r.id}')">반납</button>
                  <button class="btn btn-sm btn-ghost" onclick="openEditRental('${r.id}')">수정</button>
                </td>`
              : ""
          }
        </tr>`;
      })
      .join("");
  } else if (state.tab === "history") {
    rows = filterBySearch(pastRentals, ["setName", "partner_name", "memo"]);
    thead.innerHTML = `<tr>
      <th>번호</th><th>세트명</th><th>거래처 / 병원</th><th>출고일</th><th>입고일</th><th>대여기간</th><th>비고</th>
      ${state.isEditor ? "<th>작업</th>" : ""}
    </tr>`;
    tbody.innerHTML = rows
      .map(
        (r, idx) => `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(r.setName)}</strong></td>
        <td>${escapeHtml(r.partner_name)}</td>
        <td>${escapeHtml(formatOutDate(r))}</td>
        <td>${escapeHtml(r.in_date)}</td>
        <td>${r.days}일</td>
        <td>${escapeHtml(r.memo || "-")}</td>
        ${
          state.isEditor
            ? `<td><button class="btn btn-sm btn-ghost" onclick="openEditRental('${r.id}')">수정</button></td>`
            : ""
        }
      </tr>`
      )
      .join("");
  } else if (state.tab === "remove") {
    rows = filterBySearch(state.removeSets, ["name", "note"]);
    thead.innerHTML = `<tr>
      <th>번호</th><th>품목명</th><th>현재 수량</th><th>비고</th>
      ${state.isEditor ? "<th>수불 작업</th>" : ""}
    </tr>`;
    tbody.innerHTML = rows
      .map(
        (item, idx) => `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(item.name)}</strong></td>
        <td><strong>${item.base_stock ?? 0}개</strong></td>
        <td>${escapeHtml(item.note || "-")}</td>
        ${
          state.isEditor
            ? `<td>
                <button class="btn btn-sm btn-outline" onclick="openRemoveTxModal('${item.id}', 'IN')">입고</button>
                <button class="btn btn-sm btn-primary" onclick="openRemoveTxModal('${item.id}', 'OUT')">출고</button>
              </td>`
            : ""
        }
      </tr>`
      )
      .join("");

    renderRemoveLogs();
  }

  empty.classList.toggle("hidden", rows.length > 0);
}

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
    .map(
      (l) => `<tr>
      <td>${escapeHtml(l.tx_date)}</td>
      <td><span class="badge ${l.tx_type === "IN" ? "badge-editor" : "badge-warn"}">${l.tx_type === "IN" ? "입고 (+)" : "출고 (-)"}</span></td>
      <td><strong>${escapeHtml(l.itemName)}</strong></td>
      <td>${l.qty}개</td>
      <td>${escapeHtml(l.partner_name || "-")}</td>
      <td>${escapeHtml(l.note || "-")}</td>
      <td>${escapeHtml(l.created_by || "-")}</td>
      ${
        state.isEditor
          ? `<td><button class="btn btn-sm btn-danger-outline" onclick="cancelRemoveTx('${l.id}')">취소</button></td>`
          : ""
      }
    </tr>`
    )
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

// Tab & stat card navigation
document.querySelectorAll(".tab, .stat-card").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.tab = btn.dataset.tab;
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
  $("rentalSetId").disabled = false;
  populateSetSelect(setId, false);
  $("rentalPartner").value = "";
  $("rentalOutDate").value = todayStr();
  $("rentalInDate").value = "";
  $("rentalMemo").value = "";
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
  $("rentalBulkCount").textContent = ids.length;
  $("rentalBulkTags").innerHTML = ids
    .map((id) => `<span class="tag-chip">${escapeHtml(setMap.get(id)?.name || id)}</span>`)
    .join("");
  $("rentalPartner").value = "";
  $("rentalOutDate").value = todayStr();
  $("rentalInDate").value = "";
  $("rentalMemo").value = "";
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
  populateSetSelect(r.set_id, true);
  $("rentalSetId").disabled = false;
  $("rentalPartner").value = r.partner_name;
  $("rentalOutDate").value = r.out_date;
  $("rentalInDate").value = r.in_date || "";
  $("rentalMemo").value = r.memo || "";
  $("btnDeleteRental").classList.remove("hidden");
  $("rentalError").classList.add("hidden");
  openModal("rentalModal");
};

window.quickReturn = async function (rentalId) {
  const r = state.rentals.find((x) => x.id === rentalId);
  const setObj = state.sets.find((s) => s.id === r?.set_id);
  if (!r) return;
  if (!confirm(`[${setObj?.name || ""}] (${r.partner_name}) 오늘 날짜(${todayStr()})로 반납 처리할까요?`)) {
    return;
  }
  const { error } = await sb
    .from("rentals")
    .update({ in_date: todayStr(), updated_at: new Date().toISOString() })
    .eq("id", rentalId);
  if (error) {
    alert("반납 처리 실패: " + error.message);
    return;
  }
  await loadData();
};

$("btnNewRental").addEventListener("click", () => openNewRentalForSet(null));

$("rentalForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("rentalError").classList.add("hidden");

  const id = $("rentalId").value;
  const partner_name = $("rentalPartner").value.trim();
  const out_date = $("rentalOutDate").value;
  const in_date = $("rentalInDate").value || null;
  const memo = $("rentalMemo").value.trim();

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
      .update({ set_id, partner_name, out_date, in_date, memo, updated_at: new Date().toISOString() })
      .eq("id", id);
  } else if (state.bulkSetIds.length > 1) {
    const rows = state.bulkSetIds.map((set_id) => ({
      set_id,
      partner_name,
      out_date,
      in_date: null,
      memo,
    }));
    res = await sb.from("rentals").insert(rows);
  } else {
    const set_id = $("rentalSetId").value;
    if (!set_id) {
      $("rentalError").textContent = "출고할 세트를 선택하세요.";
      $("rentalError").classList.remove("hidden");
      return;
    }
    res = await sb.from("rentals").insert({ set_id, partner_name, out_date, in_date, memo });
  }

  if (res.error) {
    $("rentalError").textContent = "저장 실패: " + res.error.message;
    $("rentalError").classList.remove("hidden");
    return;
  }

  state.selectedSetIds.clear();
  state.bulkSetIds = [];
  closeModal("rentalModal");
  await loadData();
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
  $("removeTxNote").value = "";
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
  const note = $("removeTxNote").value.trim();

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

  const nextQty = tx_type === "IN" ? currentStock + qty : currentStock - qty;
  const { error: logErr } = await sb.from("remove_set_logs").insert({
    remove_set_id,
    tx_type,
    qty,
    partner_name,
    tx_date,
    note,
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

  closeModal("removeTxModal");
  await loadData();
});

window.cancelRemoveTx = async function (logId) {
  const log = state.removeLogs.find((l) => l.id === logId);
  const item = state.removeSets.find((r) => r.id === log?.remove_set_id);
  if (!log || !item) return;
  const actionLabel = log.tx_type === "IN" ? "입고" : "출고";
  if (!confirm(`[${item.name}] ${log.tx_date} ${actionLabel} ${log.qty}개 내역을 취소하고 재고를 되돌릴까요?`)) {
    return;
  }
  const currentStock = item.base_stock ?? 0;
  const restoredQty = log.tx_type === "IN" ? Math.max(0, currentStock - log.qty) : currentStock + log.qty;
  const { error: delErr } = await sb.from("remove_set_logs").delete().eq("id", logId);
  if (delErr) {
    alert("취소 실패: " + delErr.message);
    return;
  }
  await sb.from("remove_sets").update({ base_stock: restoredQty, updated_at: new Date().toISOString() }).eq("id", item.id);
  await loadData();
};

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
          <td><strong>${escapeHtml(u.name)}</strong></td>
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
  const today = todayStr();
  const wb = XLSX.utils.book_new();
  let filename = `세트수불_${today}.xlsx`;

  if (state.tab === "available") {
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
    const data = filterBySearch(rentedList, ["setName", "partner_name", "memo"]).map((r, i) => ({
      번호: i + 1,
      세트명: r.setName,
      거래처: r.partner_name,
      출고일: r.out_date,
      출고표기: r.out_label || "",
      경과일: r.days,
      비고: r.memo || "",
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "대여중인세트");
    filename = `대여중인세트_${today}.xlsx`;
  } else if (state.tab === "overdue") {
    const data = filterBySearch(overdueList, ["setName", "partner_name", "memo"]).map((r, i) => ({
      번호: i + 1,
      세트명: r.setName,
      거래처: r.partner_name,
      출고일: r.out_date,
      출고표기: r.out_label || "",
      경과일: r.days,
      비고: r.memo || "",
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "7일이상세트");
    filename = `7일이상_장기대여세트_${today}.xlsx`;
  } else if (state.tab === "history") {
    const data = filterBySearch(pastRentals, ["setName", "partner_name", "memo"]).map((r, i) => ({
      번호: i + 1,
      세트명: r.setName,
      거래처: r.partner_name,
      출고일: r.out_date,
      입고일: r.in_date,
      대여기간일수: r.days,
      비고: r.memo || "",
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "이전대여이력");
    filename = `이전대여이력_${today}.xlsx`;
  } else if (state.tab === "remove") {
    const remMap = new Map(state.removeSets.map((r) => [r.id, r]));
    const stockData = filterBySearch(state.removeSets, ["name", "note"]).map((item, i) => ({
      번호: i + 1,
      품목명: item.name,
      현재수량: item.base_stock ?? 0,
      비고: item.note || "",
    }));
    const logData = state.removeLogs.map((l) => ({
      일자: l.tx_date,
      구분: l.tx_type === "IN" ? "입고" : "출고",
      품목명: remMap.get(l.remove_set_id)?.name || "(삭제된 품목)",
      수량: l.qty,
      거래처: l.partner_name || "",
      비고: l.note || "",
      처리자: l.created_by || "",
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stockData), "리무브세트_현재고");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(logData), "리무브세트_입출고이력");
    filename = `리무브세트_수불_${today}.xlsx`;
  }

  XLSX.writeFile(wb, filename);
});

// Init
(async function init() {
  await refreshAuth();
  await loadData();
})();
