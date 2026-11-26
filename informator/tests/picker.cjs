const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../stran/index.html'), 'utf8');
assert.doesNotMatch(html, /id="admin-open/);
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const tick = () => new Promise(setImmediate);

function setup({ search = '', saved = '', rows = [], fail = false, delayed = false } = {}) {
  const elements = new Map();
  function element(id) {
    if (elements.has(id)) return elements.get(id);
    const classes = new Set();
    const result = {
      id, value: '', innerHTML: '', textContent: '', events: {},
      addEventListener(type, fn) { this.events[type] = fn; },
      classList: {
        toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
        contains: name => classes.has(name),
        add: name => classes.add(name),
        remove: name => classes.delete(name)
      },
      querySelector: () => element(id + '-child'),
      querySelectorAll: () => [],
      blur() {}, focus() {}
    };
    elements.set(id, result);
    return result;
  }
  const location = { search, pathname: '/', hash: '', origin: 'https://avtomati.fuelme.si' };
  const response = data => ({ ok: true, json: async () => data });
  let release;
  const pending = delayed ? new Promise(resolve => { release = resolve; }) : null;
  const context = {
    document: {
      getElementById: element,
      addEventListener() {},
      querySelectorAll: selector => selector === '.view' ? ['home', 'pick', 'detail'].map(element) : []
    },
    location,
    history: { replaceState(_, __, url) { location.search = new URL(url, location.origin).search; } },
    localStorage: { getItem: () => saved, setItem: (_, value) => { saved = value; } },
    window: { addEventListener() {}, scrollTo() {}, scrollY: 0 },
    setTimeout: () => 1,
    clearTimeout() {},
    requestAnimationFrame: callback => callback(),
    URLSearchParams, AbortSignal,
    async fetch(path) {
      if (fail) throw Error('offline');
      const id = new URL(path, location.origin).searchParams.get('id');
      if (!id && pending) await pending;
      return response(id ? rows.find(row => row.id === id) || null : rows.map(({id, name}) => ({id, name})));
    }
  };
  vm.runInNewContext(source, context);
  return {
    element, location, release, saved: () => saved,
    visible: id => element(id).classList.contains('on'),
    type(value) {
      const target = element('pk-q');
      target.value = value;
      target.events.input({target});
    },
    submit: () => element('pk-form').events.submit({preventDefault(){}})
  };
}

(async () => {
  const fabrik = {id: 'fabrika', name: 'Fabrika', layout: [[[16, 'P002', 2.5]]]};
  const empty = setup();
  await tick();
  assert.equal(empty.visible('pick'), true);
  empty.type('Fa');
  assert.match(empty.element('pk-list').innerHTML, /še ni dodanih fitnesov/);
  assert.equal(empty.visible('home'), false);
  const single = setup({rows: [fabrik]});
  await tick();
  assert.equal(single.visible('pick'), true);
  assert.match(single.element('pk-list').innerHTML, /data-gym="fabrika"/);
  single.type('fab');
  assert.match(single.element('pk-list').innerHTML, /data-gym="fabrika"/);
  single.submit();
  await tick();
  assert.equal(single.visible('home'), true);
  assert.equal(single.saved(), 'fabrika');
  assert.equal(single.location.search, '?loc=fabrika');
  const returning = setup({
    saved: 'fabrika',
    rows: [fabrik, {id: 'bunker', name: 'Bunker Gym', layout: []}]
  });
  await tick();
  assert.equal(returning.visible('pick'), true);
  assert.equal(returning.visible('home'), false);
  assert.equal(returning.location.search, '');
  const lastCard = returning.element('pk-last');
  assert.match(lastCard.innerHTML, /Nazadnje izbran/);
  assert.match(lastCard.innerHTML, /data-gym="fabrika"/);
  assert.equal(returning.element('pk-go').hidden, true);
  returning.type('bunker');
  assert.equal(lastCard.innerHTML, '');
  assert.equal(returning.element('pk-go').hidden, false);
  returning.type('');
  assert.match(lastCard.innerHTML, /data-gym="fabrika"/);
  lastCard.events.click({
    target: {closest: () => ({getAttribute: () => 'fabrika'})}
  });
  await tick();
  assert.equal(returning.visible('home'), true);
  assert.equal(returning.location.search, '?loc=fabrika');
  const stale = setup({search: '?loc=deleted', saved: 'deleted', rows: [fabrik]});
  await tick();
  assert.equal(stale.visible('pick'), true);
  assert.equal(stale.saved(), '');
  const deepLink = setup({search: '?loc=fabrika', rows: [fabrik]});
  await tick();
  assert.equal(deepLink.visible('home'), true);
  const unavailable = setup({fail: true});
  await tick();
  unavailable.type('Fab');
  assert.equal(unavailable.visible('pick'), true);
  assert.match(unavailable.element('pk-list').innerHTML, /Poskusi znova/);
  const delayed = setup({delayed: true, rows: [fabrik, {id: 'bunker', name: 'Bunker Gym', layout: []}]});
  delayed.type('fab');
  delayed.release();
  await tick();
  assert.match(delayed.element('pk-list').innerHTML, /data-gym="fabrika"/);
  assert.doesNotMatch(delayed.element('pk-list').innerHTML, /data-gym="bunker"/);
  console.log('OK: prvi in ponovni obisk, iskanje, izbira, odstranjen fitnes, neposredna povezava in napaka pri nalaganju.');
})().catch(e => {console.error(e); process.exitCode = 1;});
