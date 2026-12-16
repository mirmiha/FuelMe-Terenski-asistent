import { decodeInventoryCode } from './inventory-code';

// HID skener lahko pošlje kodo po znakih ali v enem vnosu. EAN-8 je lahko
// začetek daljše kode, zato počakamo na konec niza tudi pri veljavni dolžini.
const maxKeyGap = 65;
const endOfScan = 140;

export function autoScan(field: HTMLInputElement) {
  const form = field.form!;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let previous = '';
  let lastTime = 0;
  let fast = false;

  function reset() {
    clearTimeout(timer);
    timer = undefined;
    previous = '';
    fast = false;
  }

  function send() {
    const code = previous;
    reset();
    if (field.isConnected && !field.readOnly && !field.disabled && field.value === code) {
      form.requestSubmit();
    }
  }

  function input(event: Event) {
    const change = event as InputEvent;
    clearTimeout(timer);
    timer = undefined;
    const value = field.value;
    const whole = change.data === value || value.length === 1;
    fast = whole || (fast && value.startsWith(previous) && value.length > previous.length
      && event.timeStamp - lastTime <= maxKeyGap);
    previous = value;
    lastTime = event.timeStamp;
    if (!change.isComposing && fast && decodeInventoryCode(value)) {
      timer = setTimeout(send, endOfScan);
    }
  }

  function keydown(event: KeyboardEvent) {
    // Enter sproži običajno oddajo obrazca. Tab prestrežemo le ob koncu skena.
    if (event.key === 'Tab' && !event.shiftKey && timer !== undefined) {
      event.preventDefault();
      send();
    }
  }

  field.addEventListener('input', input);
  field.addEventListener('keydown', keydown);
  field.addEventListener('blur', reset);
  form.addEventListener('submit', reset);
  return {
    destroy() {
      reset();
      field.removeEventListener('input', input);
      field.removeEventListener('keydown', keydown);
      field.removeEventListener('blur', reset);
      form.removeEventListener('submit', reset);
    }
  };
}
