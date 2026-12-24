import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL('../docs/models/' + file + '.bin', import.meta.url));

function unpack(name) {
  const b = read(name);
  const end = 4 + b.readUInt32LE(0);
  assert.equal(end % 4, 0);
  const fields = JSON.parse(b.toString('utf8', 4, end));
  const types = { '<u2': Uint16Array, '<f4': Float32Array, '<i2': Int16Array, u1: Uint8Array };
  return Object.fromEntries(
    Object.entries(fields).map(([field, [offset, count, type]]) => {
      const Constructor = types[type];
      assert.ok(Constructor);
      assert.ok(count > 0 && end + offset + count * Constructor.BYTES_PER_ELEMENT <= b.length);
      return [field, new Constructor(b.buffer, b.byteOffset + end + offset, count)];
    }),
  );
}

test('AgX lattice covers the full range, has a neutral monotone grey axis and advances red first', () => {
  const cube = read('agx');
  assert.equal(cube.length, 3 * 65 ** 3);
  const at = (r, g = r, b = r) => {
    const i = 3 * (r + 65 * (g + 65 * b));
    return [...cube.subarray(i, i + 3)];
  };
  assert.deepEqual(at(0), [0, 0, 0]);
  assert.deepEqual(at(64), [255, 255, 255]);
  for (let i = 1; i <= 64; i++) {
    const [r, g, b] = at(i);
    assert.ok(r >= at(i - 1)[0]);
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 1);
  }
  assert.ok(Math.abs(at(32)[0] - 94) < 3);
  const [red, green, blue] = at(42, 27, 27);
  assert.ok(red > green * 2 && red > blue * 2);
});

test('Lighting covers every vertex of the five oak surfaces and the aperture admits more sky', () => {
  const data = unpack('oak');
  for (const key of ['cavity', 'nest', 'limb', 'land', 'trunk']) {
    const count = data[key + 'v'].length / 6;
    const light = data[key + 'Light'];
    assert.equal(light.length, 3 * count);
    assert.ok(data[key + 'i'].every((i) => i < count));
    for (let n = 0; n < 3; n++) assert.ok(light.some((v, i) => i % 3 === n && v > 0));
  }
  const visibility = (key) => {
    const values = data[key + 'Light'];
    let sky = 0;
    for (let i = 0; i < values.length; i += 3) sky += (values[i] / 255) ** 2;
    return (sky * 3) / values.length;
  };
  assert.ok(visibility('nest') < visibility('cavity'));
  assert.ok(visibility('cavity') < visibility('limb'));
  assert.equal(data.nestv.length, 103 * 85 * 6);
});

test('Each leaf has a complete orientation, a valid tint and addressable triangle indices', () => {
  const trees = unpack('trees');
  for (const tree of ['oakA', 'oakB', 'oakC', 'under', 'under2', 'br1', 'br2']) {
    const count = trees[tree + 'mid'].length / 3;
    const blades = trees[tree + 'blades'];
    assert.ok(count * 4 <= 65536);
    assert.equal(blades.length, count * 8);
    assert.ok(trees[tree + 'scale'].every(Number.isFinite));
    for (let i = 0; i < count; i++) assert.ok(blades[8 * i + 6] < 5);
  }
  const flora = unpack('flora');
  for (let j = 0; j < 6; j++) {
    for (const shape of ['sprig', 'blades', 'chips']) {
      const count = flora[shape + j + 'v'].length / 6;
      assert.ok(flora[shape + j + 'i'].every((v) => v < count));
    }
  }
});
