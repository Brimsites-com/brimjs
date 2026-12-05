# Motion

Movement is part of a site's design, so it is written in code with `<Motion>`. The owner edits what is inside as usual; nothing moves in the editor, where every word must stay clickable.

```astro
---
import { Image, Motion, Text } from "@brimsites/brimjs/components";
---

<Motion preset="rise">
  <Text nodeId="hero-title" as="h1">
    Built to last
  </Text>
</Motion>

<!-- Each child in turn, 90 ms apart -->
<Motion as="ul" class="services" preset="rise" stagger={90}>
  …
</Motion>

<!-- Drifts slower than the page while it scrolls -->
<Motion preset="parallax" distance="5rem">
  <Image nodeId="studio-photo" src="/images/studio.jpg" alt="" />
</Motion>

<!-- Its number counts up from 0 as it comes into view, written as it was: 1.200+, 98%, 4,5 -->
<Motion as="span" preset="count">
  <Text nodeId="stat-projects" as="span">
    120+
  </Text>
</Motion>
```

| Prop                | What it does                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `preset`            | `fade`, `rise`, `drop`, `slide-left`, `slide-right`, `zoom`, `blur`, `clip`, `parallax` or `count` (default `rise`) |
| `as`                | The element drawn, `div` by default                                                                                 |
| `stagger`           | Milliseconds between children: each child moves in turn                                                             |
| `delay`, `duration` | Milliseconds (duration 700 by default, 1600 for `count`)                                                            |
| `distance`          | How far it travels, as CSS; for `parallax`, how far it drifts each way                                              |
| `repeat`            | Plays each time it comes into view, not only the first                                                              |

The feel of the whole site is three CSS variables: `--brim-motion-ease`, `--brim-motion-duration` and `--brim-motion-distance`.

## What it takes care of

- **The editor.** Inside the editor the element is drawn without its movement: nothing waits to appear.
- **Visitors who asked for less motion** (`prefers-reduced-motion`) see the page still.
- **No JavaScript.** Content is hidden before it appears only once a script has run, so a page without scripts shows everything.
- **Hovers that come after.** Once an element (or the last of its staggered children) has moved in, Brim gives the transitions back to the site, delay included: a card the site animates on hover reacts at once. Give the moving element's children a `transition` of their own only for properties the preset does not move (`opacity`, `transform`, `filter`, `clip-path`), or put the `<Motion>` around a wrapper.
- **The site's own animations.** Everything hangs on the class `brim-motion` that Brim sets on `<html>` of every page, outside the editor and for visitors who did not ask for less motion. Start your own CSS animations under it too (`:root.brim-motion .marquee { animation: roll 30s linear infinite; }`) and they stop in the same places.
- **Weight.** The presets are CSS; the script that starts them is small and is only on pages that use `<Motion>`. `parallax` is drawn by the browser from the scroll where it can (`animation-timeline: view()`), by the script elsewhere.

## Beyond the presets

- A strip that rolls by itself (logos, words): `<Carousel variant="continuous">`.
- Pages that fade into each other: `@view-transition { navigation: auto; }` in the site's CSS.
- Movement no preset gives (a timeline tied to the scroll, springs): the [`motion`](https://motion.dev) package (MIT) in a component's `<script>`, started only when nothing should stand still:

```astro
<script>
  import { animate, scroll } from "motion";
  import { prefersStill } from "@brimsites/brimjs/client";

  if (!prefersStill()) scroll(animate(".progress", { scaleX: [0, 1] }));
</script>
```

Never hide content with the site's own CSS until a script shows it: in the editor it would stay hidden.
