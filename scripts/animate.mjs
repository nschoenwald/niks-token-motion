/** Plays back a movement plan through core's movement animation calls. */

import { STYLE } from "./settings.mjs";
import { createPlan, segmentLength } from "./plan.mjs";
import { flightBob, hopLift, hopProgress, placeLift } from "./timing.mjs";
import { isLifted, resetLift, setLift } from "./visuals.mjs";

/** Distance (px) within which two positions count as the same: core shifts some by 1 px for auto-rotation. */
const POSITION_TOLERANCE = 2;

/** Plans of the tokens whose movement animation is being dispatched right now. */
const plans = new WeakMap();

/**
 * Token#_onUpdate: core dispatches all movement animation segments synchronously from here, so the plan is only
 * visible to Token#animate for the duration of this call.
 */
export function onUpdateWrapper(wrapped, changed, options, userId) {
    const movement = options._movement?.[this.document.id];
    if (!movement) return wrapped(changed, options, userId);
    const plan = createPlan(this, movement, options, userId);

    // Lifted from the start, also while the token still turns in place (auto-rotate)
    if (plan?.startLifted) setLift(this, 1);

    if (plan) plans.set(this, plan);
    let result;
    try {
        result = wrapped(changed, options, userId);
    } finally {
        plans.delete(this);
    }

    // Put the token down once its movement animation chain is done (unless another movement was chained to it)
    if (isLifted(this) || (plan && (plan.style !== STYLE.GLIDE))) {
        const promise = this.movementAnimationPromise;
        if (!promise) resetLift(this);
        else promise.finally(() => {
            if (!this.destroyed && !this.movementAnimationPromise) resetLift(this);
        });
    }
    return result;
}

/** Token#animate: play movement segments of a planned movement from the plan; everything else passes through. */
export function animateWrapper(wrapped, to, options = {}) {
    const plan = plans.get(this);
    const isMovement = (options.name === this.movementAnimationName)
        && foundry.documents.TokenDocument.MOVEMENT_FIELDS.some(k => k in to);
    if (!plan || !isMovement) return wrapped(to, options);

    // Core splits planned segments at region boundaries, so several calls can belong to one segment
    const from = plan.cursor;
    plan.cursor = { ...from, ...to };
    const segment = plan.segments[plan.segmentIndex];
    if (!segment) {
        const arrived = segmentLength(from, plan.cursor) * canvas.dimensions.size <= POSITION_TOLERANCE * Math.SQRT2;
        return wrapped(to, arrived ? { ...options, duration: 0 } : options);
    }
    const reached = reachesWaypoint(plan.cursor, segment.to);
    if (reached) plan.segmentIndex++;
    if (!segment.slowdown) return wrapped(to, { ...options, duration: 0 });
    if (plan.style === STYLE.STEP) return animateStep(this, wrapped, plan, segment, to, options, reached);
    return animateGlide(this, wrapped, plan, to, options, segmentLength(from, plan.cursor) * segment.slowdown);
}

/** Is the position the same as the waypoint? */
const reachesWaypoint = (position, waypoint) => (Math.abs(position.x - waypoint.x) <= POSITION_TOLERANCE)
    && (Math.abs(position.y - waypoint.y) <= POSITION_TOLERANCE)
    && ["elevation", "width", "height", "depth"].every(k => Math.abs((position[k] ?? 0) - (waypoint[k] ?? 0)) < 1e-3)
    && ["shape", "level"].every(k => position[k] === waypoint[k]);

/**
 * Glide and Lift & Place: give each call the slice of the plan's profile it covers. Its duration is the profile time
 * between its start and end weight; its easing maps local progress onto the profile, so the chained calls together
 * accelerate and decelerate once.
 */
function animateGlide(token, wrapped, plan, to, options, weight) {
    const start = plan.consumed;
    const end = plan.segmentIndex >= plan.segments.length ? plan.total : Math.min(start + weight, plan.total);
    plan.consumed = end;
    const span = end - start;
    if (span < 1e-9) return wrapped(to, { ...options, duration: 0 });

    const { profile, startLifted, beat } = plan;
    const startTime = profile.timeAt(start);
    const duration = profile.timeAt(end) - startTime;
    const easing = pt => (pt >= 1 ? 1 : (profile.distanceAt(startTime + (pt * duration)) - start) / span);
    if (plan.style === STYLE.GLIDE) return wrapped(to, { ...options, duration, easing });
    const ontick = (elapsedMS, animation) => {
        const time = startTime + Math.min(animation.time, duration);
        const lift = placeLift(time, profile.duration, startLifted);
        setLift(token, beat && (lift > 0) ? lift * flightBob(time / beat) : lift);
    };
    return wrapped(to, { ...options, duration, easing, ontick });
}

/**
 * Step: chain the segment's planned hops one after the other. A call that ends inside the segment (at a region
 * boundary) plays the hops up to and including the one that crosses its end; the following call plays the rest.
 */
function animateStep(token, wrapped, plan, segment, to, options, reached) {
    const tolerance = POSITION_TOLERANCE * Math.SQRT2 / canvas.dimensions.size;
    const progress = reached ? Infinity : (segmentLength(segment.from, plan.cursor) - tolerance) / segment.length;
    let promise;
    while (segment.hops.length && ((segment.progress ?? 0) < progress)) {
        const { position, progress: hopEnd, duration } = segment.hops.shift();
        segment.progress = hopEnd;
        segment.position = position ?? (reached ? to : positionOf(segment.to));
        const startLifted = plan.startLifted;
        plan.startLifted = false;
        const ontick = (elapsedMS, animation) => setLift(token, hopLift(Math.min(animation.time / duration, 1), startLifted));
        promise = wrapped(segment.position, { ...options, duration, easing: hopProgress, ontick });
    }

    // An earlier hop already covered this part of the segment
    return promise ?? wrapped(reached ? to : (segment.position ?? positionOf(segment.from)), { ...options, duration: 0 });
}

/** The movement fields of a waypoint. */
const positionOf = (waypoint) => Object.fromEntries(foundry.documents.TokenDocument.MOVEMENT_FIELDS
    .filter(k => waypoint[k] !== undefined).map(k => [k, waypoint[k]]));

/** Token#stopAnimation: a stopped movement puts the token down. */
export function stopAnimationWrapper(wrapped, ...args) {
    const result = wrapped(...args);
    resetLift(this);
    return result;
}
