const SUPABASE_URL = "https://ixlborrpajsbkrqbwypr.supabase.co";
const SUPABASE_KEY = "sb_publishable_UCnW3AtfYYNe6tcLO8e1qw_MkriuN8X";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const state = {
  tab: "available",
  search: "",
  sets: [],
  rentals: [],
  removeSets: [],
  editors: [],
  user: null,
  isEditor: false,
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

async function refreshAuth() {
  const { data } = await sb.auth.getSession();
  state.user = data.session?.user ?? null;
  state.isEditor = false;
  state.editors = [];

  if (state.user) {
    const { data: wl } = await sb.from("editor_whitelist").select("*").order("created_at");
    if (wl) {
      state.editors = wl;
      state.isEditor = wl.some(
        (e) => e.email.toLowerCase() === (state.user.email || "").toLowerCase()
      );
    }
  }

  const badge = $("roleBadge");
  const btnAuth = $("btnAuth");
  const btnManage = $("btnManageEditors");

  if (!state.user) {
    badge.textContent = "읽기 전용";
    badge.className = "badge badge-readonly";
    btnAuth.textContent = "입력자 로그인";
    btnManage.classList.add("hidden");
  } else if (state.isEditor) {
    badge.textContent = `입력 권한 · ${state.user.email}`;
    badge.className = "badge badge-editor";
    btnAuth.textContent = "로그아웃";
    btnManage.classList.remove("hidden");
  } else {
    badge.textContent = `읽기 전용 · ${state.user.email}`;
    badge.className = "badge badge-warn";
    btnAuth.textContent = "로그아웃";
    btnManage.classList.add("hidden");
  }

  document.querySelectorAll(".editor-only").forEach((el) => {
    el.classList.toggle("hidden", !state.isEditor);
  });
}

async function loadData() {
  $("loadingBar").classList.remove("hidden");
  const [setsRes, rentalsRes, remRes] = await Promise.all([
    sb.from("sets").select("*").order("sort_order").order("name"),
    sb.from("rentals").select("*").order("out_date", { ascending: true }),
    sb.from("remove_sets").select("*").order("sort_order").order("name"),
  ]);

  if (setsRes.error) console.error(setsRes.error);
  if (rentalsRes.error) console.error(rentalsRes.error);
  if (remRes.error) console.error(remRes.error);

  state.sets = setsRes.data || [];
  state.rentals = rentalsRes.data || [];
  state.removeSets = remRes.data || [];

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

function render() {
  const { availableSets, rentedList, overdueList, pastRentals } = getComputedViews();

  $("countAvailable").textContent = `${availableSets.length}개`;
  $("countRented").textContent = `${rentedList.length}개`;
  $("countOverdue").textContent = `${overdueList.length}개`;
  $("countHistory").textContent = `${pastRentals.length}건`;

  document.querySelectorAll(".tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.tab === state.tab);
  });

  const thead = $("tableHead");
  const tbody = $("tableBody");
  const empty = $("emptyState");
  thead.innerHTML = "";
  tbody.innerHTML = "";

  let rows = [];

  if (state.tab === "available") {
    rows = filterBySearch(availableSets, ["name", "lastPartner", "note"]);
    thead.innerHTML = `<tr>
      <th>번호</th><th>세트명</th><th>상태</th><th>최근 거래처</th><th>최근 반납일</th><th>비고</th>
      ${state.isEditor ? "<th>작업</th>" : ""}
    </tr>`;
    tbody.innerHTML = rows
      .map(
        (s, idx) => `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(s.name)}</strong></td>
        <td><span class="badge badge-editor">대여가능</span></td>
        <td>${escapeHtml(s.lastPartner)}</td>
        <td>${escapeHtml(s.lastInDate)}</td>
        <td>${escapeHtml(s.note || "-")}</td>
        ${
          state.isEditor
            ? `<td><button class="btn btn-sm btn-primary" onclick="openNewRentalForSet('${s.id}')">출고 등록</button></td>`
            : ""
        }
      </tr>`
      )
      .join("");
  } else if (state.tab === "rented" || state.tab === "overdue") {
    const src = state.tab === "rented" ? rentedList : overdueList;
    rows = filterBySearch(src, ["setName", "partner_name", "memo"]);
    thead.innerHTML = `<tr>
      <th>번호</th><th>세트명</th><th>거래처</th><th>출고일</th><th>경과일</th><th>비고</th>
      ${state.isEditor ? "<th>작업</th>" : ""}
    </tr>`;
    tbody.innerHTML = rows
      .map((r, idx) => {
        const isOver = r.days >= 7;
        const badgeClass = isOver ? "badge-danger" : "badge-ok";
        return `<tr class="${isOver ? "row-overdue" : ""}">
          <td>${idx + 1}</td>
          <td><strong>${escapeHtml(r.setName)}</strong></td>
          <td>${escapeHtml(r.partner_name)}</td>
          <td>${escapeHtml(formatOutDate(r))}</td>
          <td><span class="badge ${badgeClass}">${r.days}일째</span></td>
          <td>${escapeHtml(r.memo || "-")}</td>
          ${
            state.isEditor
              ? `<td>
                  <button class="btn btn-sm btn-primary" onclick="quickReturn('${r.id}')">반납 처리</button>
                  <button class="btn btn-sm btn-outline" onclick="openEditRental('${r.id}')">수정</button>
                </td>`
              : ""
          }
        </tr>`;
      })
      .join("");
  } else if (state.tab === "history") {
    rows = filterBySearch(pastRentals, ["setName", "partner_name", "memo"]);
    thead.innerHTML = `<tr>
      <th>번호</th><th>세트명</th><th>거래처</th><th>출고일</th><th>입고일</th><th>대여기간</th><th>비고</th>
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
            ? `<td><button class="btn btn-sm btn-outline" onclick="openEditRental('${r.id}')">수정</button></td>`
            : ""
        }
      </tr>`
      )
      .join("");
  } else if (state.tab === "remove") {
    rows = filterBySearch(state.removeSets, ["name"]);
    thead.innerHTML = `<tr><th>번호</th><th>세트명</th><th>기초재고</th></tr>`;
    tbody.innerHTML = rows
      .map(
        (r, idx) => `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(r.name)}</strong></td>
        <td>${r.base_stock}</td>
      </tr>`
      )
      .join("");
  }

  empty.classList.toggle("hidden", rows.length > 0);
}

function exportCurrentExcel() {
  const { availableSets, rentedList, overdueList, pastRentals } = getComputedViews();
  let sheetRows = [];
  let fileLabel = "";

  if (state.tab === "available") {
    fileLabel = "대여가능세트";
    sheetRows = filterBySearch(availableSets, ["name", "lastPartner", "note"]).map((s, i) => ({
      번호: i + 1,
      세트명: s.name,
      상태: "대여가능",
      최근거래처: s.lastPartner,
      최근반납일: s.lastInDate,
      비고: s.note || "",
    }));
  } else if (state.tab === "rented") {
    fileLabel = "대여중세트";
    sheetRows = filterBySearch(rentedList, ["setName", "partner_name", "memo"]).map((r, i) => ({
      번호: i + 1,
      세트명: r.setName,
      거래처: r.partner_name,
      출고일: formatOutDate(r),
      경과일: `${r.days}일`,
      비고: r.memo || "",
    }));
  } else if (state.tab === "overdue") {
    fileLabel = "7일이상대여세트";
    sheetRows = filterBySearch(overdueList, ["setName", "partner_name", "memo"]).map((r, i) => ({
      번호: i + 1,
      세트명: r.setName,
      거래처: r.partner_name,
      출고일: formatOutDate(r),
      경과일: `${r.days}일`,
      비고: r.memo || "",
    }));
  } else if (state.tab === "history") {
    fileLabel = "이전대여이력";
    sheetRows = filterBySearch(pastRentals, ["setName", "partner_name", "memo"]).map((r, i) => ({
      번호: i + 1,
      세트명: r.setName,
      거래처: r.partner_name,
      출고일: formatOutDate(r),
      입고일: r.in_date,
      대여일수: r.days,
      비고: r.memo || "",
    }));
  } else if (state.tab === "remove") {
    fileLabel = "리무브세트";
    sheetRows = filterBySearch(state.removeSets, ["name"]).map((r, i) => ({
      번호: i + 1,
      세트명: r.name,
      기초재고: r.base_stock,
    }));
  }

  const ws = XLSX.utils.json_to_sheet(sheetRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, fileLabel);
  XLSX.writeFile(wb, `세트수불_${fileLabel}_${todayStr()}.xlsx`);
}

function openModal(id) {
  $(id).classList.remove("hidden");
}
function closeModal(id) {
  $(id).classList.add("hidden");
}

function populateSetSelect(selectedId = "") {
  const sel = $("rentalSetId");
  sel.innerHTML = state.sets
    .map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`)
    .join("");
  if (selectedId) sel.value = selectedId;
}

window.openNewRentalForSet = (setId) => {
  $("rentalModalTitle").textContent = "출고(대여) 등록";
  $("rentalId").value = "";
  populateSetSelect(setId);
  $("rentalPartner").value = "";
  $("rentalOutDate").value = todayStr();
  $("rentalInDate").value = "";
  $("rentalMemo").value = "";
  $("btnDeleteRental").classList.add("hidden");
  $("rentalError").classList.add("hidden");
  openModal("rentalModal");
};

window.openEditRental = (id) => {
  const r = state.rentals.find((x) => x.id === id);
  if (!r) return;
  $("rentalModalTitle").textContent = "수불 내역 수정";
  $("rentalId").value = r.id;
  populateSetSelect(r.set_id);
  $("rentalPartner").value = r.partner_name;
  $("rentalOutDate").value = r.out_date;
  $("rentalInDate").value = r.in_date || "";
  $("rentalMemo").value = r.memo || "";
  $("btnDeleteRental").classList.remove("hidden");
  $("rentalError").classList.add("hidden");
  openModal("rentalModal");
};

window.quickReturn = async (id) => {
  const r = state.rentals.find((x) => x.id === id);
  if (!r) return;
  const { error } = await sb
    .from("rentals")
    .update({ in_date: todayStr(), updated_by: state.user?.email || "" })
    .eq("id", id);
  if (error) {
    alert("반납 처리 실패: " + error.message);
    return;
  }
  await loadData();
};

function renderEditorsList() {
  $("editorsList").innerHTML = state.editors
    .map(
      (e) => `<li>
      <span><strong>${escapeHtml(e.name || "-")}</strong> · ${escapeHtml(e.email)}</span>
      <button class="btn btn-sm btn-ghost" onclick="removeEditor('${escapeHtml(e.email)}')">삭제</button>
    </li>`
    )
    .join("");
}

window.removeEditor = async (email) => {
  if (state.editors.length <= 1) {
    $("editorError").textContent = "최소 1명의 입력자는 남아 있어야 합니다.";
    $("editorError").classList.remove("hidden");
    return;
  }
  const { error } = await sb.from("editor_whitelist").delete().eq("email", email);
  if (error) {
    $("editorError").textContent = error.message;
    $("editorError").classList.remove("hidden");
    return;
  }
  await refreshAuth();
  renderEditorsList();
};

document.addEventListener("DOMContentLoaded", async () => {
  document.querySelectorAll("[data-tab]").forEach((el) => {
    el.addEventListener("click", () => {
      state.tab = el.dataset.tab;
      render();
    });
  });

  $("searchInput").addEventListener("input", (e) => {
    state.search = e.target.value;
    render();
  });

  $("btnExportExcel").addEventListener("click", exportCurrentExcel);

  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.close));
  });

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
      $("authError").textContent = error.message;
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
      $("authError").textContent = "이메일과 6자 이상 비밀번호를 입력해 주세요.";
      $("authError").classList.remove("hidden");
      return;
    }
    const { error } = await sb.auth.signUp({ email, password });
    if (error) {
      $("authError").textContent = error.message;
      $("authError").classList.remove("hidden");
      return;
    }
    $("authError").textContent = "가입 확인 메일을 보냈거나 즉시 로그인 가능합니다. 로그인 버튼을 눌러 주세요.";
    $("authError").classList.remove("hidden");
  });

  $("btnNewRental").addEventListener("click", () => window.openNewRentalForSet(""));

  $("rentalForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("rentalError").classList.add("hidden");
    const id = $("rentalId").value;
    const payload = {
      set_id: $("rentalSetId").value,
      partner_name: $("rentalPartner").value.trim(),
      out_date: $("rentalOutDate").value,
      in_date: $("rentalInDate").value || null,
      memo: $("rentalMemo").value.trim(),
      updated_by: state.user?.email || "",
    };
    const res = id
      ? await sb.from("rentals").update(payload).eq("id", id)
      : await sb.from("rentals").insert(payload);

    if (res.error) {
      $("rentalError").textContent = res.error.message;
      $("rentalError").classList.remove("hidden");
      return;
    }
    closeModal("rentalModal");
    await loadData();
  });

  $("btnDeleteRental").addEventListener("click", async () => {
    const id = $("rentalId").value;
    if (!id) return;
    const { error } = await sb.from("rentals").delete().eq("id", id);
    if (error) {
      $("rentalError").textContent = error.message;
      $("rentalError").classList.remove("hidden");
      return;
    }
    closeModal("rentalModal");
    await loadData();
  });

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
      $("setError").textContent = error.message;
      $("setError").classList.remove("hidden");
      return;
    }
    closeModal("setModal");
    await loadData();
  });

  $("btnManageEditors").addEventListener("click", () => {
    $("editorError").classList.add("hidden");
    renderEditorsList();
    openModal("editorsModal");
  });

  $("editorForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("editorError").classList.add("hidden");
    const email = $("editorEmail").value.trim().toLowerCase();
    const name = $("editorName").value.trim();
    const { error } = await sb.from("editor_whitelist").insert({ email, name });
    if (error) {
      $("editorError").textContent = error.message;
      $("editorError").classList.remove("hidden");
      return;
    }
    $("editorEmail").value = "";
    $("editorName").value = "";
    await refreshAuth();
    renderEditorsList();
  });

  await refreshAuth();
  await loadData();
});
