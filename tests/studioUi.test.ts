import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { init } from "../examples/readinglist/studio-module.js";
import { getStudioSdk, loadStudioModules } from "../src/studio/sdk/studioSdk";
import { useSdkStore } from "../src/studio/sdk/sdkStore";
import { TreeContextMenu } from "../src/studio/tree/SidebarSection";
import { DataGrid } from "../src/studio/ui/DataGrid";
import { uiAlert, uiConfirm, uiConfirmDelete, uiPrompt } from "../src/studio/ui/dialogs";
import { ElementSelector } from "../src/studio/ui/ElementSelector";
import { FooterMoreMenu } from "../src/studio/ui/FooterMoreMenu";
import { Icon } from "../src/studio/ui/Icon";
import { Modal } from "../src/studio/ui/Modal";
import { ReferenceInput } from "../src/studio/ui/ReferenceInput";
import { SectionSubnav } from "../src/studio/ui/SectionSubnav";
import { StudioButton } from "../src/studio/ui/StudioButton";
import { StudioCheckbox, StudioField, StudioInput, StudioSearchInput, StudioSwitch, StudioTextarea } from "../src/studio/ui/StudioFormElements";
import { StudioPager } from "../src/studio/ui/StudioPager";
import { StudioSelect } from "../src/studio/ui/StudioSelect";
import { TokenListField } from "../src/studio/ui/TokenListField";

test("UI v1 publishes the actual Studio controls without changing SDK v1", () => {
  const sdk = getStudioSdk();
  expect(sdk.version).toBe(1);
  expect(sdk.ui.version).toBe(1);
  expect(sdk.ui.SectionSubnav).toBe(sdk.SectionSubnav);
  expect(Object.isFrozen(sdk.ui)).toBe(true);
  const shared = {
    StudioCheckbox, StudioField, StudioInput, StudioSearchInput, StudioSwitch, StudioTextarea,
    StudioButton, Icon, StudioSelect, StudioPager, DataGrid, SectionSubnav, Modal,
    ContextMenu: TreeContextMenu, FooterMoreMenu, ReferenceInput, TokenListField,
    ElementSelector, uiAlert, uiConfirm, uiConfirmDelete, uiPrompt,
  };
  for (const key of Object.keys(shared) as (keyof typeof shared)[]) {
    expect(sdk.ui[key]).toBe(shared[key]);
  }
});

test("the example preserves iframe navigation on older or incompatible hosts", () => {
  const registrations: unknown[] = [];
  for (const ui of [undefined, { version: 2 }]) {
    init({ ui, registerTab: (spec: unknown) => registrations.push(spec), registerNav: (spec: unknown) => registrations.push(spec) });
  }
  expect(registrations).toHaveLength(0);
});

test("a native module can render the example through the loader without Studio imports", async () => {
  const sdk = getStudioSdk();
  try {
    const loaded = await loadStudioModules(
      async () => [{ key: "readinglist", studio_module: "/studio-module.js" }],
      async url => {
        expect(url).toBe("/admin/plugins/readinglist/studio-module.js");
        return { init };
      },
    );
    expect(loaded).toEqual(["readinglist"]);
    const tab = useSdkStore.getState().tabs.readinglist;
    const html = renderToStaticMarkup(tab.render(sdk, tab.kind) as ReturnType<typeof sdk.h>);
    expect(html).toContain('role="grid"');
    expect(html).toContain('data-reference-drop="document"');
    expect(html).toContain("studio-pager");
  } finally {
    useSdkStore.getState().reset();
  }
});

test("an obsolete plugin request cannot start a module after a session change", async () => {
  let active = true;
  let called = false;
  const loaded = await loadStudioModules(
    async () => [{ key: "old", studio_module: "/studio-module.js" }],
    async () => {
      active = false;
      return { init: () => { called = true; } };
    },
    () => active,
  );
  expect(called).toBe(false);
  expect(loaded).toEqual([]);
});
