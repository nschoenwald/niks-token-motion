import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { at, move, resetSettings, terrain } from "./foundry-mock.mjs";
import { countBeats, createProfile, createStepTiming } from "../scripts/timing.mjs";

const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 0.01, `${message ?? ""} ${actual} ≈ ${expected}`);
const xs = (result) => result.hops.map(({ position }) => position.x / 100);

afterEach(() => {
    resetSettings();
    canvas.grid.isGridless = false;
});

test("profile: inverse, monotonic, stretched by slowdown and duration", () => {
    const speed = { acceleration: 40, topSpeed: 24 };
    for (const length of [1, 5, 30, 100]) {
        const profile = createProfile(length, length, speed);
        near(createProfile(length * 2, length, speed).duration, profile.duration * 2);
        profile.duration *= 0.7;
        let previous = -1;
        for (let i = 0; i <= 50; i++) {
            const distance = profile.distanceAt(profile.duration * i / 50);
            assert.ok(distance > previous);
            near(profile.timeAt(distance), profile.duration * i / 50);
            previous = distance;
        }
        near(previous, length);
    }
});

test("step: one hop per space, larger tokens hop their size in the same time", () => {
    const [small, large] = move(
        { path: [at(0), at(7)] },
        { path: [at(0, 3, { width: 2, height: 2 }), at(7, 3, { width: 2, height: 2 })] }
    );
    assert.deepEqual(xs(small), [1, 2, 3, 4, 5, 6, 7]);
    assert.deepEqual(xs(large), [2, 4, 6, 7]);
    near(small.total, 7 * 220);
    near(large.total, small.total);
});

test("step: walls make the token hop along the straight line in the same time", () => {
    const [free, blocked] = move(
        { path: [at(0), at(10, 3)] },
        { path: [at(0), at(10, 3)], blocked: () => true }
    );
    near(blocked.total, free.total);
    assert.equal(blocked.hops.length, 10);
    for (const { position } of blocked.hops) assert.ok(Math.abs(position.y - (position.x * 0.3)) <= 1);
    assert.ok(free.hops.every(({ position }) => position.y % 100 === 0));
});

test("step: never exceeds the maximum duration", () => {
    const slow = { terrain: terrain(2), action: "crawl" };
    const cases = [
        [3, [at(0), at(24, 0, slow)]],
        [3, Array.from({ length: 21 }, (_, i) => at(i, 0, { terrain: terrain(2) }))],
        [1, [at(0), at(50)]], [1, [at(0), at(24)]], [0.5, [at(0), at(3)]], [3, [at(0), at(35)]], [3, [at(0), at(200)]]
    ];
    for (const [max, path] of cases) {
        resetSettings({ "max-duration": max });
        const [result] = move({ path });
        assert.ok(result.total <= (max * 1000) + 0.01, `${result.total} > ${max}`);
        assert.equal(result.end.x, path.at(-1).x);
    }
});

test("step timing: hops shorten, then double, then give up", () => {
    const limits = { hopDuration: 220, maxDuration: 3000 };
    const timing = (spaces) => createStepTiming([{ size: 1, parts: [{ spaces, slowdown: 1 }] }], limits);
    assert.deepEqual(timing(13), { beat: 220, stride: 1 });
    assert.deepEqual(timing(20), { beat: 150, stride: 1 });
    assert.deepEqual(timing(30), { beat: 200, stride: 2 });
    assert.equal(timing(51), null);
    assert.equal(countBeats({ size: 2, parts: [{ spaces: 7, slowdown: 2 }] }, 1), 14);
});

test("step: splits at region boundaries change neither hops nor time", () => {
    for (const spaces of [6, 30]) {
        const [whole] = move({ path: [at(0), at(spaces)] });
        for (const splits of [[0.3, 3], [1, 2, 5], [spaces - 0.01], [0.01, 0.02, 5.9]]) {
            const [split] = move({ path: [at(0), at(spaces)], calls: [...splits, spaces].map(x => at(x)) });
            near(split.total, whole.total);
            assert.deepEqual(xs(split).map(Math.round), xs(whole));
            assert.equal(split.end.x, spaces * 100);
        }
    }

    // Each call ends once the token has reached its position
    const [{ played }] = move({ path: [at(0), at(6)], calls: [at(2.5), at(6)] });
    assert.equal(played.find(p => p.endsCall).position.x, 300);
});

test("step: splits of multi-waypoint and vertical paths stay on their segment", () => {
    const path = [at(0), at(3), at(3, 0, { elevation: 10 }), at(3, 4, { elevation: 10 })];
    const [whole] = move({ path });
    const [split] = move({ path, calls: [at(1.5), path[1], at(3, 0, { elevation: 5 }), path[2], at(3, 1, { elevation: 10 }), path[3]] });
    near(split.total, whole.total);
    assert.equal(whole.hops.length, 8);
    assert.deepEqual([split.end.y, split.end.elevation], [400, 10]);
});

test("step: 1 px auto-rotate offsets don't trigger hops of the next segment", () => {
    const path = [at(0), at(3), at(3, 3)];
    const [result] = move({ path, calls: [{ ...path[1], x: 299 }, path[2]] });
    assert.equal(result.hops.length, 6);
    assert.equal(result.played.find(p => p.endsCall).position.x, 299);
});

test("moves straight up or down are lifted and placed, on every grid", () => {
    for (const gridless of [false, true]) {
        canvas.grid.isGridless = gridless;
        const [result] = move({ path: [at(0, 0, { elevation: 50 }), at(0)] });
        assert.equal(result.hops.length, 1);
        near(result.total, 1000);
    }
});

test("gridless: even hops along the line", () => {
    canvas.grid.isGridless = true;
    assert.deepEqual(xs(move({ path: [at(0), at(4)] })[0]), [1, 2, 3, 4]);
});

test("group: flying tokens arrive with the hopping ones", () => {
    const [walker, flyer] = move({ path: [at(0), at(8)] }, { path: [at(0, 1), at(8, 1, { action: "fly" })] });
    assert.equal(flyer.hops.length, 1);
    near(flyer.total, walker.total);
});

test("group speed", () => {
    const pair = () => move({ path: [at(0), at(4)] }, { path: [at(0, 1), at(4, 1, { action: "crawl" })] }).map(r => r.total);
    for (const [mode, expected] of [["standard", [880, 880]], ["slowest", [1760, 1760]], ["fastest", [880, 880]], ["individual", [880, 1760]]]) {
        resetSettings({ "group-speed": mode });
        pair().forEach((total, i) => near(total, expected[i], mode));
    }
});

test("teleports stay instant", () => {
    for (const style of ["step", "lift", "glide"]) {
        resetSettings({ "movement-style": style });
        const [result] = move({ path: [at(0), at(2), at(20, 0, { action: "blink" }), at(22)] });
        assert.equal(result.played.find(p => p.position.x === 2000).duration, 0);
        assert.equal(result.end.x, 2200);
    }
});

test("glide: segments and region splits share one curve", () => {
    resetSettings({ "movement-style": "glide" });
    const [whole] = move({ path: [at(0), at(12)] });
    const [split] = move({ path: [at(0), at(5), at(12)], calls: [at(2.2), at(5), at(9), at(12)] });
    near(split.total, whole.total);
    split.hops.forEach(({ easing }) => {
        near(easing(0), 0);
        near(easing(1), 1);
    });
});

test("reduced motion: same duration, one smooth glide, no lift", () => {
    const [normal] = move({ path: [at(0), at(8)] });
    resetSettings({ "reduced-motion": true });
    const [reduced] = move({ path: [at(0), at(8)] });
    near(reduced.total, normal.total);
    assert.equal(reduced.hops.length, 1);
    assert.equal(reduced.hops[0].ontick, undefined);
    assert.equal(reduced.liftedBeforeDispatch, false);
});

test("a dragged token starts lifted, but not when a stopped drag continues or it is still moving", () => {
    const path = [at(0), at(3)];
    assert.equal(move({ path })[0].liftedBeforeDispatch, true);
    assert.equal(move({ path, chain: ["earlier"] })[0].liftedBeforeDispatch, false);
    assert.equal(move({ path, busy: true })[0].liftedBeforeDispatch, false);
});

test("foundry default and explicit timing pass through", () => {
    resetSettings({ "movement-style": "default" });
    const [result] = move({ path: [at(0), at(3)] });
    assert.equal(result.played.length, 1);
    assert.equal(result.played[0].duration, undefined);
});
