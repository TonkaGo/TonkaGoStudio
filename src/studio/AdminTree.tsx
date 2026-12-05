// Sidebar of the Verwaltungsbereich: classes and languages with quick
// actions; entries open as tabs.
import { useEffect, useState } from "react";

import { apiFetch } from "../api/client";
import { listLanguages, type Language } from "../api/languages";
import * as api from "../api/endpoints";
import type { Class } from "../api/types";
import { useAuthStore } from "./auth/authStore";
import { messageOf } from "./tabs/messages";
import { useOpenTab } from "./workspace/tabRoutes";
import { Icon } from "./ui/Icon";

interface PluginNavigationItem {
  key: string;
  label: string;
  icon?: string;
  parent?: string;
  route: string;
}

interface PluginRegistration {
  key: string;
  name: string;
  version: string;
  description?: string;
  navigation?: PluginNavigationItem[];
}

export function AdminTree() {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [classes, setClasses] = useState<Class[]>([]);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [plugins, setPlugins] = useState<PluginRegistration[]>([]);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);
  const openTab = useOpenTab();

  // clearCache flushes the shared cache (settings.manage; ReferenceCMS-style
  // cache action).
  const clearCache = async () => {
    setCacheNotice(null);
    try {
      await apiFetch("/cache/clear", { method: "POST" }, csrfToken ?? "");
      setCacheNotice("Cache geleert.");
    } catch (err) {
      setCacheNotice(messageOf(err));
    }
  };

  useEffect(() => {
    void api.listClasses().then(setClasses);
    void listLanguages().then(setLanguages);
    void api.listPlugins().then(setPlugins).catch(() => setPlugins([]));
  }, []);

  const sortedClasses = [...classes].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="tree admin-tree">
      <h2>Klassen</h2>
      <button
        type="button"
        className="sidebar-action"
        onClick={() => openTab({ kind: "class", title: "Neue Klasse", ref: 0 })}
      >
        + Neue Klasse
      </button>
      <ul>
        {sortedClasses.map((cls) => (
          <li key={cls.id}>
            <button type="button" className="tree-label" onClick={() => openTab({ kind: "class", title: cls.name, ref: cls.id })}>
              <Icon name="category" /> {cls.name}
            </button>
          </li>
        ))}
        {sortedClasses.length === 0 && <li className="tree-empty">Keine Klassen</li>}
      </ul>
      <h2>Sprachen</h2>
      <button
        type="button"
        className="sidebar-action"
        onClick={() => openTab({ kind: "language", title: "Neue Sprache", ref: "" })}
      >
        + Neue Sprache
      </button>
      <ul>
        {languages.map((language) => (
          <li key={language.code}>
            <button
              type="button"
              className="tree-label"
              onClick={() => openTab({ kind: "language", title: language.name, ref: language.code })}
            >
              <Icon name="public" /> {language.name} ({language.code})
              {language.is_default && <span className="tree-published">●</span>}
            </button>
          </li>
        ))}
      </ul>
      <h2>Benutzer</h2>
      <button
        type="button"
        className="sidebar-action"
        onClick={() => openTab({ kind: "users", title: "Benutzer", ref: 0 })}
      >
        Benutzerverwaltung öffnen
      </button>
      <button
        type="button"
        className="sidebar-action"
        onClick={() => openTab({ kind: "roles", title: "Rollen", ref: 0 })}
      >
        Rollen &amp; Rechte
      </button>
      <h2>System</h2>
      <button
        type="button"
        className="sidebar-action"
        onClick={() => openTab({ kind: "settings", title: "Systemeinstellungen", ref: 0 })}
      >
        Systemeinstellungen
      </button>
      <button
        type="button"
        className="sidebar-action"
        onClick={() => openTab({ kind: "translations", title: "Übersetzungen", ref: 0 })}
      >
        Übersetzungen
      </button>
      <button
        type="button"
        className="sidebar-action"
        onClick={() => openTab({ kind: "thumbnails", title: "Thumbnails", ref: 0 })}
      >
        Thumbnails
      </button>
      <button
        type="button"
        className="sidebar-action"
        onClick={() => openTab({ kind: "recyclebin", title: "Papierkorb", ref: 0 })}
      >
        Papierkorb
      </button>
      <button
        type="button"
        className="sidebar-action"
        onClick={() => openTab({ kind: "tags", title: "Tags", ref: 0 })}
      >
        Tags
      </button>
      <button
        type="button"
        className="sidebar-action"
        onClick={() => openTab({ kind: "predefined-properties", title: "Vordefinierte Properties", ref: 0 })}
      >
        Vordefinierte Properties
      </button>
      <button type="button" className="sidebar-action" onClick={() => void clearCache()}>
        Cache leeren
      </button>
      {cacheNotice && <p className={cacheNotice === "Cache geleert." ? "ok" : "hint"}>{cacheNotice}</p>}
      {plugins.length > 0 && (
        <>
          <h2>Plugins</h2>
          {plugins.map((plugin) => (
            <div key={plugin.key}>
              {plugin.navigation?.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className="sidebar-action"
                  onClick={() => openTab({ kind: "plugin", title: item.label, ref: item.route })}
                >
                  <Icon name={item.icon || "extension"} /> {item.label}
                </button>
              ))}
              {(!plugin.navigation || plugin.navigation.length === 0) && (
                <button
                  type="button"
                  className="sidebar-action"
                  onClick={() => openTab({ kind: "plugin", title: plugin.name, ref: `/admin/plugins/${plugin.key}` })}
                >
                  <Icon name="extension" /> {plugin.name}
                </button>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
