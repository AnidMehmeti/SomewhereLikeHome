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
  assert.deepEqual(picks('steps', 'stream', 'market'), ['rochester-high-falls']);
  const market = picks('market', 'cafe', 'steps');
  assert.deepEqual(market, ['rochester-park-avenue-shops', 'rochester-food-truck-rodeo']);
  assert.deepEqual(picks('steps', 'market', 'cafe'), market);
  assert.deepEqual(picks('bells', 'train', 'hooves'), []);
  assert.deepEqual(photos, original);
});

test('every city has a chronological tour and no empty or unrelated decades', () => {
  const library = buildLibrary(catalog.scenes);
  for (const city of ['Rochester','Prishtina','Gjakova','Mitrovica','New York City','Toronto','Philadelphia','Chicago','Buffalo','Dubai','Zagreb','Dubrovnik']) {
    assert.ok(library.has(city), city);
  }
  for (const [city, tours] of library) {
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

test('campus city tours match distinct local scenes and preserve archival dates', () => {
  const library = buildLibrary(catalog.scenes);
  const examples = [
    ['Dubai', 'waves', 'dubai-across-the-creek'],
    ['Dubai', 'market', 'dubai-deira-spice-souk'],
    ['Zagreb', 'tram', 'zagreb-tram-at-jelacic-square'],
    ['Zagreb', 'market', 'zagreb-dolac-market'],
    ['Dubrovnik', 'waves', 'dubrovnik-old-harbor-after-dark'],
    ['Rochester', 'kids', 'rochester-strong-museum-of-play', '2010s'],
  ];
  for (const [city, id, expected, era = 'All eras'] of examples) {
    const [match] = buildLibrary.matchScenes(library.get(city).get(era), [{id}]);
    assert.equal(match?.photo.id, expected);
    assert.deepEqual(match.reasons, [id]);
    assert.equal(match.score, 3);
  }
  assert.ok(library.get('Rochester').get('2000s').some(scene => scene.id === 'rochester-rit-eastman-quad'));
  assert.deepEqual(library.get('Zagreb').get('1910s').map(s => s.id), ['zagreb-jelacic-square-1911']);
  for (const era of ['1890s', '1900s']) {
    assert.deepEqual(library.get('Dubrovnik').get(era).map(s => s.id), ['dubrovnik-gundulic-square']);
  }
});

test('the main sound grid has twenty distinct outdoor recordings', () => {
  const ids = catalog.sounds.map(s => s.id);
  assert.equal(new Set(ids.slice(0,20)).size,20);
  assert.ok(!ids.some(id => ['kettle','radio','door','washing','frying','clock'].includes(id)));
  const birds = catalog.sounds.find(s => s.id === 'birds');
  assert.ok(birds.level > 0 && birds.level < 1);
});

test('the same city offers residential, waterfront and market walks', () => {
  const library = buildLibrary(catalog.scenes);
  const picks = (city, era, ...ids) =>
    buildLibrary.matchScenes(library.get(city).get(era), ids.map(id => ({id})))
      .map(entry => entry.photo.id);

  assert.ok(picks('Rochester', '2010s', 'dog', 'birds', 'steps').includes('rochester-anthony-house'));
  assert.equal(picks('Rochester', '2020s', 'waves', 'steps', 'wind')[0], 'rochester-charlotte-boardwalk');
  assert.equal(picks('Dubai', '2020s', 'waves', 'kids', 'wind')[0], 'dubai-hammock');
  assert.equal(picks('Dubai', '2020s', 'cafe', 'steps', 'wind')[0], 'dubai-promenade');
  assert.ok(picks('Dubai', '2010s', 'market', 'steps', 'cafe').includes('dubai-textile-lane'));
});

test('overhead views stay available when no street-level match exists', () => {
  const photos = buildLibrary(catalog.scenes).get('Dubai').get('2010s');
  const panorama = photos.find(photo => photo.id === 'dubai-marina');
  const sounds = ['waves', 'wind', 'car'].map(id => ({id}));
  const waterfront = buildLibrary.matchScenes(photos, sounds);
  assert.ok(waterfront.length);
  assert.ok(waterfront.every(entry => entry.photo !== panorama && entry.reasons.includes('waves')));
  assert.equal(buildLibrary.matchScenes([panorama], sounds)[0].photo, panorama);
});
