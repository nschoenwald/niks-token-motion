/**
 * Movement planning. One update operation is planned once for all tokens it moves: every animated segment of every
 * token, its slowdown, and either a velocity profile (Glide, Lift & Place) or a fixed list of hops with positions and
 * durations (Step). The animation code only plays back what is planned here.
 */

import { APPLY_TO, GROUP_SPEED, STYLE, liftHeight, setting, tokenWarpActive } from "./settings.mjs";
import { countBeats, createProfile, createStepTiming, cutHops } from "./timing.mjs";

/** Movement actions that never hop from space to space; with the Step style they are lifted and placed instead. */
const AERIAL_ACTIONS = new Set(["fly", "jump"]);

/** Plans of all tokens moved by one update operation, keyed by the operation's `_movement` object. */
const operationPlans = new WeakMap();

// ─── Measuring ─────────────────────────────────────────────

/** Horizontal length of a movement segment in grid sizes. */
const horizontalLength = (from, to) => Math.hypot((to.x ?? from.x) - from.x, (to.y ?? from.y) - from.y) / canvas.dimensions.size;

/** Vertical length of a movement segment in grid sizes. */
function verticalLength(from, to) {
    const { size, distancePixels } = canvas.dimensions;
    return Math.abs((to.elevation ?? from.elevation) - from.elevation) * distancePixels / size;
}

/** Length of a movement segment in grid spaces, measured like core's movement animation duration. */
export function segmentLength(from, to) {
    const dw = (to.width ?? from.width) - from.width;
    const dh = (to.height ?? from.height) - from.height;
    const dd = (to.depth ?? from.depth) - from.depth;
    return Math.max(Math.hypot(horizontalLength(from, to), verticalLength(from, to)), Math.hypot(dw, dh, dd) * 0.5);
}

/**
 * Speed of a movement action relative to the default movement speed, taken from the action's default animation
 * options (e.g. crawl is 0.5, teleportation is infinite, dnd5e halves actions the actor has no speed for).
 * @returns {number}    0 for actions that are not animated
 */
function actionSpeedFactor(document, action) {
    const defaults = CONFIG.Token.movement.actions[action]?.getAnimationOptions(document) ?? {};
    if (defaults.duration === 0) return 0;
    const defaultSpeed = CONFIG.Token.movement.defaultSpeed;
    return (defaults.movementSpeed ?? defaultSpeed) * (defaults.speedMultiplier ?? 1) / defaultSpeed;
}

/**
 * How much slower than normal a segment is animated: slower movement actions and, if enabled, difficult terrain.
 * @returns {number}    0 for instant actions
 */
function segmentSlowdown(document, { action, terrain }) {
    const factor = actionSpeedFactor(document, action);
    if (!(factor > 0) || !Number.isFinite(factor)) return 0;
    let slowdown = 1 / factor;
    if (setting("terrain") && (terrain instanceof foundry.data.TerrainData)) slowdown *= Math.min(terrain.difficulty, 10);
    return slowdown;
}

/** Grid spaces of the direct path between two token positions, elevation ignored. */
function pathSpaces(document, from, to) {
    const points = [from, to].map(position => {
        const { x, y } = document.getCenterPoint(position);
        return { x, y };
    });
    return canvas.grid.getDirectPath(points);
}

/** Number of one-space hops of a segment, at least 1. Only the horizontal distance counts. */
function horizontalSpaces(document, from, to) {
    const spaces = canvas.grid.isGridless ? Math.round(horizontalLength(from, to)) : pathSpaces(document, from, to).length - 1;
    return Math.max(spaces, 1);
}

/**
 * How many grid spaces one hop of the token covers: its size in spaces (the smaller of width and height, rounded
 * down), at least 1. A 2×2 token hops two spaces at a time, a 3×3 one three.
 */
const hopSize = (document) => Math.max(Math.floor(Math.min(document.width, document.height)), 1);

// ─── Analysis ──────────────────────────────────────────────

/** Does this movement use the movement style, according to the settings and the update options? */
function usesMovementStyle(document, movement, options) {
    if ((setting("movement-style") === STYLE.DEFAULT) || (options.animate === false)) return false;

    // Respect explicit animation timing from macros and other modules. Token Warp stamps its own animation speed on
    // every move (overwriting any other), so with Token Warp active a movement speed is not a reason to step aside.
    // Its `animate: false` moves (no animations, walls block, teleport, out of bounds) are still respected above
    if (options.animation?.duration !== undefined) return false;
    if ((options.animation?.movementSpeed !== undefined) && !tokenWarpActive()) return false;

    const applyTo = setting("apply-to");
    if ((applyTo === APPLY_TO.DRAGGING) && (movement.method !== "dragging")) return false;
    if ((applyTo === APPLY_TO.NO_KEYBOARD) && (movement.method === "keyboard")) return false;

    // Leave movement actions with their own easing or fixed duration (from other modules) alone
    for (const waypoint of movement.passed.waypoints) {
        const defaults = CONFIG.Token.movement.actions[waypoint.action]?.getAnimationOptions(document) ?? {};
        if (defaults.easing || defaults.duration) return false;
    }
    return true;
}

/**
 * Analyse a movement: its segments with length and slowdown, and its style. Mirrors the path core animates, which
 * skips intermediate waypoints that aren't explicit.
 * @returns {object|null}    The unfinished plan, or null if the movement should animate as usual
 */
function analyzeMovement(token, movement, options) {
    const document = token.document;
    if (!movement?.passed?.waypoints.length || !usesMovementStyle(document, movement, options)) return null;
    const segments = [];
    let from = movement.origin;
    for (const to of movement.passed.waypoints) {
        if (to.intermediate && !to.explicit) continue;
        const length = segmentLength(from, to);
        segments.push({ from, to, length, slowdown: length > 0 ? segmentSlowdown(document, to) : 0, hops: [] });
        from = to;
    }
    const animated = segments.filter(s => s.slowdown > 0);
    if (!animated.length) return null;

    // Step: flying and jumping tokens, and moves that go mainly up or down, are lifted and placed instead. They still
    // get a hop pattern (climbing counted) so they can keep pace with the hopping tokens of their group
    let style = setting("movement-style");
    let aloft = false;
    if (style === STYLE.STEP) {
        const sum = (measure) => animated.reduce((total, s) => total + measure(s.from, s.to), 0);
        aloft = segments.some(({ to }) => AERIAL_ACTIONS.has(to.action)) || (sum(verticalLength) > sum(horizontalLength));
        for (const segment of animated) {
            segment.spaces = horizontalSpaces(document, segment.from, segment.to);
            if (aloft) segment.spaces = Math.max(segment.spaces, Math.round(verticalLength(segment.from, segment.to)));
        }
        if (aloft) style = STYLE.LIFT;
    }
    return { token, style, aloft, segments, animated, size: hopSize(document), profile: null, beat: null };
}

/** Length of a plan's animated segments, and the same weighted by their slowdowns. */
const planLength = (plan) => plan.animated.reduce((total, s) => total + s.length, 0);
const planWeight = (plan) => plan.animated.reduce((total, s) => total + (s.length * s.slowdown), 0);

/** The hop pattern of a plan for the shared hop timing. */
const hopPattern = ({ size, animated }) => ({ size, parts: animated });

// ─── Timing ────────────────────────────────────────────────

/**
 * Group Speed: make all tokens of a group move at one speed. Standard ignores slowdowns, Slowest and Fastest use the
 * largest or smallest average slowdown (weight / length) of the group. Every member then uses that slowdown on all of
 * its animated segments; instant segments stay instant.
 */
function applyGroupSpeed(plans) {
    const mode = setting("group-speed");
    if ((plans.length < 2) || (mode === GROUP_SPEED.INDIVIDUAL)) return;
    const slowdowns = plans.map(plan => planWeight(plan) / planLength(plan));
    let slowdown = 1;
    if (mode === GROUP_SPEED.SLOWEST) slowdown = Math.max(...slowdowns);
    else if (mode === GROUP_SPEED.FASTEST) slowdown = Math.min(...slowdowns);
    for (const plan of plans) {
        plan.groupSlowdown = slowdown;
        for (const segment of plan.animated) segment.slowdown = slowdown;
    }
}

/** Give a plan its velocity profile, optionally stretched or compressed to a duration (ms). */
function setProfile(plan, duration) {
    plan.total = planWeight(plan);
    plan.profile = createProfile(plan.total, planLength(plan), {
        acceleration: setting("acceleration"),
        topSpeed: setting("top-speed")
    });
    if (duration !== undefined) plan.profile.duration = duration;
}

/**
 * Plan all tokens moved by one update operation together (e.g. several tokens dragged at once), so they share one
 * clock. The maximum duration speeds up all of them alike instead of each on its own.
 * - Step: all hopping tokens use the same beat and stride, so they hop in rhythm.
 * - Glide and Lift & Place: all profiles share one time scale, set by the slowest token.
 */
function planOperation(plans) {
    applyGroupSpeed(plans);
    const maxDuration = setting("max-duration") * 1000;

    // Step: one hop timing for all hopping tokens. If the longest movement can't hop, they are all lifted and placed.
    // Flying tokens moved with them count too, so the beat fits the maximum duration for the whole group
    const steppers = plans.filter(plan => plan.style === STYLE.STEP);
    const timing = steppers.length ? createStepTiming(plans.map(hopPattern), {
        hopDuration: setting("hop-duration"),
        maxDuration
    }) : null;
    if (timing) {
        for (const plan of plans) {
            // Flying tokens take as long as hopping their path would, so the group arrives together, and bob to the
            // beat. With Reduced Motion every token glides like that, without lift and bob
            if (plan.aloft || setting("reduced-motion")) {
                setProfile(plan, countBeats(hopPattern(plan), timing.stride) * timing.beat);
                plan.beat = timing.beat * (plan.groupSlowdown ?? 1);
            }
            else for (const segment of plan.animated) segment.hops = planHops(plan, segment, timing);
        }
    }

    // Glide and Lift & Place: one time scale for all profiles
    else {
        for (const plan of plans) {
            if (plan.style === STYLE.STEP) plan.style = STYLE.LIFT;
            setProfile(plan);
        }
        const longest = Math.max(...plans.map(plan => plan.profile.duration));
        if ((maxDuration > 0) && (longest > maxDuration)) {
            for (const plan of plans) plan.profile.duration *= maxDuration / longest;
        }
    }

    if (setting("reduced-motion")) for (const plan of plans) plan.style = STYLE.GLIDE;
}

// ─── Hops ──────────────────────────────────────────────────

/**
 * Step: the hops of one segment, each with the position it lands on (null for the last one, which lands on the
 * segment's end), the share of the segment covered by then and its duration. The hops land on grid spaces, or on the
 * straight line on gridless scenes and where going through the grid spaces would cut a wall corner. Both take equally
 * long.
 * @returns {{position: object|null, progress: number, duration: number}[]}
 */
function planHops({ token, size }, { from, to, spaces, slowdown }, { beat, stride }) {
    const hops = cutHops(spaces, size, stride);
    const ends = hops.slice(0, -1).map(({ end }) => end);
    let positions = canvas.grid.isGridless ? null : gridPositions(token.document, from, to, ends);
    if (!positions || hitsWall(token, from, to, positions)) positions = linePositions(from, to, ends, spaces);
    return hops.map(({ end, beats }, i) => ({
        position: positions[i] ?? null,
        progress: end / spaces,
        duration: beats * beat * slowdown
    }));
}

/** Elevation at a share of a segment. */
const elevationAt = (from, to, share) => from.elevation + (((to.elevation ?? from.elevation) - from.elevation) * share);

/** Positions on the grid spaces of the direct path. They are relative to the segment's end, which is snapped. */
function gridPositions(document, from, to, ends) {
    const spaces = pathSpaces(document, from, to);
    const { x, y } = canvas.grid.getCenterPoint(spaces.at(-1));
    return ends.map(k => {
        const center = canvas.grid.getCenterPoint(spaces[k]);
        return {
            x: Math.round(to.x + center.x - x),
            y: Math.round(to.y + center.y - y),
            elevation: elevationAt(from, to, k / (spaces.length - 1))
        };
    });
}

/** Evenly spread positions on the straight line, which is the line the movement was validated along. */
const linePositions = (from, to, ends, spaces) => ends.map(k => ({
    x: Math.round(from.x + ((to.x - from.x) * k / spaces)),
    y: Math.round(from.y + ((to.y - from.y) * k / spaces)),
    elevation: elevationAt(from, to, k / spaces)
}));

/** Would hopping through these positions cross a wall? */
function hitsWall(token, from, to, positions) {
    if (!positions.length) return false;
    let origin = token.document.getMovementOrigin(from);
    for (const position of [...positions, to]) {
        const destination = token.document.getMovementOrigin({ ...from, ...position });
        if (token.checkCollision(destination, { origin, type: "move", mode: "any" })) return true;
        origin = destination;
    }
    return false;
}

// ─── Plans ─────────────────────────────────────────────────

/** The plans of all tokens moved by an update operation, by token ID. Every token's `_onUpdate` gets the same object. */
function getOperationPlans(token, options) {
    const key = options._movement;
    let plans = operationPlans.get(key);
    if (plans) return plans;
    plans = new Map();
    const tokens = token.document.parent?.tokens;
    for (const [id, movement] of Object.entries(key)) {
        const member = (id === token.document.id) ? token : tokens?.get(id)?.object;
        const plan = member ? analyzeMovement(member, movement, options) : null;
        if (plan) plans.set(id, plan);
    }
    if (plans.size) planOperation([...plans.values()]);
    operationPlans.set(key, plans);
    return plans;
}

/**
 * Get the plan for a token's movement.
 * @returns {object|null}    The plan, or null if the movement should animate as usual
 */
export function createPlan(token, movement, options, userId) {
    const plan = getOperationPlans(token, options).get(token.document.id);
    if (!plan) return null;

    // The dragging user saw the preview lifted, so the token starts lifted on their screen. Not when a stopped drag
    // continues or the token is still finishing another movement: then it was already set down
    plan.startLifted = (plan.style !== STYLE.GLIDE) && (movement.method === "dragging") && (userId === game.user.id)
        && !movement.chain?.length && !token.movementAnimationPromise && (liftHeight() > 0);
    plan.cursor = { ...movement.origin };
    plan.segmentIndex = 0;
    plan.consumed = 0;
    return plan;
}
