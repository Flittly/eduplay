import { Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { importPluginZip } from "../api";
import { useTranslation } from "../i18n";
import { syncPluginInstallations } from "../pluginUsage";
import type { ImportedPlugin } from "../types";

export default function PluginImport({ token, onInstalled }: {
  token: string;
  onInstalled: (plugin: ImportedPlugin) => Promise<void>;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState("");
  const [error, setError] = useState("");
  const [imported, setImported] = useState<ImportedPlugin | null>(null);

  async function install(files: FileList | null) {
    if (busy.current || !files?.length) return;
    setError("");
    setImported(null);
    const [file] = Array.from(files);
    if (files.length !== 1 || !file.name.toLowerCase().endsWith(".zip")) {
      setError(t("plugins.chooseZip"));
      return;
    }
    busy.current = true;
    setProcessing(file.name);
    try {
      const plugin = await importPluginZip(token, file);
      syncPluginInstallations(token);
      setImported(plugin);
      await onInstalled(plugin);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("plugins.loadFailed"));
    } finally {
      busy.current = false;
      setProcessing("");
    }
  }

  return (
    <section className={`manual-import-card plugin-import${dragging ? " is-dragging" : ""}`}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = busy.current ? "none" : "copy";
        if (!busy.current) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
          setDragging(false);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void install(event.dataTransfer.files);
      }}
    >
      <div className="plugin-import-instructions">
        <Upload size={24} aria-hidden="true" />
        <div>
          <h2>{t("plugins.drop")}</h2>
          <p>{t("plugins.hint")}</p>
        </div>
      </div>
      <input ref={input} type="file" accept=".zip" hidden onChange={(event) => {
        void install(event.currentTarget.files);
        event.currentTarget.value = "";
      }} />
      <button type="button" className="primary" disabled={Boolean(processing)} onClick={() => input.current?.click()}>
        {t("plugins.browse")}
      </button>
      <div className="plugin-import-feedback" aria-live="polite">
        {processing && !imported && <p role="status">{t("plugins.processing")} {processing}</p>}
        {error && <div className="error" role="alert">{error}</div>}
        {imported && (
          <div className="success">
            {t(imported.pluginType === "tool" ? "plugins.toolLoaded" : "plugins.gameLoaded")} {imported.name} v{imported.version}
            {" "}<Link to={imported.pluginType === "tool" ? `/tools/plugin/${imported.code}` : `/game/${imported.code}`}>
              {t("plugins.open")}
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
