// --- OFFLINE CRUD & AUTO-SYNC, IMPROVED TOAST BAR ---

// --- Toast Bar ---
function showToast(msg, type = "info", timeout = 2700) {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span>${msg}</span>
    <button class="toast-close" aria-label="Dismiss">&times;</button>`;
  container.appendChild(toast);

  // Manual close
  toast.querySelector('.toast-close').onclick = () => container.removeChild(toast);

  // Auto close after timeout
  setTimeout(() => {
    if (toast.parentNode) container.removeChild(toast);
  }, timeout);
}

// --- Data Storage Layer: localForage for robust offline (IndexedDB/localStorage fallback) ---
localforage.config({ name: 'ClassLinkOrganizer', storeName: 'subjects' });

const STORAGE_KEY = 'class-links-v3';
let SYNC_QUEUE_KEY = 'class-links-queue';
const subjClass = {
  "Physics": "c-physics",
  "Chemistry": "c-chemistry",
  "H.Math": "c-hmath",
  "Biology": "c-biology"
};
let SAMPLE = {
  "Physics": {
    "1st Paper": [
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Measurement", url: "https://example.com/physics1-measurement" },
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Motion", url: "https://example.com/physics1-motion" }
    ],
    "2nd Paper": [
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Electricity", url: "https://example.com/physics2-electricity" },
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Magnetism", url: "https://example.com/physics2-magnetism" }
    ]
  },
  "Chemistry": {
    "1st Paper": [
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Periodic Table", url: "https://example.com/chem1-periodic" },
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Bonding", url: "https://example.com/chem1-bonding" }
    ],
    "2nd Paper": [
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Organic Chemistry", url: "https://example.com/chem2-organic" },
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Electrochemistry", url: "https://example.com/chem2-electro" }
    ]
  },
  "H.Math": {
    "1st Paper": [
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Straight Line", url: "https://example.com/hmath1-straight-line" },
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Circle", url: "https://example.com/hmath1-circle" }
    ],
    "2nd Paper": [
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Differentiation", url: "https://example.com/hmath2-diff" },
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Integration", url: "https://example.com/hmath2-int" }
    ]
  },
  "Biology": {
    "1st Paper": [
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Cell Biology", url: "https://example.com/bio1-cell" },
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Genetics", url: "https://example.com/bio1-genetics" }
    ],
    "2nd Paper": [
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "কোষ ও এর গঠন", url: "https://example.com/bio2-evolution" },
      { id: 'i' + Math.random().toString(36).slice(2, 9), title: "Ecology", url: "https://example.com/bio2-ecology" }
    ]
  }
};

// Load from localForage (robust offline)
async function loadData() {
  let data = await localforage.getItem(STORAGE_KEY);
  if (!data) {
    data = structuredClone ? structuredClone(SAMPLE) : JSON.parse(JSON.stringify(SAMPLE));
    await localforage.setItem(STORAGE_KEY, data);
  }
  return data;
}
async function saveData(obj) {
  try {
    await localforage.setItem(STORAGE_KEY, obj);
    showToast("Saved!", "success", 1200);
  } catch (e) {
    showToast("Error saving locally.", "error");
  }
}

// --- Offline Mutation Queue ---
async function queueMutation(type, payload) {
  let queue = await localforage.getItem(SYNC_QUEUE_KEY) || [];
  queue.push({ type, payload, ts: Date.now() });
  await localforage.setItem(SYNC_QUEUE_KEY, queue);
}
async function flushQueue(stateData) {
  let queue = await localforage.getItem(SYNC_QUEUE_KEY) || [];
  if (queue.length === 0) return;
  queue.forEach(({type, payload}) => {
    if (type === "add") {
      if (!stateData[payload.subject]) stateData[payload.subject] = {};
      if (!stateData[payload.subject][payload.paper]) stateData[payload.subject][payload.paper] = [];
      stateData[payload.subject][payload.paper].push(payload.topic);
    } else if (type === "edit") {
      let arr = stateData[payload.subject]?.[payload.paper];
      if (!arr) return;
      let t = arr.find(t => t.id === payload.topic.id);
      if (t) Object.assign(t, payload.topic);
    } else if (type === "delete") {
      let arr = stateData[payload.subject]?.[payload.paper];
      if (!arr) return;
      let idx = arr.findIndex(t => t.id === payload.topicId);
      if (idx !== -1) arr.splice(idx,1);
    }
  });
  await localforage.setItem(STORAGE_KEY, stateData);
  await localforage.setItem(SYNC_QUEUE_KEY, []);
  showToast("Offline changes synced!", "success", 1600);
}

// --- Network Detection & Sync ---
window.addEventListener('online', async function() {
  let data = await localforage.getItem(STORAGE_KEY);
  await flushQueue(data);
  render();
});
window.addEventListener('offline', function() {
  showToast("You are offline. Changes will sync when you're back online.", "warning", 4000);
});

// --- App State & CRUD Example Integration ---
let state = {
  data: null,
  view: 'subjects', // subjects | papers | topics | searchResults
  subject: null,
  paper: null,
  searchQuery: ''
};

// Utility
function genId() { return 'i' + Math.random().toString(36).slice(2, 9); }
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Toast loading spinner
const contentArea = document.getElementById('contentArea');
const pageTitle = document.getElementById('pageTitle');
const breadcrumb = document.getElementById('breadcrumb');
const backBtn = document.getElementById('backBtn');
const searchInput = document.getElementById('searchInput');
const loadingSpinner = document.getElementById('loading');
const topicModal = document.getElementById('topicModal');
const topicForm = document.getElementById('topicForm');
const modalTitle = document.getElementById('modalTitle');
const topicIdInput = document.getElementById('topicId');
const topicTitleInput = document.getElementById('topicTitle');
const topicUrlInput = document.getElementById('topicUrl');
const cancelModalBtn = document.getElementById('cancelModalBtn');
const topicTitleError = document.getElementById('topicTitleError');
const topicUrlError = document.getElementById('topicUrlError');

// --- Utility Functions ---
function showLoading() {
  loadingSpinner.classList.add('active');
  loadingSpinner.setAttribute('aria-busy', 'true');
  contentArea.style.opacity = '0.3';
}
function hideLoading() {
  loadingSpinner.classList.remove('active');
  loadingSpinner.setAttribute('aria-busy', 'false');
  contentArea.style.opacity = '1';
}

function validateTopicInput(title, url) {
  let valid = true;
  topicTitleError.textContent = "";
  topicUrlError.textContent = "";
  if (!title || title.length < 2) {
    topicTitleError.textContent = "Title must be at least 2 characters.";
    valid = false;
  }
  if (!/^https?:\/\/.+/.test(url)) {
    topicUrlError.textContent = "Enter a valid URL starting with http:// or https://";
    valid = false;
  }
  return valid;
}
function openModal(topic=null) {
  topicForm.reset();
  topicTitleError.textContent = "";
  topicUrlError.textContent = "";
  if (topic) {
    modalTitle.textContent = "Edit Topic";
    topicIdInput.value = topic.id;
    topicTitleInput.value = topic.title;
    topicUrlInput.value = topic.url;
  } else {
    modalTitle.textContent = "Add New Topic";
    topicIdInput.value = "";
  }
  topicModal.classList.add('open');
  topicModal.setAttribute('aria-hidden', 'false');
  setTimeout(() => { topicTitleInput.focus(); }, 120);
}
function closeModal() {
  topicModal.classList.remove('open');
  topicModal.setAttribute('aria-hidden', 'true');
}

// --- CRUD wrappers ---
async function addTopic(subject, paper, topic) {
  if (!navigator.onLine) {
    await queueMutation("add", { subject, paper, topic });
    showToast("Topic queued for offline add.", "info");
  } else {
    if (!state.data[subject]) state.data[subject] = {};
    if (!state.data[subject][paper]) state.data[subject][paper] = [];
    state.data[subject][paper].push(topic);
    await saveData(state.data);
  }
}
async function editTopic(subject, paper, topic) {
  if (!navigator.onLine) {
    await queueMutation("edit", { subject, paper, topic });
    showToast("Edit queued for offline sync.", "info");
  } else {
    let arr = state.data[subject]?.[paper];
    if (arr) {
      let t = arr.find(t => t.id === topic.id);
      if (t) Object.assign(t, topic);
      await saveData(state.data);
    }
  }
}
async function deleteTopic(subject, paper, topicId) {
  if (!navigator.onLine) {
    await queueMutation("delete", { subject, paper, topicId });
    showToast("Delete queued for offline sync.", "info");
  } else {
    let arr = state.data[subject]?.[paper];
    if (arr) {
      let idx = arr.findIndex(t => t.id === topicId);
      if (idx !== -1) arr.splice(idx,1);
      await saveData(state.data);
    }
  }
}

// --- Rendering & Routing ---
function render() {
  showLoading();
  setTimeout(() => {
    try {
      if (state.view === 'subjects') renderSubjects();
      else if (state.view === 'papers') renderPapers(state.subject);
      else if (state.view === 'topics') renderTopics(state.paper);
      else if (state.view === 'searchResults') renderSearchResults();
    } catch (err) {
      showToast("Render error: " + err.message, "error", 4000);
      contentArea.innerHTML = `<div class="empty">Something went wrong. Try reloading the page.</div>`;
    }
    hideLoading();
  }, 100);
}

function renderSubjects() {
  state.view = 'subjects';
  state.subject = null;
  state.paper = null;
  pageTitle.innerHTML = '📚 Subjects <span class="badge premium-badge">Premium</span>';
  backBtn.style.visibility = 'hidden';
  breadcrumb.innerHTML = '';
  contentArea.className = 'card-grid';
  contentArea.innerHTML = '';
  const keys = Object.keys(state.data);
  if (keys.length === 0) {
    contentArea.innerHTML = `<div class="empty">No subjects found. Add some by editing the code.</div>`;
    return;
  }
  for (const sub of keys) {
    const div = document.createElement('div');
    div.className = `card ${subjClass[sub] || ''}`;
    div.innerHTML = `<div>
      <div style="font-size:1.05rem">${sub}</div>
      <span class="subtitle">Open papers & topics</span>
    </div>`;
    div.onclick = () => renderPapers(sub);
    contentArea.appendChild(div);
  }
}
function renderPapers(subject) {
  state.view = 'papers';
  state.subject = subject;
  state.paper = null;
  pageTitle.innerHTML = `${subject} 📖`;
  backBtn.style.visibility = 'visible';
  contentArea.className = 'card-grid';
  buildBreadcrumb([{ label: 'Subjects', action: renderSubjects }, { label: subject }]);
  contentArea.innerHTML = '';
  const papers = Object.keys(state.data[subject] || {});
  if (papers.length === 0) {
    contentArea.innerHTML = `<div class="empty">No papers for ${subject}</div>`;
    return;
  }
  for (const p of papers) {
    const div = document.createElement('div');
    div.className = `card`;
    div.innerHTML = `<div>
      <div style="font-size:1.05rem">${p}</div>
      <span class="subtitle">View topics</span>
    </div>`;
    div.onclick = () => renderTopics(p);
    contentArea.appendChild(div);
  }
}
function renderTopics(paper) {
  state.view = 'topics';
  state.paper = paper;
  pageTitle.innerHTML = `${state.subject} → ${paper} 📂`;
  backBtn.style.visibility = 'visible';
  buildBreadcrumb([
    { label: 'Subjects', action: renderSubjects },
    { label: state.subject, action: () => renderPapers(state.subject) },
    { label: paper }
  ]);
  contentArea.className = '';
  contentArea.innerHTML = '';
  const topics = state.data[state.subject][paper] || [];
  const wrap = document.createElement('div');
  wrap.className = 'topics';
  contentArea.appendChild(wrap);

  if (!topics.length) {
    wrap.innerHTML = `<div class="empty">No topics in ${paper}.</div>`;
  } else {
    topics.forEach((t) => {
      const item = document.createElement('div');
      item.className = 'topic-item';
      item.draggable = true;
      item.dataset.id = t.id;
      const dragHandle = `<span class="drag-hint">&#8801;</span>`;
      const label = `<div class="topic-label">${escapeHtml(t.title)}</div>`;
      const actions = `
        <div class="topic-actions">
          <a href="${escapeHtml(t.url)}" target="_blank" rel="noopener noreferrer" title="Open class link">Open</a>
          <div class="topic-menu">
            <button class="menu-btn" aria-label="More options">&#8942;</button>
            <div class="menu-content">
              <div class="menu-item edit-btn">Edit</div>
              <div class="menu-item delete delete-btn">Delete</div>
            </div>
          </div>
        </div>
      `;
      item.innerHTML = `<div>${dragHandle}${label}</div>${actions}`;

      // menu actions
      item.querySelector('.menu-btn').onclick = (e) => {
        e.stopPropagation();
        item.querySelector('.menu-content').classList.toggle('open');
      };
      item.querySelector('.edit-btn').onclick = (e) => {
        e.stopPropagation();
        openModal(t);
        item.querySelector('.menu-content').classList.remove('open');
      };
      item.querySelector('.delete-btn').onclick = async (e) => {
        e.stopPropagation();
        if (confirm(`Are you sure you want to delete "${t.title}"?`)) {
          await deleteTopic(state.subject, state.paper, t.id);
          renderTopics(state.paper);
        }
        item.querySelector('.menu-content').classList.remove('open');
      };
      item.addEventListener('click', (ev) => {
        if (ev.target.closest('a') || ev.target.closest('.topic-menu')) return;
        window.open(t.url, '_blank');
      });

      // drag & drop
      item.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', t.id);
        e.dataTransfer.effectAllowed = 'move';
        item.classList.add('dragging');
      });
      item.addEventListener('dragend', () => {
        item.classList.remove('dragging');
      });
      item.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const target = e.currentTarget;
        if (target !== item) {
          target.style.transform = 'translateY(4px)';
        }
      });
      item.addEventListener('dragleave', (e) => {
        e.currentTarget.style.transform = '';
      });
      item.addEventListener('drop', async (e) => {
        e.preventDefault();
        e.currentTarget.style.transform = '';
        const draggedId = e.dataTransfer.getData('text/plain');
        const targetId = e.currentTarget.dataset.id;
        if (draggedId && draggedId !== targetId) {
          await reorderTopic(state.subject, state.paper, draggedId, targetId);
          renderTopics(state.paper);
        }
      });

      wrap.appendChild(item);
    });
  }

  const addTopicBtn = document.createElement('button');
  addTopicBtn.className = 'add-topic-btn';
  addTopicBtn.textContent = '+ Add New Topic';
  addTopicBtn.onclick = () => openModal();
  contentArea.appendChild(addTopicBtn);

  const hint = document.createElement('div');
  hint.className = 'empty';
  hint.style.marginTop = '8px';
  hint.style.padding = '10px';
  hint.textContent = 'Tip: Drag topics to reorder. Click a row to open the class link.';
  contentArea.appendChild(hint);
}
async function reorderTopic(subject, paper, draggedId, targetId) {
  let arr = state.data[subject][paper];
  let draggedIndex = arr.findIndex(x => x.id === draggedId);
  let targetIndex = arr.findIndex(x => x.id === targetId);
  if (draggedIndex === -1 || targetIndex === -1) return;
  const [node] = arr.splice(draggedIndex, 1);
  arr.splice(targetIndex, 0, node);
  await saveData(state.data);
}

function buildBreadcrumb(segments = []) {
  breadcrumb.innerHTML = '';
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const span = document.createElement('span');
    span.className = 'crumb';
    span.textContent = seg.label;
    if (seg.action) span.onclick = seg.action;
    breadcrumb.appendChild(span);
    if (i < segments.length - 1) {
      const sep = document.createElement('span');
      sep.textContent = '›';
      sep.style.opacity = 0.45;
      breadcrumb.appendChild(sep);
    }
  }
}

function doSearch(q) {
  state.view = 'searchResults';
  state.searchQuery = q;
  pageTitle.innerHTML = `🔎 Search: "${escapeHtml(q)}"`;
  backBtn.style.visibility = 'visible';
  buildBreadcrumb([{ label: 'Subjects', action: renderSubjects }, { label: `Search: ${q}` }]);
  contentArea.className = '';
  contentArea.innerHTML = '';
  const results = [];
  const ql = q.toLowerCase();
  for (const subject of Object.keys(state.data)) {
    for (const paper of Object.keys(state.data[subject])) {
      for (const topic of state.data[subject][paper]) {
        if (
          topic.title.toLowerCase().includes(ql) ||
          paper.toLowerCase().includes(ql) ||
          subject.toLowerCase().includes(ql)
        ) {
          results.push({ subject, paper, topic });
        }
      }
    }
  }
  if (results.length === 0) {
    contentArea.innerHTML = `<div class="empty">No results for "${escapeHtml(q)}"</div>`;
    return;
  }
  const container = document.createElement('div');
  container.style.display = 'flex';
  container.style.flexDirection = 'column';
  container.style.gap = '12px';
  contentArea.appendChild(container);

  const groups = {};
  results.forEach(r => {
    const sk = r.subject;
    groups[sk] = groups[sk] || {};
    groups[sk][r.paper] = groups[sk][r.paper] || [];
    groups[sk][r.paper].push(r.topic);
  });

  for (const subject of Object.keys(groups)) {
    const sdiv = document.createElement('div');
    const hdr = document.createElement('div');
    hdr.textContent = subject;
    hdr.style.fontWeight = 800;
    hdr.style.marginBottom = '6px';
    sdiv.appendChild(hdr);

    for (const paper of Object.keys(groups[subject])) {
      const ptitle = document.createElement('div');
      ptitle.textContent = paper;
      ptitle.style.fontWeight = 700;
      ptitle.style.color = '#334155';
      ptitle.style.margin = '6px 0';
      sdiv.appendChild(ptitle);

      const list = document.createElement('div');
      list.style.display = 'grid';
      list.style.gridTemplateColumns = 'repeat(auto-fit,minmax(220px,1fr))';
      list.style.gap = '8px';

      groups[subject][paper].forEach(t => {
        const tile = document.createElement('div');
        tile.className = 'card';
        tile.style.minHeight = '64px';
        tile.style.padding = '12px';
        tile.style.fontWeight = 700;
        tile.textContent = t.title;
        tile.onclick = () => window.open(t.url, '_blank');
        list.appendChild(tile);
      });

      sdiv.appendChild(list);
    }
    container.appendChild(sdiv);
  }
}

// --- Event Listeners ---
backBtn.addEventListener('click', () => {
  if (state.view === 'topics') return renderPapers(state.subject);
  if (state.view === 'papers') return renderSubjects();
  if (state.view === 'searchResults') return renderSubjects();
  renderSubjects();
});
searchInput.addEventListener('input', (e) => {
  state.searchQuery = e.target.value.trim();
  if (state.searchQuery === '') {
    render();
  } else {
    doSearch(state.searchQuery);
  }
});
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    searchInput.value = '';
    state.searchQuery = '';
    render();
    searchInput.blur();
  }
});
topicForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = topicIdInput.value;
  const title = topicTitleInput.value.trim();
  const url = topicUrlInput.value.trim();
  if (!validateTopicInput(title, url)) return;
  if (id) {
    await editTopic(state.subject, state.paper, {id, title, url});
    renderTopics(state.paper);
  } else {
    await addTopic(state.subject, state.paper, {id: genId(), title, url});
    renderTopics(state.paper);
  }
  closeModal();
});
cancelModalBtn.addEventListener('click', closeModal);
topicModal.addEventListener('click', (e) => {
  if (e.target === topicModal) closeModal();
});
window.addEventListener('click', (e) => {
  document.querySelectorAll('.menu-content.open').forEach(menu => {
    if (!menu.contains(e.target) && !e.target.matches('.menu-btn')) {
      menu.classList.remove('open');
    }
  });
});

// --- Initialize App ---
async function init() {
  state.data = await loadData();
  if (navigator.onLine) await flushQueue(state.data);
  render();
}
init();