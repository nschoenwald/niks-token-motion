# Nik's Token Motion

[![Latest Downloads](https://img.shields.io/github/downloads/nschoenwald/niks-token-motion/latest/module.zip?label=latest%20downloads)](https://github.com/nschoenwald/niks-token-motion/releases/latest)
[![Total Downloads](https://img.shields.io/github/downloads/nschoenwald/niks-token-motion/module.zip?label=total%20downloads)](https://github.com/nschoenwald/niks-token-motion/releases)

A FoundryVTT module that makes token movement feel smooth and tactile. Tokens speed up and slow down along their whole
path instead of moving at one constant speed, long moves no longer crawl across the map, and tokens can be lifted and
set down like chess pieces or hop square by square like miniatures on a table.

---

## Compatibility

- **Foundry VTT**: V14 (14.371 or newer)
- **System**: System-agnostic (works with any game system)
- **Recommended**: [libWrapper](https://foundryvtt.com/packages/lib-wrapper)
- **Languages**: English, German, French (thanks Kameleau)

---

## Features

### Movement styles

Pick one for the world with **Movement Style**:

| Style | What you see |
|---|---|
| **Step** (default) | The token hops one grid space at a time like a miniature: lift, carry, set down, short rest, next space. Larger tokens hop their own size. |
| **Lift & Place** | The token is lifted off the table, carried along the Glide curve and set down with a small settle, like a chess piece. |
| **Glide** | The token speeds up, cruises and slows down smoothly over the whole path. |
| **Foundry default** | Foundry's own animation, unchanged. |

Lifting is purely visual: the token looks bigger, rises slightly and casts a soft shadow on the table. Its elevation,
vision and position on the map are never changed by it.

With **Step**:

- Flying and jumping tokens, and moves that go mainly up or down, use **Lift & Place**, since they don't tap from space to space.
- Larger tokens take bigger steps: a Large (2×2) token hops two spaces at a time, a Huge (3×3) one three, a
  Gargantuan (4×4) one four. Each of these hops takes as long as that many one-space hops, so a big token takes as long
  over the same distance, just with fewer, heavier steps. When a move doesn't divide evenly, the last hop is shorter.
- On gridless scenes the token hops in even steps of about one grid size (or its own size) along its path.
- Long moves use shorter hops so they stay within the **Maximum Move Duration**. When that isn't enough, the token
  hops twice as far (two spaces at a time, or twice its own size), and moves that are still too long, or need more
  than 25 such hops, use Lift & Place.
- On gridded scenes hops land on grid spaces. If hopping would cut a wall corner, the
  token hops in a straight line along that stretch instead, in the same time.

### Faster long moves

Foundry moves every token at a constant 6 grid spaces per second, with no easing. With Glide and Lift & Place, a token
accelerates at the start of a move, cruises at up to the **Top Speed**, and decelerates at the end. The curve covers
the whole path: tokens don't stop and restart at waypoints or region boundaries.

Because the speed builds up over the move, long moves get much faster while short moves stay readable. With the
default settings:

| Distance | Foundry default | Glide / Lift & Place | Step |
|---|---|---|---|
| 1 space | 0.17 s | 0.32 s | 0.22 s |
| 5 spaces | 0.83 s | 0.71 s | 1.1 s |
| 30 spaces | 5.0 s | 1.85 s | about 3 s (two spaces per hop) |
| 100 spaces | 16.7 s | 3.0 s (capped) | 3.0 s (Lift & Place) |

What still works as before:

- Slower movement actions (such as crawling or swimming) and difficult terrain still slow the token down, and
  teleporting movement is still instant. A token at half speed takes exactly twice as long, and speeds up and slows
  down more gently.
- Macros and modules that set their own animation duration or speed keep their timing.
- Keyboard moves keep Foundry's default speed unless you choose otherwise.

### Tokens moving together

When several tokens are moved at once (for example dragged together), they share one clock. **Group Speed** decides
how fast they move:

| Group Speed | What you see |
|---|---|
| **Standard speed for all** (default) | All tokens move at normal speed and stay side by side, ignoring slower movement actions, conditions such as prone and difficult terrain. |
| **Speed of the slowest token** | All tokens move together at the pace of the most slowed token. |
| **Speed of the fastest token** | All tokens move together at the pace of the least slowed token. |
| **Individual speeds** | Each token moves at its own speed: a slowed token falls behind by exactly as much as it is slowed. |

A token's speed here is its average over its whole path. Teleporting stays instant, and a single token moving alone
always moves at its own speed.

Also for groups:

- With **Step**, all of them hop to the same beat; larger tokens touch down on every second (or third, fourth) beat. Long moves shorten the hops (or hop two spaces at a time) for the
  whole group alike. If the group's longest move is too long to hop, the whole group uses Lift & Place.
- The **Maximum Move Duration** applies to the group: the token with the longest move takes at most that long, and
  the others are sped up by the same amount, so their speeds stay in proportion.
- Flying and jumping tokens in a Step group use Lift & Place, but keep pace with the hopping tokens: each takes as long
  as hopping its own path would, so over the same distance they arrive together. While in the air they dip slightly
  each time the others touch down, in the same rhythm. Their paths count toward the group's beat too, and if the
  longest of them is too long to hop, the whole group uses Lift & Place.

### Drag preview

While you drag a token, the preview glides toward the grid space under your cursor instead of jumping from space to
space, together with its border, name and bars. Choose **Snappy**, **Smooth** or **Off** per user. Unless the Movement Style is Foundry default, the preview is
also lifted while you hold it. With Lift & Place and Step it stays lifted on your screen after you let go, until it is
set down. This only changes how the preview looks; snapping, the ruler and the final position are unchanged.

### Reduced motion

Players who find the hopping or lifting uncomfortable can turn on **Reduced Motion** for themselves. Tokens then glide
evenly on their screen, without hops, lifts or shadows, and arrive at the same time as for everyone else.

---

## Settings

| Setting | Scope | Default | Description |
|---|---|---|---|
| Movement Style | World | Step | Step, Lift & Place, Glide or Foundry default. |
| Apply To | World | All moves except keyboard | Dragged tokens only, all moves except keyboard, or all moves. |
| Top Speed | World | 24 spaces/s | Glide and Lift & Place: the fastest a token moves on long moves. |
| Acceleration | World | 40 spaces/s² | Glide and Lift & Place: how quickly tokens speed up and slow down. |
| Maximum Move Duration | World | 3 s | Very long moves are sped up to fit; in a group, the longest move sets the pace. 0 means no limit. |
| Hop Duration | World | 220 ms | Step: how long one hop takes, including the short rest. Larger tokens take this long per space of their hop. |
| Lift Height | World | 8 % | How much bigger a lifted token looks. 0 turns lifting off. |
| Shadow Under Lifted Tokens | World | On | A soft shadow stays on the table below a lifted token. |
| Slow Down in Difficult Terrain | World | On | Difficult terrain slows tokens down, as in core Foundry. |
| Group Speed | World | Standard speed for all | How fast tokens moved together move: standard speed, the slowest or fastest token's speed, or each its own. |
| Drag Preview Smoothing | Client | Snappy | Off, Snappy or Smooth. |
| Reduced Motion | Client | Off | Tokens glide evenly on your screen instead of hopping or being lifted. |

The movement settings are world settings so every player sees the same motion.

**Reset to Defaults**, at the end of the module's settings, fills in the default values for this module only. Click
**Save Changes** to apply them. Players only see their own settings (Drag Preview Smoothing and Reduced Motion), so
the button resets only those for them.

---

## Token Warp

[Token Warp](https://foundryvtt.com/packages/tokenwarp) sets an animation speed on every move. While the Movement Style
isn't Foundry default, Nik's Token Motion takes over the timing instead, so Token Warp's **Default Token Animation
Speed** and its per-actor animation speed overrides have no effect. Token Warp's settings show a note about this.

Token Warp's moves without animation still happen instantly: **No Animations**, **Walls Block**, its teleport keys
and moves clamped to the scene's edge. They exist so tokens don't reveal the map on their way, and Token Motion
doesn't animate them.

Set the Movement Style to Foundry default to use Token Warp's speeds again.

---

## Notes

- Tokens with **Auto-Rotate** still pause briefly to turn at each corner, as in core Foundry.
- If a token is moved again while it is still moving, the second move starts once the first one has finished, as in core
  Foundry.

---

## Modules by Nik

All modules by Nik, with what they do: **[nschoenwald.github.io](https://nschoenwald.github.io/)**

---

## License

MIT. See [LICENSE](LICENSE).
