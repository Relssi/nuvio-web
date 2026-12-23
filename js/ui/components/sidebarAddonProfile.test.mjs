import assert from "node:assert/strict";
import test from "node:test";
import { sidebarItems } from "./sidebarNavigationHelpers-01-root-sidebar-items.js";

test("Addons aparece apenas para o perfil João, inclusive com Descobrir na barra", () => {
  for (const layout of [{}, { discoverLocation: "in_sidebar" }]) {
    for (const name of ["João", "JOAO", " joão "]) {
      assert.equal(
        sidebarItems(layout, { activeProfileName: name }).some(
          (item) => item.action === "gotoAddons"
        ),
        true
      );
    }
    for (const name of ["Maria", "João Silva", ""]) {
      assert.equal(
        sidebarItems(layout, { activeProfileName: name }).some(
          (item) => item.action === "gotoAddons"
        ),
        false
      );
    }
    assert.equal(
      sidebarItems(layout).some((item) => item.action === "gotoAddons"),
      false
    );
  }
});
