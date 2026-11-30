import { test } from "node:test";
import assert from "node:assert/strict";
import { mainCurrency, monthRevenue, monthlyAmount, moneyText, mrr, revenueSince, revenueText, todayRevenue, toMajor } from "./revenue.ts";

// The tests run in the PC's own zone: every time is built with the local Date constructor, so they hold in any zone.
const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const sale = (amount: number, when: Date, currency = "eur") => ({ amount, currency, created: Math.floor(when.getTime() / 1000) });

test("the sales are read from local midnight on the 1st of last month, January's from December", () => {
  assert.equal(revenueSince(at(2026, 11, 29, 14, 30)), at(2026, 10, 1).getTime() / 1000);
  assert.equal(revenueSince(at(2027, 1, 3)), at(2026, 12, 1).getTime() / 1000);
});

test("minor units become the currency's own, yen and the other zero-decimal currencies as they are", () => {
  assert.equal(toMajor(8450, "eur"), 84.5);
  assert.equal(toMajor(8450, "JPY"), 8450);
  assert.equal(toMajor(500, "krw"), 500);
});

test("the main currency is the one most sales use, the newest (first) on a tie, none without sales", () => {
  assert.equal(mainCurrency([{ currency: "usd" }, { currency: "eur" }, { currency: "eur" }]), "eur");
  assert.equal(mainCurrency([{ currency: "usd" }, { currency: "eur" }]), "usd");
  assert.equal(mainCurrency([]), null);
});

test("today counts the sales since local midnight, in the main currency", () => {
  const now = at(2026, 11, 29, 15);
  const sales = [sale(2500, at(2026, 11, 29, 14)), sale(1200, at(2026, 11, 29, 0, 5)), sale(9900, at(2026, 11, 28, 23, 59)), sale(300, at(2026, 11, 29, 9), "usd")];
  assert.deepEqual(todayRevenue(sales, now), { currency: "eur", amount: 37, sales: 2 });
  // Sales on other days only: nothing today, still in their currency.
  assert.deepEqual(todayRevenue([sale(9900, at(2026, 11, 2))], now), { currency: "eur", amount: 0, sales: 0 });
  assert.equal(todayRevenue([], now), null);
});

test("the month counts from the 1st against the same days of last month, up to the same time", () => {
  const now = at(2026, 11, 10, 12);
  const sales = [
    sale(60000, at(2026, 11, 9)),
    sale(52000, at(2026, 11, 1, 0, 1)),
    // Last month: 1 October to 10 October 12:00 counts, later on the 10th does not.
    sale(100000, at(2026, 10, 3)),
    sale(9000, at(2026, 10, 10, 11)),
    sale(77000, at(2026, 10, 10, 13)),
    sale(5000, at(2026, 10, 25)),
  ];
  assert.deepEqual(monthRevenue(sales, now), { currency: "eur", amount: 1120, sales: 2, change: 3 });
  // Nothing last month: no change to show.
  assert.deepEqual(monthRevenue([sale(1000, at(2026, 11, 2))], now), { currency: "eur", amount: 10, sales: 1, change: null });
  assert.equal(monthRevenue([], now), null);
});

test("on the 31st, last month's same days end with last month", () => {
  const now = at(2026, 3, 31, 12);
  const sales = [sale(2000, at(2026, 3, 5)), sale(1000, at(2026, 2, 28, 22))];
  assert.deepEqual(monthRevenue(sales, now), { currency: "eur", amount: 20, sales: 1, change: 100 });
});

test("each price becomes a month's: a year over 12, a week times 52 over 12, a day times 365 over 12, over its count, times the quantity", () => {
  const item = (amount: number, interval: string, intervalCount = 1, quantity = 1) => ({ amount, currency: "eur", interval, intervalCount, quantity });
  assert.equal(monthlyAmount(item(1000, "month", 1, 2)), 2000);
  assert.equal(monthlyAmount(item(12000, "year")), 1000);
  assert.equal(monthlyAmount(item(1200, "week")), 5200);
  assert.equal(monthlyAmount(item(120, "day")), 3650);
  assert.equal(monthlyAmount(item(3000, "month", 3)), 1000);
  assert.equal(monthlyAmount(item(1000, "fortnight")), 0);
  assert.deepEqual(mrr([item(1000, "month", 1, 2), item(12000, "year"), { ...item(500, "month"), currency: "usd" }]), { currency: "eur", amount: 30 });
  assert.equal(mrr([]), null);
});

test("money reads at a glance in the language's own way", () => {
  assert.equal(moneyText(84.5, "eur", "en"), "€85");
  assert.equal(moneyText(1234, "eur", "en"), "€1.2K");
  assert.equal(moneyText(640, "usd", "en"), "$640");
  // German puts a no-break space before the sign.
  assert.equal(moneyText(84, "eur", "de"), "84 €");
});

test("each version's text: today with its sales, the month with its change, the MRR alone, masked while hidden", () => {
  assert.equal(revenueText({ version: "today", currency: "eur", amount: 84, sales: 6, change: null, hidden: false }, "en"), "€84 · 6");
  assert.equal(revenueText({ version: "month", currency: "eur", amount: 1234, sales: 40, change: 12, hidden: false }, "en"), "€1.2K ↑12%");
  assert.equal(revenueText({ version: "month", currency: "eur", amount: 1234, sales: 40, change: -5, hidden: false }, "en"), "€1.2K ↓5%");
  assert.equal(revenueText({ version: "month", currency: "eur", amount: 1234, sales: 40, change: null, hidden: false }, "en"), "€1.2K");
  assert.equal(revenueText({ version: "mrr", currency: "usd", amount: 640, sales: 0, change: null, hidden: false }, "en"), "$640");
  assert.equal(revenueText({ version: "today", currency: "eur", amount: 84, sales: 6, change: null, hidden: true }, "en"), "•••");
});
