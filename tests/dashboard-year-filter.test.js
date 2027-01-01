const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function dashboard() {
  const ctx = vm.createContext({ Date, t: key => key,
    esc: value => value, I18n: { translateText: value => value },
    APP_CONFIG: { VILOYATLAR: [], MUASSASALAR: {} } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/pages/dashboard.js'), 'utf8') +
    '\nthis.page = DashboardPage;', ctx);
  ctx.page.loadData = () => {};
  return ctx.page;
}

test('initial dashboard selects 2027 regardless of the current calendar year', () => {
  const page = dashboard();
  page.initializeDateFilter();
  assert.equal(page._viewSelectedYear, 2027);
  assert.equal(page._viewDateMode, 'year');
  assert.equal(page._viewDateFrom, '2026-12-31T19:00:00.000Z');
  assert.equal(page._viewDateTo, '2027-12-31T18:59:59.999Z');
});

test('explicit all-time choice survives refresh initialization', () => {
  const page = dashboard();
  page.initializeDateFilter(new Date('2027-01-10T00:00:00Z'));
  page.setDateFilter(null, null, null);
  page.initializeDateFilter(new Date('2027-01-11T00:00:00Z'));
  assert.equal(page._viewDateFrom, null);
  assert.equal(page._viewDateTo, null);
  assert.equal(page._viewSelectedYear, null);
});

test('selecting 2027 constrains the range and keeps selection on reload', () => {
  const page = dashboard();
  page.setSourcePeriod('2027');
  page.initializeDateFilter(new Date('2026-10-21T00:00:00Z'));
  assert.equal(page._viewSelectedYear, 2027);
  assert.equal(page._viewDateFrom, '2026-12-31T19:00:00.000Z');
  assert.equal(page._viewDateTo, '2027-12-31T18:59:59.999Z');
  assert.match(page.renderSourceFilters({ role: 'super_admin' }), /value="2027" selected/);
});
