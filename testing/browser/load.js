// Loads the card under test, as Home Assistant loads it (a module): the
// page's ?bundle=, as run.py gives it, or the built card. The page names
// the card: <script src=".../load.js" data-card="example-card"></script>
window.cardType = document.currentScript.dataset.card;
const bundle = new URLSearchParams(location.search).get("bundle") || `../../dist/${window.cardType}.js`;
document.write(`<script type="module" src="${bundle}"><\/script>`);
