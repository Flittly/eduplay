import { Dices, Gift, LayoutGrid, ListChecks, Package } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listInstalledTools, uninstallTool } from "../api";
import { useFeedback } from "../components/FeedbackProvider";
import PluginImport from "../components/PluginImport";
import { useTranslation } from "../i18n";
import { syncPluginInstallations } from "../pluginUsage";
import type { ToolPlugin } from "../types";

const builtInTools = [
  { code: "roll-call", name: "点名", description: "把全班姓名分成“未点名 / 已点名”两侧，点击姓名即可切换。", Icon: ListChecks },
  { code: "random-pick", name: "随机点名", description: "按班级随机抽一名同学，学号姓名大屏展示，可选不重复点名。", Icon: Dices },
  { code: "seating", name: "座位表", description: "自定义排数和列数，按名单顺序或一键随机安排座位。", Icon: LayoutGrid },
  { code: "red-packet", name: "奖品红包", description: "输入奖品和份数，生成一屏红包，点开一个翻一个。", Icon: Gift }
];

export default function ToolboxPage({ token }: { token: string }) {
  const { t } = useTranslation();
  const { confirm, showToast } = useFeedback();
  const [tools, setTools] = useState<ToolPlugin[]>([]);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listInstalledTools(token).then((items) => {
      if (active) setTools(items);
    }).catch((err: Error) => {
      if (active) setError(err.message);
    });
    return () => { active = false; };
  }, [token]);

  async function remove(tool: ToolPlugin) {
    const confirmed = await confirm({
      title: t("plugins.confirmRemove"),
      message: `${t("plugins.confirmRemove")} ${tool.name}？`,
      confirmText: "确认卸载",
      danger: true
    });
    if (!confirmed) return;
    setError("");
    setRemoving(tool.toolCode);
    try {
      await uninstallTool(token, tool.toolCode);
      syncPluginInstallations(token);
      setTools((items) => items.filter((item) => item.toolCode !== tool.toolCode));
      showToast(`已卸载：${tool.name}`, "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("plugins.loadFailed"));
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="page-content">
      <header className="page-header">
        <div>
          <p className="page-kicker">{t("pages.tools.kicker")}</p>
          <h1>{t("pages.tools.title")}</h1>
          <p>{t("pages.tools.subtitle")}</p>
        </div>
        <Link className="secondary button-link" to="/store?category=tools">{t("pages.store.open")}</Link>
      </header>

      <PluginImport token={token} onInstalled={async (plugin) => {
        setError("");
        if (plugin.pluginType === "tool") setTools(await listInstalledTools(token));
      }} />
      {error && <div className="error" role="alert">{error}</div>}

      <div className="tool-grid">
        {tools.map((tool) => (
          <article className="tool-card" key={tool.toolCode}>
            <Link className="tool-plugin-link" to={`/tools/plugin/${tool.toolCode}`}>
              <div className="tool-card-icon"><Package size={28} /></div>
              <h2>{tool.name}</h2>
              <p>{tool.description}</p>
              <span className="version">v{tool.version}</span>
            </Link>
            <button className="secondary full-button" type="button" disabled={removing !== null} onClick={() => void remove(tool)}>
              {t(removing === tool.toolCode ? "plugins.removing" : "plugins.remove")}
            </button>
          </article>
        ))}
        {builtInTools.filter(({ code }) => !tools.some((tool) => tool.toolCode === code))
          .map(({ code, name, description, Icon }) => (
            <Link className="tool-card" to={`/tools/${code}`} key={code}>
              <div className="tool-card-icon"><Icon size={28} /></div>
              <h2>{name}</h2>
              <p>{description}</p>
            </Link>
          ))}
      </div>

    </div>
  );
}
