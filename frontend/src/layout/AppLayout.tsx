import { useState } from "react";
import {
  Info,
  LogOut,
  Map,
  PanelLeftClose,
  PanelLeftOpen,
  School,
  Settings,
  ShoppingBag,
  UserCog,
  Users,
  Wrench
} from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";
import FloatingPick from "../components/FloatingPick";
import InfoDialog from "../components/InfoDialog";
import ProfileDialog from "../components/ProfileDialog";
import { useTranslation } from "../i18n";
import type { User } from "../types";

interface AppLayoutProps {
  user: User;
  token: string;
  onLogout: () => void;
  onUserUpdated: (user: User) => void;
}

export default function AppLayout({
  user,
  token,
  onLogout,
  onUserUpdated
}: AppLayoutProps) {
  const [aboutOpen, setAboutOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("eduplay.sidebar.collapsed") === "1";
    } catch {
      return false;
    }
  });
  const { t } = useTranslation();

  function toggleSidebar() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("eduplay.sidebar.collapsed", next ? "1" : "0");
      } catch {
        // 忽略存储异常
      }
      return next;
    });
  }

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `side-link ${isActive ? "active" : ""}`;

  return (
    <>
      <div className={`app-shell${collapsed ? " is-collapsed" : ""}`}>
        <aside className="sidebar">
          <div className="brand">
            <img
              className="brand-logo brand-logo-img"
              src="/eduplay-logo.png"
              alt="EduPlay"
            />
            {!collapsed && (
              <div className="brand-text">
                <strong>EduPlay</strong>
                <span>奇偶瓜肥教育平台</span>
                <span className="brand-version">v{__APP_VERSION__}</span>
              </div>
            )}
            <button
              type="button"
              className="sidebar-toggle"
              title={collapsed ? "展开侧边栏" : "收起侧边栏"}
              aria-label={collapsed ? "展开侧边栏" : "收起侧边栏"}
              onClick={toggleSidebar}
            >
              {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
          </div>

          <nav className="side-nav">
            <NavLink to="/" className={navLinkClass}>
              <Map size={18} />
              <span>{t("nav.games")}</span>
            </NavLink>

            <NavLink to="/store" className={navLinkClass}>
              <ShoppingBag size={18} />
              <span>{t("nav.store")}</span>
            </NavLink>

            {user.role === "TEACHER" && (
              <NavLink to="/teacher/points" className={navLinkClass}>
                <Users size={18} />
                <span>{t("nav.points")}</span>
              </NavLink>
            )}

            {user.role === "TEACHER" && (
              <NavLink to="/teacher/students" className={navLinkClass}>
                <UserCog size={18} />
                <span>{t("nav.students")}</span>
              </NavLink>
            )}

            {user.role === "TEACHER" && (
              <NavLink to="/teacher/classes" className={navLinkClass}>
                <School size={18} />
                <span>{t("nav.classes")}</span>
              </NavLink>
            )}

            {user.role === "TEACHER" && (
              <NavLink to="/tools" className={navLinkClass}>
                <Wrench size={18} />
                <span>{t("nav.tools")}</span>
              </NavLink>
            )}

            <NavLink to="/settings" className={navLinkClass}>
              <Settings size={18} />
              <span>{t("nav.settings")}</span>
            </NavLink>
          </nav>

          <div className="sidebar-footer">
            <button
              className="sidebar-user"
              type="button"
              title="点击查看和编辑个人资料"
              onClick={() => setProfileOpen(true)}
            >
              {/* 首屏用的是 localStorage 里的 user 缓存，可能是旧版本写下的、
                  缺字段的对象；直接 .slice 会抛异常导致整页白屏，
                  而且白屏后连「退出登录」都点不到。 */}
              <div className="avatar">
                {(user.nickname || user.username || "?").slice(0, 1)}
              </div>
              <div className="user-meta">
                <strong>{user.nickname || user.username}</strong>
                <span>
                  {user.role === "TEACHER"
                    ? t("role.teacher")
                    : t("role.student")}
                </span>
              </div>
            </button>
            <button
              className="about-platform-button"
              type="button"
              onClick={() => setAboutOpen(true)}
            >
              <Info size={16} />
              {t("nav.about")}
            </button>
            <button className="logout-button" onClick={onLogout}>
              <LogOut size={16} />
              {t("nav.logout")}
            </button>
          </div>
        </aside>

        <main className="app-main">
          <Outlet />
        </main>
      </div>

      {aboutOpen && <InfoDialog onClose={() => setAboutOpen(false)} />}

      {profileOpen && (
        <ProfileDialog
          user={user}
          token={token}
          onClose={() => setProfileOpen(false)}
          onUpdated={onUserUpdated}
        />
      )}

      {/* 课中随手点名用的小窗：挂在这里所以每个页面都能用，
          游戏全屏时也会跟着 portal 进全屏层（见 FloatingPick）。 */}
      {user.role === "TEACHER" && <FloatingPick token={token} />}
    </>
  );
}
