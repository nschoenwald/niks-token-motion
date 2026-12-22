/**
 * Timing math of the movement styles: velocity profile, lift curves and hop timing. No Foundry APIs, so it runs in
 * Node (see test/).
 */

/** Lift & Place: time (ms) to lift the token up and to set it down, and the settle after touching down. */
const LIFT_UP_MS = 140;
const LIFT_DOWN_MS = 160;
const SETTLE_MS = 90;

/** Depth of the settle after touching down, as a fraction of the lift (the token is pressed down briefly). */
const SETTLE_DEPTH = 0.3;

/** Step: share of a hop spent moving; the rest the token rests on its grid space. */
const HOP_MOVE = 0.8;

/** Step: shortest hop (ms) and most hops of one movement. Beyond that the hops double, then Lift & Place is used. */
export const MIN_HOP_MS = 90;
export const MAX_HOPS = 25;

/** Step: how far a flying token moving with hopping ones dips on each of their hops, as a fraction of its lift. */
const FLIGHT_BOB_DEPTH = 0.15;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/** Smoothstep from 0 to 1. */
const smooth = (t) => {
    const c = clamp(t, 0, 1);
    return c * c * (3 - (2 * c));
};

/** Cubic ease-in-out from 0 to 1. */
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (Math.pow((-2 * t) + 2, 3) / 2));

// ─── Glide and Lift & Place ────────────────────────────────

/**
 * Create a velocity profile over the weighted path: constant acceleration up to the top speed, cruise, then constant
 * deceleration. A slowed path (weight above its length) is the unslowed motion stretched in time: the acceleration is
 * divided by the average slowdown, so a token at half speed takes exactly twice as long, and the curve keeps its shape.
 * @param {number} weight      Weighted length in grid spaces (> 0): length times slowdown
 * @param {number} length      Unweighted length in grid spaces
 * @param {{acceleration: number, topSpeed: number}} speed
 */
export function createProfile(weight, length, { acceleration: baseAcceleration, topSpeed }) {
    const slowdown = length > 0 ? weight / length : 1;
    const acceleration = baseAcceleration / slowdown;
    const peak = Math.min(topSpeed, Math.sqrt(weight * acceleration));
    const rampTime = peak / acceleration;
    const rampDistance = peak * rampTime / 2;
    const cruiseTime = Math.max(weight - (2 * rampDistance), 0) / peak;
    const total = (2 * rampTime) + cruiseTime;

    return {
        /** Duration in ms. Change it to stretch or compress the whole profile; its shape stays the same. */
        duration: total * 1000,

        /** Distance covered after the given time (ms). */
        distanceAt(ms) {
            const t = clamp(ms / this.duration, 0, 1) * total;
            if (t < rampTime) return acceleration * t * t / 2;
            if (t < rampTime + cruiseTime) return rampDistance + (peak * (t - rampTime));
            const remaining = total - t;
            return weight - (acceleration * remaining * remaining / 2);
        },

        /** Time (ms) at which the given distance is reached. */
        timeAt(distance) {
            const d = clamp(distance, 0, weight);
            let t;
            if (d < rampDistance) t = Math.sqrt(2 * d / acceleration);
            else if (d < weight - rampDistance) t = rampTime + ((d - rampDistance) / peak);
            else t = total - Math.sqrt(2 * (weight - d) / acceleration);
            return t / total * this.duration;
        }
    };
}

/**
 * Lift & Place: lift of the token at the given time of the movement. Rises at the start (unless it is already lifted
 * from dragging), sets down before the end and is pressed down briefly when it touches the table.
 * @param {number} time            Time since the movement started (ms)
 * @param {number} duration        Duration of the movement (ms)
 * @param {boolean} startLifted    Does the token start lifted?
 * @returns {number}               The lift, 1 = fully lifted, negative while settling
 */
export function placeLift(time, duration, startLifted) {
    const up = startLifted ? 0 : Math.min(LIFT_UP_MS, duration * 0.3);
    const down = Math.min(LIFT_DOWN_MS, duration * 0.3);
    const settle = Math.min(SETTLE_MS, duration * 0.2);
    const landing = duration - settle;
    if (time >= landing) return settle > 0 ? -SETTLE_DEPTH * Math.sin(Math.PI * Math.min((time - landing) / settle, 1)) : 0;
    let lift = 1;
    if ((up > 0) && (time < up)) lift = smooth(time / up);
    if (time > landing - down) lift = Math.min(lift, smooth((landing - time) / down));
    return lift;
}

/**
 * Lift factor of a flying token moving with hopping ones. It stays aloft and dips slightly each time they touch down
 * (the middle of the rest at the end of each hop), so it moves in their rhythm.
 * @param {number} hops    Time since the movement started, in hop durations
 */
export const flightBob = (hops) => 1 - (FLIGHT_BOB_DEPTH * (0.5 + (0.5 * Math.cos(2 * Math.PI * (hops - ((1 + HOP_MOVE) / 2))))));

// ─── Step ──────────────────────────────────────────────────

/** Progress of the token along one hop. It moves first, then rests on its grid space. */
export const hopProgress = (u) => (u >= HOP_MOVE ? 1 : easeInOutCubic(u / HOP_MOVE));

/**
 * Lift of the token during one hop: an arc while moving, then a short settle on the grid space.
 * @param {number} u               Progress of the hop (0 to 1)
 * @param {boolean} startLifted    Does the hop start lifted (first hop after dragging)?
 */
export function hopLift(u, startLifted) {
    if (u >= HOP_MOVE) return -SETTLE_DEPTH * Math.sin(Math.PI * Math.min((u - HOP_MOVE) / (1 - HOP_MOVE), 1));
    const t = u / HOP_MOVE;
    if (startLifted && (t < 0.5)) return 1;
    return Math.sin(Math.PI * t);
}

/**
 * The hop pattern of one token's movement: how many spaces each hop covers at stride 1, and its animated segments.
 * @typedef {{size: number, parts: {spaces: number, slowdown: number}[]}} HopPattern
 */

/**
 * Cut a segment into hops. A hop covers the token's size times the stride, the last one what is left, and lasts one
 * beat per stride of spaces, so larger tokens touch down on every second or third beat of the small ones.
 * @returns {{end: number, beats: number}[]}    Space each hop ends on (1 to `spaces`) and its length in beats
 */
export function cutHops(spaces, size, stride) {
    const hops = [];
    for (let start = 0; start < spaces; start += size * stride) {
        const end = Math.min(start + (size * stride), spaces);
        hops.push({ end, beats: Math.ceil((end - start) / stride) });
    }
    return hops;
}

/** Length of a movement in beats, slowdowns included. */
export function countBeats({ size, parts }, stride) {
    let beats = 0;
    for (const { spaces, slowdown } of parts) {
        for (const hop of cutHops(spaces, size, stride)) beats += hop.beats * slowdown;
    }
    return beats;
}

const countHops = ({ size, parts }, stride) => parts.reduce((n, { spaces }) => n + Math.ceil(spaces / (size * stride)), 0);

/**
 * One beat for all tokens moving together. The beat is the hop duration, shorter if the longest movement would exceed
 * the maximum duration. When hops would get too short to read, or too many, the tokens hop twice as far.
 * @param {HopPattern[]} patterns
 * @param {{hopDuration: number, maxDuration: number}} limits    In ms; a maximum of 0 means no limit
 * @returns {{beat: number, stride: number}|null}                null if the movement is too long to hop
 */
export function createStepTiming(patterns, { hopDuration, maxDuration }) {
    const fastest = Math.min(...patterns.flatMap(({ parts }) => parts.map(({ slowdown }) => slowdown)));
    for (const stride of [1, 2]) {
        if (Math.max(...patterns.map(p => countHops(p, stride))) > MAX_HOPS) continue;
        const longest = Math.max(...patterns.map(p => countBeats(p, stride)));
        const beat = maxDuration > 0 ? Math.min(hopDuration, maxDuration / longest) : hopDuration;
        if (beat * fastest >= Math.min(MIN_HOP_MS, hopDuration)) return { beat, stride };
    }
    return null;
}
