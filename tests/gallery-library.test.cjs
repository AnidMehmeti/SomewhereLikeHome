const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const buildLibrary = require('../frontend/js/gallery/library.js');
const catalog = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../frontend/assets/catalog.js'), 'utf8')
  .replace(/^window.HOME_CATALOG = /, '').trim().slice(0, -1));

test('scene associations use known sounds and cover the grid', () => {
  const tagged = new Set();
  for (const scene of catalog.scenes) {
    assert.ok(scene.soundTags.length, scene.id);
    const tags = [...scene.soundTags, ...scene.ambientTags];
    assert.equal(new Set(tags).size, tags.length, scene.id);
    for (const tag of tags) tagged.add(tag);
  }
  assert.deepEqual(tagged, new Set(catalog.sounds.map(sound => sound.id)));
});

test('different postcards select different scenes within Rochester in the 2010s', () => {
  const photos = buildLibrary(catalog.scenes).get('Rochester').get('2010s');
  const original = photos.slice();
  const picks = (...ids) => buildLibrary.matchScenes(photos, ids.map(id => ({id})))
    .map(entry => entry.photo.id);
  const shore = ['rochester-before-the-swimmers-arrive'];
  assert.deepEqual(picks('waves', 'birds', 'wind'), shore);
  assert.deepEqual(picks('steps', 'stream', 'market'), shore);
  const market = picks('market', 'cafe', 'steps');
  assert.deepEqual(market, ['rochester-park-avenue-shops', 'rochester-food-truck-rodeo']);
  assert.deepEqual(picks('steps', 'market', 'cafe'), market);
  assert.deepEqual(picks('bells', 'train', 'hooves'), []);
  assert.deepEqual(photos, original);
});

test('every city has a chronological tour and no empty or unrelated decades', () => {
  const library = buildLibrary(catalog.scenes);
  for (const city of ['Rochester','Prishtina','Gjakova','Mitrovica','New York City','Toronto','Philadelphia','Chicago','Buffalo']) {
    const tours = library.get(city);
    const all = tours.get('All eras');
    assert.ok(tours.size >= 3);
    assert.equal(new Set(all.map(s => s.id)).size, all.length);
    const found = new Set();
    for (const [era, photos] of tours) {
      assert.ok(photos.length);
      let previous = 0;
      for (const scene of photos) {
        assert.equal(scene.city, city);
        const years = scene.date.match(/\d{4}/g).map(Number);
        assert.ok(years[0] >= previous);
        previous = years[0];
        if (era === 'All eras') continue;
        const start = parseInt(era, 10);
        assert.ok(Math.max(...years) >= start && Math.min(...years) < start + 10);
        found.add(scene.id);
      }
    }
    assert.deepEqual(found, new Set(all.map(s => s.id)));
  }
});

test('the main sound grid has twenty distinct outdoor recordings', () => {
  const ids = catalog.sounds.map(s => s.id);
  assert.equal(new Set(ids.slice(0,20)).size,20);
  assert.ok(!ids.some(id => ['kettle','radio','door','washing','frying','clock'].includes(id)));
  const birds = catalog.sounds.find(s => s.id === 'birds');
  assert.ok(birds.level > 0 && birds.level < 1);
});
