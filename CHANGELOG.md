# Changelog

## 14.8.0

- **Reduced Motion setting:** each player can turn off the hopping and lifting for themselves. Tokens then glide evenly on their screen and still arrive at the same time as for everyone else.
- **Step near walls:** a token no longer shoots across a whole stretch in a single hop when its path passes a wall corner, or when a GM drags it through a wall. It now hops along at its normal pace and stays with its group.
- **Maximum Move Duration:** Step moves now always stay within the limit, also in difficult terrain and with many waypoints.
- **Step across regions:** crossing regions no longer adds extra hops that made tokens fall behind their group.
- **Up and down:** tokens moved straight up or down are now lifted and set down once instead of hopping in place.
- **Smoother dragging:** a dragged token stays lifted while it turns before moving, no longer drops for a moment after you let go, and no longer jumps up when a stopped drag continues. The border, name and bars of the drag preview now glide along with it.
- Less work per frame with many lifted tokens.

## 14.7.0

- **Bigger tokens take bigger steps:** with Step, Large tokens now hop two spaces at a time, Huge ones three and Gargantuan ones four, instead of shuffling one space at a time. Each hop takes as long as that many small hops, so a big token still arrives at the same time as smaller ones moved with it and touches down in the same rhythm.
- Now requires Foundry 14.371 or newer.

## 14.6.1

- Verified with Foundry 14.371. Nothing else changes.

## 14.6.0

- **Flying tokens keep up with the group:** with Step, a flying or jumping token dragged together with walking tokens no longer races ahead and lands while the others are still hopping. It now takes as long as hopping its path would, so the group arrives together, and it bobs gently in the air to the same beat as the others' hops.

## 14.5.0

- The module is now available in French, reviewed by Kameleau. Thank you!

## 14.4.1

- **Smoother movement:** lifted tokens and drag previews no longer look up the module's settings on every animation frame, which saves work with many tokens moving at once.

## 14.4.0

- **German translation:** the module settings are now available in German.

## 14.3.0

- **Group Speed setting:** tokens moved together, for example dragged as a group, now move at the same speed and stay side by side. By default they all move at standard speed, even if one is prone, crawling or in difficult terrain. You can instead have the whole group move at the speed of its slowest or fastest token, or let each token move at its own speed.
- With individual speeds, a slowed token now falls behind by exactly as much as it is slowed. Before, the difference shrank on short moves and almost vanished on long ones.
- **Step in rhythm:** tokens moved together now hop to the same beat instead of each at its own pace.
- **Maximum Move Duration for groups:** the group as a whole arrives within the limit, and all its tokens are sped up by the same amount.
- Slowed tokens now also take exactly as much longer when they move alone (twice as long at half speed), and speed up and slow down more gently.

## 14.2.0

- **Step on gridless scenes:** tokens now hop on gridless scenes too, in even steps of about one grid size, instead of using Lift & Place.

## 14.1.0

- **Works with Token Warp:** Token Motion's movement styles now take effect with Token Warp active, instead of Token Warp's animation speed. Token Warp's instant moves (No Animations, Walls Block, teleports) still stay instant.

## 14.0.0

First release.

- **Movement styles:** choose Step (the default), Lift & Place, Glide, or Foundry's default movement for the world.
- **Glide:** tokens speed up at the start of a move and slow down at the end, as one smooth motion over the whole path, including waypoints.
- **Lift & Place:** tokens are lifted off the table, carried and set down like chess pieces.
- **Step:** tokens hop one grid space at a time like miniatures. Flying and jumping tokens, gridless scenes and very long moves use Lift & Place instead.
- Lifted tokens look slightly bigger and cast a soft shadow. Lift height and the shadow are configurable, and lifting never changes a token's elevation or vision.
- **Faster long moves:** speed builds up over the move, so crossing a large map takes a couple of seconds instead of a long crawl. Top speed, acceleration, hop duration and a maximum move duration are configurable.
- Slower movement actions and difficult terrain still slow tokens down, and teleporting stays instant.
- Keyboard moves keep Foundry's default speed by default.
- **Drag preview:** the token you drag glides between grid spaces instead of jumping (Snappy, Smooth or Off, per user) and is lifted while you hold it.
- **Reset to Defaults** button in the module settings restores this module's default values.
