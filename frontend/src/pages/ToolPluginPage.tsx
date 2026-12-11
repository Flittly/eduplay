import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { launchTool, listStudentClasses, listStudents } from "../api";
import { useTranslation } from "../i18n";

export default function ToolPluginPage({ token, userId }: { token: string; userId: number }) {
  const { toolCode = "" } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const frame = useRef<HTMLIFrameElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [launch, setLaunch] = useState<Awaited<ReturnType<typeof launchTool>> | null>(null);
  const [error, setError] = useState("");
  const [rosterApprovedUrl, setRosterApprovedUrl] = useState("");
  const needsRoster = launch?.tool.capabilities?.includes("classroomRoster") ?? false;
  const canOpen = launch && (!needsRoster || rosterApprovedUrl === launch.url) ? launch : null;

  useEffect(() => {
    let active = true;
    setError("");
    setLaunch(null);
    launchTool(token, toolCode).then((result) => {
      if (active) setLaunch(result);
    }).catch((err: Error) => {
      if (active) setError(err.message);
    });
    return () => { active = false; };
  }, [token, toolCode, attempt]);

  useLayoutEffect(() => {
    if (!canOpen) return;
    const storageKey = `eduplay.tool.${userId}.${canOpen.tool.toolCode}`;
    const allowStorage = canOpen.tool.capabilities?.includes("localStorage");

    async function handleRequest(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow || event.origin !== "null"
          || event.data?.channel !== "eduplay.tool.v1" || event.ports.length !== 1) return;
      const [reply] = event.ports;
      const { action, value } = event.data;
      try {
        let data: unknown = null;
        switch (action) {
          case "classes":
            if (!needsRoster) throw new Error(t("plugins.toolPermissionDenied"));
            data = await listStudentClasses(token);
            break;
          case "students": {
            if (!needsRoster) throw new Error(t("plugins.toolPermissionDenied"));
            const className = typeof value === "string" && value.length <= 120 ? value : undefined;
            const students = await listStudents(token, { className });
            data = students.map(({ id, name, studentNo, className }) => ({ id, name, studentNo, className }));
            break;
          }
          case "manageStudents":
            if (!needsRoster) throw new Error(t("plugins.toolPermissionDenied"));
            navigate("/teacher/students");
            break;
          case "readSettings":
            if (!allowStorage) throw new Error(t("plugins.toolPermissionDenied"));
            data = localStorage.getItem(storageKey);
            break;
          case "writeSettings":
            if (!allowStorage || typeof value !== "string" || value.length > 65_536) {
              throw new Error(t("plugins.toolPermissionDenied"));
            }
            localStorage.setItem(storageKey, value);
            break;
          default:
            throw new Error(t("plugins.toolPermissionDenied"));
        }
        reply.postMessage({ data });
      } catch (err) {
        reply.postMessage({ error: err instanceof Error ? err.message : t("plugins.loadFailed") });
      } finally {
        reply.close();
      }
    }

    window.addEventListener("message", handleRequest);
    return () => window.removeEventListener("message", handleRequest);
  }, [canOpen, navigate, needsRoster, t, token, userId]);

  return (
    <div className="page-content">
      <header className="page-header">
        <div>
          <Link to="/tools">← {t("pages.tools.title")}</Link>
          {launch && <h1>{launch.tool.name}</h1>}
        </div>
        {(launch || error) && <button className="secondary" type="button" onClick={() => setAttempt(attempt + 1)}>{t("plugins.reload")}</button>}
      </header>
      {error && <div className="error" role="alert">{error}</div>}
      {!launch && !error && <p role="status">{t("plugins.opening")}</p>}
      {launch && !canOpen && <section className="panel">
        <h2>{t("plugins.rosterTitle")}</h2>
        <p>{t("plugins.rosterPrompt")}</p>
        <button className="primary" type="button" onClick={() => setRosterApprovedUrl(launch.url)}>
          {t("plugins.rosterAllow")}
        </button>
      </section>}
      {canOpen && <iframe
        ref={frame}
        className="tool-plugin-frame"
        title={canOpen.tool.name}
        src={canOpen.url}
        sandbox="allow-scripts allow-downloads"
        referrerPolicy="no-referrer"
        allowFullScreen
      />}
    </div>
  );
}
