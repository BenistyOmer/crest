import { test } from "node:test";
import assert from "node:assert/strict";
import { CENTRE, MAP_COLS, MAP_FRESH_MS, MAP_ROWS, RAIN_RADII, gridPoints, hourIndex, isSea, mapFresh, mapTiles, normalizeRainRadius, rainBand, readRainMap, stepKm, type RainRadius } from "./rain.ts";

const STEP_KM = stepKm(15);

const KM_PER_DEG = 111.32;

test("the grid is 11 by 9 points, north row first, with the place in the middle", () => {
  const g = gridPoints(52.37, 4.89, STEP_KM);
  assert.equal(MAP_COLS * MAP_ROWS, 99);
  assert.equal(g.length, 99);
  assert.deepEqual(g[CENTRE], { lat: 52.37, lon: 4.89 });
  // North-west corner first, south-east corner last.
  assert.ok(g[0].lat > g[CENTRE].lat && g[0].lon < g[CENTRE].lon);
  assert.ok(g[98].lat < g[CENTRE].lat && g[98].lon > g[CENTRE].lon);
  // One step to the east keeps the latitude, one row down keeps the longitude.
  assert.equal(g[CENTRE + 1].lat, g[CENTRE].lat);
  assert.equal(g[CENTRE + MAP_COLS].lon, g[CENTRE].lon);
});

test("the points are about STEP_KM apart on the ground in both directions", () => {
  for (const lat of [0, 45, 60]) {
    const g = gridPoints(lat, 10, STEP_KM);
    const north = (g[CENTRE - MAP_COLS].lat - g[CENTRE].lat) * KM_PER_DEG;
    const east = (g[CENTRE + 1].lon - g[CENTRE].lon) * KM_PER_DEG * Math.cos((lat * Math.PI) / 180);
    assert.ok(Math.abs(north - STEP_KM) < 0.1, `north ${north} at ${lat}`);
    assert.ok(Math.abs(east - STEP_KM) < 0.1, `east ${east} at ${lat}`);
  }
  // Further north a degree of longitude is shorter, so the step in degrees is larger.
  const step = (lat: number) => gridPoints(lat, 0, STEP_KM)[CENTRE + 1].lon;
  assert.ok(step(60) > 1.9 * step(0));
});

test("longitude wraps past 180 and latitude stops at the poles", () => {
  const east = gridPoints(0, 179.99, STEP_KM);
  for (const p of east) assert.ok(p.lon >= -180 && p.lon < 180, `lon ${p.lon}`);
  assert.ok(east[CENTRE + 2].lon < -179);
  const west = gridPoints(0, -179.99, STEP_KM);
  assert.ok(west[CENTRE - 2].lon > 179);
  const pole = gridPoints(89.9, 0, STEP_KM);
  for (const p of pole) {
    assert.ok(p.lat <= 90 && p.lat >= -90, `lat ${p.lat}`);
    assert.ok(Number.isFinite(p.lon) && p.lon >= -180 && p.lon < 180, `lon ${p.lon}`);
  }
  assert.equal(pole[0].lat, 90);
  assert.ok(gridPoints(-89.95, 0, STEP_KM).every((p) => p.lat >= -90));
});

test("rain in mm/h falls in the radar's bands", () => {
  assert.equal(rainBand(0), 0);
  assert.equal(rainBand(0.09), 0);
  assert.equal(rainBand(0.1), 1);
  assert.equal(rainBand(0.99), 1);
  assert.equal(rainBand(1), 2);
  assert.equal(rainBand(3.9), 2);
  assert.equal(rainBand(4), 3);
  assert.equal(rainBand(10), 3);
  assert.equal(rainBand(10.1), 4);
  assert.equal(rainBand(Number.NaN), 0);
});

test("a point at sea level is sea, land below or above it is land", () => {
  assert.equal(isSea(0), true);
  assert.equal(isSea(0.4), true);
  assert.equal(isSea(11), false);
  // The Dutch polders lie below the sea and are land.
  assert.equal(isSea(-4), false);
  assert.equal(isSea(undefined), false);
});

test("the hour shown first is the one now is in, in the place's offset", () => {
  const times = ["00:00", "01:00", "02:00", "03:00"].map((h) => `2026-11-29T${h}`);
  // Amsterdam, UTC+1: 01:30 UTC is 02:30 there.
  assert.equal(hourIndex(times, 3600, Date.parse("2026-11-29T01:30Z")), 2);
  assert.equal(hourIndex(times, 0, Date.parse("2026-11-29T01:00Z")), 1);
  // Before the first hour and after the last: the nearest end.
  assert.equal(hourIndex(times, 0, Date.parse("2026-11-28T20:00Z")), 0);
  assert.equal(hourIndex(times, 0, Date.parse("2026-11-30T05:00Z")), 3);
  assert.equal(hourIndex([], 0, 0), 0);
});

test("a map read under MAP_FRESH_MS ago for the same place is reused", () => {
  const cached = { key: "52.37,4.89", at: 1_000_000 };
  assert.equal(mapFresh(cached, "52.37,4.89", cached.at + MAP_FRESH_MS - 1), true);
  assert.equal(mapFresh(cached, "52.37,4.89", cached.at + MAP_FRESH_MS), false);
  assert.equal(mapFresh(cached, "48.85,2.35", cached.at), false);
  assert.equal(mapFresh(null, "52.37,4.89", 0), false);
});

test("Open-Meteo's list is read in order, each point's hours lined up with the place's", () => {
  const day = (h: number) => `2026-11-29T${String(h).padStart(2, "0")}:00`;
  const hours = [0, 1, 2].map(day);
  // A point at sea gets GMT from timezone=auto: its 00:00 is the place's 01:00.
  const results = [
    { elevation: 11, utc_offset_seconds: 3600, hourly: { time: hours, precipitation: [0, 0.7, 1.2] } },
    { elevation: 0, utc_offset_seconds: 0, hourly: { time: hours, precipitation: [5, 6, null] } },
  ];
  const map = readRainMap(results, 0);
  assert.deepEqual(map.times, hours);
  assert.equal(map.offset, 3600);
  assert.deepEqual(map.cells, [
    { sea: false, mm: [0, 0.7, 1.2] },
    // The place's 00:00 is 23:00 GMT the day before, which this list has not: no rain.
    { sea: true, mm: [0, 5, 6] },
  ]);
  // One coordinate comes back as an object, not a list.
  assert.equal(readRainMap(results[0], 0).cells.length, 1);
});

test("the map's tiles cover the whole grid, 16 at most, at a zoom that draws it 384 to 768 pixels wide", () => {
  for (const [lat, lon] of [[51.5074, -0.1278], [0, 0], [-33.87, 151.21], [64.15, -21.94]])
  for (const r of RAIN_RADII) {
    const { z, tiles } = mapTiles(lat, lon, stepKm(r));
    assert.ok(z >= 3 && z <= 14, `zoom ${z}`);
    assert.ok(tiles.length >= 1 && tiles.length <= 16, `${tiles.length} tiles`);
    const n = 2 ** z;
    for (const t of tiles) assert.ok(t.x >= 0 && t.x < n && t.y >= 0 && t.y < n, `tile ${t.x},${t.y} at ${z}`);
    // Together they reach past every edge of the grid's box, in percent of it.
    assert.ok(Math.min(...tiles.map((t) => t.left)) <= 0 && Math.max(...tiles.map((t) => t.left + t.width)) >= 100);
    assert.ok(Math.min(...tiles.map((t) => t.top)) <= 0 && Math.max(...tiles.map((t) => t.top + t.height)) >= 100);
    // The grid's width at this zoom, in the tiles' own pixels.
    const span = (100 / tiles[0].width) * 256;
    assert.ok(span >= 384 && span < 768, `${span} px`);
  }
});

test("London's map at each radius: zoom 12, 11 and 10, in 6, 16 and 9 tiles", () => {
  const at = (r: RainRadius, z: number, xs: number[], ys: number[]) => {
    const got = mapTiles(51.5074, -0.1278, stepKm(r));
    assert.equal(got.z, z, `${r} km`);
    assert.deepEqual(got.tiles.map((t) => `${t.x},${t.y}`).sort(), xs.flatMap((x) => ys.map((y) => `${x},${y}`)));
  };
  at(5, 12, [2045, 2046, 2047], [1361, 1362]);
  at(15, 11, [1021, 1022, 1023, 1024], [679, 680, 681, 682]);
  at(30, 10, [510, 511, 512], [339, 340, 341]);
});

test("the map reaches 5, 15 or 30 km from the place: the grid's half-width is about the radius", () => {
  assert.deepEqual([...RAIN_RADII], [5, 15, 30]);
  for (const r of RAIN_RADII) {
    const half = (MAP_COLS / 2) * stepKm(r);
    assert.ok(half >= r && half <= r * 1.2, `${r} km reaches ${half}`);
  }
});

test("a saved radius that is not one of the three falls back to 15 km", () => {
  for (const r of RAIN_RADII) assert.equal(normalizeRainRadius(r), r);
  for (const bad of [undefined, null, 0, 10, "15", 100]) assert.equal(normalizeRainRadius(bad), 15);
});
