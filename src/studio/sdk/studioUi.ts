// Public allowlist for native modules. Keep the registry version independent
// of sdk.version and expose the same components the Studio renders.
import { TreeContextMenu } from "../tree/SidebarSection";
import { DataGrid } from "../ui/DataGrid";
import { uiAlert, uiConfirm, uiConfirmDelete, uiPrompt } from "../ui/dialogs";
import { ElementSelector } from "../ui/ElementSelector";
import { FooterMoreMenu } from "../ui/FooterMoreMenu";
import { Icon } from "../ui/Icon";
import { Modal } from "../ui/Modal";
import { ReferenceInput } from "../ui/ReferenceInput";
import { SectionSubnav } from "../ui/SectionSubnav";
import { StudioButton } from "../ui/StudioButton";
import {
  StudioCheckbox, StudioField, StudioInput, StudioSearchInput, StudioSwitch, StudioTextarea,
} from "../ui/StudioFormElements";
import { StudioPager } from "../ui/StudioPager";
import { StudioSelect } from "../ui/StudioSelect";
import { TokenListField } from "../ui/TokenListField";

export const studioUi = Object.freeze({
  version: 1 as const,
  StudioField,
  StudioInput,
  StudioTextarea,
  StudioSearchInput,
  StudioCheckbox,
  StudioSwitch,
  StudioSelect,
  StudioButton,
  Icon,
  DataGrid,
  StudioPager,
  SectionSubnav,
  Modal,
  ContextMenu: TreeContextMenu,
  FooterMoreMenu,
  ElementSelector,
  ReferenceInput,
  TokenListField,
  uiAlert,
  uiConfirm,
  uiConfirmDelete,
  uiPrompt,
});

export type StudioUi = typeof studioUi;
