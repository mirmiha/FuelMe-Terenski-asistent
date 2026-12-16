import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { autoScan } from '../src/lib/auto-scan';

const ean = '0209990000002';

function fixture({ mock }: TestContext) {
  mock.timers.enable({ apis: ['setTimeout'] });
  let time = 0;
  const submissions: string[] = [];
  const form = Object.assign(new EventTarget(), {
    requestSubmit() {
      submissions.push(field.value);
      form.dispatchEvent(new Event('submit', { cancelable: true }));
    }
  });
  const field = Object.assign(new EventTarget(), {
    form, value: '', isConnected: true, readOnly: false, disabled: false
  });
  const action = autoScan(field as unknown as HTMLInputElement);

  function advance(ms: number) {
    time += ms;
    mock.timers.tick(ms);
  }

  function input(data: string, value: string) {
    field.value = value;
    const event = Object.assign(new Event('input'), { data, isComposing: false });
    Object.defineProperty(event, 'timeStamp', { value: time });
    field.dispatchEvent(event);
  }

  function type(code: string, gap = 10) {
    let value = '';
    for (const character of code) {
      advance(gap);
      value += character;
      input(character, value);
    }
  }

  function keydown(key: string) {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key, shiftKey: false });
    field.dispatchEvent(event);
    // Implicit Enter submission is a browser default action that EventTarget does not provide.
    if (key === 'Enter' && !event.defaultPrevented) form.requestSubmit();
    return event.defaultPrevented;
  }

  return { action, advance, field, input, keydown, submissions, type };
}

test('hiter EAN brez zaključne tipke odda celo kodo', (context) => {
  const { advance, submissions, type } = fixture(context);
  type(ean);
  assert.deepEqual(submissions, []);
  advance(200);
  assert.deepEqual(submissions, [ean]);
});

for (const suffix of ['Enter', 'Tab']) {
  test(`zaključni ${suffix} odda sken enkrat`, (context) => {
    const { advance, keydown, submissions, type } = fixture(context);
    type(ean);
    assert.equal(keydown(suffix), suffix === 'Tab');
    assert.deepEqual(submissions, [ean]);
    advance(200);
    assert.deepEqual(submissions, [ean]);
  });
}

for (const code of ['P123456', ']Q3fuelme:izdelek:P123456']) {
  test(`skener odda ${code} v enem vnosu`, (context) => {
    const { advance, input, submissions } = fixture(context);
    input(code, code);
    advance(200);
    assert.deepEqual(submissions, [code]);
  });
}

test('počasen ročni vnos počaka na Enter', (context) => {
  const { advance, keydown, submissions, type } = fixture(context);
  type(ean, 250);
  advance(200);
  assert.deepEqual(submissions, []);
  assert.equal(keydown('Tab'), false);
  keydown('Enter');
  assert.deepEqual(submissions, [ean]);
});

test('nedokončani prefiksi ostanejo v vnosnem polju', (context) => {
  const { advance, keydown, submissions, type } = fixture(context);
  for (const prefix of ['0209990', 'P12', ']Q3fuelme:izdelek:P12']) {
    type(prefix);
    advance(200);
    assert.equal(keydown('Tab'), false);
  }
  assert.deepEqual(submissions, []);
});

test('izguba fokusa prekliče čakajočo oddajo, ki se po novem skenu spet sproži', (context) => {
  const { advance, field, submissions, type } = fixture(context);
  type(ean);
  field.dispatchEvent(new Event('blur'));
  advance(200);
  assert.deepEqual(submissions, []);
  field.value = '';
  type(ean);
  advance(200);
  assert.deepEqual(submissions, [ean]);
});

test('uničenje akcije prekliče čakajočo oddajo in odstrani poslušalce', (context) => {
  const { action, advance, field, submissions, type } = fixture(context);
  type(ean);
  action.destroy();
  advance(200);
  field.value = '';
  type(ean);
  advance(200);
  assert.deepEqual(submissions, []);
});

for (const [property, value] of [['readOnly', true], ['disabled', true], ['isConnected', false]] as const) {
  test(`oddaja je preklicana ob spremembi ${property}`, (context) => {
    const { advance, field, submissions, type } = fixture(context);
    type(ean);
    field[property] = value;
    advance(200);
    assert.deepEqual(submissions, []);
  });
}

test('zaporedni skeni iste kode se oddajo posamično', (context) => {
  const { advance, field, submissions, type } = fixture(context);
  for (let scan = 0; scan < 3; scan++) {
    type(ean);
    advance(200);
    field.value = '';
  }
  assert.deepEqual(submissions, [ean, ean, ean]);
});
