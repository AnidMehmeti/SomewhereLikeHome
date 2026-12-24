(() => {
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function frame(sceneAspect, viewportAspect, {fill, x, y, zoom, strength}) {
    const ratio = sceneAspect / viewportAspect;
    const clip = fill ? [1, 1] : [Math.min(1, ratio), Math.min(1, 1 / ratio)];
    const base = fill ? [Math.max(1, ratio), Math.max(1, 1 / ratio)] : clip;
    const extent = base.map(value => value * (fill ? 1.045 : 1.10) * clamp(zoom, 1, 1.65));
    const aim = [x, y].map(value => clamp(value, -1, 1));
    const travel = extent.map((value, axis) => Math.max(0, value - clip[axis]));
    const pan = travel.map((value, axis) => value * aim[axis]);
    // Keep nearly all of the look motion shared across depth layers. Only the
    // small, bounded remainder is depth-dependent, even on a tall display.
    const parallax = travel.map((value, axis) =>
      Math.min(value * .55, clip[axis] * .10) * aim[axis] * clamp(strength, 0, 1));
    return {clip, extent, pan, parallax};
  }

  const camera = {frame, clamp};
  if (typeof module !== 'undefined' && module.exports) module.exports = camera;
  else window.HomeCamera = camera;
})();
