import test from "node:test";
import assert from "node:assert/strict";
import { isAssetPath, needsBump } from "../scripts/check-asset-version.mjs";

test("guarda ASSET_VERSION: cambiar src JS sin subir la versión exige bump", () => {
  assert.equal(needsBump(["src/tablas-hibrido/island.js"]), true);
  assert.equal(needsBump(["src/styles.css"]), true);
  assert.equal(needsBump(["src/app/island-manager.js", "docs/nota.md"]), true);
});

test("guarda ASSET_VERSION: con la versión subida, pasa", () => {
  assert.equal(needsBump(["src/tablas-hibrido/island.js", "ASSET_VERSION"]), false);
  assert.equal(needsBump(["ASSET_VERSION"]), false);
});

test("guarda ASSET_VERSION: cambios fuera de src no exigen bump", () => {
  assert.equal(needsBump(["README.md"]), false);
  assert.equal(needsBump(["tests/tablas-hibrido.test.js"]), false);
  assert.equal(needsBump(["docs/plan.md", ".github/workflows/tests.yml"]), false);
  assert.equal(needsBump([]), false);
});

test("guarda ASSET_VERSION: el PR #33 habría fallado sin el bump", () => {
  // El PR #33 cambió island.js y añadió un test, sin tocar ASSET_VERSION.
  assert.equal(
    needsBump(["src/tablas-hibrido/island.js", "tests/tablas-hibrido-island.test.js"]),
    true,
  );
  assert.equal(isAssetPath("src/tablas-hibrido/island.js"), true);
  assert.equal(isAssetPath("tests/tablas-hibrido-island.test.js"), false);
});
