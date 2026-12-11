import { useEffect, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { Link } from "react-router-dom";
import { listStudentClasses, listStudents } from "../api";
import { useFullscreen } from "../hooks/useFullscreen";
import { useTranslation } from "../i18n";
import type { Student } from "../types";

const ROLLCALL_STORAGE_PREFIX = "eduplay.rollcall.called.";

function readCalledIds(classKey: string): Set<number> {
  try {
    const raw = localStorage.getItem(`${ROLLCALL_STORAGE_PREFIX}${classKey}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is number => typeof id === "number"));
  } catch {
    return new Set();
  }
}

function saveCalledIds(classKey: string, calledIds: number[]) {
  try {
    localStorage.setItem(
      `${ROLLCALL_STORAGE_PREFIX}${classKey}`,
      JSON.stringify(calledIds)
    );
  } catch {
    // 忽略存储配额错误
  }
}

interface RollCallPageProps {
  token: string;
}

export default function RollCallPage({ token }: RollCallPageProps) {
  const { t } = useTranslation();
  const { ref: pageRef, isFullscreen, toggleFullscreen } = useFullscreen();
  const [students, setStudents] = useState<Student[]>([]);
  const [classList, setClassList] = useState<string[]>([]);
  const [selectedClass, setSelectedClass] = useState("ALL");
  const [pendingIds, setPendingIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    listStudentClasses(token)
      .then((classes) => {
        if (!cancelled) {
          setClassList(classes);
          setSelectedClass((prev) =>
            prev !== "ALL" && !classes.includes(prev) ? "ALL" : prev
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setClassList([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");
      try {
        const result =
          selectedClass === "ALL"
            ? await listStudents(token)
            : await listStudents(token, { className: selectedClass });
        if (!cancelled) {
          setStudents(result);
          const storedCalled = readCalledIds(selectedClass);
          setPendingIds(
            new Set(
              result
                .filter((student) => !storedCalled.has(student.id))
                .map((student) => student.id)
            )
          );
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "加载学生名单失败");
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
  }, [token, selectedClass]);

  function toggleStudent(studentId: number) {
    setPendingIds((previous) => {
      const next = new Set(previous);
      if (next.has(studentId)) {
        next.delete(studentId);
      } else {
        next.add(studentId);
      }
      saveCalledIds(
        selectedClass,
        students.filter((s) => !next.has(s.id)).map((s) => s.id)
      );
      return next;
    });
  }

  function resetAll() {
    setPendingIds(new Set(students.map((student) => student.id)));
    saveCalledIds(selectedClass, []);
  }

  const calledStudents = students.filter(
    (student) => !pendingIds.has(student.id)
  );
  const pendingStudents = students.filter((student) =>
    pendingIds.has(student.id)
  );

  return (
    <div ref={pageRef} className={`page-content tool-fullscreen-root${isFullscreen ? " is-fullscreen" : ""}`}>
      <header className="page-header">
        <div>
          <p className="page-kicker">{t("pages.rollcall.kicker")}</p>
          <h1>{t("pages.rollcall.title")}</h1>
          <p>{t("pages.rollcall.subtitle")}</p>
        </div>
        <div className="tool-header-right">
          <button
            type="button"
            className="secondary toolbar-action"
            onClick={() => void toggleFullscreen()}
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            {isFullscreen ? "退出全屏" : "全屏投屏"}
          </button>
          <div className="points-card">
            <span>已点名</span>
            <strong>{calledStudents.length}</strong>
          </div>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      <section className="panel roll-toolbar">
        <div className="class-tabs">
          <button
            className={selectedClass === "ALL" ? "active" : ""}
            onClick={() => setSelectedClass("ALL")}
          >
            全部班级
          </button>
          {classList.map((className) => (
            <button
              key={className}
              className={selectedClass === className ? "active" : ""}
              onClick={() => setSelectedClass(className)}
            >
              {className}
            </button>
          ))}
        </div>
        <div className="roll-actions">
          <button
            className="secondary"
            disabled={calledStudents.length === 0}
            onClick={resetAll}
          >
            全部重置为未点名
          </button>
        </div>
      </section>

      {loading ? (
        <p className="panel-empty">正在加载名单...</p>
      ) : students.length === 0 ? (
        <div className="empty-state">
          <p>当前没有可点名的学生。</p>
          <Link className="primary button-link" to="/teacher/students">
            前往学生管理
          </Link>
        </div>
      ) : (
        <div className="roll-grid">
          <section className="panel roll-panel roll-panel-left">
            <div className="roll-panel-head">
              <h2>未点名</h2>
              <span>{pendingStudents.length}</span>
            </div>
            <div className="roll-name-grid">
              {pendingStudents.map((student) => (
                <button
                  key={student.id}
                  className="roll-name"
                  onClick={() => toggleStudent(student.id)}
                >
                  {student.name}
                </button>
              ))}
            </div>
          </section>

          <section className="panel roll-panel roll-panel-right">
            <div className="roll-panel-head">
              <h2>已点名</h2>
              <span>{calledStudents.length}</span>
            </div>
            {calledStudents.length === 0 ? (
              <p className="roll-empty">点击左侧姓名即可点到</p>
            ) : (
              <div className="roll-name-grid">
                {calledStudents.map((student) => (
                  <button
                    key={student.id}
                    className="roll-name roll-name-called"
                    onClick={() => toggleStudent(student.id)}
                  >
                    {student.name}
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <div className="page-footer-actions">
        <Link className="secondary button-link" to="/tools">
          返回工具箱
        </Link>
      </div>
    </div>
  );
}
