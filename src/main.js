import "./style.css";

/* =========================
   DATE (funcții pentru zile)
========================= */

// Din dată în text "YYYY-MM-DD", în fusul orar LOCAL.
// (toISOString() folosește UTC și poate muta data cu o zi.)
function toDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0"); // lunile se numără de la 0
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

// Din text "2026-11-22" înapoi în dată.
function fromDateKey(key) {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day);
}

// Returnează o dată NOUĂ, mutată cu `offset` zile (originalul nu se modifică).
function addDays(date, offset) {
    const next = new Date(date);
    next.setDate(next.getDate() + offset);
    return next;
}

const longDateFormat = new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
});

const weekdayFormat = new Intl.DateTimeFormat("en-US", { weekday: "long" });

function formatLongDate(date) {
    return longDateFormat.format(date); // "November 22, 2026"
}

function formatWeekday(date) {
    return weekdayFormat.format(date); // "Sunday"
}

/* =========================
   STORAGE (localStorage)
========================= */
const STORAGE_KEY = "todo-app-tasks";
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Verifică un task citit din sertar. Returnează null dacă e stricat.
function normalizeTask(raw) {
    if (!raw || typeof raw !== "object") return null;

    // Versiunile vechi salvau ziua în `dateKey`.
    const dueDate = raw.dueDate || raw.dateKey;

    if (typeof raw.id !== "string" || typeof raw.title !== "string") return null;
    if (typeof dueDate !== "string" || !DATE_KEY_PATTERN.test(dueDate)) return null;

    return {
        id: raw.id,
        title: raw.title,
        description: typeof raw.description === "string" ? raw.description : "",
        dueDate,
        completed: raw.completed === true,
    };
}

function loadTasks() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (!saved) return [];

        const parsed = JSON.parse(saved);
        if (!Array.isArray(parsed)) return [];

        return parsed.map(normalizeTask).filter(Boolean);
    } catch (error) {
        console.error("Could not load tasks:", error);
        return [];
    }
}

function saveTasks(tasks) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch (error) {
        // De exemplu: spațiu plin sau localStorage blocat de browser.
        console.error("Could not save tasks:", error);
    }
}

/* =========================
   LOGICA TASKURILOR (fără pagină)
   Un task: { id, title, description, dueDate: "YYYY-MM-DD", completed }
   Regula: nu modificăm lista veche, construim una nouă.
========================= */
function createId() {
    // randomUUID există doar pe https / localhost, de aceea avem un plan B.
    return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function createTask({ title, description, dueDate }) {
    return { id: createId(), title, description, dueDate, completed: false };
}

function toggleTask(tasks, id) {
    return tasks.map((task) => (task.id === id ? { ...task, completed: !task.completed } : task));
}

// Șterge doar taskurile bifate.
function removeTask(tasks, id) {
    return tasks.filter((task) => !(task.id === id && task.completed));
}

function getTasksForDate(tasks, dateKey) {
    return tasks.filter((task) => task.dueDate === dateKey);
}

// filter: "all" | "done" | "not-done"
function filterTasks(tasks, filter) {
    switch (filter) {
        case "done":
            return tasks.filter((task) => task.completed);
        case "not-done":
            return tasks.filter((task) => !task.completed);
        default:
            return tasks;
    }
}

// sort() e stabil: taskurile din aceeași zi rămân în ordinea adăugării.
function sortByDate(tasks) {
    return [...tasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/* =========================
   STATE (caietul aplicației)
========================= */
const state = {
    tasks: loadTasks(),
    currentDate: new Date(),
    filter: "all", // "all" | "done" | "not-done"
};

/* =========================
   PIESELE DIN PAGINĂ
========================= */
const $ = (selector) => document.querySelector(selector);

const mainApp = $("#main-app");
const views = document.querySelectorAll("[data-view]");
const headerButtons = document.querySelectorAll(".btn-app-header");

const dateHeading = $("#date-heading");
const dateWeekday = $("#date-weekday");
const datePicker = $("#date-picker");

const statAll = $("#stat-all");
const statDone = $("#stat-done");
const progress = $("#progress");
const progressBar = $("#progress-bar");

const dayList = $("#day-list");
const allList = $("#all-list");
const filterButtons = document.querySelectorAll("[data-filter]");

const form = $("#task-form");
const titleInput = $("#task-title");
const dueDateInput = $("#task-due-date");
const descriptionInput = $("#task-description");

const taskTemplate = $("#task-template");

/* =========================
   RENDER (desenează pagina pe baza state-ului)
========================= */
function createTaskElement(task) {
    const element = taskTemplate.content.firstElementChild.cloneNode(true);

    element.dataset.id = task.id;
    element.classList.toggle("is-done", task.completed);

    // textContent (nu innerHTML): textul scris de utilizator nu e interpretat ca HTML.
    element.querySelector(".task-title").textContent = task.title;
    element.querySelector(".task-text").textContent = task.description;
    element.querySelector(".task-chip").textContent = formatLongDate(fromDateKey(task.dueDate));

    element.querySelector('[data-action="toggle"]').setAttribute("aria-pressed", String(task.completed));

    const deleteButton = element.querySelector('[data-action="delete"]');
    deleteButton.disabled = !task.completed;
    deleteButton.title = task.completed ? "" : "Complete the task to delete it";

    return element;
}

function renderList(container, tasks, emptyMessage) {
    const scrollTop = container.scrollTop;

    if (tasks.length === 0) {
        const message = document.createElement("p");
        message.className = "task-list-empty";
        message.textContent = emptyMessage;
        container.replaceChildren(message);
    } else {
        container.replaceChildren(...tasks.map(createTaskElement));
    }

    container.scrollTop = scrollTop;
}

function render() {
    const dayKey = toDateKey(state.currentDate);
    const dayTasks = getTasksForDate(state.tasks, dayKey);
    const doneCount = dayTasks.filter((task) => task.completed).length;
    const percent = dayTasks.length === 0 ? 0 : Math.round((doneCount / dayTasks.length) * 100);

    // Planner: ziua curentă
    dateHeading.textContent = formatLongDate(state.currentDate);
    dateWeekday.textContent = formatWeekday(state.currentDate);
    datePicker.value = dayKey;

    statAll.textContent = dayTasks.length;
    statDone.textContent = doneCount;
    progress.setAttribute("aria-valuemax", String(dayTasks.length));
    progress.setAttribute("aria-valuenow", String(doneCount));
    progressBar.style.setProperty("--value", `${percent}%`);

    renderList(dayList, dayTasks, "No tasks for this day.");

    // All tasks: după filtru, în ordinea zilelor
    const visibleTasks = sortByDate(filterTasks(state.tasks, state.filter));
    renderList(allList, visibleTasks, "No tasks to show here.");

    filterButtons.forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.filter === state.filter));
    });
}

/* =========================
   ACȚIUNI (schimbă state-ul, apoi redesenează)
========================= */
// Formularul propune implicit ziua pe care o vezi acum.
function syncFormDate() {
    dueDateInput.value = toDateKey(state.currentDate);
}

function setDate(date) {
    state.currentDate = date;
    syncFormDate();
    render();
}

function updateTasks(nextTasks) {
    state.tasks = nextTasks;
    saveTasks(state.tasks);
    render();
}

/* =========================
   ECRANELE (Planner / All tasks)
========================= */
function showView(name) {
    views.forEach((view) => {
        view.hidden = view.dataset.view !== name;
    });

    headerButtons.forEach((button) => {
        const isCurrent = button.dataset.target === name;
        button.classList.toggle("is-active", isCurrent);
        button.setAttribute("aria-pressed", String(isCurrent));
    });

    mainApp.scrollTop = 0;
}

headerButtons.forEach((button) => {
    button.addEventListener("click", () => showView(button.dataset.target));
});

/* =========================
   CALENDAR
========================= */
document.querySelectorAll("[data-day-offset]").forEach((button) => {
    button.addEventListener("click", () => {
        setDate(addDays(state.currentDate, Number(button.dataset.dayOffset)));
    });
});

$("#open-date-picker").addEventListener("click", () => {
    try {
        datePicker.showPicker();
    } catch {
        datePicker.focus(); // browsere fără showPicker()
    }
});

datePicker.addEventListener("change", () => {
    if (datePicker.value) setDate(fromDateKey(datePicker.value));
});

/* =========================
   FORMULARUL "ADD NEW TASK"
========================= */
form.addEventListener("submit", (event) => {
    event.preventDefault(); // nu reîncărca pagina

    const title = titleInput.value.trim();
    if (!title) {
        // Doar spații: golim câmpul, ca `required` să afișeze mesajul de eroare.
        titleInput.value = "";
        titleInput.reportValidity();
        return;
    }

    const task = createTask({
        title,
        description: descriptionInput.value.trim(),
        dueDate: dueDateInput.value,
    });

    form.reset();
    state.currentDate = fromDateKey(task.dueDate); // ne mutăm pe ziua taskului, ca să-l vezi
    syncFormDate();
    updateTasks([...state.tasks, task]);
    titleInput.focus();
});

/* =========================
   BIFARE + ȘTERGERE
========================= */
function handleTaskClick(event) {
    const button = event.target.closest("[data-action]");
    const card = event.target.closest(".task");
    if (!button || !card) return;

    const list = event.currentTarget;
    const { id } = card.dataset;

    if (button.dataset.action === "toggle") {
        updateTasks(toggleTask(state.tasks, id));
        // Lista a fost redesenată: punem focusul înapoi pe același buton (dacă taskul mai e vizibil).
        const sameCard = [...list.children].find((child) => child.dataset.id === id);
        sameCard?.querySelector('[data-action="toggle"]')?.focus();
    }

    if (button.dataset.action === "delete") {
        updateTasks(removeTask(state.tasks, id));
        list.focus();
    }
}

dayList.addEventListener("click", handleTaskClick);
allList.addEventListener("click", handleTaskClick);

/* =========================
   FILTRE (ecranul All tasks)
========================= */
filterButtons.forEach((button) => {
    button.addEventListener("click", () => {
        state.filter = button.dataset.filter;
        render();
    });
});

/* =========================
   PORNIREA
========================= */
syncFormDate();
render();
