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
  if (typeof module !== 'undefined' && module.exports) module.exports = buildLibrary;
  else window.buildLibrary = buildLibrary;
})();
