const {test} = require('node:test');
const assert = require('node:assert/strict');
const {frame} = require('../frontend/js/gallery/camera.js');

const setup = {fill:true,x:0,y:0,zoom:1,strength:1};

test('fullscreen fills wide and portrait viewports while fit preserves the photo proportions', () => {
  const aspect = 1.36;
  for (const viewport of [.52,1,1.77,3.8]) {
    const full = frame(aspect,viewport,setup);
    const fit = frame(aspect,viewport,{...setup,fill:false});
    assert.deepEqual(full.clip,[1,1]);
    assert.ok(full.extent.every(side => side > 1));
    assert.ok(Math.abs(fit.clip[0] / fit.clip[1] - aspect / viewport) < 1e-8);
    assert.ok(Math.abs(full.extent[0] / full.extent[1] - aspect / viewport) < 1e-8);
  }
});

test('panning to any edge cannot expose pixels beyond the photo', () => {
  for (const aspect of [1.25,1.36,1.69]) for (const viewport of [.48,1.6,2.4]) {
    for (const fill of [true,false]) for (const position of [-1,0,1]) for (const zoom of [1,1.65]) {
      const {clip,extent,pan,parallax} = frame(aspect,viewport,{...setup,fill,x:position,y:-position,zoom});
      for (const depth of [0,.5,1]) {
        for (const axis of [0,1]) {
          const shift = pan[axis] - parallax[axis] * (1 - depth);
          assert.ok(extent[axis] - Math.abs(shift) >= clip[axis] - 1e-9);
        }
      }
    }
  }
});

test('disabling depth removes the differential motion, not the camera movement', () => {
  const noDepth = frame(1.36,1.77,{...setup,x:.5,y:.5,strength:0});
  const depth = frame(1.36,1.77,{...setup,x:.5,y:.5});
  assert.ok(noDepth.pan.every(value => value > 0));
  assert.deepEqual(noDepth.pan,depth.pan);
  assert.deepEqual(noDepth.parallax,[0,0]);
  assert.ok(depth.parallax.every(value => value > 0));
});
