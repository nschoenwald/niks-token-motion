/**
 * Nik's Token Motion
 *
 * Makes token movement feel smooth and responsive. Movement styles:
 * - Glide: one acceleration / deceleration profile over the whole movement path instead of a constant speed per
 *   segment. Short moves start and stop softly, long moves reach a higher top speed and can be capped.
 * - Lift & Place: like Glide, but the token is lifted off the table, carried and set down like a chess piece.
 * - Step: the token hops one grid space at a time like a miniature: lift, carry, set down, short rest. Larger tokens
 *   hop their own size (a 2×2 token two spaces) in as many beats, so they keep the rhythm. On gridless scenes the
 *   hops are about one grid size (or the token's size) long, evenly spread along the path.
 * The lift is visual only (mesh scale, offset and a shadow); the token's elevation never changes.
 * The drag preview glides toward its grid space instead of jumping there, and is lifted while dragged.
 *
 * This file patches Token. The rest: settings.mjs, timing.mjs (math, no Foundry APIs), plan.mjs (what a movement will
 * look like), animate.mjs (plays the plan) and visuals.mjs (lift, shadow, drag preview).
 */

import { MODULE_ID, registerSettings } from "./settings.mjs";
import { animateWrapper, onUpdateWrapper, stopAnimationWrapper } from "./animate.mjs";
import { destroyShadow, refreshMeshSizeAndScaleWrapper, refreshPositionWrapper } from "./visuals.mjs";

const log = (...args) => console.log(`${MODULE_ID} |`, ...args);

/**
 * Wrap a Token method, with libWrapper if it is active.
 * @param {string} method              The method name
 * @param {Function} wrapperFn         The wrapper (wrapped, ...args)
 * @param {boolean} [configured]       Wrap the configured Token class (e.g. dnd5e's Token5e) instead of core's Token,
 *                                     so the wrapper runs after the subclass's own changes
 */
function wrapTokenMethod(method, wrapperFn, configured = false) {
    const path = configured ? "CONFIG.Token.objectClass" : "foundry.canvas.placeables.Token";
    if (game.modules.get("lib-wrapper")?.active) {
        try {
            libWrapper.register(MODULE_ID, `${path}.prototype.${method}`, wrapperFn, "WRAPPER");
            return;
        } catch (e) {
            log(`libWrapper registration of Token#${method} failed, using manual patch:`, e);
        }
    }

    // Manual patch fallback
    const proto = (configured ? CONFIG.Token.objectClass : foundry.canvas.placeables.Token).prototype;
    const original = proto[method];
    proto[method] = function (...args) {
        return wrapperFn.call(this, original.bind(this), ...args);
    };
}

Hooks.once("init", () => {
    log("Initializing");
    registerSettings();
    wrapTokenMethod("_onUpdate", onUpdateWrapper);
    wrapTokenMethod("animate", animateWrapper);
    wrapTokenMethod("stopAnimation", stopAnimationWrapper);
    Hooks.on("destroyToken", destroyShadow);
});

// The mesh refreshes are wrapped on the configured Token class once every package has set it in init: dnd5e's
// Token5e scales the mesh after calling super, and the lift must be applied on top of that
Hooks.once("setup", () => {
    wrapTokenMethod("_refreshPosition", refreshPositionWrapper, true);
    wrapTokenMethod("_refreshMeshSizeAndScale", refreshMeshSizeAndScaleWrapper, true);
});
