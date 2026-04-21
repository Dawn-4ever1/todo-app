const STORAGE_KEY = "todo-app-items";
const DELETED_STORAGE_KEY = "todo-app-deleted-items";
const DELETED_HISTORY_LIMIT = 20;

const form = document.getElementById("todo-form");
const input = document.getElementById("todo-input");
const dateInput = document.getElementById("todo-date");
const list = document.getElementById("todo-list");
const summary = document.getElementById("summary");
const heroClock = document.getElementById("hero-clock");
const clearCompletedButton = document.getElementById("clear-completed");
const exportBackupButton = document.getElementById("export-backup");
const importBackupInput = document.getElementById("import-backup");
const filterButtons = Array.from(document.querySelectorAll(".filter"));
const itemTemplate = document.getElementById("todo-item-template");
const calendarMonth = document.getElementById("calendar-month");
const calendarGrid = document.getElementById("calendar-grid");
const calendarTodayButton = document.getElementById("calendar-today");
const calendarPrevButton = document.getElementById("calendar-prev");
const calendarNextButton = document.getElementById("calendar-next");
const calendarWeekdays = document.getElementById("calendar-weekdays");
const deletedHistoryPanel = document.getElementById("deleted-history-panel");
const deletedHistoryList = document.getElementById("deleted-history-list");
const openDeletedHistoryButton = document.getElementById("open-deleted-history");
const closeDeletedHistoryButton = document.getElementById("close-deleted-history");

const WEEKDAY_LABELS = ["一", "二", "三", "四", "五", "六", "日"];
const clockFormatter = new Intl.DateTimeFormat("zh-CN", {
  weekday: "long",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
const monthDayFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "long",
  day: "numeric",
  weekday: "short",
});
const completionTimeFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

let todos = loadTodos();
let deletedTodos = loadDeletedTodos();
let currentFilter = "all";
let editingTodoId = null;
let selectedDateKey = getDateKey(new Date());
let calendarCursor = new Date();

renderCalendarWeekdays();
syncDateInput();
renderDeletedHistory();
startClock();
render();

form.addEventListener("submit", (event) => {
  event.preventDefault();

  const text = input.value.trim();
  const scheduledDate = normalizeDateKey(dateInput.value) || selectedDateKey;
  if (!text) {
    return;
  }

  selectedDateKey = scheduledDate;
  calendarCursor = parseDateKey(scheduledDate);

  todos.unshift({
    id: crypto.randomUUID(),
    text,
    completed: false,
    createdAt: Date.now(),
    scheduledDate,
    completedAt: null,
  });

  input.value = "";
  persistTodos();
  syncDateInput();
  render();
  input.focus();
});

dateInput.addEventListener("change", () => {
  const normalizedDate = normalizeDateKey(dateInput.value);
  if (!normalizedDate) {
    syncDateInput();
    return;
  }

  selectedDateKey = normalizedDate;
  calendarCursor = parseDateKey(selectedDateKey);
  render();
});

list.addEventListener("click", (event) => {
  const item = event.target.closest(".todo-item");
  if (!item) {
    return;
  }

  const { id } = item.dataset;
  if (event.target.classList.contains("delete-button")) {
    if (editingTodoId === id) {
      editingTodoId = null;
    }

    removeTodo(id);
    render();
    return;
  }

  if (event.target.classList.contains("edit-button")) {
    startEditing(id);
    return;
  }

  if (event.target.classList.contains("confirm-button")) {
    finishEditing(id, item.querySelector(".todo-edit-input")?.value ?? "");
    return;
  }

  if (event.target.classList.contains("cancel-button")) {
    editingTodoId = null;
    render();
    return;
  }

  if (event.target.closest(".todo-content") && editingTodoId !== id) {
    const todo = todos.find((entry) => entry.id === id);
    if (!todo) {
      return;
    }

    todo.completed = !todo.completed;
    todo.completedAt = todo.completed ? Date.now() : null;
    persistTodos();
    render();
  }
});

list.addEventListener("change", (event) => {
  if (!event.target.classList.contains("todo-toggle")) {
    return;
  }

  const item = event.target.closest(".todo-item");
  if (!item) {
    return;
  }

  const todo = todos.find((entry) => entry.id === item.dataset.id);
  if (!todo) {
    return;
  }

  todo.completed = event.target.checked;
  todo.completedAt = event.target.checked ? Date.now() : null;
  persistTodos();
  render();
});

list.addEventListener("keydown", (event) => {
  if (!event.target.classList.contains("todo-edit-input")) {
    return;
  }

  const item = event.target.closest(".todo-item");
  if (!item) {
    return;
  }

  if (event.key === "Enter") {
    event.preventDefault();
    finishEditing(item.dataset.id, event.target.value);
    return;
  }

  if (event.key === "Escape") {
    editingTodoId = null;
    render();
  }
});

list.addEventListener(
  "blur",
  (event) => {
    if (!event.target.classList.contains("todo-edit-input")) {
      return;
    }

    const item = event.target.closest(".todo-item");
    if (!item || editingTodoId !== item.dataset.id) {
      return;
    }

    finishEditing(item.dataset.id, event.target.value);
  },
  true
);

filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    currentFilter = button.dataset.filter;
    render();
  });
});

clearCompletedButton.addEventListener("click", () => {
  const completedCount = todos.filter(
    (todo) => todo.scheduledDate === selectedDateKey && todo.completed
  ).length;

  if (completedCount === 0) {
    return;
  }

  const confirmed = window.confirm(
    `确定清除 ${selectedDateKey === getDateKey(new Date()) ? "今天" : formatSelectedDateLabel(selectedDateKey)} 的 ${completedCount} 条已完成任务吗？`
  );

  if (!confirmed) {
    return;
  }

  todos = todos.filter((todo) => {
    const shouldRemove = todo.scheduledDate === selectedDateKey && todo.completed;
    if (shouldRemove) {
      pushDeletedTodo(todo);
    }
    return !shouldRemove;
  });
  persistTodos();
  persistDeletedTodos();
  renderDeletedHistory();
  render();
});

exportBackupButton.addEventListener("click", () => {
  const backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    todos,
  };

  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `todo-backup-${getDateKey(new Date())}.json`;
  link.click();
  URL.revokeObjectURL(url);
});

importBackupInput.addEventListener("change", async () => {
  const file = importBackupInput.files?.[0];
  if (!file) {
    return;
  }

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const importedTodos = Array.isArray(parsed?.todos) ? parsed.todos : parsed;
    if (!Array.isArray(importedTodos)) {
      throw new Error("Invalid backup format");
    }

    const normalizedTodos = importedTodos
      .filter((item) => item && typeof item === "object")
      .map((item) => normalizeTodo(item))
      .filter((item) => item.text.trim());

    if (normalizedTodos.length === 0) {
      throw new Error("No valid todos");
    }

    todos = normalizedTodos;
    persistTodos();
    calendarCursor = parseDateKey(selectedDateKey);
    render();
  } catch {
    window.alert("备份文件导入失败，请确认文件格式正确。");
  } finally {
    importBackupInput.value = "";
  }
});

calendarTodayButton.addEventListener("click", () => {
  selectedDateKey = getDateKey(new Date());
  calendarCursor = parseDateKey(selectedDateKey);
  render();
});

calendarPrevButton.addEventListener("click", () => {
  calendarCursor = new Date(
    calendarCursor.getFullYear(),
    calendarCursor.getMonth() - 1,
    1
  );
  renderCalendar();
});

calendarNextButton.addEventListener("click", () => {
  calendarCursor = new Date(
    calendarCursor.getFullYear(),
    calendarCursor.getMonth() + 1,
    1
  );
  renderCalendar();
});

openDeletedHistoryButton.addEventListener("click", () => {
  deletedHistoryPanel.hidden = false;
  renderDeletedHistory();
});

closeDeletedHistoryButton.addEventListener("click", () => {
  deletedHistoryPanel.hidden = true;
});

function render() {
  const todosForSelectedDate = getTodosForSelectedDate();
  const filteredTodos = todosForSelectedDate.filter((todo) => {
    if (currentFilter === "active") {
      return !todo.completed;
    }

    if (currentFilter === "completed") {
      return todo.completed;
    }

    return true;
  });

  list.innerHTML = "";

  if (filteredTodos.length === 0) {
    const emptyState = document.createElement("li");
    emptyState.className = "empty-state";
    emptyState.textContent = getEmptyStateText(todosForSelectedDate);
    list.appendChild(emptyState);
  } else {
    filteredTodos.forEach((todo) => {
      const fragment = itemTemplate.content.cloneNode(true);
      const item = fragment.querySelector(".todo-item");
      const toggle = fragment.querySelector(".todo-toggle");
      const text = fragment.querySelector(".todo-text");
      const meta = fragment.querySelector(".todo-meta");
      const editInput = fragment.querySelector(".todo-edit-input");
      const editButton = fragment.querySelector(".edit-button");
      const confirmButton = fragment.querySelector(".confirm-button");
      const cancelButton = fragment.querySelector(".cancel-button");

      item.dataset.id = todo.id;
      item.classList.toggle("is-completed", todo.completed);
      item.classList.toggle("is-editing", todo.id === editingTodoId);
      toggle.checked = todo.completed;
      text.textContent = todo.text;
      meta.textContent = getTodoMetaText(todo);
      meta.hidden = !meta.textContent;
      editInput.value = todo.text;

      const isEditing = todo.id === editingTodoId;
      editButton.hidden = isEditing;
      confirmButton.hidden = !isEditing;
      cancelButton.hidden = !isEditing;
      editInput.readOnly = !isEditing;

      list.appendChild(fragment);
    });
  }

  updateSummary(todosForSelectedDate);
  updateFilters();
  syncDateInput();
  renderCalendar();
  focusEditInput();
}

function updateSummary(todosForSelectedDate) {
  const total = todosForSelectedDate.length;
  const remaining = todosForSelectedDate.filter((todo) => !todo.completed).length;
  const completed = total - remaining;
  const selectedDateLabel = formatSelectedDateLabel(selectedDateKey);
  const todayKey = getDateKey(new Date());
  const dayPrefix = selectedDateKey === todayKey ? "今天" : selectedDateLabel;

  if (total === 0) {
    summary.textContent = `${dayPrefix} 暂无待办`;
    return;
  }

  summary.textContent = `${dayPrefix} 共 ${total} 项，未完成 ${remaining} 项，已完成 ${completed} 项`;
}

function updateFilters() {
  filterButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.filter === currentFilter);
  });
}

function getEmptyStateText(todosForSelectedDate) {
  if (todosForSelectedDate.length === 0) {
    return `${selectedDateKey === getDateKey(new Date()) ? "今天" : formatSelectedDateLabel(selectedDateKey)} 还没有任务，先写下第一件事。`;
  }

  if (currentFilter === "active") {
    return "这一天没有未完成任务。";
  }

  if (currentFilter === "completed") {
    return "这一天还没有已完成任务。";
  }

  return "当前没有可显示的任务。";
}

function loadTodos() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter((item) => item && typeof item === "object")
      .map((item) => normalizeTodo(item))
      .filter((item) => item.text.trim());
  } catch {
    return [];
  }
}

function loadDeletedTodos() {
  try {
    const raw = localStorage.getItem(DELETED_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter((item) => item && typeof item === "object")
      .map((item) => normalizeDeletedTodo(item))
      .filter((item) => item.text.trim());
  } catch {
    return [];
  }
}

function normalizeTodo(item) {
  const createdAt = Number.isFinite(item.createdAt) ? item.createdAt : Date.now();
  const scheduledDate =
    normalizeDateKey(item.scheduledDate) || getDateKey(new Date(createdAt));

  return {
    id: String(item.id ?? crypto.randomUUID()),
    text: typeof item.text === "string" ? item.text : "",
    completed: Boolean(item.completed),
    createdAt,
    scheduledDate,
    completedAt: Number.isFinite(item.completedAt) ? item.completedAt : null,
  };
}

function normalizeDeletedTodo(item) {
  return {
    id: String(item.id ?? crypto.randomUUID()),
    text: typeof item.text === "string" ? item.text : "",
    completed: Boolean(item.completed),
    createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
    scheduledDate:
      normalizeDateKey(item.scheduledDate) || getDateKey(new Date()),
    completedAt: Number.isFinite(item.completedAt) ? item.completedAt : null,
    deletedAt: Number.isFinite(item.deletedAt) ? item.deletedAt : Date.now(),
  };
}

function persistTodos() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
}

function persistDeletedTodos() {
  localStorage.setItem(DELETED_STORAGE_KEY, JSON.stringify(deletedTodos));
}

function pushDeletedTodo(todo) {
  deletedTodos.unshift({
    ...todo,
    deletedAt: Date.now(),
  });
  deletedTodos = deletedTodos.slice(0, DELETED_HISTORY_LIMIT);
}

function startEditing(id) {
  editingTodoId = id;
  render();
}

function removeTodo(id) {
  const todo = todos.find((entry) => entry.id === id);
  if (!todo) {
    return;
  }

  pushDeletedTodo(todo);
  todos = todos.filter((entry) => entry.id !== id);
  persistTodos();
  persistDeletedTodos();
  renderDeletedHistory();
}

function finishEditing(id, value) {
  if (editingTodoId !== id) {
    return;
  }

  const nextText = value.trim();
  editingTodoId = null;

  if (!nextText) {
    render();
    return;
  }

  const todo = todos.find((entry) => entry.id === id);
  if (!todo) {
    render();
    return;
  }

  todo.text = nextText;
  persistTodos();
  render();
}

function focusEditInput() {
  if (!editingTodoId) {
    return;
  }

  const item = list.querySelector(`[data-id="${editingTodoId}"]`);
  const editInput = item?.querySelector(".todo-edit-input");
  if (!editInput) {
    return;
  }

  requestAnimationFrame(() => {
    editInput.focus();
    editInput.select();
  });
}

function renderDeletedHistory() {
  if (!deletedHistoryList) {
    return;
  }

  deletedHistoryList.innerHTML = "";

  if (deletedTodos.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = "回收站里还没有删除记录。";
    deletedHistoryList.appendChild(empty);
    return;
  }

  deletedTodos.forEach((todo) => {
    const item = document.createElement("li");
    item.className = "deleted-history-item";

    const content = document.createElement("div");
    const title = document.createElement("div");
    const meta = document.createElement("p");
    const restoreButton = document.createElement("button");

    title.textContent = todo.text;
    meta.className = "deleted-history-meta";
    meta.textContent = `删除于 ${new Date(todo.deletedAt).toLocaleString("zh-CN")}`;
    restoreButton.className = "deleted-history-restore";
    restoreButton.type = "button";
    restoreButton.textContent = "恢复";
    restoreButton.addEventListener("click", () => restoreDeletedTodo(todo.id));

    content.append(title, meta);
    item.append(content, restoreButton);
    deletedHistoryList.appendChild(item);
  });
}

function startClock() {
  updateClock();
  window.setInterval(updateClock, 1000);
}

function updateClock() {
  heroClock.textContent = formatClock(new Date());
}

function restoreDeletedTodo(id) {
  const deletedTodo = deletedTodos.find((todo) => todo.id === id);
  if (!deletedTodo) {
    return;
  }

  todos.unshift({
    id: deletedTodo.id,
    text: deletedTodo.text,
    completed: deletedTodo.completed,
    createdAt: deletedTodo.createdAt,
    scheduledDate: deletedTodo.scheduledDate,
    completedAt: deletedTodo.completedAt,
  });

  deletedTodos = deletedTodos.filter((todo) => todo.id !== id);
  persistTodos();
  persistDeletedTodos();
  renderDeletedHistory();
  render();
}

function formatClock(date) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${clockFormatter.format(date)}`;
}

function getTodoMetaText(todo) {
  const parts = [`计划日期 ${formatShortDate(todo.scheduledDate)}`];

  if (todo.completed) {
    if (todo.completedAt) {
      parts.push(`完成于 ${completionTimeFormatter.format(todo.completedAt)}`);
    } else {
      parts.push("已完成");
    }
  }

  return parts.join(" · ");
}

function renderCalendarWeekdays() {
  calendarWeekdays.innerHTML = "";

  WEEKDAY_LABELS.forEach((label) => {
    const cell = document.createElement("span");
    cell.className = "calendar-weekday";
    cell.textContent = label;
    calendarWeekdays.appendChild(cell);
  });
}

function renderCalendar() {
  const year = calendarCursor.getFullYear();
  const month = calendarCursor.getMonth();
  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leadingBlankCount = (firstDay.getDay() + 6) % 7;
  const statsByDate = countTodosByScheduledDate(year, month);
  const todayKey = getDateKey(new Date());

  calendarMonth.textContent = `${year}年${month + 1}月`;
  calendarGrid.innerHTML = "";

  for (let index = 0; index < leadingBlankCount; index += 1) {
    const blankCell = document.createElement("div");
    blankCell.className = "calendar-day is-blank";
    blankCell.setAttribute("aria-hidden", "true");
    calendarGrid.appendChild(blankCell);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, month, day);
    const dateKey = getDateKey(date);
    const stats = statsByDate.get(dateKey) ?? { total: 0, completed: 0 };
    const cell = document.createElement("button");
    const label = document.createElement("span");
    const count = document.createElement("span");

    cell.type = "button";
    cell.className = "calendar-day";
    label.className = "calendar-day-number";
    count.className = "calendar-day-count";
    label.textContent = String(day);

    if (stats.total > 0) {
      count.textContent = `${stats.completed}/${stats.total}`;
      cell.classList.add("has-items");
      if (stats.completed === stats.total) {
        cell.classList.add("is-complete");
      }
    } else {
      count.textContent = "0/0";
    }

    if (dateKey === todayKey) {
      cell.classList.add("is-today");
    }

    if (dateKey === selectedDateKey) {
      cell.classList.add("is-selected");
    }

    cell.setAttribute(
      "aria-label",
      `${year}年${month + 1}月${day}日，已完成 ${stats.completed} 项，共 ${stats.total} 项`
    );

    cell.addEventListener("click", () => {
      selectedDateKey = dateKey;
      calendarCursor = parseDateKey(dateKey);
      render();
    });

    cell.append(label, count);
    calendarGrid.appendChild(cell);
  }
}

function countTodosByScheduledDate(year, month) {
  const counts = new Map();

  todos.forEach((todo) => {
    const scheduled = parseDateKey(todo.scheduledDate);
    if (
      scheduled.getFullYear() !== year ||
      scheduled.getMonth() !== month
    ) {
      return;
    }

    const key = todo.scheduledDate;
    const current = counts.get(key) ?? { total: 0, completed: 0 };
    current.total += 1;
    if (todo.completed) {
      current.completed += 1;
    }
    counts.set(key, current);
  });

  return counts;
}

function getTodosForSelectedDate() {
  return todos.filter((todo) => todo.scheduledDate === selectedDateKey);
}

function syncDateInput() {
  dateInput.value = selectedDateKey;
}

function formatSelectedDateLabel(dateKey) {
  return monthDayFormatter.format(parseDateKey(dateKey));
}

function formatShortDate(dateKey) {
  const date = parseDateKey(dateKey);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function normalizeDateKey(value) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return null;
  }

  return trimmed;
}

function parseDateKey(dateKey) {
  return new Date(`${dateKey}T00:00:00`);
}

function getDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
