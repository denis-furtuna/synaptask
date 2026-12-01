// My day: pick tasks for a day and put them in the order you want to do them.
// A task is in a day's plan when its `planned_for` is that day; `plan_position` orders the day.
// Done tasks stay in the plan (struck through), so the day shows what got done.
import * as store from './store.js';
import { state, go, rerender } from './app.js';
import { esc, today, addDays, fmtDate, fmtLongDate, parseYmd, ICON, toast, $ } from './util.js';
import { planPool, planFor, doneForPlan, nextPlanPosition, planTask, taskChips, openTaskEditor } from './tasks.js';

const OTHER_MAX = 8; // "Other tasks" shown in the picker before "Show all"

/** The day a #/plan route shows (today when none is given). */
export const planDate = (route) => route.date || today();

function sortCandidates(a, b) {
  const da = a.due_date || '9999', dbb = b.due_date || '9999';
  if (da !== dbb) return da < dbb ? -1 : 1;
  if ((b.priority || 0) !== (a.priority || 0)) return (b.priority || 0) - (a.priority || 0);
  return (a.created_at || '') < (b.created_at || '') ? -1 : 1;
}

const matches = (t, q) => `${t.title}\n${t.notes || ''}`.toLowerCase().includes(q);

/** Unfinished tasks from the plans of earlier days. */
export const leftovers = (date = today()) =>
  planPool().filter((t) => t.planned_for && t.planned_for < date && !doneForPlan(t));

/** How many tasks are still to do in today's plan (the sidebar count). */
export const openToday = () => planFor(today()).filter((t) => !doneForPlan(t)).length;

export function header(route) {
  const d = planDate(route);
  const t0 = today();
  const items = planFor(d);
  const done = items.filter(doneForPlan).length;
  const title = d === t0 ? 'My day' : `Plan · ${fmtDate(d)}`;
  const sub = `${fmtLongDate(parseYmd(d))}${items.length ? ` · ${done} of ${items.length} done` : ''}`;
  const actions = `<div class="seg plan-nav" role="group" aria-label="Day">
      <button type="button" data-act="plan-day" data-date="${esc(addDays(d, -1))}" aria-label="Previous day" title="Previous day">‹</button>
      <button type="button" class="${d === t0 ? 'on' : ''}" data-act="plan-day" data-date="${esc(t0)}" aria-pressed="${d === t0}">Today</button>
      <button type="button" class="${d === addDays(t0, 1) ? 'on' : ''}" data-act="plan-day" data-date="${esc(addDays(t0, 1))}">Tomorrow</button>
      <button type="button" data-act="plan-day" data-date="${esc(addDays(d, 1))}" aria-label="Next day" title="Next day">›</button>
    </div>`;
  return { title, sub, actions };
}

function planRow(t, i, d) {
  const id = esc(t.id);
  const done = doneForPlan(t);
  // A repeating task that was ticked off has already moved on to its next date; it cannot be un-ticked here.
  const repeatDone = done && !t.completed_at;
  const chips = taskChips(t, true, false, true);
  return `<li class="task plan-item ${done ? 'done' : ''} pri-${Number(t.priority) || 0}" data-plan-id="${id}">
    <button type="button" class="grip" id="grip-${id}" data-grip aria-label="Move “${esc(t.title)}”: drag, or use the arrow keys" title="Drag to change the order">${ICON.grip}</button>
    <span class="plan-num" aria-hidden="true">${i + 1}</span>
    ${repeatDone
      ? `<span class="check" role="img" aria-label="Done for ${esc(fmtDate(d))}" title="Done. It repeats, next on ${esc(fmtDate(t.due_date))}">${ICON.check}</span>`
      : `<button type="button" class="check" data-act="task-toggle" data-id="${id}" aria-label="${done ? 'Mark as not done' : 'Mark as done'}">${ICON.check}</button>`}
    <div class="task-main" data-act="task-open" data-id="${id}" role="button" tabindex="0">
      <div class="task-title">${esc(t.title)}</div>
      ${chips.length ? `<div class="task-meta">${chips.join('')}</div>` : ''}
    </div>
    <button type="button" class="icon-btn" data-act="plan-remove" data-id="${id}" aria-label="Take “${esc(t.title)}” out of this day" title="Take out of this day">${ICON.x}</button>
  </li>`;
}

function pickRow(t, d) {
  const id = esc(t.id);
  const chips = taskChips(t, true, false, false);
  if (t._space === 'work') chips.push('<span class="chip plain">Work</span>');
  return `<li class="task pick-item pri-${Number(t.priority) || 0}">
    <button type="button" class="icon-btn add-btn" data-act="plan-add" data-id="${id}" data-date="${esc(d)}" aria-label="Add “${esc(t.title)}” to ${esc(fmtDate(d))}" title="Add to this day">${ICON.plus}</button>
    <div class="task-main" data-act="task-open" data-id="${id}" role="button" tabindex="0">
      <div class="task-title">${esc(t.title)}</div>
      ${chips.length ? `<div class="task-meta">${chips.join('')}</div>` : ''}
    </div>
  </li>`;
}

function picker(d) {
  const q = state.planFilter.trim().toLowerCase();
  const pool = planPool().filter((t) => !t.completed_at && t.planned_for !== d && (!q || matches(t, q))).sort(sortCandidates);
  const due = pool.filter((t) => t.due_date && t.due_date <= d);
  const ongoing = pool.filter((t) => t.started_at && !due.includes(t));
  const other = pool.filter((t) => !due.includes(t) && !ongoing.includes(t));
  const showAll = q || state.planShowAll;
  const otherShown = showAll ? other : other.slice(0, OTHER_MAX);
  const group = (label, list, total = list.length) => (list.length
    ? `<section class="group"><h3 class="group-h">${esc(label)}<small>${total}</small></h3>
        <ul class="tasks compact">${list.map((t) => pickRow(t, d)).join('')}</ul></section>`
    : '');
  const body = [
    group(d === today() ? 'Due today or overdue' : `Due by ${fmtDate(d)}`, due),
    group('Ongoing', ongoing),
    group(due.length || ongoing.length ? 'Other tasks' : 'Your tasks', otherShown, other.length),
    !showAll && other.length > OTHER_MAX
      ? `<button type="button" class="link-btn" data-act="plan-show-all">Show all ${other.length} other tasks</button>` : '',
  ].join('');
  return `<aside class="plan-pick" aria-label="Add from your tasks">
    <h2 class="plan-h">Add from your tasks</h2>
    <label class="search plan-filter">${ICON.search}<span class="sr-only">Filter tasks</span>
      <input id="plan-filter" type="search" placeholder="Find a task" value="${esc(state.planFilter)}" autocomplete="off" enterkeyhint="search"></label>
    ${body || `<div class="empty small">${q ? 'No open task matches.' : 'Every open task is already in this day.'}</div>`}
  </aside>`;
}

export function renderPlan(route) {
  const d = planDate(route);
  const t0 = today();
  const items = planFor(d);
  const done = items.filter(doneForPlan).length;
  const old = d === t0 ? leftovers(t0) : [];

  const carry = old.length
    ? `<div class="plan-carry">
        <div><b>${old.length} unfinished from earlier days</b>
          <span class="muted">${old.slice(0, 3).map((t) => esc(t.title)).join(' · ')}${old.length > 3 ? ' …' : ''}</span></div>
        <span class="inline">
          <button type="button" class="btn small primary" data-act="plan-carry">Move to today</button>
          <button type="button" class="btn small ghost" data-act="plan-carry-drop">Not now</button>
        </span>
      </div>`
    : '';
  const locked = state.vaultRecord && !store.workUnlocked()
    ? '<p class="hint">Work tasks are hidden while Work is locked. <a href="#/work">Unlock Work</a> to plan them too.</p>' : '';
  const progress = items.length
    ? `<div class="plan-progress" role="progressbar" aria-label="Done" aria-valuemin="0" aria-valuemax="${items.length}" aria-valuenow="${done}">
        <span style="width:${Math.round((done / items.length) * 100)}%"></span></div>`
    : '';
  const list = items.length
    ? `<ol class="tasks plan-list" data-plan-date="${esc(d)}">${items.map((t, i) => planRow(t, i, d)).join('')}</ol>
       <p class="hint plan-tip">Drag <span class="grip-ico">${ICON.grip}</span> to change the order.</p>`
    : `<div class="empty">${d === t0 ? 'Nothing planned for today yet.' : `Nothing planned for ${esc(fmtDate(d))} yet.`}
        Add tasks from your list, or type a new one above.</div>`;

  return `<div class="plan-grid">
    <section class="plan-main" aria-label="Plan">
      ${carry}
      <form class="quick" data-form="quick-plan" autocomplete="off">
        <input id="quick-input" name="title" maxlength="500" placeholder="New task for this day…" aria-label="New task for this day">
        <button class="btn primary">Add</button>
        <button type="button" class="btn ghost" data-act="plan-new" title="Add with details">Details</button>
      </form>
      ${progress}
      ${list}
      ${locked}
    </section>
    ${picker(d)}
  </div>`;
}

export async function quickAdd(fd, form) {
  const title = String(fd.get('title') || '').trim();
  if (!title) return;
  form.elements.title.value = '';
  const d = planDate(state.route);
  await store.save('tasks', { title, planned_for: d, plan_position: nextPlanPosition(d) }, 'personal');
}

/** Save the order shown on screen. Only tasks whose place changed are written. */
async function saveOrder(date, ids) {
  for (const [i, id] of ids.entries()) {
    const t = store.get('tasks', id);
    if (t && (t.plan_position !== i || t.planned_for !== date)) await store.save('tasks', { ...t, planned_for: date, plan_position: i });
  }
}

export const actions = {
  'plan-day': (el) => go(el.dataset.date === today() ? '#/plan' : `#/plan/${el.dataset.date}`),
  'plan-add': async (el) => {
    await planTask(el.dataset.id, el.dataset.date);
  },
  'plan-remove': async (el) => {
    const t = store.get('tasks', el.dataset.id);
    if (!t) return;
    await planTask(t.id, null);
    toast(`“${t.title.slice(0, 40)}” taken out of this day`);
  },
  'plan-show-all': () => { state.planShowAll = true; rerender(); },
  'plan-new': () => {
    const d = planDate(state.route);
    openTaskEditor({ _space: 'personal', planned_for: d, plan_position: nextPlanPosition(d) });
  },
  'plan-carry': async () => {
    const t0 = today();
    let pos = nextPlanPosition(t0);
    // Keep their old order: earlier days first, then their position within the day.
    const old = leftovers(t0).sort((a, b) => (a.planned_for < b.planned_for ? -1 : a.planned_for > b.planned_for ? 1 : (a.plan_position || 0) - (b.plan_position || 0)));
    for (const t of old) await store.save('tasks', { ...t, planned_for: t0, plan_position: pos++ });
    toast(`${old.length} task${old.length === 1 ? '' : 's'} moved to today`);
  },
  'plan-carry-drop': async () => {
    const old = leftovers(today());
    for (const t of old) await store.save('tasks', { ...t, planned_for: null, plan_position: 0 });
    toast('Taken out of the old plans. They are still in your tasks.');
  },
};

// ---------------------------------------------------------------- reordering
// Pointer events, so it works with a mouse, a finger and a pen. The grip has touch-action: none,
// so dragging it never scrolls the page. Keyboard: arrow keys on a focused grip.

let drag = null;
export const isDragging = () => !!drag;

function renumber(list) {
  [...list.children].forEach((li, i) => { const n = li.querySelector('.plan-num'); if (n) n.textContent = String(i + 1); });
}

function finish(commit) {
  if (!drag) return;
  const { li, list, before, date } = drag;
  li.classList.remove('lifting');
  list.classList.remove('sorting');
  drag = null;
  const ids = [...list.children].map((x) => x.dataset.planId);
  if (commit && ids.join() !== before.join()) {
    saveOrder(date, ids).catch((e) => toast(e?.message || 'Could not save the order', 'error'));
  } else {
    rerender(); // put things back (and apply anything that arrived during the drag)
  }
}

export function wireReorder() {
  document.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest?.('[data-grip]');
    if (!grip || e.button > 0) return;
    const li = grip.closest('li[data-plan-id]');
    const list = li?.parentElement;
    if (!list?.dataset.planDate) return;
    e.preventDefault();
    grip.setPointerCapture?.(e.pointerId);
    drag = { li, list, date: list.dataset.planDate, before: [...list.children].map((x) => x.dataset.planId), y: e.clientY };
    li.classList.add('lifting');
    list.classList.add('sorting');
  });
  document.addEventListener('pointermove', (e) => {
    if (!drag) return;
    e.preventDefault();
    const { li, list } = drag;
    const siblings = [...list.children].filter((x) => x !== li);
    const next = siblings.find((x) => { const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    if (next) { if (li.nextElementSibling !== next) list.insertBefore(li, next); } else if (list.lastElementChild !== li) list.appendChild(li);
    renumber(list);
    // Scroll while dragging near the top or bottom edge.
    if (e.clientY < 70) window.scrollBy(0, -12); else if (e.clientY > window.innerHeight - 70) window.scrollBy(0, 12);
  }, { passive: false });
  document.addEventListener('pointerup', () => finish(true));
  document.addEventListener('pointercancel', () => finish(false));
  document.addEventListener('keydown', (e) => {
    if (drag && e.key === 'Escape') { finish(false); return; }
    const grip = e.target.closest?.('[data-grip]');
    if (!grip || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    const li = grip.closest('li[data-plan-id]');
    const list = li?.parentElement;
    if (!list?.dataset.planDate) return;
    e.preventDefault();
    const ids = [...list.children].map((x) => x.dataset.planId);
    const i = ids.indexOf(li.dataset.planId);
    const j = e.key === 'ArrowUp' ? i - 1 : i + 1;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    saveOrder(list.dataset.planDate, ids).then(() => $(`#grip-${CSS.escape(li.dataset.planId)}`)?.focus());
  });
}
