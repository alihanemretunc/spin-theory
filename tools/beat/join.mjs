// Joins the parts written by level.mjs (part/parts) into index.json:  node tools/beat/join.mjs <folder> src/beat/data
import fs from 'fs'; const [, , IN, OUT] = process.argv;
const order = [...fs.readFileSync('tools/beat/level.mjs', 'utf8').matchAll(/^ {2}\{"id": "([^"]+)"/gm)].map(m => m[1]);
const all = fs.readdirSync(IN).filter(f => f.endsWith('.part')).flatMap(f => JSON.parse(fs.readFileSync(`${IN}/${f}`)));
const list = order.map(id => all.find(l => l.id === id)).filter(Boolean); fs.writeFileSync(`${OUT}/index.json`, JSON.stringify(list)); for (const l of list) fs.copyFileSync(`${IN}/${l.id}.json`, `${OUT}/${l.id}.json`);
console.log(list.length, 'of', order.length, 'levels', order.filter(id => !list.some(l => l.id === id)).join(' '));
