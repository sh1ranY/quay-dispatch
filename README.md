![Quay Dispatch: a Petri net puzzle game in eight levels](assets/cover.jpg)

# Quay Dispatch

**[Play in your browser](https://sh1rany.github.io/quay-dispatch/game/)** · English / 中文 · Desktop and mobile

A crane has a cargo load and a tug ready, but no spare permit. Which gate can open? Quay Dispatch turns that question into a playable Petri net. Choose a set of enabled transitions, commit your decision and watch the tokens move.

[![The first gate needs two cargo tokens, one tug and a crane permit.](docs/harbour.png)](https://sh1rany.github.io/quay-dispatch/game/)

## Try a shift

1. Follow the opening tip. The numbers on the arrows are the costs of firing each gate. A permit on a self-loop must be available even if it comes straight back.
2. Switch to **Exam View** to read the same marking as a conventional diagram. Change language with **中文** or **English**.
3. Later levels ask you to find deadlocks, bound a storage area and share a resource safely. Finish the eight levels with a seeded five-question inspection round. Its answer options use English technical terms in both languages.

## How the checks work

The [rules engine](rules/petri.mjs) combines parallel arcs, checks token requirements and applies changes atomically. [Level definitions](rules/levels.mjs) also include a solver that works from the player's visible options. The [session controller](rules/domain.js) handles actions, feedback and undo. A breadth-first search enumerates small reachable state spaces. Exploration has a state limit, and the fairness exercise checks the specific alternation of two entry transitions.

## Run locally

No package installation is required. From the repository root run:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open [localhost:8080/game/](http://127.0.0.1:8080/game/). Use HTTP so the browser can load the language files. For development with Node.js 24:

```sh
node build-rules.mjs --check
node --test rules/petri.test.mjs
```

After editing the source in `rules/`, run `node build-rules.mjs` and commit the rebuilt `game/rules.js` alongside it.

**Release checks.** All 14 automated tests passed, including the full campaign in a Node VM and inspection rounds across 200 seeds. Chromium automation also completed the campaign in English and Chinese at 1280 × 800 and 390 × 844. These are software checks. The game has not been evaluated in a learner study.

## Credits

A student project by Peixuan Yang. Claude assisted with the specification and review, Gemini with implementation and Codex with the public fixtures and release checks. The harbour exercises and generated practice rounds run without institutional question banks.

The runtime and flat-vector style use [Game-Anything](https://github.com/HKUDS/Game-Anything/tree/a53cb0a3939c64a8fc17550e84899c29829fb58f) ([MIT notice](third-party/Game-Anything-LICENSE.txt)). The [asset manifest](game/assets/manifest.json) lists the sources for Kenney's CC0 artwork and sound and the Atkinson Hyperlegible Next font. Their license files are [bundled with the assets](game/assets/style-flat-vector/).
