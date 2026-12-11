import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  listInstalledGames,
  uninstallGame
} from "../api";
import { useFeedback } from "../components/FeedbackProvider";
import InfoDialog from "../components/InfoDialog";
import LoadingSkeleton from "../components/LoadingSkeleton";
import PluginImport from "../components/PluginImport";
import { useTranslation } from "../i18n";
import { syncPluginInstallations } from "../pluginUsage";
import type { InstalledGame } from "../types";

interface DashboardPageProps {
  token: string;
}

export default function DashboardPage({ token }: DashboardPageProps) {
  const { t } = useTranslation();
  const { confirm, showToast } = useFeedback();
  const [games, setGames] = useState<InstalledGame[]>([]);
  const [selectedTag, setSelectedTag] = useState("");
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [uninstallCode, setUninstallCode] = useState<string | null>(null);
  const [infoGame, setInfoGame] = useState<InstalledGame | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const gameList = await listInstalledGames(token);
        if (!cancelled) {
          setGames(gameList);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "加载游戏失败");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleUninstall(game: InstalledGame) {
    const confirmed = await confirm({
      title: `卸载「${game.name}」`,
      message: "卸载后本机将不再保留该游戏，需要时可从商城重新下载。",
      confirmText: "确认卸载",
      danger: true
    });
    if (!confirmed) {
      return;
    }
    setUninstallCode(game.gameCode);
    setError("");
    setNotice("");
    try {
      await uninstallGame(token, game.gameCode);
      syncPluginInstallations(token);
      setGames(await listInstalledGames(token));
      setNotice(`已卸载：${game.name}`);
      showToast(`已卸载：${game.name}`, "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "卸载游戏失败");
    } finally {
      setUninstallCode(null);
    }
  }

  if (loading) {
    return (
      <div className="page-content">
        <section className="panel">
          <LoadingSkeleton rows={5} label="正在加载游戏中心..." />
        </section>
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
          <p className="page-kicker">EduPlay</p>
          <h1>{t("pages.dashboard.title")}</h1>
          <p>{t("pages.dashboard.subtitle")}</p>
        </div>
        <div className="points-card">
          <span>已安装</span>
          <strong>{games.length}</strong>
        </div>
      </header>

      {error && <div className="error">{error}</div>}
      {notice && <div className="success">{notice}</div>}

      <PluginImport token={token} onInstalled={async (plugin) => {
        setError("");
        setNotice("");
        if (plugin.pluginType === "game") {
          setSelectedTag("");
          setGames(await listInstalledGames(token));
        }
      }} />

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
        {filteredGames.length === 0 ? (
          games.length === 0 ? (
            <div className="empty-state">
              <p>你还没有安装任何游戏。</p>
              <Link className="primary button-link" to="/store">
                {t("pages.store.open")}
              </Link>
            </div>
          ) : (
            /* 已经装了游戏、只是标签筛空了：原来这里仍显示「还没有安装任何游戏」，
               老师会以为游戏丢了，实际是要清筛选。 */
            <div className="empty-state">
              <p>标签「{selectedTag}」下没有已安装的游戏。</p>
              <button
                className="secondary"
                type="button"
                onClick={() => setSelectedTag("")}
              >
                清除筛选
              </button>
            </div>
          )
        ) : (
          filteredGames.map((game) => (
            <article
              key={game.gameCode}
              className="game-card game-card-with-actions"
            >
              <div className="game-card-head">
                <Link
                  className="game-card-head-main"
                  to={`/game/${game.gameCode}`}
                >
                  {game.coverUrl ? (
                    <img
                      className="game-cover"
                      src={game.coverUrl}
                      alt={game.name}
                    />
                  ) : (
                    <div className="game-card-icon">🗺️</div>
                  )}
                  <h3>{game.name}</h3>
                </Link>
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
              <Link className="game-card-main" to={`/game/${game.gameCode}`}>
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
                <span className="version">
                  已安装 v{game.installedVersion}
                </span>
              </Link>
              <button
                className="secondary full-button"
                disabled={uninstallCode === game.gameCode}
                onClick={() => void handleUninstall(game)}
              >
                {uninstallCode === game.gameCode ? "卸载中..." : "卸载游戏"}
              </button>
            </article>
          ))
        )}
      </div>

      {infoGame && (
        <InfoDialog game={infoGame} onClose={() => setInfoGame(null)} />
      )}
    </div>
  );
}
