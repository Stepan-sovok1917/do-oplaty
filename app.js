'use strict';

const $ = id => document.getElementById(id);
const text = (id, value) => { $(id).textContent = value; };
const { demo, compare, shiftDate, daysBetween, parseMoney } = Forecast;
const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const longDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dateText = date => longDate.format(new Date(date));
const rub = cents => money.format(cents / 100).replace(/^-/, '−');
const displayRub = cents => (cents > 0 ? '+' : '') + rub(cents);
const svgIcon = path => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
let state, nextId, result;

function renderEditor(resetValues = false) {
  const list = $('items');
  const drafts = new Map([...list.querySelectorAll('.entry')].map(row => [
    row.dataset.id,
    Object.fromEntries([...row.querySelectorAll('input')].map(input => [input.dataset.field, input.value])),
  ]));
  if (resetValues) {
    $('start').value = state.start;
    $('opening').value = state.opening / 100;
    drafts.clear();
  }
  list.replaceChildren();
  if (!state.items.length) {
    const p = document.createElement('p'); p.className = 'empty-items';
    p.textContent = 'Операций пока нет. Добавьте поступление или расход.'; list.append(p);
  }
  for (const item of state.items) {
    const income = item.type === 'income';
    const label = income ? 'Поступление' : 'Расход';
    const row = document.createElement('div');
    row.className = 'entry'; row.dataset.id = item.id;
    row.innerHTML = `
      <div class="entry-name">
        <span class="type-icon ${item.type}" title="${label}">${svgIcon(income ? 'M12 5v14M5 12h14' : 'M5 12h14')}</span>
        <input data-field="name" aria-label="${label}: название" maxlength="60" placeholder="${label}">
        <button class="remove" type="button" data-remove aria-label="Удалить: ${label}" title="Удалить: ${label}">${svgIcon('M5 7h14m-12 0 1 13h8l1-13M9 7V4h6v3m-5 4v5m4-5v5')}</button>
      </div>
      <label class="entry-field">Дата <input data-field="date" aria-label="${label}: дата" type="date" min="1900-01-01" max="2100-12-31" required></label>
      <label class="entry-field">Сумма <span class="money-input"><input data-field="amount" aria-label="${label}: сумма в рублях" inputmode="decimal" required><span aria-hidden="true">₽</span></span></label>`;
    const draft = drafts.get(String(item.id));
    row.querySelector('[data-field=name]').value = draft?.name ?? item.name;
    row.querySelector('[data-field=date]').value = draft?.date ?? item.date;
    row.querySelector('[data-field=amount]').value = draft?.amount ?? item.amount / 100;
    list.append(row);
  }
}

function setInvalid(input, invalid) {
  if (invalid) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
}

function readEditor() {
  const messages = new Set();
  const start = $('start');
  const opening = $('opening');
  const amount = parseMoney(opening.value);
  setInvalid(start, !start.validity.valid);
  setInvalid(opening, amount === null);
  if (!start.validity.valid) messages.add('Укажите дату начала с 1900 по 2100 год.');
  if (amount === null) messages.add('Укажите начальный остаток числом: до 9 цифр и 2 знаков после запятой.');
  state.start = start.value;
  state.opening = amount;
  for (const [i, row] of [...$('items').querySelectorAll('.entry')].entries()) {
    const date = row.querySelector('[data-field=date]');
    const field = row.querySelector('[data-field=amount]');
    const value = parseMoney(field.value);
    const tooEarly = start.validity.valid && date.value && date.value < start.value;
    const badDate = !date.validity.valid || tooEarly;
    const badAmount = value === null || value < 0;
    setInvalid(date, badDate); setInvalid(field, badAmount);
    if (tooEarly) messages.add('Дата операции не может быть раньше даты начала.');
    else if (badDate) messages.add('Укажите дату каждой операции с 1900 по 2100 год.');
    if (badAmount) messages.add('Введите суммы операций без минуса, до 9 цифр и 2 знаков после запятой.');
    Object.assign(state.items[i], { name: row.querySelector('[data-field=name]').value, date: date.value, amount: value });
  }
  const error = $('input-error');
  error.textContent = [...messages].join(' '); error.hidden = !messages.size;
  return !messages.size;
}

function updateScenario(valid) {
  const incomes = state.items.filter(item => item.type === 'income');
  if (!incomes.some(item => item.id === state.selected)) {
    state.selected = incomes[0]?.id ?? null; state.delayed = false;
  }
  const select = $('payment');
  const options = incomes.map(item => new Option(item.name.trim() || 'Поступление', item.id));
  select.replaceChildren(...(options.length ? options : [new Option('Нет поступлений', '')]));
  select.value = state.selected ?? '';
  select.disabled = !incomes.length;
  $('delay').disabled = !valid || !state.selected;
  text('delay', state.delayed ? 'Отменить задержку' : 'Задержать на 7 дней');
  $('delay').setAttribute('aria-pressed', String(state.delayed));
}

function summary(prefix, series, active = true) {
  const node = $(`${prefix}-summary`);
  const negative = series?.firstNegative;
  const closing = series?.points.at(-1).balance;
  node.classList.toggle('negative', Boolean(active && closing < 0));
  node.textContent = !series ? '—' : !active ? 'Не применён' : displayRub(closing);
  text(`${prefix}-note`, !series ? '' : !active ? 'Совпадает с исходным' : negative ? `Первый минус: ${dateText(negative.date)} · ${rub(negative.balance)}` : 'Минуса нет');
}

function render() {
  const valid = readEditor();
  updateScenario(valid);
  result = valid ? compare(state) : null;
  const { delayedDate, baseline, scenario, end } = result ?? {};
  const negative = scenario?.firstNegative;
  $('verdict').dataset.state = !valid ? 'invalid' : negative ? 'negative' : 'clear';
  text('headline', !valid ? 'Проверьте данные' : negative ? dateText(negative.date) : 'Минуса нет');
  const amount = $('hero-amount');
  amount.hidden = !negative;
  amount.textContent = negative ? `Не хватит ${rub(-negative.balance)}` : '';
  text('explanation', !valid ? 'Исправьте отмеченные поля, чтобы обновить прогноз.' :
    negative ? `В этот день остаток впервые уйдёт ниже нуля${delayedDate ? ' в сценарии с задержкой' : ' по исходному плану'}.` :
    `До ${dateText(end)} остаток не опустится ниже нуля${delayedDate ? ' даже с задержкой' : ' без задержки'}.`);
  const moved = $('date-change'); moved.replaceChildren();
  const item = state.items.find(i => i.id === state.selected);
  if (delayedDate) {
    const old = document.createElement('s'); old.textContent = dateText(item.date);
    moved.append(old, ` → ${dateText(delayedDate)}`);
  } else if (item?.date && valid) moved.textContent = `По плану: ${dateText(item.date)}`;
  text('period', valid ? `${dateText(state.start)} — ${dateText(end)} ${end.slice(0, 4)}` : '');
  summary('base', baseline);
  summary('late', scenario, Boolean(delayedDate));
  $('chart').hidden = !valid; $('chart-empty').hidden = valid;
  draw();
}

const compact = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });
const rounded = n => Math.round(n * 10) / 10;
function draw() {
  if (!result) return;
  const { baseline, scenario, delayedDate } = result;
  const chart = $('chart');
  const w = Math.round(chart.clientWidth), h = Math.round(chart.clientHeight);
  if (!w || !h) return;
  const a = baseline.points, b = scenario.points;
  let lo = 0, hi = 0;
  for (const { balance } of [...a, ...b]) { lo = Math.min(lo, balance); hi = Math.max(hi, balance); }
  const range = Math.max(hi - lo, 500);
  const guess = range / 4, power = 10 ** Math.floor(Math.log10(guess));
  const step = ([1, 2, 2.5, 5, 10].find(n => n * power >= guess) ?? 10) * power;
  const top = Math.max(+step, Math.ceil(hi / step) * step);
  const bottom = Math.min(-step, Math.floor(lo / step) * step);
  const left = w < 400 ? 54 : 63, right = w - 14, chartTop = 18, floor = h - 31;
  const x = i => rounded(left + (right - left) * i / (a.length - 1));
  const y = n => rounded(chartTop + (floor - chartTop) * (top - n) / (top - bottom));
  const path = points => points.reduce((d, p, i) => i === 0 ? `M${x(0)} ${y(p.balance)}` :
    p.balance !== points[i - 1].balance ? `${d} H${x(i)} V${y(p.balance)}` : d, '') + ` H${right}`;
  const first = scenario.firstNegative;
  const iFirst = first ? daysBetween(state.start, first.date) : -1;
  chart.setAttribute('viewBox', `0 0 ${w} ${h}`);
  chart.setAttribute('aria-label', first ? `График дневного остатка. Первый минус ${dateText(first.date)}: ${rub(first.balance)}.` : 'График дневного остатка. Минуса нет.');
  let layers = `<rect x="${left}" y="${y(0)}" width="${right-left}" height="${floor-y(0)}" fill="#fdf3f7"/>`;
  for (let value = bottom; value <= top; value += step) {
    const label = value === 0 ? '0 ₽' : `${compact.format(value / 100).replace(/^-/, '−')} ₽`;
    layers += `<line x1="${left}" y1="${y(value)}" x2="${right}" y2="${y(value)}" class="${value ? 'grid' : 'zero'}"/><text x="${left-9}" y="${y(value)+4}" text-anchor="end">${label}</text>`;
  }
  const last = a.length - 1;
  const ticks = new Set([0, last]);
  const spacing = w < 400 ? 62 : 72;
  const fits = i => [...ticks].every(j => Math.abs(x(i)-x(j)) > spacing + (j === 0 || j === last ? 22 : 0));
  if (iFirst > 0 && iFirst < last && fits(iFirst)) ticks.add(iFirst);
  const notable = [delayedDate, ...state.items.map(i => i.date)].filter(Boolean).map(d => daysBetween(state.start, d));
  for (const i of [...notable, ...[.25,.5,.75].map(f => Math.round(last * f))]) {
    if (i > 0 && i < last && fits(i)) ticks.add(i);
  }
  for (const i of [...ticks].sort((p,q)=>p-q)) {
    const anchor = i === 0 ? 'start' : i === last ? 'end' : 'middle';
    layers += `<text x="${x(i)}" y="${h-8}" text-anchor="${anchor}" ${i === iFirst ? 'class="negative-label"' : ''}>${shortDate.format(new Date(a[i].date))}</text>`;
  }
  if (first) layers += `<line x1="${x(iFirst)}" x2="${x(iFirst)}" y1="${chartTop}" y2="${floor}" stroke="#ad5b79" stroke-dasharray="3 4"/>`;
  layers += `<path class="series baseline" d="${path(a)}"/>`;
  if (delayedDate) layers += `<path class="series scenario" d="${path(b)}"/>`;
  if (first) {
    const mx = x(iFirst), my = y(first.balance), nearRight = right - mx < 112;
    layers += `<circle cx="${mx}" cy="${my}" r="5" fill="#a61c46" stroke="white" stroke-width="2"/><text class="negative-label" x="${mx + (nearRight ? -10 : 10)}" y="${my-9}" text-anchor="${nearRight ? 'end' : 'start'}">${rub(first.balance)}</text>`;
  }
  chart.innerHTML = layers;
}

function reset() { state = demo(); nextId = 3; renderEditor(true); render(); }
$('inputs').addEventListener('submit', e => e.preventDefault());
$('inputs').addEventListener('input', render);
$('payment').addEventListener('change', e => { state.selected = Number(e.target.value); state.delayed = false; render(); });
$('delay').addEventListener('click', () => { state.delayed = !state.delayed; render(); });
$('reset').addEventListener('click', reset);
$('items').addEventListener('click', e => {
  const remove = e.target.closest('[data-remove]'); if (!remove) return;
  const row = remove.closest('.entry');
  const index = state.items.findIndex(item => item.id === Number(row.dataset.id));
  state.items.splice(index, 1); renderEditor(); render();
  ($('items').querySelectorAll('[data-remove]')[Math.min(index, state.items.length - 1)] ?? $('add-income')).focus();
});
for (const type of ['income','expense']) $('add-' + type).addEventListener('click', () => {
  const start = $('start');
  const date = start.validity.valid ? start.value : demo().start;
  state.items.push({ id: nextId++, type, name: type === 'income' ? 'Новое поступление' : 'Новый расход', date, amount: 0 });
  renderEditor(); render();
  $('items').lastElementChild.querySelector('[data-field=name]').select();
});
new ResizeObserver(draw).observe($('chart'));
reset();
