import { Download, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  addStudent,
  deleteStudent,
  importStudents,
  listStudentClasses,
  listStudents,
  updateStudent
} from "../api";
import { useFeedback } from "../components/FeedbackProvider";
import LoadingSkeleton from "../components/LoadingSkeleton";
import Modal from "../components/Modal";
import { useTranslation } from "../i18n";
import type { Student, StudentImportResult } from "../types";

interface StudentRosterPageProps {
  token: string;
}

export default function StudentRosterPage({ token }: StudentRosterPageProps) {
  const { t } = useTranslation();
  const { confirm, showToast } = useFeedback();
  const [students, setStudents] = useState<Student[]>([]);
  const [classList, setClassList] = useState<string[]>([]);
  const [selectedClass, setSelectedClass] = useState("ALL");
  const [searchText, setSearchText] = useState("");
  const [sortKey, setSortKey] = useState<"name" | "studentNo" | "className" | "totalPoints" | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importResult, setImportResult] =
    useState<StudentImportResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [addingStudent, setAddingStudent] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [newName, setNewName] = useState("");
  const [newStudentNo, setNewStudentNo] = useState("");
  const [newClassName, setNewClassName] = useState("");
  const [newPoints, setNewPoints] = useState("0");
  const [editTarget, setEditTarget] = useState<Student | null>(null);
  const [editName, setEditName] = useState("");
  const [editStudentNo, setEditStudentNo] = useState("");
  const [editClassName, setEditClassName] = useState("");
  // 编辑态的积分必须是字符串：用 number 时 `Number("") === 0`，
  // 老师按一次 Backspace 清空输入框就等于「把积分改成 0」，一保存就静默扣光。
  const [editPoints, setEditPoints] = useState("");
  // 请求序号：切班级/搜索会并发多个请求，只认最后发出的那个，
  // 否则先发后到的旧响应会覆盖新班级的名单。
  const requestSeqRef = useRef(0);

  async function reload() {
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    setLoading(true);
    try {
      const result =
        selectedClass === "ALL"
          ? await listStudents(token)
          : await listStudents(token, { className: selectedClass });
      if (seq !== requestSeqRef.current) {
        return;
      }
      setStudents(result);
      setError("");
    } catch (err) {
      if (seq !== requestSeqRef.current) {
        return;
      }
      setError(err instanceof Error ? err.message : "加载学生名单失败");
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }

  async function reloadClasses() {
    try {
      const classes = await listStudentClasses(token);
      setClassList(classes);
      if (selectedClass !== "ALL" && !classes.includes(selectedClass)) {
        setSelectedClass("ALL");
      }
    } catch {
      setClassList([]);
    }
  }

  useEffect(() => {
    void reloadClasses();
  }, [token]);

  useEffect(() => {
    void reload();
  }, [token, selectedClass]);

  async function handleImport() {
    if (!file) {
      setError("请先选择 Excel 文件");
      return;
    }
    setError("");
    setImportResult(null);
    setSubmitting(true);
    try {
      const result = await importStudents(file, token);
      setImportResult(result);
      setFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      await reloadClasses();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "导入失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddStudent(event?: FormEvent) {
    event?.preventDefault();
    if (addingStudent) return;
    setError("");
    const initialPoints =
      newPoints.trim() === "" ? 0 : Number(newPoints);
    if (!Number.isInteger(initialPoints) || initialPoints < 0) {
      setError("初始积分必须是不小于 0 的整数");
      return;
    }
    setAddingStudent(true);
    try {
      await addStudent(token, {
        name: newName,
        studentNo: newStudentNo,
        className: newClassName,
        initialPoints
      });
      const addedName = newName.trim();
      setNewName("");
      setNewStudentNo("");
      setNewClassName("");
      setNewPoints("0");
      await Promise.all([reloadClasses(), reload()]);
      showToast(`已添加学生：${addedName}`, "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "添加学生失败");
    } finally {
      setAddingStudent(false);
    }
  }

  async function handleDelete(student: Student) {
    if (deletingId !== null) return;
    const confirmed = await confirm({
      title: `删除学生「${student.name}」`,
      message: "删除后该学生的积分记录也会一并清除，且不可恢复。",
      confirmText: "确认删除",
      danger: true
    });
    if (!confirmed) {
      return;
    }
    setDeletingId(student.id);
    try {
      await deleteStudent(token, student.id);
      await Promise.all([reloadClasses(), reload()]);
      showToast(`已删除学生：${student.name}`, "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除学生失败");
    } finally {
      setDeletingId(null);
    }
  }

  function openEdit(student: Student) {
    setEditTarget(student);
    setEditName(student.name);
    setEditStudentNo(student.studentNo);
    setEditClassName(student.className ?? "");
    setEditPoints(String(student.totalPoints));
  }

  async function handleUpdateStudent(event?: FormEvent) {
    event?.preventDefault();
    if (!editTarget || savingEdit) {
      return;
    }
    if (editPoints.trim() === "") {
      setError("积分不能为空；如需清零请明确填写 0");
      return;
    }
    const totalPoints = Number(editPoints);
    if (!Number.isInteger(totalPoints) || totalPoints < 0) {
      setError("积分必须是不小于 0 的整数");
      return;
    }
    // 把「原有积分改成 0」当成高危操作再确认一次：这条记录会被后端
    // 记成一笔 MANUAL_DEDUCT 流水，事后很难分辨是误触还是真的清零。
    if (totalPoints === 0 && editTarget.totalPoints !== 0) {
      const confirmedZero = await confirm({
        title: "确认清零积分",
        message: `确定把 ${editTarget.name} 的积分从 ${editTarget.totalPoints} 清零吗？`,
        confirmText: "确认清零",
        danger: true
      });
      if (!confirmedZero) {
        return;
      }
    }
    setError("");
    setSavingEdit(true);
    try {
      await updateStudent(token, editTarget.id, {
        name: editName,
        studentNo: editStudentNo,
        className: editClassName,
        totalPoints
      });
      setEditTarget(null);
      await Promise.all([reloadClasses(), reload()]);
      showToast("学生信息已更新", "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "修改学生失败");
    } finally {
      setSavingEdit(false);
    }
  }

  function handleSort(key: "name" | "studentNo" | "className" | "totalPoints") {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
  }

  function sortIndicator(key: "name" | "studentNo" | "className" | "totalPoints") {
    if (sortKey !== key) return " ↕";
    return sortDirection === "asc" ? " ↑" : " ↓";
  }

  const displayedStudents = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const filtered = q
      ? students.filter(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            s.studentNo.toLowerCase().includes(q) ||
            (s.className ?? "").toLowerCase().includes(q)
        )
      : students;
    if (!sortKey) return filtered;
    const dir = sortDirection === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortKey === "totalPoints") {
        return (a.totalPoints - b.totalPoints) * dir;
      }
      return (
        String(a[sortKey] ?? "").localeCompare(String(b[sortKey] ?? ""), "zh-CN", {
          numeric: true,
          sensitivity: "base"
        }) * dir
      );
    });
  }, [students, searchText, sortKey, sortDirection]);

  return (
    <div className="page-content">
      <header className="page-header">
        <div>
          <p className="page-kicker">{t("pages.students.kicker")}</p>
          <h1>{t("pages.students.title")}</h1>
          <p>{t("pages.students.subtitle")}</p>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      <section className="panel">
        <h2>导入学生</h2>
        <p className="panel-tip">
          请先下载模板，按「姓名 / 学号 / 班级 / 初始积分」填写后上传。
        </p>
        <div className="toolbar">
          <a
            className="secondary button-link"
            href="/api/v1/students/import/template"
          >
            <Download size={16} />
            下载模板
          </a>
          <label className="secondary file-picker">
            <Upload size={16} />
            {file ? "重新选择文件" : "选择 Excel 文件"}
            <input
              ref={fileInputRef}
              className="visually-hidden"
              type="file"
              accept=".xlsx,.xls"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
          {file && <span className="file-name">{file.name}</span>}
          <button
            className="primary"
            disabled={!file || submitting}
            onClick={handleImport}
          >
            {submitting ? "正在导入..." : "开始导入"}
          </button>
        </div>

        {importResult && (
          <div className="import-result">
            <p>总行数：{importResult.total}</p>
            <p>成功：{importResult.success}</p>
            <p>失败：{importResult.failed}</p>
            {importResult.failed > 0 && (
              <table className="result-table">
                <thead>
                  <tr>
                    <th>Excel 行</th>
                    <th>姓名</th>
                    <th>学号</th>
                    <th>原因</th>
                  </tr>
                </thead>
                <tbody>
                  {importResult.failures.map((failure) => (
                    <tr key={failure.rowNumber}>
                      <td>{failure.rowNumber}</td>
                      <td>{failure.name}</td>
                      <td>{failure.studentNo}</td>
                      <td>{failure.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>

      <section className="panel">
        <h2>添加学生</h2>
        <form className="add-student-form" onSubmit={handleAddStudent}>
          <input
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="姓名"
          />
          <input
            value={newStudentNo}
            onChange={(event) => setNewStudentNo(event.target.value)}
            placeholder="学号"
          />
          <input
            value={newClassName}
            onChange={(event) => setNewClassName(event.target.value)}
            placeholder="班级"
          />
          <input
            type="number"
            min={0}
            value={newPoints}
            onChange={(event) => setNewPoints(event.target.value)}
            placeholder="初始积分"
          />
          <button className="primary" type="submit" disabled={addingStudent}>
            {addingStudent ? "添加中..." : "添加"}
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="section-header">
          <h2>学生名单</h2>
          <input
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="搜索姓名 / 学号 / 班级"
            style={{ maxWidth: 240 }}
          />
        </div>
        <div className="class-tabs">
          <button
            className={selectedClass === "ALL" ? "active" : ""}
            onClick={() => setSelectedClass("ALL")}
          >
            全部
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
        {loading ? (
          <LoadingSkeleton rows={5} label="正在加载学生..." />
        ) : displayedStudents.length === 0 ? (
          <p className="panel-empty">没有匹配的学生记录。</p>
        ) : (
          <table className="result-table">
            <thead>
              <tr>
                <th>
                  <button
                    type="button"
                    className="sort-button"
                    onClick={() => handleSort("name")}
                  >
                    姓名{sortIndicator("name")}
                  </button>
                </th>
                <th>
                  <button
                    type="button"
                    className="sort-button"
                    onClick={() => handleSort("studentNo")}
                  >
                    学号{sortIndicator("studentNo")}
                  </button>
                </th>
                <th>
                  <button
                    type="button"
                    className="sort-button"
                    onClick={() => handleSort("className")}
                  >
                    班级{sortIndicator("className")}
                  </button>
                </th>
                <th>
                  <button
                    type="button"
                    className="sort-button"
                    onClick={() => handleSort("totalPoints")}
                  >
                    积分{sortIndicator("totalPoints")}
                  </button>
                </th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {displayedStudents.map((student) => (
                <tr key={student.id}>
                  <td>{student.name}</td>
                  <td>{student.studentNo}</td>
                  <td>{student.className ?? "-"}</td>
                  <td>{student.totalPoints}</td>
                  <td>
                    <div className="class-actions">
                      <button
                        type="button"
                        disabled={deletingId === student.id}
                        onClick={() => openEdit(student)}
                      >
                        修改
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === student.id}
                        onClick={() => void handleDelete(student)}
                      >
                        {deletingId === student.id ? "删除中..." : "删除"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {editTarget && (
        <Modal
          onClose={() => setEditTarget(null)}
          preventClose={savingEdit}
          ariaLabel="修改学生"
        >
          <form onSubmit={handleUpdateStudent}>
            <h2>修改学生</h2>
            <label>
              姓名
              <input
                autoFocus
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
              />
            </label>
            <label>
              学号
              <input
                value={editStudentNo}
                onChange={(event) => setEditStudentNo(event.target.value)}
              />
            </label>
            <label>
              班级
              <input
                value={editClassName}
                onChange={(event) => setEditClassName(event.target.value)}
              />
            </label>
            <label>
              积分
              <input
                type="number"
                min={0}
                value={editPoints}
                onChange={(event) => setEditPoints(event.target.value)}
              />
            </label>
            <div className="modal-actions">
              <button className="primary" type="submit" disabled={savingEdit}>
                {savingEdit ? "保存中..." : "保存"}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={savingEdit}
                onClick={() => setEditTarget(null)}
              >
                取消
              </button>
            </div>
          </form>
        </Modal>
      )}

      <div className="page-footer-actions">
        <Link className="secondary button-link" to="/teacher/points">
          前往学生积分
        </Link>
      </div>
    </div>
  );
}
