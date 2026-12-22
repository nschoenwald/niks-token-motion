/** The few Foundry APIs the planning and animation code uses, on a square grid with 100 px, 5 ft spaces. */

const SIZE = 100;

class TerrainData {
    constructor(difficulty) {
        this.difficulty = difficulty;
    }
}

export const settings = {};
export function resetSettings(changes = {}) {
    Object.assign(settings, {
        "movement-style": "step", "apply-to": "no-keyboard", "top-speed": 24, "acceleration": 40, "max-duration": 3,
        "hop-duration": 220, "lift-height": 8, "shadow": true, "terrain": true, "group-speed": "standard",
        "preview-smoothing": "snappy", "reduced-motion": false
    }, changes);
    hooks.clientSettingChanged?.("niks-token-motion.any");
}

const hooks = {};
const actions = { walk: {}, fly: {}, crawl: { speedMultiplier: 0.5 }, blink: { speedMultiplier: Infinity } };
const offset = ({ x, y }) => ({ i: Math.floor(y / SIZE), j: Math.floor(x / SIZE) });

Object.assign(globalThis, {
    Hooks: { on: (name, fn) => { hooks[name] = fn; }, once() {} },
    game: { user: { id: "me" }, modules: { get() {} }, settings: { register() {}, get: (id, key) => settings[key] } },
    CONFIG: { Token: { movement: {
        defaultSpeed: 6,
        actions: Object.fromEntries(Object.entries(actions).map(([k, v]) => [k, { getAnimationOptions: () => v }]))
    } } },
    foundry: {
        data: { TerrainData },
        documents: { TokenDocument: {
            MOVEMENT_FIELDS: ["x", "y", "elevation", "width", "height", "depth", "shape", "level"]
        } }
    },
    canvas: {
        dimensions: { size: SIZE, distancePixels: SIZE / 5 },
        grid: {
            isGridless: false,
            getOffset: offset,
            getCenterPoint: ({ i, j }) => ({ x: (j + 0.5) * SIZE, y: (i + 0.5) * SIZE }),
            getDirectPath([from, to]) {
                const a = offset(from);
                const b = offset(to);
                const n = Math.max(Math.abs(b.i - a.i), Math.abs(b.j - a.j));
                return Array.from({ length: n + 1 }, (_, k) => ({
                    i: Math.round(a.i + ((b.i - a.i) * k / (n || 1))),
                    j: Math.round(a.j + ((b.j - a.j) * k / (n || 1)))
                }));
            }
        }
    }
});

export const terrain = (difficulty) => new TerrainData(difficulty);

/** A waypoint in grid spaces. */
export const at = (x, y = 0, data = {}) => ({
    x: x * SIZE, y: y * SIZE, elevation: 0, width: 1, height: 1, depth: 1, shape: 4, level: "a", action: "walk", ...data
});

const { registerSettings } = await import("../scripts/settings.mjs");
const { onUpdateWrapper, animateWrapper } = await import("../scripts/animate.mjs");
registerSettings();
resetSettings();

/**
 * Move tokens in one operation and record the animation calls that reach core.
 * @param {{path: object[], calls?: object[], blocked?: Function, chain?: string[], busy?: boolean, turn?: boolean}[]} moves
 *     `path`: origin and waypoints. `calls`: what core animates, if it splits the path differently
 */
export function move(...moves) {
    const _movement = {};
    const collection = new Map();
    const tokens = moves.map(({ path, blocked, chain = [], busy = false }, i) => {
        const [origin, ...waypoints] = path;
        const center = ({ x, y, elevation, width = origin.width, height = origin.height }) => (
            { x: x + (width * SIZE / 2), y: y + (height * SIZE / 2), elevation });
        const document = {
            id: `t${i}`, width: origin.width, height: origin.height, getCenterPoint: center, getMovementOrigin: center,
            parent: { tokens: collection }
        };
        const token = {
            document, movementAnimationName: "move", movementAnimationPromise: busy ? Promise.resolve() : null,
            checkCollision: (to, { origin: from }) => !!blocked?.(from, to),
            mesh: { scale: { x: 1, y: 1, set() {} } }, renderFlags: { set() { token.refreshes++; } }, refreshes: 0
        };
        _movement[document.id] = { origin, method: "dragging", chain, passed: { waypoints } };
        collection.set(document.id, { object: token });
        return token;
    });
    return tokens.map((token, i) => {
        const played = [];
        let refreshesBeforeDispatch;
        onUpdateWrapper.call(token, () => {
            refreshesBeforeDispatch = token.refreshes;
            for (const to of moves[i].calls ?? moves[i].path.slice(1)) {
                const before = played.length;
                animateWrapper.call(token, (position, options) => { played.push({ position, ...options }); }, to, { name: "move" });
                played.at(-1).endsCall = true;
                if (played.length === before) throw new Error("A call didn't reach core");
            }
        }, {}, { _movement }, "me");
        return {
            played,
            hops: played.filter(p => p.duration > 0),
            total: played.reduce((sum, p) => sum + p.duration, 0),
            end: played.at(-1).position,
            liftedBeforeDispatch: refreshesBeforeDispatch > 0
        };
    });
}
