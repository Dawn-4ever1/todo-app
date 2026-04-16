const STORAGE_KEY = "todo-app-items";

const form = document.getElementById("todo-form");
const input = document.getElementById("todo-input");
const dateInput = document.getElementById("todo-date");
const list = document.getElementById("todo-list");
const summary = document.getElementById("summary");
const heroClock = document.getElementById("hero-clock");
const clearCompletedButton = document.getElementById("clear-completed");
const filterButtons = Array.from(document.querySelectorAll(".filter"));
const itemTemplate = document.getElementById("todo-item-template");
const calendarMonth = document.getElementById("calendar-month");
const calendarGrid = document.getElementById("calendar-grid");
const calendarPrevButton = document.getElementById("calendar-prev");
const calendarNextButton = document.getElementById("calendar-next");
const calendarWeekdays = document.getElementById("calendar-weekdays");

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
let currentFilter = "all";
let editingTodoId = null;
let selectedDateKey = getDateKey(new Date());
let calendarCursor = new Date();

renderCalendarWeekdays();
syncDateInput();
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

    todos = todos.filter((todo) => todo.id !== id);
    persistTodos();
    render();
    return;
  }

  if (
    event.target.classList.contains("edit-button") ||
    event.target.closest(".todo-text-button")
  ) {
    startEditing(id);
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
  todos = todos.filter(
    (todo) => !(todo.scheduledDate === selectedDateKey && todo.completed)
  );
  persistTodos();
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

      item.dataset.id = todo.id;
      item.classList.toggle("is-completed", todo.completed);
      item.classList.toggle("is-editing", todo.id === editingTodoId);
      toggle.checked = todo.completed;
      text.textContent = todo.text;
      meta.textContent = getTodoMetaText(todo);
      meta.hidden = !meta.textContent;
      editInput.value = todo.text;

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

  if (total === 0) {
    summary.textContent = `${selectedDateLabel} 暂无待办`;
    return;
  }

  summary.textContent = `${selectedDateLabel} 共 ${total} 项，未完成 ${remaining} 项，已完成 ${completed} 项`;
}

function updateFilters() {
  filterButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.filter === currentFilter);
  });
}

function getEmptyStateText(todosForSelectedDate) {
  if (todosForSelectedDate.length === 0) {
    return `${formatSelectedDateLabel(selectedDateKey)} 还没有任务，先写下第一件事。`;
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

function persistTodos() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
}

function startEditing(id) {
  editingTodoId = id;
  render();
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

function startClock() {
  updateClock();
  window.setInterval(updateClock, 1000);
}

function updateClock() {
  heroClock.textContent = formatClock(new Date());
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
