# gizmogoody-card-package

Shared code and tests for GizmoGoody Home Assistant cards. Not a card to install.

The code is built into each card, so people who use a card install nothing extra. The tests run only on GitHub.

## Use it in a card

Pin one version, by its tag, in the card's `package.json`:

```json
"dependencies": {
  "@gizmogoody/card-package": "github:GizmoGoody/gizmogoody-card-package#v0.1.0-alpha.25",
  "lit": "3.3.1"
}
```

[`tests/example/example-card.ts`](tests/example/example-card.ts) is a small card made of every part below.

| Part | In | What the card supplies |
| --- | --- | --- |
| Console badge | `src/console-badge.ts` | Name, version, description, repository |
| Progress bar and its editor | `src/progress/` | Defaults, its own color and text items |
| Options: errors, defaults | `src/options.ts` | Its groups, described once |
| Menus and help, Features style, Show | `src/menus.ts` | Labels and help |
| Icon badges, Connection badge | `src/icon-badges.ts` | What each badge says, and its color |
| Readable colors on any background | `src/contrast.ts` | The colors, with a theme's variables resolved |
| Filled keys (selected, or a warning): white icons and text, or dark ones on a yellow, orange or pale color, on a fill they can be read on | `src/keys.ts` | A fill that uses `--key-fill`, and a text color that uses `--key-text` |
| Features: their places in two columns, boxes behind them, Console keys, a feature with nothing to show; the card's corners, the same in every view; the two columns without a line and with the same space, whatever is set | `src/layout.ts` | Which features are tall or full width |
| Interactions | `src/interactions.ts` | Its actions, and the default for each interaction |
| Views, and what the browser remembers | `src/views.ts` | When a view changes by itself |
| The note above a card while the dashboard is edited | `src/notice.ts` | Its texts |
| Tile card inside the card | `src/tile-card.ts` | The tile card's configuration |
| Editor: tile card's options, device field, sections | `src/editor/` | Element name, device filter, product name |
| Home Assistant types and helpers | `src/ha.ts` | |

## Browser tests

In `tests/browser/` of the card, a page loads the shared files, then runs the standard checks and the card's own. [`tests/browser/example.html`](tests/browser/example.html) is a complete page; in a card, the shared files are in `../../node_modules/@gizmogoody/card-package/testing/browser/`. The card adds its devices with `makeHassFrom`.

```
python node_modules/@gizmogoody/card-package/testing/browser/run.py
```

`standardChecks` has the checks every card takes (STD-1 to STD-17). A card for which one does not apply leaves it out with `skip`, and says why: neither the check nor its actions run. When the features' names start with a shorter name than the product's section, give it as `featureNames`. Controls whose colors have a meaning of their own, such as a temperature in its color of the graph, are given as `ownColors`, a selector. A dark and a light finish are given as `finishes`, and the theme's as its `none` when a card without a style has a finish.

## Real Home Assistant tests

These start the newest Home Assistant, with a stand-in for the card's integration that adds its devices. A card's `tests/ui/` has `devices.json` (the devices) and `page_tests.js` (the tests and the pictures); see [`tests/ui/`](tests/ui). Its workflow, `.github/workflows/ui.yml`:

```yaml
name: Real Home Assistant
on:
  push:
    branches: ["**"]
  schedule:
    - cron: "17 7 * * 1"
  workflow_dispatch:
    inputs:
      level:
        type: choice
        options: [basic, detailed]
permissions:
  contents: read
jobs:
  ui:
    uses: GizmoGoody/gizmogoody-card-package/.github/workflows/card-ui.yml@v0.1.0-alpha.25
    with:
      card: example-card
      level: ${{ inputs.level || 'basic' }}
```

The basic test runs on every change and once a week. Start the detailed one by hand when a change calls for it, and before every stable release. With `baseline-ref`, it also compares the pictures with an earlier version of the card. The pictures are kept with each run.

Each text in the pictures must have a contrast of at least 4.5:1. For a text whose color the owner chose to keep below that, give its picture `unmeasured: { selector, reason }`: the texts inside the elements the selector matches are left out, the result names them with the reason, and every other text is still measured. A selector that finds no text fails.

## Releases

A new version is a new tag, `v` plus the version in `package.json`. A card changes version only when its own repository does.
