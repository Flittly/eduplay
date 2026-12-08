import { useEffect, useState } from "react";
import { RotateCw } from "lucide-react";
import {
  checkCloudHealth,
  downloadDiagnosis,
  exportAllData,
  getPlatformSettings,
  updateCloudBaseUrl,
  updatePluginInstallDir
} from "../api";
import { clearSavedCredentials } from "../rememberCredentials";
import { useTranslation } from "../i18n";
import { readStoredTheme, saveTheme, type Theme } from "../theme";
import { PLATFORM_COPYRIGHT, PLATFORM_DEVELOPER } from "../components/InfoDialog";
import type { PlatformSettings } from "../types";

interface SettingsPageProps {
  token: string;
  userRole: string;
}

type CloudStatus = "checking" | "online" | "offline";

export default function SettingsPage({ token, userRole }: SettingsPageProps) {
  const { lang, setLang, t } = useTranslation();
  const [theme, setTheme] = useState<Theme>(readStoredTheme);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [loadError, setLoadError] = useState("");
  const [pluginDirInput, setPluginDirInput] = useState("");
  const [savingDir, setSavingDir] = useState(false);
  const [cloudUrlInput, setCloudUrlInput] = useState("");
  const [savingCloudUrl, setSavingCloudUrl] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [cloudStatus, setCloudStatus] = useState<CloudStatus>("checking");
  const [ballMode, setBallMode] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [diagnosing, setDiagnosing] = useState(false);

  const isTeacher = userRole === "TEACHER" || userRole === "SUPER_ADMIN";

  // 桌面壳暴露的能力标记。网页版（java -jar + 浏览器）没有这个对象，
  // 于是整个「桌面行为」分区自动隐藏。
  const isDesktop = typeof window !== "undefined" && !!window.eduplayDesktop;

  useEffect(() => {
    if (!isDesktop) return;
    window.eduplayDesktop
      ?.getDesktopSettings()
      .then((s) => setBallMode(s?.ballMode === true))
      .catch(() => {});
  }, [isDesktop]);

  useEffect(() => {
    getPlatformSettings(token)
      .then((result) => {
        setSettings(result);
        setPluginDirInput(result.pluginInstallDir);
        setCloudUrlInput(result.cloudBaseUrl);
      })
      .catch((err) =>
        setLoadError(err instanceof Error ? err.message : String(err))
      );
    checkCloudHealth().then((ok) => setCloudStatus(ok ? "online" : "offline"));
  }, [token]);

  async function handleSaveDir() {
    if (!pluginDirInput.trim() || savingDir) {
      return;
    }
    setSavingDir(true);
    setNotice("");
    setError("");
    try {
      const result = await updatePluginInstallDir(token, pluginDirInput.trim());
      setSettings(result);
      setPluginDirInput(result.pluginInstallDir);
      setNotice(t("settings.plugins.done"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("settings.message.failed"));
    } finally {
      setSavingDir(false);
    }
  }

  async function handleSaveCloudUrl() {
    if (!cloudUrlInput.trim() || savingCloudUrl) {
      return;
    }
    setSavingCloudUrl(true);
    setNotice("");
    setError("");
    try {
      const result = await updateCloudBaseUrl(token, cloudUrlInput.trim());
      setSettings(result);
      setCloudUrlInput(result.cloudBaseUrl);
      setNotice(t("settings.cloud.saved"));
      // 重新检测云端可达性
      setCloudStatus("checking");
      checkCloudHealth().then((ok) => setCloudStatus(ok ? "online" : "offline"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("settings.message.failed"));
    } finally {
      setSavingCloudUrl(false);
    }
  }

  function handleClearCredentials() {
    clearSavedCredentials("local");
    clearSavedCredentials("cloud");
    setNotice(t("settings.data.cleared"));
  }

  /**
   * 导出全量数据。后端用 H2 的 BACKUP TO 取一致快照（运行中直接复制 mv.db
   * 可能拿到写了一半的文件），返回的 zip 里含数据库和一份中文恢复说明。
   */
  async function handleExportAll() {
    if (exporting) {
      return;
    }
    setExporting(true);
    setNotice("");
    setError("");
    try {
      await exportAllData(token);
      setNotice(t("settings.data.export.done"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("settings.message.failed"));
    } finally {
      setExporting(false);
    }
  }

  /**
   * 生成诊断包。内容包含环境信息、各表行数和最近 200 行日志 —— 出问题时
   * 让用户点一下就能把排查所需的东西一次发过来，比电话里问版本和路径快得多。
   */
  async function handleDiagnose() {
    if (diagnosing) {
      return;
    }
    setDiagnosing(true);
    setNotice("");
    setError("");
    try {
      await downloadDiagnosis(token);
      setNotice(t("settings.data.diagnose.done"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("settings.message.failed"));
    } finally {
      setDiagnosing(false);
    }
  }

  function handleThemeChange(next: Theme) {
    saveTheme(next);
    setTheme(next);
  }

  /**
   * 重新加载界面。等价于浏览器按 F5：登录状态存在 localStorage，
   * 后端已做前端路由兜底，所以刷新后仍停在当前页面，不会被打回首页。
   */
  function handleReload() {
    window.location.reload();
  }

  async function handleBallModeChange(next: boolean) {
    const previous = ballMode;
    setError("");
    setBallMode(next);
    try {
      await window.eduplayDesktop?.setDesktopSetting("ballMode", next);
      setNotice(next ? t("settings.desktop.ballOn") : t("settings.desktop.ballOff"));
    } catch {
      // 写盘失败必须回滚：否则按钮停在「已开启」，但桌面上的球根本没出现，
      // 老师会反复点同一下，越点越困惑。
      setBallMode(previous);
      setError(t("settings.message.failed"));
    }
  }

  return (
    <div className="page-content settings-page">
      <header className="page-header">
        <div>
          <p className="page-kicker">{t("settings.kicker")}</p>
          <h1>{t("settings.title")}</h1>
          <p>{t("settings.subtitle")}</p>
        </div>
      </header>

      {loadError && <div className="error">{loadError}</div>}
      {notice && <div className="success-tip">{notice}</div>}
      {error && <div className="error">{error}</div>}

      {/* 通用 */}
      <section className="settings-card">
        <h2>{t("settings.section.general")}</h2>
        <div className="settings-row">
          <div className="settings-row-label">
            <strong>{t("settings.language")}</strong>
            <span>{t("settings.language.hint")}</span>
          </div>
          <div className="language-switch">
            <button
              type="button"
              className={lang === "zh" ? "active" : ""}
              onClick={() => setLang("zh")}
            >
              中文
            </button>
            <button
              type="button"
              className={lang === "en" ? "active" : ""}
              onClick={() => setLang("en")}
            >
              English
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div className="settings-row-label">
            <strong>{t("settings.theme")}</strong>
            <span>{t("settings.theme.hint")}</span>
          </div>
          <div className="language-switch theme-switch">
            <button
              type="button"
              className={theme === "paper" ? "active" : ""}
              onClick={() => handleThemeChange("paper")}
            >
              {t("settings.theme.paper")}
            </button>
            <button
              type="button"
              className={theme === "white" ? "active" : ""}
              onClick={() => handleThemeChange("white")}
            >
              {t("settings.theme.white")}
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div className="settings-row-label">
            <strong>{t("settings.reload")}</strong>
            <span>{t("settings.reload.hint")}</span>
          </div>
          <button className="secondary" type="button" onClick={handleReload}>
            <RotateCw size={16} />
            {t("settings.reload.action")}
          </button>
        </div>
      </section>

      {/* 游戏安装位置（仅教师） */}
      {isTeacher && (
        <section className="settings-card">
          <h2>{t("settings.section.plugins")}</h2>
          <div className="settings-row settings-row-column">
            <div className="settings-row-label">
              <strong>{t("settings.plugins.current")}</strong>
              <span>{t("settings.plugins.hint")}</span>
            </div>
            <input
              type="text"
              value={pluginDirInput}
              onChange={(event) => setPluginDirInput(event.target.value)}
              placeholder="D:/EduPlayGames"
              spellCheck={false}
            />
            <button
              className="primary"
              type="button"
              disabled={savingDir ||
                !settings ||
                pluginDirInput.trim() === settings.pluginInstallDir}
              onClick={() => void handleSaveDir()}
            >
              {savingDir ? t("settings.plugins.saving") : t("settings.plugins.save")}
            </button>
          </div>
        </section>
      )}

      {/* 云端服务（仅教师） */}
      {isTeacher && (
        <section className="settings-card">
          <h2>{t("settings.section.cloud")}</h2>
          <div className="settings-row settings-row-column">
            <div className="settings-row-label">
              <strong>{t("settings.cloud.url")}</strong>
              <span>{t("settings.cloud.hint")}</span>
            </div>
            <input
              type="text"
              value={cloudUrlInput}
              onChange={(event) => setCloudUrlInput(event.target.value)}
              placeholder="http://192.168.1.100:17070"
              spellCheck={false}
            />
            <button
              className="primary"
              type="button"
              disabled={savingCloudUrl ||
                !settings ||
                cloudUrlInput.trim() === settings.cloudBaseUrl}
              onClick={() => void handleSaveCloudUrl()}
            >
              {savingCloudUrl ? t("settings.plugins.saving") : t("settings.cloud.save")}
            </button>
          </div>
        </section>
      )}

      {/* 桌面行为（仅桌面端） */}
      {isDesktop && (
        <section className="settings-card">
          <h2>{t("settings.section.desktop")}</h2>
          <div className="settings-row">
            <div className="settings-row-label">
              <strong>{t("settings.desktop.ball")}</strong>
              <span>{t("settings.desktop.ball.hint")}</span>
            </div>
            <button
              type="button"
              className={ballMode ? "primary" : "secondary"}
              onClick={() => void handleBallModeChange(!ballMode)}
            >
              {ballMode
                ? t("settings.desktop.ball.enabled")
                : t("settings.desktop.ball.disabled")}
            </button>
          </div>
        </section>
      )}

      {/* 平台信息 */}
      <section className="settings-card">
        <h2>{t("settings.section.info")}</h2>
        <ul className="settings-info-list">
          <li>
            <span>{t("settings.info.version")}</span>
            <strong>v{settings?.version ?? "…"}</strong>
          </li>
          <li>
            <span>{t("settings.info.port")}</span>
            <strong>{settings?.serverPort ?? "…"}</strong>
          </li>
          <li>
            <span>{t("settings.info.db")}</span>
            <strong className="settings-path">{settings?.databasePath ?? "…"}</strong>
          </li>
          <li>
            <span>{t("settings.info.cloud")}</span>
            <strong>
              <span className={`status-dot status-${cloudStatus}`} />
              {cloudStatus === "checking"
                ? t("settings.cloud.checking")
                : cloudStatus === "online"
                  ? t("settings.cloud.online")
                  : t("settings.cloud.offline")}
            </strong>
          </li>
        </ul>
      </section>

      {/* 数据与隐私 */}
      <section className="settings-card">
        <h2>{t("settings.section.data")}</h2>
        {userRole === "SUPER_ADMIN" && (
          <>
            <div className="settings-row">
              <div className="settings-row-label">
                <strong>{t("settings.data.export")}</strong>
                <span>{t("settings.data.export.hint")}</span>
              </div>
              <button
                className="secondary"
                type="button"
                onClick={() => void handleExportAll()}
                disabled={exporting}
              >
                {exporting ? t("settings.data.working") : t("settings.data.export")}
              </button>
            </div>
            <div className="settings-row">
              <div className="settings-row-label">
                <strong>{t("settings.data.diagnose")}</strong>
                <span>{t("settings.data.diagnose.hint")}</span>
              </div>
              <button
                className="secondary"
                type="button"
                onClick={() => void handleDiagnose()}
                disabled={diagnosing}
              >
                {diagnosing ? t("settings.data.working") : t("settings.data.diagnose")}
              </button>
            </div>
          </>
        )}
        <div className="settings-row">
          <div className="settings-row-label">
            <strong>{t("settings.data.clear")}</strong>
            <span>{t("settings.data.hint")}</span>
          </div>
          <button className="secondary" type="button" onClick={handleClearCredentials}>
            {t("settings.data.clear")}
          </button>
        </div>
      </section>

      {/* 关于 */}
      <section className="settings-card">
        <h2>{t("settings.section.about")}</h2>
        <ul className="settings-info-list">
          <li>
            <span>EduPlay</span>
            <strong>奇偶瓜肥教育平台 · Multi-Subject Education Game Platform</strong>
          </li>
          <li>
            <span>Developer</span>
            <strong>{PLATFORM_DEVELOPER}</strong>
          </li>
          <li>
            <span>©</span>
            <strong>{PLATFORM_COPYRIGHT}</strong>
          </li>
        </ul>
      </section>
    </div>
  );
}
