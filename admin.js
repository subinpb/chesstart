/* Owner commands. Run on the server: node admin.js */
'use strict';
const db = require('./db.js'), crypto = require('node:crypto'), [cmd, name, v] = process.argv.slice(2);
const need = () => { const u = name && db.byName(name); if (!u) { console.log(name ? `No account called ${name}.` : 'Give a username.'); process.exit(1); } return u; };
if (cmd === 'list') { const L = db.list(); for (const u of L) console.log(`${u.name.padEnd(22)}${u.pro ? 'premium' : 'free   '}  joined ${new Date(u.created).toISOString().slice(0, 10)}  last saved ${new Date(u.seen).toISOString().slice(0, 10)}`); console.log(`${L.length} accounts`); }
else if (cmd === 'premium' && (v === 'on' || v === 'off')) { const u = need(); db.setPro(u.id, v === 'on'); console.log(`Premium is ${v} for ${u.name}.`); }
else if (cmd === 'code') { const u = need(), A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 20; i++) c += A[crypto.randomInt(A.length)]; db.setCode(u.id, crypto.createHash('sha256').update(c).digest('hex')); console.log(`New recovery code for ${u.name}: ${c.match(/.{5}/g).join('-')}\nMake sure you are giving it to the real owner of the account.`); }
else if (cmd === 'backup' && name) { db.backup(name); console.log(`Saved a copy to ${name}`); }
else console.log('node admin.js list\nnode admin.js premium <username> on|off\nnode admin.js code <username>      new recovery code for someone locked out\nnode admin.js backup <file>        copy of all accounts');
