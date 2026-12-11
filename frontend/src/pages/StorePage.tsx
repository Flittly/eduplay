import { useEffect, useState, type FormEvent } from "react";
import { Package } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ApiError,
  cloudDownloadPackage,
  cloudListStoreGames,
  cloudListStoreTools,
  cloudLoginLocal,
  cloudRedeemCode,
  cloudRedeemTool,
  cloudRegisterLocal,
  installDownloadedPackage,
  installStoreTool,
  listInstalledGames,
  listInstalledTools,
  uninstallGame
} from "../api";
import { useFeedback } from "../components/FeedbackProvider";
import InfoDialog from "../components/InfoDialog";
import Modal from "../components/Modal";
import { useTranslation } from "../i18n";
import { syncPluginInstallations } from "../pluginUsage";
import {
  clearSavedCredentials,
  loadSavedCredentials,
  saveCredentials
} from "../rememberCredentials";
import type { InstalledGame, StoreGame, StoreTool, ToolPlugin, User } from "../types";

interface StorePageProps {
  token: string;
}

const CLOUD_TOKEN_KEY = "eduplay.cloud.token";
const CLOUD_USER_KEY = "eduplay.cloud.user";

function readCloudUser(): User | null {
  try {
    const raw = localStorage.getItem(CLOUD_USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function versionSegments(version: string): number[] {
  return version.split(".").map((part) => {
    const value = Number.parseInt(part, 10);
    return Number.isFinite(value) ? value : 0;
  });
}

/**
 * 云端版本是否比本机已装版本更新。
 * 不能用 `!==` 判断：本地 1.2.0、云端 1.1.0 时也会算成「有更新」，
 * 界面就会劝老师把新版本「更新」回旧版本。
 */
function isNewerVersion(candidate: string, current: string): boolean {
  const next = versionSegments(candidate);
  const prev = versionSegments(current);
  const length = Math.max(next.length, prev.length);
  for (let i = 0; i < length; i += 1) {
    const left = next[i] ?? 0;
    const right = prev[i] ?? 0;
    if (left !== right) {
      return left > right;
    }
  }
  return false;
}

export default function StorePage({ token }: StorePageProps) {
  const { t } = useTranslation();
  const { confirm, showToast } = useFeedback();
  const [params, setParams] = useSearchParams();
  const isToolStore = params.get("category") === "tools";
  const [games, setGames] = useState<StoreGame[]>([]);
  const [selectedTag, setSelectedTag] = useState("");
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  const [installedGames, setInstalledGames] = useState<InstalledGame[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyGameCode, setBusyGameCode] = useState<string | null>(null);
  const [infoGame, setInfoGame] = useState<StoreGame | null>(null);

  const [cloudToken, setCloudToken] = useState<string | null>(
    () => localStorage.getItem(CLOUD_TOKEN_KEY)
  );
  const [cloudUser, setCloudUser] = useState<User | null>(readCloudUser);
  const savedCloud = loadSavedCredentials("cloud");
  const [cloudMode, setCloudMode] = useState<"login" | "register">("login");
  const [cloudUsername, setCloudUsername] = useState(
    savedCloud?.username ?? ""
  );
  const [cloudPassword, setCloudPassword] = useState(
    savedCloud?.password ?? ""
  );
  const [cloudRememberPassword, setCloudRememberPassword] = useState(
    Boolean(savedCloud)
  );
  const [cloudNickname, setCloudNickname] = useState("");
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudError, setCloudError] = useState("");

  const [redeemGame, setRedeemGame] = useState<StoreGame | null>(null);
  const [code, setCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);

  async function loadInstalled() {
    const installed = await listInstalledGames(token);
    setInstalledGames(installed);
    return installed;
  }

  function mergeCloudGames(
    cloudGames: StoreGame[],
    installed: InstalledGame[]
  ): StoreGame[] {
    const installedMap = new Map(installed.map((item) => [item.gameCode, item]));
    return cloudGames.map((game) => {
      const local = installedMap.get(game.gameCode);
      return {
        ...game,
        // 云端返回的 coverUrl 是 /api/v1/... 形式，改走 /cloud-api 代理
        coverUrl: game.coverUrl
          ? game.coverUrl.replace(/^\/api\/v1/, "/cloud-api/api/v1")
          : null,
        installed: Boolean(local),
        installedVersion: local?.installedVersion ?? null,
        updateAvailable: Boolean(
          local && isNewerVersion(game.version, local.installedVersion)
        )
      };
    });
  }

  async function loadStore(installed: InstalledGame[] = installedGames) {
    if (!cloudToken) {
      setGames([]);
      return;
    }
    setLoading(true);
    try {
      const cloudGames = await cloudListStoreGames(cloudToken);
      setGames(mergeCloudGames(cloudGames, installed));
      setError("");
    } catch (err) {
      // 云端令牌过期时，界面会停在「已登录」但商城永远是空的。
      // 直接把云端登录态清掉，让用户回到登录卡片重新登。
      if (handleCloudAuthError(err)) {
        return;
      }
      setError(err instanceof Error ? err.message : "加载云端商城失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isToolStore) return;
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        if (cloudToken) {
          const [installed, storeGames] = await Promise.all([
            loadInstalled(),
            cloudListStoreGames(cloudToken)
          ]);
          if (!cancelled) {
            setGames(mergeCloudGames(storeGames, installed));
            setError("");
          }
        } else {
          await loadInstalled();
          if (!cancelled) {
            setGames([]);
          }
        }
      } catch (err) {
        if (!cancelled) {
          if (handleCloudAuthError(err)) {
            return;
          }
          setError(err instanceof Error ? err.message : "加载商城失败");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [token, cloudToken, isToolStore]);

  async function handleCloudSubmit() {
    setCloudError("");
    setCloudBusy(true);
    try {
      const result =
        cloudMode === "login"
          ? await cloudLoginLocal({
              username: cloudUsername,
              password: cloudPassword
            })
          : await cloudRegisterLocal({
              username: cloudUsername,
              password: cloudPassword,
              nickname: cloudNickname || cloudUsername
            });
      setCloudToken(result.token);
      setCloudUser(result.user);
      localStorage.setItem(CLOUD_TOKEN_KEY, result.token);
      localStorage.setItem(CLOUD_USER_KEY, JSON.stringify(result.user));
      if (cloudMode === "login") {
        if (cloudRememberPassword) {
          saveCredentials("cloud", {
            username: cloudUsername,
            password: cloudPassword
          });
        } else {
          clearSavedCredentials("cloud");
        }
      }
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : "云端账号操作失败");
    } finally {
      setCloudBusy(false);
    }
  }

  useEffect(() => {
    if (cloudToken) syncPluginInstallations(token);
  }, [token, cloudToken]);

  function handleCloudLogout() {
    setCloudToken(null);
    setCloudUser(null);
    localStorage.removeItem(CLOUD_TOKEN_KEY);
    localStorage.removeItem(CLOUD_USER_KEY);
    setGames([]);
    setSelectedTag("");
    setTagMenuOpen(false);
  }

  /**
   * 云端明确回 401/403 时清掉云端登录态并提示重新登录。
   * 返回 true 表示已经处理，调用方不要再报普通错误。
   */
  function handleCloudAuthError(err: unknown): boolean {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
      handleCloudLogout();
      setCloudError("云端登录已失效，请重新登录");
      return true;
    }
    return false;
  }

  async function handleRedeem() {
    if (!redeemGame || !cloudToken) {
      return;
    }
    setRedeeming(true);
    setError("");
    try {
      await cloudRedeemCode(cloudToken, code);
      setCode("");
      setRedeemGame(null);
      await loadStore(await loadInstalled());
    } catch (err) {
      if (handleCloudAuthError(err)) {
        return;
      }
      setError(err instanceof Error ? err.message : "兑换失败");
    } finally {
      setRedeeming(false);
    }
  }

  async function handleInstall(game: StoreGame) {
    if (!cloudToken) {
      return;
    }
    setBusyGameCode(game.gameCode);
    setError("");
    try {
      const blob = await cloudDownloadPackage(cloudToken, game.gameCode);
      await installDownloadedPackage(
        token,
        game.gameCode,
        blob,
        `${game.gameCode}-${game.version}.zip`
      );
      syncPluginInstallations(token);
      await loadStore(await loadInstalled());
    } catch (err) {
      if (handleCloudAuthError(err)) {
        return;
      }
      setError(err instanceof Error ? err.message : "安装失败");
    } finally {
      setBusyGameCode(null);
    }
  }

  async function handleUninstall(game: StoreGame) {
    const confirmed = await confirm({
      title: `卸载「${game.name}」`,
      message: "卸载后本机将不再保留该游戏，需要时可重新从商城安装。",
      confirmText: "确认卸载",
      danger: true
    });
    if (!confirmed) {
      return;
    }
    setBusyGameCode(game.gameCode);
    setError("");
    try {
      await uninstallGame(token, game.gameCode);
      syncPluginInstallations(token);
      await loadStore(await loadInstalled());
      showToast(`已卸载：${game.name}`, "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "卸载失败");
    } finally {
      setBusyGameCode(null);
    }
  }

  const categories = (
    <div className="login-tabs store-categories" role="group" aria-label={t("pages.store.categories")}>
      <button type="button" className={isToolStore ? "" : "active"} aria-pressed={!isToolStore} onClick={() => setParams({})}>
        {t("pages.store.games")}
      </button>
      <button type="button" className={isToolStore ? "active" : ""} aria-pressed={isToolStore} onClick={() => setParams({ category: "tools" })}>
        {t("pages.store.tools")}
      </button>
    </div>
  );

  if (!cloudToken || !cloudUser) {
    return (
      <div className="page-content">
        <header className="page-header">
          <div>
            <p className="page-kicker">EduPlay Cloud Store</p>
            <h1>{t("pages.store.title")}</h1>
            <p>{t("pages.store.subtitle")}</p>
          </div>
        </header>

        {categories}

        <form
          className="cloud-login-card"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (!cloudBusy && cloudUsername.trim() && cloudPassword.trim()) {
              void handleCloudSubmit();
            }
          }}
        >
          <h2>登录云端账号</h2>
          <p>登录云端教师账号后，即可下载游戏和工具。</p>

          <div className="login-tabs">
            <button
              type="button"
              className={cloudMode === "login" ? "active" : ""}
              onClick={() => setCloudMode("login")}
            >
              登录
            </button>
            <button
              type="button"
              className={cloudMode === "register" ? "active" : ""}
              onClick={() => setCloudMode("register")}
            >
              注册
            </button>
          </div>

          <label>
            用户名
            <input
              value={cloudUsername}
              onChange={(event) => setCloudUsername(event.target.value)}
            />
          </label>
          <label>
            密码
            <input
              type="password"
              value={cloudPassword}
              onChange={(event) => setCloudPassword(event.target.value)}
            />
          </label>
          {cloudMode === "login" && (
            <label className="remember-row">
              <input
                type="checkbox"
                checked={cloudRememberPassword}
                onChange={(event) =>
                  setCloudRememberPassword(event.target.checked)
                }
              />
              <span>记住密码</span>
            </label>
          )}
          {cloudMode === "register" && (
            <label>
              昵称
              <input
                value={cloudNickname}
                onChange={(event) => setCloudNickname(event.target.value)}
                placeholder="例如：王老师"
              />
            </label>
          )}

          {cloudError && <div className="error">{cloudError}</div>}

          <button
            type="submit"
            className="primary"
            disabled={
              cloudBusy || !cloudUsername.trim() || !cloudPassword.trim()
            }
          >
            {cloudBusy
              ? "处理中..."
              : cloudMode === "login"
                ? "登录云端账号"
                : "注册云端账号"}
          </button>
        </form>
      </div>
    );
  }

  const tagNames = Array.from(
    new Set(
      games.flatMap((game) => game.tags?.map((tag) => tag.name) ?? [])
    )
  );
  const filteredGames = selectedTag
    ? games.filter((game) =>
        game.tags?.some((tag) => tag.name === selectedTag)
      )
    : games;

  return (
    <div className="page-content">
      <header className="page-header">
        <div>
          <p className="page-kicker">EduPlay Cloud Store</p>
          <h1>{t("pages.store.title")}</h1>
          <p>
            {t("pages.store.cloudPrefix")}
            {cloudUser.username}
          </p>
        </div>
        <div className="store-actions">
          {!isToolStore && <span className="points-card">
            已安装 {installedGames.length}
          </span>}
          <button className="secondary" onClick={handleCloudLogout}>
            退出云端
          </button>
        </div>
      </header>

      {categories}
      {isToolStore ? (
        <ToolStore token={token} cloudToken={cloudToken} onAuthError={handleCloudAuthError} />
      ) : loading ? (
        <p role="status">{t("pages.store.loading")}</p>
      ) : <>
      {error && <div className="error">{error}</div>}

      {tagNames.length > 0 && (
        <div className="tag-filter-wrap">
          <button
            className="tag-filter-toggle"
            onClick={() => setTagMenuOpen((open) => !open)}
          >
            {selectedTag ? `标签：${selectedTag}` : "标签筛选"} ▾
          </button>
          {tagMenuOpen && (
            <div className="tag-filter-bar">
              <button
                className={selectedTag === "" ? "active" : ""}
                onClick={() => setSelectedTag("")}
              >
                全部
              </button>
              {tagNames.map((name) => (
                <button
                  key={name}
                  className={selectedTag === name ? "active" : ""}
                  onClick={() => setSelectedTag(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="game-grid">
        {filteredGames.map((game) => {
          const busy = busyGameCode === game.gameCode;
          const free = game.accessMode === "FREE";
          return (
            <article key={game.gameCode} className="store-card">
              {game.coverUrl ? (
                <img
                  className="game-cover"
                  src={game.coverUrl}
                  alt={game.name}
                />
              ) : (
                <div className="game-card-icon">🗺️</div>
              )}
              <div className="store-title-row">
                <h3>{game.name}</h3>
                <button
                  className="game-info-badge"
                  type="button"
                  title="查看游戏介绍与版权"
                  aria-label={`查看 ${game.name} 介绍`}
                  onClick={() => setInfoGame(game)}
                >
                  i
                </button>
              </div>
              <p>{game.description}</p>

              {game.tags && game.tags.length > 0 && (
                <div className="game-tag-list">
                  {game.tags.map((tag) => (
                    <span
                      key={`${tag.category}-${tag.name}`}
                      className={`game-tag tag-${tag.category.toLowerCase()}`}
                    >
                      {tag.name}
                    </span>
                  ))}
                </div>
              )}

              <div className="store-meta">
                <span>版本：{game.version}</span>
                <span>
                  {free ? "免费下载" : game.owned ? "已拥有" : "需兑换码"} ·{" "}
                  {game.installed ? "本机已安装" : "本机未安装"}
                </span>
              </div>

              {!free && !game.owned ? (
                <>
                  <button
                    className="primary full-button"
                    disabled={busy}
                    onClick={() => setRedeemGame(game)}
                  >
                    兑换激活码
                  </button>
                  {game.installed && (
                    <button
                      className="secondary full-button"
                      disabled={busy}
                      onClick={() => handleUninstall(game)}
                    >
                      {busy ? "处理中..." : "卸载"}
                    </button>
                  )}
                </>
              ) : game.updateAvailable && game.installed ? (
                <button
                  className="primary full-button"
                  disabled={busy}
                  onClick={() => handleInstall(game)}
                >
                  {busy ? "更新中..." : `更新到 ${game.version}`}
                </button>
              ) : game.installed ? (
                <button
                  className="secondary full-button"
                  disabled={busy}
                  onClick={() => handleUninstall(game)}
                >
                  {busy ? "处理中..." : "卸载"}
                </button>
              ) : (
                <button
                  className="primary full-button"
                  disabled={busy}
                  onClick={() => handleInstall(game)}
                >
                  {busy ? "下载安装中..." : free ? "免费下载安装" : "下载并安装"}
                </button>
              )}
            </article>
          );
        })}
      </div>

      {infoGame && (
        <InfoDialog game={infoGame} onClose={() => setInfoGame(null)} />
      )}

      {redeemGame && (
        <Modal
          onClose={() => setRedeemGame(null)}
          preventClose={redeeming}
          ariaLabel={`兑换 ${redeemGame.name}`}
        >
          <form
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              if (code.trim() && !redeeming) {
                void handleRedeem();
              }
            }}
          >
            <h2>兑换 {redeemGame.name}</h2>
            <p>请输入购买后获得的激活码</p>
            <label>
              激活码
              <input
                autoFocus
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="PROVINCE-PUZZLE-2026"
              />
            </label>
            <div className="modal-actions">
              <button
                type="submit"
                className="primary"
                disabled={!code.trim() || redeeming}
              >
                {redeeming ? "兑换中..." : "确认兑换"}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={redeeming}
                onClick={() => setRedeemGame(null)}
              >
                取消
              </button>
            </div>
          </form>
        </Modal>
      )}
      </>}
    </div>
  );
}

function ToolStore({ token, cloudToken, onAuthError }: {
  token: string;
  cloudToken: string;
  onAuthError: (err: unknown) => boolean;
}) {
  const { t } = useTranslation();
  const { confirm, showToast } = useFeedback();
  const [catalog, setCatalog] = useState<StoreTool[]>([]);
  const [installed, setInstalled] = useState<ToolPlugin[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [redeemTool, setRedeemTool] = useState<StoreTool | null>(null);
  const [redeemCode, setRedeemCode] = useState("");
  const [redeemError, setRedeemError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([cloudListStoreTools(cloudToken), listInstalledTools(token)])
      .then(([products, local]) => {
        if (!active) return;
        setCatalog(products);
        setInstalled(local);
      }).catch((err: Error) => {
        if (active && !onAuthError(err)) setError(err.message);
      }).finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [token, cloudToken]);

  async function install(tool: ToolPlugin) {
    setError("");
    setBusy(tool.toolCode);
    try {
      const result = await installStoreTool(token, cloudToken, tool);
      syncPluginInstallations(token);
      setInstalled((items) => [...items.filter((item) => item.toolCode !== result.toolCode), result]);
    } catch (err) {
      if (!onAuthError(err)) setError(err instanceof Error ? err.message : t("plugins.loadFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function redeem() {
    if (!redeemTool || !redeemCode.trim() || busy) return;
    setBusy(redeemTool.toolCode);
    setRedeemError("");
    try {
      await cloudRedeemTool(cloudToken, redeemTool.toolCode, redeemCode);
      setCatalog((items) => items.map((item) => item.toolCode === redeemTool.toolCode ? { ...item, owned: true } : item));
      setRedeemTool(null);
    } catch (err) {
      if (!onAuthError(err)) setRedeemError(err instanceof Error ? err.message : t("plugins.loadFailed"));
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <p role="status">{t("pages.store.loading")}</p>;

  return (
    <>
      {error && <div className="error" role="alert">{error}</div>}
      {!error && catalog.length === 0 && <div className="empty-state">{t("pages.store.noTools")}</div>}
      <div className="game-grid">
        {catalog.map((tool) => {
          const local = installed.find((item) => item.toolCode === tool.toolCode);
          const update = local && isNewerVersion(tool.version, local.version);
          const requiresCode = tool.accessMode === "CODE" && !tool.owned;
          return (
            <article className="store-card" key={tool.toolCode}>
              <div className="game-card-icon"><Package size={28} /></div>
              <h3>{tool.name}</h3>
              <p>{tool.description}</p>
              <div className="store-meta">
                <span>v{tool.version}</span>
                <span>{t(requiresCode ? "plugins.codeRequired" : tool.accessMode === "CODE" ? "plugins.owned" : "plugins.free")}</span>
                {local && <span>{t("plugins.installed")} v{local.version}</span>}
              </div>
              {local && (!update || requiresCode) && (
                <Link className="primary button-link full-button" to={`/tools/plugin/${tool.toolCode}`}>{t("plugins.open")}</Link>
              )}
              {requiresCode ? (
                <button className="primary full-button" disabled={busy !== null} onClick={() => {
                  setRedeemError("");
                  setRedeemCode("");
                  setRedeemTool(tool);
                }}>{t("plugins.redeem")}</button>
              ) : (!local || update) && (
                <button className="primary full-button" disabled={busy !== null} onClick={() => void install(tool)}>
                  {t(busy === tool.toolCode ? "plugins.installing" : update ? "plugins.update" : "plugins.install")}
                </button>
              )}
            </article>
          );
        })}
      </div>
      {redeemTool && (
        <Modal
          onClose={() => setRedeemTool(null)}
          preventClose={Boolean(busy)}
          ariaLabel={`${t("plugins.redeem")} · ${redeemTool.name}`}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void redeem();
            }}
          >
            <h2 id="tool-redeem-title">
              {t("plugins.redeem")} · {redeemTool.name}
            </h2>
            <label>
              {t("plugins.codeLabel")}
              <input
                autoFocus
                value={redeemCode}
                maxLength={64}
                onChange={(event) => setRedeemCode(event.target.value)}
              />
            </label>
            {redeemError && (
              <div className="error" role="alert">
                {redeemError}
              </div>
            )}
            <div className="modal-actions">
              <button
                type="submit"
                className="primary"
                disabled={Boolean(busy) || !redeemCode.trim()}
              >
                {t("plugins.redeemConfirm")}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={Boolean(busy)}
                onClick={() => setRedeemTool(null)}
              >
                {t("plugins.cancel")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
