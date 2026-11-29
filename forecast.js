'use strict';

const Forecast = (() => {
  const DAY = 86_400_000;
  const timestamp = date => Date.parse(`${date}T00:00:00Z`);
  const iso = ms => new Date(ms).toISOString().slice(0, 10);
  const shiftDate = (date, days) => iso(timestamp(date) + days * DAY);
  const daysBetween = (a, b) => (timestamp(b) - timestamp(a)) / DAY;

  function parseMoney(value) {
    const match = /^(-?)(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(value.trim());
    if (!match) return null;
    const cents = Number(match[2]) * 100 + Number((match[3] || '').padEnd(2, '0'));
    return match[1] && cents ? -cents : cents;
  }

  function demo() {
    return { start: '2026-04-01', opening: 1000000, selected: 1, delayed: false, items: [
      { id: 1, type: 'income', name: 'Оплата за проект', date: '2026-04-08', amount: 1500000 },
      { id: 2, type: 'expense', name: 'Аренда', date: '2026-04-10', amount: 1800000 },
    ] };
  }

  function project(start, end, opening, items) {
    const daily = new Map();
    for (const item of items) {
      const signed = item.type === 'income' ? item.amount : -item.amount;
      daily.set(item.date, (daily.get(item.date) || 0) + signed);
    }
    const points = [];
    let balance = opening, firstNegative = null;
    const last = timestamp(end);
    for (let time = timestamp(start); time <= last; time += DAY) {
      const date = iso(time);
      balance += daily.get(date) || 0;
      const point = { date, balance };
      points.push(point);
      if (balance < 0 && !firstNegative) firstNegative = point;
    }
    return { points, firstNegative };
  }

  function compare(state) {
    const { start, opening, items, delayed, selected } = state;
    const payment = items.find(item => item.id === selected && item.type === 'income');
    const newDate = payment ? shiftDate(payment.date, 7) : null;
    const delayedDate = delayed ? newDate : null;
    const last = [start, ...(newDate ? [newDate] : []), ...items.map(item => item.date)].sort().at(-1);
    const end = [shiftDate(start, 17), shiftDate(last, 3)].sort().at(-1);
    return {
      end, delayedDate,
      baseline: project(start, end, opening, items),
      scenario: project(start, end, opening, items.map(item =>
        delayedDate && item.id === selected ? { ...item, date: delayedDate } : item)),
    };
  }
  return { demo, compare, shiftDate, daysBetween, parseMoney };
})();

if (typeof module !== 'undefined') module.exports = Forecast;
