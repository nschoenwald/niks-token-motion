/**
 * Lift, shadow and drag preview: draws token images at their lifted and smoothed position. Visual only; document
 * data, elevation and vision are never touched.
 */

import { MODULE_ID, STYLE, liftHeight, setting } from "./settings.mjs";

/** Time constant (ms) of the drag preview smoothing per setting value; missing = no smoothing. */
const PREVIEW_TAU = {
    snappy: 35,
    smooth: 70
};

/** Distance (px) below which the smoothed drag preview snaps onto its target. */
const PREVIEW_SNAP_DISTANCE = 0.5;

/** Time constant (ms) of the drag preview lifting up. */
const PREVIEW_LIFT_TAU = 45;

/** Upward offset of a lifted token, in grid sizes per unit of lift height. */
const LIFT_RISE = 0.6;

/**
 * Shadow of a lifted token: opacity at full lift and offset to the bottom right (token sizes per unit of lift height).
 * The shadow is as big as the token, so the offset must be large enough for it to show beside the token.
 */
const SHADOW_ALPHA = 0.6;
const SHADOW_OFFSET = { x: 1.25, y: 1.75 };

/** Radius the shared shadow shape is drawn at; shadows are scaled to their token. */
const SHADOW_RADIUS = 100;

/** Smoothing state of drag preview tokens. */
const previewStates = new WeakMap();

/** Lift state of tokens: lift value, unlifted mesh scale and shadow. */
const lifts = new WeakMap();

// ─── Shadow ────────────────────────────────────────────────

/** The shape all shadows share, so lifting a token doesn't build new geometry. */
let shadowGeometry = null;

/** Create the soft shadow of a token: stacked circles, below the token mesh in the primary group. */
function createShadow(token) {
    const { PrimaryGraphics } = foundry.canvas.primary;
    const name = `${token.objectId}.${MODULE_ID}.shadow`;
    const shadow = new PrimaryGraphics(shadowGeometry ? { name, geometry: shadowGeometry } : { name });
    if (!shadowGeometry) {
        for (let i = 0; i < 8; i++) {
            shadow.beginFill(0x000000, 0.2);
            shadow.drawCircle(0, 0, SHADOW_RADIUS * (1 - (i * 0.05)));
            shadow.endFill();
        }
        shadowGeometry = shadow.geometry;
        shadowGeometry.refCount++; // Keep it when the last shadow is destroyed
    }
    shadow.eventMode = "none";
    canvas.primary.addChild(shadow);
    return shadow;
}

/** Remove a token's shadow. It lives in the primary group, not in the token. */
export function destroyShadow(token) {
    const state = lifts.get(token);
    if (!state?.shadow) return;
    if (!state.shadow.destroyed) state.shadow.destroy();
    state.shadow = null;
}

/** Show, place or hide a token's shadow for its current lift. (x, y) is the token's center on the table. */
function updateShadow(token, state, x, y) {
    const height = liftHeight();
    const lift = state.value;
    const mesh = token.mesh;
    if (!setting("shadow") || !(height > 0) || !(lift > 0.001) || !mesh.visible) {
        if (state.shadow) state.shadow.visible = false;
        return;
    }
    if (!state.shadow || state.shadow.destroyed) state.shadow = createShadow(token);
    const shadow = state.shadow;
    const { width, height: depth } = token.document.getSize();
    const scale = (1 + (0.12 * lift)) / (2 * SHADOW_RADIUS);
    shadow.visible = true;
    shadow.position.set(x + (SHADOW_OFFSET.x * height * lift * width), y + (SHADOW_OFFSET.y * height * lift * depth));
    shadow.scale.set(width * scale, depth * scale);
    shadow.alpha = SHADOW_ALPHA * lift * mesh.alpha;
    shadow.elevation = mesh.elevation;
    shadow.sortLayer = mesh.sortLayer;
    shadow.sort = mesh.sort - 0.5;
}

// ─── Lift ──────────────────────────────────────────────────

/** Get or create the lift state of a token. The mesh is unlifted when the state is created. */
function liftState(token) {
    let state = lifts.get(token);
    if (!state && token.mesh) {
        state = { value: 0, scaleX: token.mesh.scale.x, scaleY: token.mesh.scale.y, shadow: null };
        lifts.set(token, state);
    }
    return state;
}

export const isLifted = (token) => lifts.has(token);

/**
 * Set a token's lift. It is drawn with the token's next position refresh, which core runs once per frame after the
 * animations. Core doesn't request one while a hop rests, because the position doesn't change.
 */
export function setLift(token, value) {
    if (!(liftHeight() > 0) && !lifts.has(token)) return;
    const state = liftState(token);
    if (!state || (state.value === value)) return;
    state.value = value;
    token.renderFlags.set({ refreshPosition: true });
}

/** Put a token back down: unlifted mesh, no shadow. */
export function resetLift(token) {
    const state = lifts.get(token);
    if (!state) return;
    destroyShadow(token);
    lifts.delete(token);
    if (!token.mesh || token.mesh.destroyed) return;
    token.mesh.scale.set(state.scaleX, state.scaleY);
    token.renderFlags.set({ refreshPosition: true });
}

/**
 * Draw a token's mesh at its lifted (and, for drag previews, smoothed) position and scale. Core sets the mesh, which
 * is not a child of the token container, from the document in its refresh methods; this runs after them.
 */
function applyMeshTransform(token) {
    const mesh = token.mesh;
    if (!mesh || mesh.destroyed) return;
    let { x, y } = token.center;
    const preview = previewStates.get(token);
    if (preview) {
        x += preview.x - token.document.x;
        y += preview.y - token.document.y;
        token.position.set(preview.x, preview.y); // Border, nameplate and bars
    }
    const state = lifts.get(token);
    const lift = state?.value ?? 0;
    const height = liftHeight();
    mesh.position.set(x, y - (Math.max(lift, 0) * height * LIFT_RISE * canvas.dimensions.size));
    if (!state) return;
    const scale = 1 + (height * lift);
    mesh.scale.set(state.scaleX * scale, state.scaleY * scale);
    updateShadow(token, state, x, y);
}

// ─── Drag Preview ──────────────────────────────────────────

/** Is the drag preview lifted while dragging? */
const previewLiftEnabled = () => (setting("movement-style") !== STYLE.DEFAULT) && (liftHeight() > 0);

/**
 * Move a preview token's smoothed position toward its document position and its lift toward its target every frame,
 * until both have arrived.
 */
function startPreviewTicker(token, state) {
    const ticker = canvas.app.ticker;
    const stop = () => {
        ticker.remove(step);
        state.ticking = false;
    };
    function step() {
        if (token.destroyed) return stop();
        const tau = PREVIEW_TAU[setting("preview-smoothing")];
        const k = tau ? 1 - Math.exp(-ticker.deltaMS / tau) : 1;
        state.x += (token.document.x - state.x) * k;
        state.y += (token.document.y - state.y) * k;
        const arrived = Math.hypot(token.document.x - state.x, token.document.y - state.y) < PREVIEW_SNAP_DISTANCE;
        if (arrived) {
            state.x = token.document.x;
            state.y = token.document.y;
        }

        // Once dragged, the preview stays lifted until it is removed: after the drop it is still shown until the
        // move arrives from the server, and the token then starts lifted. Other previews (Token Config) never lift
        state.dragged ||= !!token.layer?._draggedToken;
        const target = previewLiftEnabled() && state.dragged ? 1 : 0;
        const lift = (target || lifts.has(token)) ? liftState(token) : null;
        let settled = true;
        if (lift) {
            lift.value += (target - lift.value) * (1 - Math.exp(-ticker.deltaMS / PREVIEW_LIFT_TAU));
            settled = Math.abs(target - lift.value) < 0.002;
            if (settled) lift.value = target;
        }
        applyMeshTransform(token);
        if (arrived && settled) stop();
    }
    state.ticking = true;
    ticker.add(step, undefined, PIXI.UPDATE_PRIORITY.OBJECTS);
}

/** Drag previews: start smoothing and lifting on their first refresh, then keep the ticker running while they move. */
function updatePreview(token) {
    let state = previewStates.get(token);
    if (!state) {
        if (!PREVIEW_TAU[setting("preview-smoothing")] && !previewLiftEnabled()) return;

        // First refresh: the preview starts where its original token is
        state = { x: token.document.x, y: token.document.y, dragged: false, ticking: false };
        previewStates.set(token, state);
    }
    applyMeshTransform(token);
    if (!state.ticking) startPreviewTicker(token, state);
}

// ─── Refresh Wrappers ──────────────────────────────────────

/** Token#_refreshPosition: redraw drag previews and lifted tokens at their smoothed / lifted position. */
export function refreshPositionWrapper(wrapped, ...args) {
    const result = wrapped(...args);
    if (this.isPreview) updatePreview(this);
    else if (lifts.has(this)) applyMeshTransform(this);
    return result;
}

/** Token#_refreshMeshSizeAndScale: remember the unlifted scale core just set, then apply the lift on top. */
export function refreshMeshSizeAndScaleWrapper(wrapped, ...args) {
    const result = wrapped(...args);
    const state = lifts.get(this);
    if (state && this.mesh) {
        state.scaleX = this.mesh.scale.x;
        state.scaleY = this.mesh.scale.y;
        applyMeshTransform(this);
    }
    return result;
}
