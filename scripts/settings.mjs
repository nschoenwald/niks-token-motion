/** Settings: registration, cached access and the additions to the settings window. */

export const MODULE_ID = "niks-token-motion";

/** Movement styles. */
export const STYLE = {
    DEFAULT: "default",
    GLIDE: "glide",
    LIFT: "lift",
    STEP: "step"
};

/** Which movements use the movement style. */
export const APPLY_TO = {
    DRAGGING: "dragging",
    NO_KEYBOARD: "no-keyboard",
    ALL: "all"
};

/** How fast tokens moved together move. */
export const GROUP_SPEED = {
    STANDARD: "standard",
    INDIVIDUAL: "individual",
    SLOWEST: "slowest",
    FASTEST: "fastest"
};

/** Token Warp's module id and the settings of it this module overrides. */
const TOKEN_WARP_ID = "tokenwarp";
const TOKEN_WARP_SPEED_SETTING = `${TOKEN_WARP_ID}.defaultTokenAnimationSpeed`;

/** All settings in display order: key, language key, and the registration data that differs. */
const SETTINGS = [
    ["movement-style", "MovementStyle", {
        type: String,
        default: STYLE.STEP,
        choices: { [STYLE.STEP]: "Step", [STYLE.LIFT]: "Lift", [STYLE.GLIDE]: "Glide", [STYLE.DEFAULT]: "Default" }
    }],
    ["apply-to", "ApplyTo", {
        type: String,
        default: APPLY_TO.NO_KEYBOARD,
        choices: { [APPLY_TO.DRAGGING]: "Dragging", [APPLY_TO.NO_KEYBOARD]: "NoKeyboard", [APPLY_TO.ALL]: "All" }
    }],
    ["top-speed", "TopSpeed", { type: Number, default: 24, range: { min: 4, max: 60, step: 1 } }],
    ["acceleration", "Acceleration", { type: Number, default: 40, range: { min: 10, max: 200, step: 5 } }],
    ["max-duration", "MaxDuration", { type: Number, default: 3, range: { min: 0, max: 10, step: 0.5 } }],
    ["hop-duration", "HopDuration", { type: Number, default: 220, range: { min: 120, max: 500, step: 10 } }],
    ["lift-height", "LiftHeight", { type: Number, default: 8, range: { min: 0, max: 20, step: 1 } }],
    ["shadow", "Shadow", { type: Boolean, default: true }],
    ["terrain", "Terrain", { type: Boolean, default: true }],
    ["group-speed", "GroupSpeed", {
        type: String,
        default: GROUP_SPEED.STANDARD,
        choices: {
            [GROUP_SPEED.STANDARD]: "Standard",
            [GROUP_SPEED.SLOWEST]: "Slowest",
            [GROUP_SPEED.FASTEST]: "Fastest",
            [GROUP_SPEED.INDIVIDUAL]: "Individual"
        }
    }],
    ["preview-smoothing", "PreviewSmoothing", {
        scope: "client",
        type: String,
        default: "snappy",
        choices: { off: "Off", snappy: "Snappy", smooth: "Smooth" }
    }],
    ["reduced-motion", "ReducedMotion", { scope: "client", type: Boolean, default: false }]
];

/**
 * Setting values, because the lift and preview code reads them for every token on every frame. In V14 each
 * `game.settings.get` scans the world's settings or builds a new Setting document. Cleared whenever one changes.
 * @type {Map<string, any>}
 */
const settingCache = new Map();

export function setting(key) {
    if (!settingCache.has(key)) settingCache.set(key, game.settings.get(MODULE_ID, key));
    return settingCache.get(key);
}

/** Lift height as a fraction of the token size; 0 turns the lift visuals off. */
export const liftHeight = () => (setting("reduced-motion") ? 0 : setting("lift-height") / 100);

/** Is Token Warp active? */
export const tokenWarpActive = () => !!game.modules.get(TOKEN_WARP_ID)?.active;

export function registerSettings() {
    for (const [key, label, { choices, ...data }] of SETTINGS) {
        const prefix = `NTM.Settings.${label}`;
        const config = { scope: "world", config: true, name: `${prefix}.Name`, hint: `${prefix}.Hint`, ...data };
        if (choices) {
            config.choices = Object.fromEntries(Object.entries(choices).map(([value, name]) => [value, `${prefix}.${name}`]));
        }
        game.settings.register(MODULE_ID, key, config);
    }

    const invalidate = (key) => {
        if (key?.startsWith(`${MODULE_ID}.`)) settingCache.clear();
    };
    Hooks.on("clientSettingChanged", invalidate);
    for (const hook of ["createSetting", "updateSetting", "deleteSetting"]) Hooks.on(hook, doc => invalidate(doc.key));

    Hooks.on("renderSettingsConfig", addResetButton);
    Hooks.on("renderSettingsConfig", addTokenWarpNote);
}

/**
 * Add a "Reset to Defaults" button to this module's section of the settings window. Like core's Reset Defaults, it
 * only fills in the form; the values are saved with Save Changes. Players only see (and reset) the client settings.
 */
function addResetButton(application, element) {
    const section = element.querySelector(`section[data-category="${MODULE_ID}"]`);
    if (!section || section.querySelector(".ntm-reset-defaults")) return;

    const group = document.createElement("div");
    group.className = "form-group ntm-reset-defaults";
    group.innerHTML = `
        <label>${game.i18n.localize("NTM.Settings.Reset.Name")}</label>
        <div class="form-fields">
            <button type="button">
                <i class="fa-solid fa-arrow-rotate-left" inert></i>
                <span>${game.i18n.localize("NTM.Settings.Reset.Button")}</span>
            </button>
        </div>
        <p class="hint">${game.i18n.localize("NTM.Settings.Reset.Hint")}</p>`;
    group.querySelector("button").addEventListener("click", () => {
        const form = application.form;
        for (const [key, config] of game.settings.settings.entries()) {
            if ((config.namespace !== MODULE_ID) || !config.config) continue;
            const input = form[key];
            if (!input) continue;
            if (input.type === "checkbox") input.checked = config.default;
            else input.value = config.default;
            input.dispatchEvent(new Event("change"));
        }
        ui.notifications.info("NTM.Settings.Reset.Info", { localize: true });
    });
    section.append(group);
}

/**
 * Tell GMs in Token Warp's settings that its animation speed is overridden while a movement style other than Foundry
 * default is selected (Token Warp's per-actor speed overrides are too, see README).
 */
function addTokenWarpNote(application, element) {
    if (!tokenWarpActive() || (setting("movement-style") === STYLE.DEFAULT)) return;
    const input = element.querySelector(`[name="${TOKEN_WARP_SPEED_SETTING}"]`);
    const group = input?.closest(".form-group");
    if (!group || group.querySelector(".ntm-token-warp-note")) return;
    const note = document.createElement("p");
    note.className = "hint ntm-token-warp-note";
    note.textContent = game.i18n.localize("NTM.TokenWarp.SpeedOverridden");
    group.append(note);
}
