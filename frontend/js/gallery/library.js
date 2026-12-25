// Only offer tours containing photographs. Each image occurs once in All eras,
// even when the archive gives a date interval that straddles a decade.
(() => {
  function buildLibrary(scenes) {
    const byCity = new Map();
    const year = item => Number(item.date.match(/\d{4}/)[0]);
    for (const item of scenes) {
      if (!byCity.has(item.city)) byCity.set(item.city, []);
      byCity.get(item.city).push(item);
    }
    const library = new Map();
    for (const [city, photos] of byCity) {
      photos.sort((a,b) => year(a) - year(b));
      const tours = new Map([['All eras', photos]]);
      for (const item of photos) {
        const years = item.date.match(/\d{4}/g).map(Number);
        for (let start = Math.floor(Math.min(...years)/10)*10; start <= Math.max(...years); start += 10) {
          const decade = start + 's';
          if (!tours.has(decade)) tours.set(decade, []);
          tours.get(decade).push(item);
        }
      }
      library.set(city, tours);
    }
    return library;
  }
  function matchScenes(photos, sounds) {
    const ids = new Set(sounds.map(sound => sound.id));
    const candidates = [];
    for (const photo of photos) {
      const strong = (photo.soundTags || []).filter(id => ids.has(id));
      const ambient = (photo.ambientTags || []).filter(id => ids.has(id));
      const score = strong.length * 3 + ambient.length;
      if (score) candidates.push({photo, score, reasons: [...strong, ...ambient]});
    }

    // A visible water setting takes priority over common cues such as footsteps.
    const water = candidates.filter(entry =>
      entry.reasons.includes('waves') || entry.reasons.includes('stream'));
    // Keep elevated panoramas in the archive, and use them for periods
    // where no comparable street-level photograph matches the postcard.
    const pool = water.length ? water : candidates;
    const street = pool.filter(entry => entry.photo.viewpoint !== 'overhead');
    const ranked = street.length ? street : pool;
    ranked.sort((a, b) => b.score - a.score || b.reasons.length - a.reasons.length);
    // Keep strong matches and omit weak coincidences. Equal scores retain date order.
    const threshold = (ranked[0]?.score || 0) / 2;
    return ranked.filter(entry => entry.score >= threshold).slice(0, 5);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = buildLibrary;
    module.exports.matchScenes = matchScenes;
  } else {
    window.buildLibrary = buildLibrary;
    window.matchScenes = matchScenes;
  }
})();
