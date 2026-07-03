
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzrzYai_w0TQtRkNGA8Kw7ORXkM-dkw5pyykp8Ck9Sm1cgfZ_R0m5nKAnrXjq7H3FTv/exec";

/* ---- 2. DOM ACCESS: grab elements with several different methods ---- */
const form            = document.getElementById("reportForm");            // getElementById
const submitBtn       = document.getElementById("submitBtn");
const formStatus      = document.getElementById("formStatus");
const reportTypeInput = document.getElementById("reportType");
const corkboard       = document.querySelector("#corkboard");             // querySelector
const emptyState      = document.getElementById("emptyState");
const searchInput     = document.querySelector('input[type="search"]');   // querySelector by attribute
const filterTabs      = document.querySelectorAll(".filter-tabs .tab");   // querySelectorAll -> NodeList
const toggleButtons   = document.getElementsByClassName("toggle-btn");    // getElementsByClassName -> HTMLCollection
const noteTemplate    = document.getElementById("noteTemplate");
const statLost        = document.getElementById("statLost");
const statFound       = document.getElementById("statFound");
const statResolved    = document.getElementById("statResolved");


let reports = [];
let activeFilter = "all";


function categoryMeta(category) {
  let icon;
  switch (category) {
    case "electronics":
      icon = "🔌";
      break;
    case "keys":
      icon = "🔑";
      break;
    case "bags":
      icon = "🎒";
      break;
    case "clothing":
      icon = "🧥";
      break;
    case "books":
      icon = "📚";
      break;
    default:
      icon = "📌";
  }
  return icon;
}

function generateId() {
  let id;
  let isTaken = true;
  while (isTaken) {
    id = "rpt-" + Math.random().toString(36).slice(2, 8);
    isTaken = reports.some((r) => r.id === id);
  }
  return id;
}

function renderBoard() {

  corkboard.querySelectorAll(".note").forEach((n) => n.remove());

  const visible = reports.filter((r) => {
    const matchesFilter = activeFilter === "all" ? true : r.type === activeFilter;
    const term = searchInput.value.trim().toLowerCase();
    const matchesSearch =
      term === ""
        ? true
        : (r.itemName + r.location + r.description).toLowerCase().includes(term);
    return matchesFilter && matchesSearch;
  });

  emptyState.style.display = visible.length === 0 ? "block" : "none";

  for (const report of visible) {
    const node = noteTemplate.content.cloneNode(true);
    const note = node.querySelector(".note");

    note.classList.add(report.type === "found" ? "type-found" : "type-lost");
    if (report.resolved) note.classList.add("is-resolved");
    note.dataset.id = report.id;

    note.querySelector(".note-badge").textContent = report.type;
    note.querySelector(".note-category").textContent = categoryMeta(report.category);
    note.querySelector(".note-title").textContent = report.itemName;
    note.querySelector(".note-meta").textContent = `${report.location} · ${report.dateSpotted}`;
    note.querySelector(".note-desc").textContent = report.description;
    note.querySelector(".note-contact").textContent = report.contact;

    const resolveBtn = note.querySelector(".note-resolve");
    resolveBtn.textContent = report.resolved ? "Reopened?" : "Mark reunited";

    corkboard.appendChild(node);
  }

  updateStats();
}

function updateStats() {
  const lostCount = reports.filter((r) => r.type === "lost" && !r.resolved).length;
  const foundCount = reports.filter((r) => r.type === "found" && !r.resolved).length;
  const resolvedCount = reports.filter((r) => r.resolved).length;
  statLost.textContent = lostCount;
  statFound.textContent = foundCount;
  statResolved.textContent = resolvedCount;
}


corkboard.addEventListener("click", (event) => {
  const btn = event.target.closest(".note-resolve");
  if (!btn) return; // click wasn't on a resolve button
  const noteEl = btn.closest(".note");
  const id = noteEl.dataset.id;
  const report = reports.find((r) => r.id === id);
  if (report) {
    report.resolved = !report.resolved;
    renderBoard();
    persistLocal();
  }
});

for (let i = 0; i < toggleButtons.length; i++) {
  toggleButtons[i].addEventListener("click", (e) => {
    for (let j = 0; j < toggleButtons.length; j++) {
      toggleButtons[j].classList.toggle("is-active", toggleButtons[j] === e.currentTarget);
    }
    reportTypeInput.value = e.currentTarget.dataset.value;
  });
}

filterTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    filterTabs.forEach((t) => {
      t.classList.remove("is-active");
      t.setAttribute("aria-selected", "false");
    });
    tab.classList.add("is-active");
    tab.setAttribute("aria-selected", "true");
    activeFilter = tab.dataset.filter;
    renderBoard();
  });
});

searchInput.addEventListener("input", renderBoard);

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const itemName = document.getElementById("itemName").value.trim();
  const category = document.getElementById("category").value;
  const dateSpotted = document.getElementById("dateSpotted").value;
  const location = document.getElementById("location").value.trim();
  const description = document.getElementById("description").value.trim();
  const contact = document.getElementById("contact").value.trim();
  const type = reportTypeInput.value;

  // if/else validation chain
  if (!itemName || !category || !dateSpotted || !location || !description || !contact) {
    showStatus("Please fill in every field before pinning it.", "err");
    return;
  } else if (!contact.includes("@")) {
    showStatus("That doesn't look like a valid email.", "err");
    return;
  }

  const report = {
    id: generateId(),
    type,
    itemName,
    category,
    dateSpotted,
    location,
    description,
    contact,
    resolved: false,
    timestamp: new Date().toISOString(),
  };

  submitBtn.disabled = true;
  submitBtn.textContent = "Pinning…";
  showStatus("", "");

  try {
    const savedRemotely = await sendToAppsScript(report);
    reports.unshift(report);
    renderBoard();
    persistLocal();
    showStatus(
      savedRemotely
        ? "Pinned to the board and logged to the sheet ✅"
        : "Pinned locally — connect Apps Script to log it permanently.",
      "ok"
    );
    form.reset();
    document.getElementById("dateSpotted").value = "";
  } catch (err) {
    showStatus("Something went wrong: " + err.message, "err");
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<span class="pin-dot" aria-hidden="true"></span> Pin to the board';
  }
});

function showStatus(message, kind) {
  formStatus.textContent = message;
  formStatus.className = "form-status" + (kind ? " " + kind : "");
}

async function sendToAppsScript(report) {
  const isConfigured = APPS_SCRIPT_URL.includes("PASTE_YOUR_DEPLOYMENT_ID_HERE") ? false : true;
  if (!isConfigured) return false;

  const response = await fetch(APPS_SCRIPT_URL, {
    method: "POST",
   
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(report),
  });

  if (!response.ok) throw new Error("The sheet didn't accept the report.");
  const data = await response.json();
  return data.status === "success";
}

async function loadReports() {
  const isConfigured = !APPS_SCRIPT_URL.includes("PASTE_YOUR_DEPLOYMENT_ID_HERE");

  if (isConfigured) {
    try {
      const response = await fetch(APPS_SCRIPT_URL);
      const data = await response.json();
      reports = Array.isArray(data.reports) ? data.reports : [];
      renderBoard();
      return;
    } catch (err) {
      console.warn("Couldn't reach Apps Script, falling back to local cache:", err);
    }
  }

  const cached = window.localStorage.getItem("foundit-reports");
  reports = cached ? JSON.parse(cached) : [];
  renderBoard();
}

function persistLocal() {
  window.localStorage.setItem("foundit-reports", JSON.stringify(reports));
}

document.getElementById("dateSpotted").max = new Date().toISOString().split("T")[0];
loadReports();