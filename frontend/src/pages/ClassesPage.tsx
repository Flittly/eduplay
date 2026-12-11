import { useEffect, useState, type FormEvent } from "react";
import { deleteClass, listClasses, setClassMonitor } from "../api";
import { useFeedback } from "../components/FeedbackProvider";
import LoadingSkeleton from "../components/LoadingSkeleton";
import Modal from "../components/Modal";
import { useTranslation } from "../i18n";
import type { ClassSummary } from "../types";

interface ClassesPageProps {
  token: string;
}

export default function ClassesPage({ token }: ClassesPageProps) {
  const { t } = useTranslation();
  const { confirm, showToast } = useFeedback();
  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [monitorTarget, setMonitorTarget] = useState<ClassSummary | null>(null);
  const [monitorName, setMonitorName] = useState("");
  const [savingMonitor, setSavingMonitor] = useState(false);
  const [deletingClass, setDeletingClass] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      setClasses(await listClasses(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载班级失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [token]);

  function openMonitor(item: ClassSummary) {
    setMonitorName(item.monitorName ?? "");
    setMonitorTarget(item);
  }

  async function saveMonitor(event?: FormEvent) {
    event?.preventDefault();
    if (!monitorTarget || savingMonitor) {
      return;
    }
    setError("");
    setSavingMonitor(true);
    try {
      await setClassMonitor(
        token,
        monitorTarget.className,
        monitorName.trim()
      );
      setMonitorTarget(null);
      await load();
      showToast("课代表已更新", "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存课代表失败");
    } finally {
      setSavingMonitor(false);
    }
  }

  async function remove(item: ClassSummary) {
    if (deletingClass) return;
    const confirmed = await confirm({
      title: `删除班级「${item.className}」`,
      message: `该班级共 ${item.studentCount} 名学生，删除后本机中的学生与积分将全部清除，且不可恢复。`,
      confirmText: "确认删除",
      danger: true
    });
    if (!confirmed) {
      return;
    }
    setError("");
    setDeletingClass(item.className);
    try {
      await deleteClass(token, item.className);
      await load();
      showToast(`已删除班级「${item.className}」`, "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除班级失败");
    } finally {
      setDeletingClass(null);
    }
  }

  return (
    <div className="page-content">
      <header className="page-header">
        <div>
          <p className="page-kicker">{t("pages.classes.kicker")}</p>
          <h1>{t("pages.classes.title")}</h1>
          <p>{t("pages.classes.subtitle")}</p>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      <section className="panel">
        {loading ? (
          <LoadingSkeleton rows={4} label="正在加载班级..." />
        ) : classes.length === 0 ? (
          <p className="panel-empty">
            暂无班级数据，请先到「学生管理」导入或添加学生。
          </p>
        ) : (
          <table className="result-table">
            <thead>
              <tr>
                <th>班级</th>
                <th>人数</th>
                <th>课代表</th>
                <th>平均积分</th>
                <th>最高积分</th>
                <th>最高积分同学</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {classes.map((item) => (
                <tr key={item.className}>
                  <td>{item.className}</td>
                  <td>{item.studentCount}</td>
                  <td>{item.monitorName ?? "-"}</td>
                  <td>{item.avgPoints}</td>
                  <td>{item.maxPoints ?? "-"}</td>
                  <td>
                    {item.topStudents.length > 0
                      ? item.topStudents.join("、")
                      : "-"}
                  </td>
                  <td>
                    <div className="class-actions">
                      <button
                        type="button"
                        disabled={Boolean(deletingClass)}
                        onClick={() => openMonitor(item)}
                      >
                        设课代表
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(deletingClass)}
                        onClick={() => void remove(item)}
                      >
                        {deletingClass === item.className ? "删除中..." : "删除班级"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {monitorTarget && (
        <Modal
          onClose={() => setMonitorTarget(null)}
          preventClose={savingMonitor}
          ariaLabel={`设置 ${monitorTarget.className} 课代表`}
        >
          <form onSubmit={saveMonitor}>
            <h2>设置 {monitorTarget.className} 课代表</h2>
            <label>
              课代表姓名
              <input
                autoFocus
                value={monitorName}
                onChange={(event) => setMonitorName(event.target.value)}
                placeholder="填写学生姓名，留空表示清除"
              />
            </label>
            <div className="modal-actions">
              <button className="primary" type="submit" disabled={savingMonitor}>
                {savingMonitor ? "保存中..." : "保存"}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={savingMonitor}
                onClick={() => setMonitorTarget(null)}
              >
                取消
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
