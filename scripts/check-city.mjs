// Check the map of the city (Phase 1) without a browser.
//
//   npm run check:city              every building fits its lot and stands on its own ground; nothing stands in
//                                   a road, a crossing, a doorway, a path or another thing; the roads have no gaps;
//                                   what the first picture shows from close by is in the files that come first;
//                                   half an hour of traffic, in which nobody is run over, no car drives into another, and
//                                   nobody stands about for ever
//   npm run check:city -- --plan    only the map, without the half hour of traffic
//   npm run check:city -- --map x.json   also write every thing with its real size, to draw a plan from
//
// Cloud-only: it runs the game's own TypeScript through Vite and measures the draft models (`npm run draft`).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { ROOT } from './lib/vite-server.mjs';

const problems = [];
const flag = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);

// -- the real size of every model ----------------------------------------------------------------
const drafts = join(ROOT, '.cache/draft/export');
if (!existsSync(drafts)) {
  console.error('check:city: there are no draft models. Run `npm run draft` first.');
  process.exit(1);
}
/** family/model -> [x0, x1, z0, z1, height] */
const sizes = new Map();
/** What is too small to be seen from afar has a lightest version without a mesh. */
const empty = new Set();
for (const file of readdirSync(drafts).filter((name) => name.endsWith('.glb'))) {
  const glb = readFileSync(join(drafts, file));
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  for (const node of json.nodes) {
    if (node.mesh === undefined) {
      empty.add(`${file.slice(0, -4)}/${node.name}`);
      continue;
    }
    const boxes = json.meshes[node.mesh].primitives.map(({ attributes }) => json.accessors[attributes.POSITION]);
    const least = (k) => Math.min(...boxes.map(({ min }) => min[k]));
    const most = (k) => Math.max(...boxes.map(({ max }) => max[k]));
    sizes.set(`${file.slice(0, -4)}/${node.name}`, [least(0), most(0), least(2), most(2), most(1)]);
  }
}

const vite = await createServer({ root: ROOT, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
try {
  const L = await vite.ssrLoadModule('/src/world/layout.ts');
  const B = await vite.ssrLoadModule('/src/world/blocks.ts');
  const { LOTS, CROWN, footprint, nameOf } = await vite.ssrLoadModule('/src/world/lots.ts');
  const H = await vite.ssrLoadModule('/src/world/houses.ts');
  const { OUTSIDE } = await vite.ssrLoadModule('/src/world/districts.ts');
  const { Cells } = await vite.ssrLoadModule('/src/world/cells.ts');
  const { turned, BLOCKS, CROSSINGS, ROAD } = L;

  /** The corners of a thing on the ground, `trim` metres smaller all round. */
  const corners = ({ model, x, z, turn, size = 1, stretch = 1 }, trim = 0) => {
    const [x0, x1, z0, z1] = sizes.get(model);
    const s = size;
    return [[x0 * stretch + trim, z0 + trim], [x1 * stretch - trim, z0 + trim], [x1 * stretch - trim, z1 - trim], [x0 * stretch + trim, z1 - trim]].map(([a, b]) => {
      const [dx, dz] = turned(a * s, b * s, turn);
      return [x + dx, z + dz];
    });
  };
  /** Do two turned rectangles overlap? (separating axes) */
  const overlap = (a, b) => {
    for (const shape of [a, b]) {
      for (const [p, q] of [[0, 1], [1, 2]]) {
        const [nx, nz] = [shape[q][1] - shape[p][1], shape[p][0] - shape[q][0]];
        const span = (points) => { const d = points.map(([x, z]) => x * nx + z * nz); return [Math.min(...d), Math.max(...d)]; };
        const [a0, a1] = span(a);
        const [b0, b1] = span(b);
        if (a1 <= b0 || b1 <= a0) return false;
      }
    }
    return true;
  };
  const name = ({ model, x, z }) => `${model.split('/')[1]} at ${x.toFixed(1)}, ${z.toFixed(1)}`;

  const streets = L.streetSpots();
  const land = await vite.ssrLoadModule('/src/world/land.ts');
  const woods = new Set(land.woods());
  const blocks = [...B.blockSpots(), ...woods];
  const people = B.standingPeople();
  const all = [...streets, ...blocks, ...B.KERB_CARS, ...people];
  for (const model of new Set(all.map((spot) => spot.model))) {
    if (!sizes.has(model)) problems.push(`${model}: there is no such model`);
    const [family, id] = model.split('/');
    for (const light of family === 'water' ? [] : ['far', 'least']) if (!sizes.has(`${family}_${light}/${id}_${light}`) && !empty.has(`${family}_least/${id}_${light}`)) problems.push(`${model}: has no light version (${light})`);
  }
  if (problems.length) throw new Error('missing models');

  // 1. The lots in lots.ts are as big as the models.
  for (const [id, [wide, front, back]] of Object.entries(LOTS)) {
    const key = [...sizes.keys()].find((k) => k.endsWith(`/${id}`));
    if (!key) { problems.push(`${id}: a lot without a model`); continue; }
    const [x0, x1, z0, z1] = sizes.get(key);
    // Rows share their party walls, so eaves and cornices may reach into the neighbour's.
    const share = /^(row|painted|shop|store|cafe|restaurant)_/.test(id) ? 0.78 : 0.02;
    const half = Math.max(-x0, x1);
    if (half > 0.5 * wide + share) problems.push(`${id}: is ${(2 * half).toFixed(2)} m wide, but its lot only ${wide}`);
    const awning = /^(shop|store|restaurant|skyline|trade)_/.test(id) ? 1.85 : 0.02; // awnings hang over the pavement
    if (z1 > front + awning) problems.push(`${id}: reaches ${z1.toFixed(2)} m to the front, but its lot only ${front}`);
    if (-z0 > back + 0.55) problems.push(`${id}: reaches ${(-z0).toFixed(2)} m to the back, but its lot only ${back}`);
  }

  // 2. Buildings stand on their own ground, inside their block.
  const buildings = H.BUILDINGS.filter(({ model }) => !model.startsWith('street/'));
  const prints = buildings.map((spot) => footprint(spot));
  const lots = new Cells(40, 1);
  const twins = new Map();
  let [nearest, likest] = [Infinity, Infinity];
  buildings.forEach((one, i) => {
    const [x0, x1, z0, z1] = prints[i];
    const b = [...BLOCKS, ...OUTSIDE].find((block) => one.x > block.x0 && one.x < block.x1 && one.z > block.z0 && one.z < block.z1);
    if (!b) problems.push(`${name(one)}: stands outside the blocks`);
    else if (x0 < b.x0 - 0.05 || x1 > b.x1 + 0.05 || z0 < b.z0 - 0.05 || z1 > b.z1 + 0.05) problems.push(`${name(one)}: sticks out of its block (${[x0 - b.x0, b.x1 - x1, z0 - b.z0, b.z1 - z1].map((v) => v.toFixed(2)).join(', ')} m to spare)`);
    const near = new Set([[x0, z0], [x1, z0], [x0, z1], [x1, z1], [one.x, one.z]].flatMap(([x, z]) => lots.at(x, z)));
    for (const j of near) {
      const [a0, a1, b0, b1] = prints[j];
      const wide = Math.min(x1, a1) - Math.max(x0, a0);
      const deep = Math.min(z1, b1) - Math.max(z0, b0);
      if (wide > 0.02 && deep > 0.02) problems.push(`${name(one)} and ${name(buildings[j])} overlap by ${wide.toFixed(2)} x ${deep.toFixed(2)} m`);
    }
    lots.add(i, prints[i]);
    // Two of the same model may be neighbours in a builder's row, if they wear different colours. Two that look the same may not.
    for (const other of twins.get(one.model) ?? []) {
      const far = Math.hypot(one.x - other.x, one.z - other.z);
      nearest = Math.min(nearest, far);
      if ((one.paint ?? 0) === (other.paint ?? 0)) likest = Math.min(likest, far);
    }
    twins.set(one.model, [...(twins.get(one.model) ?? []), one]);
  });

  // 3. Everything small keeps clear of the others, of the walls and of the roads.
  const flat = /pavement|avenue|string_lights|garland|snowflake_span|wall_|arch_|\/sign_|blade_|pier_/;
  const trees = /^trees\//;
  const small = [...streets, ...blocks, ...people].filter(({ model }) => !buildings.some((b) => b.model === model) && !flat.test(model));
  const round = (spot) => { // trees: only the trunk and the low branches count
    const id = spot.model.split('/')[1];
    if (/traffic_light|streetlight|festoon_post|street_sign|stop_sign/.test(id)) return 0.3;
    return trees.test(spot.model) ? (/fir|shrub/.test(id) ? 0.8 * CROWN[id] : 0.45) : null;
  };
  const shapeOf = (spot) => {
    const r = round(spot);
    return r ? [[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => [spot.x + a, spot.z + b]) : corners(spot, 0.03);
  };
  const cars = B.KERB_CARS;
  const shapes = [...small, ...cars].map((spot) => [spot, shapeOf(spot)]);
  const rectOf = (points) => [Math.min(...points.map(([x]) => x)), Math.max(...points.map(([x]) => x)), Math.min(...points.map(([, z]) => z)), Math.max(...points.map(([, z]) => z))];
  /** The streets from one crossing to the next, by their middle lines. */
  const segments = CROSSINGS.flatMap(({ i, j, x, z, arms }) => [...(arms.includes(0) ? [[x, z, L.crossing(i + 1, j).x, z]] : []), ...(arms.includes(270) ? [[x, z, x, L.crossing(i, j + 1).z]] : [])]);
  const streetsNear = new Cells(40, 8);
  for (const segment of segments) streetsNear.add(segment, [segment[0], segment[2], segment[1], segment[3]]);
  /** How far into the road a place is, and how far from the next crossing. */
  const inRoad = (x, z) => {
    let [deep, away] = [-1, Infinity];
    for (const [ax, az, bx, bz] of streetsNear.at(x, z)) {
      const [px, pz] = [Math.min(Math.max(x, ax), bx), Math.min(Math.max(z, az), bz)];
      const far = Math.max(Math.abs(x - px), Math.abs(z - pz));
      deep = Math.max(deep, ROAD - far);
      if (far < ROAD) away = Math.min(away, Math.abs(x - ax) + Math.abs(z - az), Math.abs(x - bx) + Math.abs(z - bz));
    }
    return [deep, away];
  };
  const others = new Cells(16, 2);
  shapes.forEach(([one, a], i) => {
    const rect = rectOf(a);
    const around = [[rect[0], rect[2]], [rect[1], rect[2]], [rect[0], rect[3]], [rect[1], rect[3]], [one.x, one.z]];
    for (const j of new Set(around.flatMap(([x, z]) => others.at(x, z)))) {
      const [other, b] = shapes[j];
      if (/fence/.test(one.model) && /fence|gate/.test(other.model)) continue;
      if (woods.has(one) && woods.has(other) && Math.hypot(one.x - other.x, one.z - other.z) > 2.5) continue; // branches may touch in a wood
      if (overlap(a, b)) problems.push(`${name(one)} and ${name(other)} stand in each other's way`);
    }
    others.add(i, rect);
    for (const j of new Set(around.flatMap(([x, z]) => lots.at(x, z)))) {
      // Snowmen and other fun may stand in a front garden: only the house and its porch count then, not its lot.
      const house = nameOf(buildings[j]);
      const porch = /farmhouse|bungalow|folk|cross/.test(house) ? 2.5 : 4.6;
      const [x0, x1, z0, z1] = /snowman|yard|trees/.test(one.model) && house.startsWith('house_') ? footprint(buildings[j], LOTS[house][1] - porch) : prints[j];
      if (overlap(a, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]])) problems.push(`${name(one)} stands in ${name(buildings[j])}`);
    }
    // The road is for cars, and those park beside the lanes.
    const roads = a.map(([x, z]) => inRoad(x, z));
    const worst = Math.max(...roads.map(([deep]) => deep));
    if (one.model.startsWith('vehicles/') && one.y < 0) {
      if (worst > 2.75) problems.push(`${name(one)} is parked ${(worst - 2.7).toFixed(2)} m into the lane`);
      const corner = Math.min(...roads.map(([, away]) => away));
      if (corner < 12.6) problems.push(`${name(one)} is parked ${corner.toFixed(1)} m from a crossing, on the way over the road`);
    } else if (worst > 0.05) problems.push(`${name(one)} stands ${worst.toFixed(2)} m in the road`);
  });

  // 4. Paths are free.
  const spots = new Cells(16, 3);
  for (const [spot] of shapes) if (!/fence|gate/.test(spot.model)) spots.add(spot, [spot.x, spot.x, spot.z, spot.z]);
  for (const { wide, along } of B.PATHS) {
    for (let i = 1; i < along.length; i += 1) {
      const [ax, az] = along[i - 1];
      const [bx, bz] = along[i];
      const long = Math.hypot(bx - ax, bz - az);
      const here = new Set(Array.from({ length: Math.ceil(long / 3) + 1 }, (_, n) => Math.min(1, (3 * n) / long)).flatMap((t) => spots.at(ax + t * (bx - ax), az + t * (bz - az))));
      for (const spot of here) {
        const t = Math.max(0, Math.min(1, ((spot.x - ax) * (bx - ax) + (spot.z - az) * (bz - az)) / long ** 2));
        const away = Math.hypot(spot.x - ax - t * (bx - ax), spot.z - az - t * (bz - az));
        if (away < 0.5 * wide - 0.35 + (round(spot) ?? 0.5) * 0.6) problems.push(`${name(spot)} stands on a path (${away.toFixed(2)} m from its middle)`);
      }
    }
  }

  // 5. The roads have no gaps and no overlaps: walk along every street and count the pieces under each point.
  const roads = new Cells(16);
  for (const spot of streets) if (/avenue_/.test(spot.model)) { const shape = corners(spot, 0); roads.add(shape, rectOf(shape)); }
  const inside = (shape, x, z) => shape.every(([ax, az], i) => { const [bx, bz] = shape[(i + 1) % 4]; return (bx - ax) * (z - az) - (bz - az) * (x - ax) >= -1e-3; });
  const count = [];
  for (const [ax, az, bx, bz] of segments) {
    const long = bx - ax + bz - az;
    const [dx, dz] = [(bx - ax) / long, (bz - az) / long];
    for (let t = 0.05; t <= long; t += 0.37) { // never on the joint of two pieces
      const [x, z] = [ax + t * dx + 0.4 * dz, az + t * dz + 0.4 * dx];
      count.push([x, z, roads.at(x, z).filter((shape) => inside(shape, x, z)).length]);
    }
  }
  const holes = count.filter(([, , n]) => n === 0);
  const twice = count.filter(([, , n]) => n > 1);
  if (holes.length) problems.push(`${holes.length} places in the road without a road piece, such as ${holes[0].slice(0, 2).map((v) => v.toFixed(1))}`);
  if (twice.length > 4) problems.push(`${twice.length} places in the road with two road pieces, such as ${twice[0].slice(0, 2).map((v) => v.toFixed(1))}`);

  // 6. Skaters stay on the ice, and keep clear of each other and of all that stands there.
  const { SKATERS, skate } = await vite.ssrLoadModule('/src/world/skaters.ts');
  const { ICE } = await vite.ssrLoadModule('/src/world/landmarks.ts');
  const { WATER_LEVEL } = await vite.ssrLoadModule('/src/world/shore.ts');
  const { shore } = new land.Land();
  const onIce = shapes.filter(([{ x, z }]) => shore.out(x, z) > -3).map(([spot, shape]) => [spot, rectOf(shape)]);
  let closest = Infinity;
  for (let time = 0; time < 10 * 60; time += 0.5) {
    const here = SKATERS.map((one) => ({ ...skate(one, time), model: one.model, y: one.y }));
    for (const [n, one] of here.entries()) {
      for (const other of here.slice(n + 1)) closest = Math.min(closest, Math.hypot(one.x - other.x, one.z - other.z));
      const where = `${one.model} at ${one.x.toFixed(1)}, ${one.z.toFixed(1)} after ${time} s`;
      const [cx, cz, wide, deep] = ICE[0]; // the rink
      if (one.y === WATER_LEVEL ? shore.out(one.x, one.z) < 1.2 : Math.abs(one.x - cx) > wide || Math.abs(one.z - cz) > deep) problems.push(`${where} skates off the ice`);
      for (const [spot, [x0, x1, z0, z1]] of onIce) if (one.x > x0 - 0.5 && one.x < x1 + 0.5 && one.z > z0 - 0.5 && one.z < z1 + 0.5) problems.push(`${where} skates into ${name(spot)}`);
    }
  }
  if (closest < 0.8) problems.push(`two skaters come within ${closest.toFixed(2)} m of each other`);

  // 7. Whatever the first picture shows from close by is in the files that come first.
  const { START_FAMILIES } = await vite.ssrLoadModule('/src/core/files.ts');
  const { CAMERA } = await vite.ssrLoadModule('/src/config/game.ts');
  const { REACH } = await vite.ssrLoadModule('/src/world/city.ts');
  const [pitch, yaw] = [CAMERA.pitchDeg, CAMERA.yawDeg].map((degrees) => (degrees * Math.PI) / 180);
  const flatly = CAMERA.defaultDistance * Math.cos(pitch);
  for (const spot of [...all, ...buildings]) {
    const far = Math.hypot(spot.x - flatly * Math.sin(yaw), CAMERA.defaultDistance * Math.sin(pitch), spot.z - flatly * Math.cos(yaw));
    if (far < REACH.find(([test]) => test.test(spot.model))[1][0] && !START_FAMILIES.includes(spot.model.split('/')[0])) problems.push(`${name(spot)} is only ${far.toFixed(0)} m from the first picture, but not in its files (START_FAMILIES)`);
  }

  // 8. Half an hour with as many cars and people as there can be (Quality: High).
  if (!process.argv.includes('--plan')) {
  const { Traffic } = await vite.ssrLoadModule('/src/world/traffic.ts');
  const { Walkers } = await vite.ssrLoadModule('/src/world/walkers.ts');
  const { PLOUGHS } = await vite.ssrLoadModule('/src/world/life.ts');
  const { maxCars, maxPeople } = (await vite.ssrLoadModule('/src/config/quality.ts')).QUALITY_PRESETS.high;
  const traffic = new Traffic(PLOUGHS, maxCars - PLOUGHS);
  const walkers = new Walkers(traffic, maxPeople - people.length - SKATERS.length);
  const STEP = 0.1;
  const stands = new Map(); // for how long already
  const longest = { car: 0, person: 0 };
  const places = new Map();
  /** What a vehicle takes up, but for 10 cm all round, and for the snow that runs off the blade of a plough. */
  const outline = ({ x, z, turn, front, back, round }) => {
    const [s, c, wide] = [Math.sin(turn), Math.cos(turn), round ? 1.5 : 0.95];
    return [[-wide, 0.1 - back], [wide, 0.1 - back], [wide, front - 0.1], [-wide, front - 0.1]].map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]);
  };
  for (let time = 0; time < 30 * 60; time += STEP) {
    traffic.step(STEP);
    walkers.step(STEP);
    for (const [kind, movers] of [['car', traffic.cars], ['person', walkers.people]]) {
      for (const one of movers) {
        stands.set(one, one.speed < 0.1 ? (stands.get(one) ?? 0) + STEP : 0);
        longest[kind] = Math.max(longest[kind], stands.get(one));
        const [x, z] = places.get(one) ?? [one.x, one.z];
        const far = Math.hypot(one.x - x, one.z - z);
        if (far > (kind === 'car' ? 1.6 : 0.35)) problems.push(`${one.model} jumps ${far.toFixed(1)} m at ${x.toFixed(1)}, ${z.toFixed(1)} after ${time.toFixed(0)} s`);
        places.set(one, [one.x, one.z]);
      }
    }
    // From west to east, so that each has to be compared only with the few that come next.
    const byX = (a, b) => a.x - b.x;
    const cars = [...traffic.cars].sort(byX);
    const people = [...walkers.people].sort(byX);
    let first = 0;
    for (const [n, car] of cars.entries()) {
      for (let k = n + 1; k < cars.length && cars[k].x < car.x + 10; k += 1) {
        const other = cars[k];
        if (Math.hypot(car.x - other.x, car.z - other.z) < 10 && overlap(outline(car), outline(other))) problems.push(`${car.model} drives into ${other.model} at ${car.x.toFixed(1)}, ${car.z.toFixed(1)} after ${time.toFixed(0)} s`);
      }
      const [s, c] = [Math.sin(car.turn), Math.cos(car.turn)];
      while (first < people.length && people[first].x < car.x - 8) first += 1;
      for (let k = first; k < people.length && people[k].x < car.x + 8; k += 1) {
        const { x, z, model } = people[k];
        const along = (x - car.x) * s + (z - car.z) * c;
        const aside = Math.abs((z - car.z) * s - (x - car.x) * c);
        if (along < car.front + 0.25 && along > -car.back - 0.25 && aside < 1.25) problems.push(`${car.model} runs over ${model} at ${x.toFixed(1)}, ${z.toFixed(1)} after ${time.toFixed(0)} s`);
      }
    }
  }
  if (traffic.cars.length !== maxCars || walkers.people.length !== maxPeople - people.length - SKATERS.length) problems.push(`only ${traffic.cars.length} cars and ${walkers.people.length} people are on their way`);
  if (longest.car > 150) problems.push(`a car stands for ${longest.car.toFixed(0)} s`);
  if (longest.person > 90) problems.push(`somebody stands for ${longest.person.toFixed(0)} s`);
  console.log(`${traffic.cars.length} cars and ploughs and ${walkers.people.length} people on their way for half an hour; the longest waits: ${longest.car.toFixed(0)} s and ${longest.person.toFixed(0)} s`);
  }

  const count2 = (test) => all.filter(({ model }) => test.test(model)).length;
  const kinds = (list, key) => new Set(list.map(key)).size;
  console.log(`${BLOCKS.length} blocks, ${CROSSINGS.length} crossings (${CROSSINGS.filter(({ kind }) => kind === 'lights').length} with traffic lights), ${(segments.reduce((sum, [ax, az, bx, bz]) => sum + bx - ax + bz - az, 0) / 1000).toFixed(1)} km of streets`);
  console.log(`${buildings.length} buildings: ${kinds(buildings, ({ model }) => model)} models in ${kinds(buildings, ({ model, paint = 0, flip }) => `${model} ${paint} ${flip}`)} looks; the nearest of the same model are ${nearest.toFixed(0)} m apart, of the same look ${likest.toFixed(0)} m`);
  console.log(`${count2(/^trees/)} trees and shrubs, ${count2(/streetlight|festoon_post/)} lamps, ${count2(/^vehicles/)} parked cars, ${people.length} people standing and ${SKATERS.length} skating, ${streets.length} street pieces and things, ${all.length} in all`);
  if (flag('--map')) {
    writeFileSync(flag('--map'), JSON.stringify({
      buildings: buildings.map((spot, i) => ({ id: spot.model, box: corners(spot), lot: prints[i], turn: spot.turn })),
      things: [...streets, ...blocks].filter(({ model }) => !buildings.some((b) => b.model === model)).map((spot) => ({ id: spot.model, x: spot.x, z: spot.z, r: round(spot), box: corners(spot), tall: sizes.get(spot.model)[4] })),
      cars: cars.map((spot) => ({ id: spot.model, box: corners(spot) })),
      people: people.map(({ model, x, z }) => ({ id: model, x, z })),
      paths: B.PATHS, drives: B.DRIVES, pond: (await vite.ssrLoadModule('/src/world/park.ts')).POND_OUTLINE, blocks: BLOCKS,
    }));
  }
} catch (error) {
  if (error.message !== 'missing models') throw error;
} finally {
  await vite.close();
}

for (const problem of problems.slice(0, 80)) console.error(`  ! ${problem}`);
console.log(problems.length ? `check:city: FAILED (${problems.length} problems)` : 'check:city: OK');
process.exit(problems.length ? 1 : 0);
