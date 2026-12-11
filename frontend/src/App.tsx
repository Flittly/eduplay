import { Suspense, lazy, useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "./layout/AppLayout";
import { LanguageProvider } from "./i18n";
import ErrorBoundary from "./components/ErrorBoundary";
import { FeedbackProvider } from "./components/FeedbackProvider";
import LoadingSkeleton from "./components/LoadingSkeleton";
import { ApiError, getCurrentUser, logout, setUnauthorizedHandler } from "./api";
import { syncPluginInstallations } from "./pluginUsage";
import type { User } from "./types";

const ClassesPage = lazy(() => import("./pages/ClassesPage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const GamePage = lazy(() => import("./pages/GamePage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const RedPacketPage = lazy(() => import("./pages/RedPacketPage"));
const RollCallPage = lazy(() => import("./pages/RollCallPage"));
const RandomPickPage = lazy(() => import("./pages/RandomPickPage"));
const SeatingPage = lazy(() => import("./pages/SeatingPage"));
const StorePage = lazy(() => import("./pages/StorePage"));
const StudentPointsPage = lazy(() => import("./pages/StudentPointsPage"));
const StudentRosterPage = lazy(() => import("./pages/StudentRosterPage"));
const ToolboxPage = lazy(() => import("./pages/ToolboxPage"));
const ToolPluginPage = lazy(() => import("./pages/ToolPluginPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));

const USER_STORAGE_KEY = "eduplay.user";
const TOKEN_STORAGE_KEY = "eduplay.token";

function readStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function readStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export default function App() {
  const [user, setUser] = useState<User | null>(readStoredUser);
  const [token, setToken] = useState<string | null>(readStoredToken);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setToken(null);
      localStorage.removeItem(USER_STORAGE_KEY);
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    if (!token) {
      return;
    }

    getCurrentUser(token)
      .then((currentUser) => {
        setUser(currentUser);
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(currentUser));
      })
      .catch((err) => {
        // 只有后端明确回答「令牌无效」才清凭证。
        // 后端没起来、局域网抖动、代理 502 时保留登录态 —— 否则老师
        // 一开电脑（服务还在启动中）就被踢回登录页，还得重输密码。
        //
        // 只看 401：403 的语义是「已登录但没权限」（例如教师账号碰到管理员接口），
        // 把 403 也当成凭证失效会把一个正常的权限提示变成强制下线。
        // 账号被禁用后端返回的也是 401（文案里会写明原因）。
        const rejected = err instanceof ApiError && err.status === 401;
        if (!rejected) {
          return;
        }
        setUser(null);
        setToken(null);
        localStorage.removeItem(USER_STORAGE_KEY);
        localStorage.removeItem(TOKEN_STORAGE_KEY);
      });
  }, [token]);

  useEffect(() => {
    if (user) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_STORAGE_KEY);
    }
  }, [user]);

  useEffect(() => {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const sync = () => syncPluginInstallations(token);
    sync();
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, [token]);

  function handleAuthenticated(authToken: string, currentUser: User) {
    setToken(authToken);
    setUser(currentUser);
  }

  function handleLogout() {
    if (token) {
      void logout(token).catch(() => undefined);
    }
    setToken(null);
    setUser(null);
  }

  const isTeacher = user?.role === "TEACHER";

  return (
    <ErrorBoundary>
      <LanguageProvider>
        <FeedbackProvider>
          <Suspense
            fallback={
              <div className="page-content">
                <section className="panel">
                  <LoadingSkeleton rows={5} label="正在加载页面..." />
                </section>
              </div>
            }
          >
            <Routes>
        <Route
          path="/login"
          element={
            user ? (
              <Navigate to="/" replace />
            ) : (
              <LoginPage onAuthenticated={handleAuthenticated} />
            )
          }
        />

        <Route
          element={
            user && token ? (
              <AppLayout
                user={user}
                token={token}
                onLogout={handleLogout}
                onUserUpdated={setUser}
              />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        >
          <Route
            path="/"
            element={<DashboardPage token={token ?? ""} />}
          />
          <Route
            path="/game/:gameCode"
            element={<GamePage token={token ?? ""} />}
          />
          <Route
            path="/store"
            element={<StorePage token={token ?? ""} />}
          />
          <Route
            path="/tools"
            element={
              isTeacher ? (
                <ToolboxPage token={token ?? ""} />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/tools/plugin/:toolCode"
            element={
              isTeacher ? (
                <ToolPluginPage token={token ?? ""} userId={user?.id ?? 0} />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/tools/roll-call"
            element={
              isTeacher ? (
                <RollCallPage token={token ?? ""} />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/tools/random-pick"
            element={
              isTeacher ? (
                <RandomPickPage token={token ?? ""} />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/tools/seating"
            element={
              isTeacher ? (
                <SeatingPage token={token ?? ""} />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/tools/red-packet"
            element={
              isTeacher ? <RedPacketPage /> : <Navigate to="/" replace />
            }
          />
          <Route
            path="/teacher/points"
            element={
              isTeacher ? (
                <StudentPointsPage token={token ?? ""} />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/students"
            element={
              isTeacher ? (
                <StudentRosterPage token={token ?? ""} />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/classes"
            element={
              isTeacher ? (
                <ClassesPage token={token ?? ""} />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/settings"
            element={
              <SettingsPage token={token ?? ""} userRole={user?.role ?? ""} />
            }
          />
        </Route>

        <Route
          path="*"
          element={<Navigate to={user ? "/" : "/login"} replace />}
        />
            </Routes>
          </Suspense>
        </FeedbackProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}
