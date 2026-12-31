// Routes: named URL patterns that render a document or — without any
// document in the backend — a page controller and view (shop pages,
// listings, detail pages). Templates build links with
// {{ .Doc.Route "name" (dict "id" 5) }}; the placeholder values reach the
// controller as parameters (c.Param("id")).
import { StudioButton } from "../../ui/StudioButton";
import { useCallback, useEffect, useMemo, useState } from "react";

import { listSites, type DocumentSite } from "../../../api/documents";
import { createRoute, deleteRoute, listRoutes, updateRoute, type StaticRoute, type StaticRouteInput } from "../../../api/routes";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { EmptyState } from "../../ui/EmptyState";
import { DataGrid, type GridColumn } from "../../ui/DataGrid";
import { ElementSelector } from "../../ui/ElementSelector";
import { Icon } from "../../ui/Icon";
import { Modal } from "../../ui/Modal";
import { ReloadButton } from "../../ui/ReloadButton";
import { StudioField, StudioInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { uiConfirmDelete } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { useColumnProfile } from "../../ui/useColumnProfile";

type Draft = StaticRouteInput & { id: number | null; document_path: string };

const EMPTY: Draft = {
  id: null, site_id: null, name: "", pattern: "/", variables: "", reverse: "", document_id: null,
  document_path: "", controller: "", view: "", priority: 1,
};

function draftOf(route: StaticRoute): Draft {
  return {
    id: route.id, site_id: route.site_id, name: route.name, pattern: route.pattern, variables: route.variables,
    reverse: route.reverse, document_id: route.document_id, document_path: route.document_path,
    controller: route.controller, view: route.view, priority: route.priority,
  };
}

export function RoutesPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [routes, setRoutes] = useState<StaticRoute[]>([]);
  const [sites, setSites] = useState<DocumentSite[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [targetKind, setTargetKind] = useState<"document" | "code">("code");
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rows, siteRows] = await Promise.all([listRoutes(), listSites()]);
      setRoutes(rows);
      setSites(siteRows);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const siteName = useCallback(
    (id: number | null) => (id === null ? t("routes.site_all") : sites.find((site) => site.id === id)?.name || String(id)),
    [sites, t],
  );

  const allColumns: GridColumn<StaticRoute>[] = [
    { key: "name", header: t("routes.name"), required: true, width: 180, mono: true },
    { key: "pattern", header: t("routes.pattern"), width: 280, mono: true },
    {
      key: "target",
      header: t("routes.target"),
      width: 300,
      value: (row) => (row.document_id !== null ? row.document_path : [row.controller, row.view].filter(Boolean).join(" · ")),
      render: (row) => (
        <span className="routes-target">
          <Icon name={row.document_id !== null ? "description" : "code"} aria-hidden />{" "}
          {row.document_id !== null ? row.document_path : [row.controller, row.view].filter(Boolean).join(" · ")}
        </span>
      ),
    },
    { key: "site", header: t("routes.site"), width: 150, value: (row) => siteName(row.site_id) },
    { key: "variables", header: t("routes.variables"), width: 160, mono: true, hidden: true },
    { key: "reverse", header: t("routes.reverse"), width: 220, mono: true, hidden: true },
    { key: "priority", header: t("routes.priority"), width: 90, align: "end" },
  ];
  const profile = useColumnProfile("routes", allColumns);

  const openDraft = (next: Draft) => {
    setTargetKind(next.document_id !== null ? "document" : "code");
    setDraft(next);
  };

  const siteOptions = useMemo(
    () => [{ value: "", label: t("routes.site_all") }, ...sites.map((site) => ({ value: String(site.id), label: site.name || site.key }))],
    [sites, t],
  );

  const save = async () => {
    if (!draft) return;
    const input: StaticRouteInput = {
      site_id: draft.site_id, name: draft.name.trim(), pattern: draft.pattern.trim(), variables: draft.variables.trim(),
      reverse: draft.reverse.trim(), priority: Number(draft.priority) || 1,
      document_id: targetKind === "document" ? draft.document_id : null,
      controller: targetKind === "code" ? draft.controller.trim() : "",
      view: targetKind === "code" ? draft.view.trim() : "",
    };
    setBusy(true);
    try {
      if (draft.id === null) await createRoute(csrfToken ?? "", input);
      else await updateRoute(csrfToken ?? "", draft.id, input);
      useToastStore.getState().push(t("routes.saved"), "success");
      setDraft(null);
      await load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!draft || draft.id === null) return;
    if (!(await uiConfirmDelete(t("routes.delete_confirm", { name: draft.name })))) return;
    setBusy(true);
    try {
      await deleteRoute(csrfToken ?? "", draft.id);
      useToastStore.getState().push(t("routes.deleted"), "success");
      setDraft(null);
      await load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const set = (patch: Partial<Draft>) => setDraft((current) => (current ? { ...current, ...patch } : current));
  const regexMode = draft !== null && draft.variables.trim() !== "";
  const example = draft && draft.name ? `{{ .Doc.Route "${draft.name}" (dict ${(regexMode ? draft.variables.split(",") : (draft.pattern.match(/\{(\w+)/g) ?? []).map((m) => m.slice(1))).map((n) => n.trim()).filter(Boolean).map((n) => `"${n}" …`).join(" ")}) }}` : "";

  const create = { label: t("routes.new"), onClick: () => openDraft({ ...EMPTY }) };

  return (
    <AdminWorkspace
      title={t("routes.title")}
      meta={t("common.entries_count", { count: routes.length })}
      extraActions={profile.control}
      create={create}
      footerLabel={t("routes.title")}
      footerInfo={
        <>
          <ReloadButton onReload={() => void load()} disabled={loading} />
          <span className="data-grid-status">{t("routes.hint")}</span>
        </>
      }
      footerActions={<span className="data-grid-status">{t("common.entries_count", { count: routes.length })}</span>}
    >
      <DataGrid<StaticRoute>
        rows={routes}
        columns={profile.columns}
        rowKey={(row) => String(row.id)}
        ariaLabel={t("routes.title")}
        loading={loading}
        storageKey="routes"
        onRowOpen={(row) => openDraft(draftOf(row))}
        empty={<EmptyState icon="signpost" text={t("routes.none")} create={create} />}
      />
      {draft && (
        <Modal
          title={draft.id === null ? t("routes.new") : t("routes.edit")}
          icon="signpost"
          size="lg"
          onClose={() => setDraft(null)}
          dismissOnBackdrop={false}
          closeDisabled={busy}
          footer={(
            <>
              {draft.id !== null && (
                <StudioButton icon="delete" variant="danger" disabled={busy} onClick={() => void remove()}>
                  {t("common.delete")}
                </StudioButton>
              )}
              <span className="grid-spacer" />
              <StudioButton variant="ghost" disabled={busy} onClick={() => setDraft(null)}>{t("common.cancel")}</StudioButton>
              <StudioButton icon="save" variant="primary" disabled={busy || !draft.name.trim() || !draft.pattern.trim()} onClick={() => void save()}>
                {t("common.save")}
              </StudioButton>
            </>
          )}
        >
          <div className="routes-form">
            <StudioField required label={t("routes.name")} hint={t("routes.name_hint")}>
              <StudioInput required value={draft.name} onChange={(event) => set({ name: event.target.value })} placeholder="shop_product" />
            </StudioField>
            <StudioField required label={t("routes.pattern")} hint={regexMode ? t("routes.pattern_hint_regex") : t("routes.pattern_hint")}>
              <StudioInput required value={draft.pattern} onChange={(event) => set({ pattern: event.target.value })} placeholder="/shop/{category}/{id:[0-9]+}" />
            </StudioField>
            <StudioField label={t("routes.variables")} hint={t("routes.variables_hint")}>
              <StudioInput value={draft.variables} onChange={(event) => set({ variables: event.target.value })} placeholder="category,id" />
            </StudioField>
            {regexMode && (
              <StudioField label={t("routes.reverse")} hint={t("routes.reverse_hint")}>
                <StudioInput value={draft.reverse} onChange={(event) => set({ reverse: event.target.value })} placeholder="/shop/%category/%id" />
              </StudioField>
            )}
            <div className="routes-target-row">
              <StudioField label={t("routes.target")}>
                <StudioSelect
                  value={targetKind}
                  onChange={(value) => setTargetKind(value === "document" ? "document" : "code")}
                  options={[
                    { value: "code", label: t("routes.target_code") },
                    { value: "document", label: t("routes.target_page") },
                  ]}
                />
              </StudioField>
              <StudioField label={t("routes.site")}>
                <StudioSelect value={draft.site_id === null ? "" : String(draft.site_id)} onChange={(value) => set({ site_id: value ? Number(value) : null })} options={siteOptions} />
              </StudioField>
              <StudioField label={t("routes.priority")}>
                <StudioInput type="number" min={1} value={draft.priority} onChange={(event) => set({ priority: Number(event.target.value) })} />
              </StudioField>
            </div>
            {targetKind === "code" ? (
              <>
                <StudioField label={t("routes.controller")} hint={t("routes.controller_hint")}>
                  <StudioInput value={draft.controller} onChange={(event) => set({ controller: event.target.value })} placeholder="shop" />
                </StudioField>
                <StudioField label={t("routes.view")} hint={t("routes.view_hint")}>
                  <StudioInput value={draft.view} onChange={(event) => set({ view: event.target.value })} placeholder="site/shop/product.html" />
                </StudioField>
              </>
            ) : (
              <StudioField label={t("routes.document")}>
                <span className="routes-document">
                  <StudioInput readOnly value={draft.document_path} placeholder={t("routes.pick_document")} />
                  <StudioButton icon="description" variant="ghost" onClick={() => setPicking(true)}>
                    {t("routes.pick_document")}
                  </StudioButton>
                </span>
              </StudioField>
            )}
            {example && (
              <p className="hint routes-example">
                {t("routes.example")}: <code>{example}</code>
              </p>
            )}
          </div>
        </Modal>
      )}
      <ElementSelector
        open={picking}
        kinds={["document"]}
        title={t("routes.pick_document")}
        onClose={() => setPicking(false)}
        onPick={(_kind, id, path) => {
          set({ document_id: id, document_path: path });
          setPicking(false);
        }}
      />
    </AdminWorkspace>
  );
}
