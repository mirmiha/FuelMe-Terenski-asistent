'use strict';

const { createInterface } = require('node:readline/promises');
const { Writable } = require('node:stream');
const { randomBytes, scryptSync } = require('node:crypto');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');

async function main() {
  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    throw new Error('Ukaz zaženi neposredno v cPanel Terminal.');
  }
  const muted = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const reader = createInterface({ input: process.stdin, output: muted, terminal: true });
  reader.on('SIGINT', () => { reader.close(); process.exit(130); });
  async function ask(prompt) {
    process.stderr.write(prompt);
    const answer = await reader.question('');
    process.stderr.write('\n');
    return answer;
  }
  try {
    const password = await ask('Novo skrbniško geslo (med tipkanjem ni vidno): ');
    if (password.length < 20 || Buffer.byteLength(password) > 256)
      throw new Error('Uporabi vsaj 20 znakov in največ 256 bajtov.');
    if (password !== await ask('Ponovi geslo: ')) throw new Error('Gesli se ne ujemata.');
    const salt = randomBytes(16);
    const config = {
      version: 1,
      salt: salt.toString('hex'),
      hash: scryptSync(password, salt, 32).toString('hex'),
      sessionKey: randomBytes(32).toString('hex')
    };
    writeFileSync(join(__dirname, '.fuelme-admin.json'), JSON.stringify(config), { flag: 'wx', mode: 0o600 });
    console.log('Prijava je pripravljena. Geslo ni shranjeno v čitljivi obliki.');
  } finally { reader.close(); }
}

main().catch(error => {
  console.error(error?.code === 'EEXIST' ? 'Prijava je že nastavljena. Obstoječega gesla nisem spremenil.' : error?.message ?? 'Nastavitev ni uspela.');
  process.exitCode = 1;
});
