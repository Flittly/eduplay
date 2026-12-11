import { Download } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  adjustStudentPoints,
  exportStudentsFile,
  getStudentPoints,
  listStudentClasses,
  listStudents
} from "../api";
import { useFeedback } from "../components/FeedbackProvider";
import LoadingSkeleton from "../components/LoadingSkeleton";
import Modal from "../components/Modal";
import { useTranslation } from "../i18n";
import type {
  Student,
  StudentPointsDetail,
  StudentPointsLedger
} from "../types";

type SortKey = "name" | "studentNo" | "className" | "totalPoints";
type SortDirection = "asc" | "desc";

interface StudentPointsPageProps {
  token: string;
}

const CHANGE_TYPE_LABELS: Record<string, string> = {
  GAME_EARN: "游戏得分",
  MANUAL_EARN: "手动加分",
  MANUAL_DEDUCT: "手动扣分",
  INIT: "初始积分"
};

const CHANGE_TYPE_CLASS: Record<string, string> = {
  GAME_EARN: "ledger-type-game",
  MANUAL_EARN: "ledger-type-earn",
  MANUAL_DEDUCT: "ledger-type-deduct",
  INIT: "ledger-type-init"
};

function ledgerTypeLabel(changeType: string): string {
  return CHANGE_TYPE_LABELS[changeType] ?? changeType;
}

function ledgerReason(item: StudentPointsLedger): string {
  if (item.changeType === "GAME_EARN") {
    return item.gameName ?? "游戏得分";
  }
  if (item.changeType === "MANUAL_EARN" || item.changeType === "MANUAL_DEDUCT") {
    return item.bizType === "MANUAL_ADJUST" ? "手动调整" : item.bizType;
  }
  if (item.changeType === "INIT") {
    return item.bizType === "STUDENT_IMPORT" ? "导入学生" : "初始积分";
  }
  return item.bizType;
}

export default function StudentPointsPage({ token }: StudentPointsPageProps) {
  const { t } = useTranslation();
  const [students, setStudents] = useState<Student[]>([]);
  const [classList, setClassList] = useState<string[]>([]);
  const [selectedClass, setSelectedClass] = useState("ALL");
  const [keyword, setKeyword] = useState("");
  const [searchText, setSearchText] = useState("");
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  const [selectedDetail, setSelectedDetail] =
    useState<StudentPointsDetail | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<number | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<Student | null>(null);
  const [adjustRequestId, setAdjustRequestId] = useState("");
  const [adjustSubmitting, setAdjustSubmitting] = useState(false);
  // 字符串态：数字态下清空输入框等于填 0，而这里提交 0 会写一条无意义的
  // 积分流水（还可能是 MANUAL_DEDUCT），必须让「空」和「0」区分开。
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [quickBusyId, setQuickBusyId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const requestSeqRef = useRef(0);
  const { showToast } = useFeedback();

  async function handleQuickAdjust(student: Student, delta: number) {
    if (quickBusyId !== null || batchBusy) return;
    setQuickBusyId(student.id);
    setError("");
    try {
      await adjustStudentPoints(token, student.id, {
        amount: delta,
        reason: delta > 0 ? "课堂快捷加分" : "课堂快捷扣分",
        requestId: createRequestId()
      });
      await reload();
      showToast(
        `${student.name} ${delta > 0 ? `+${delta}` : delta} 分`,
        "success"
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "快捷调整积分失败");
    } finally {
      setQuickBusyId(null);
    }
  }

  async function handleBatchAdjust(delta: number) {
    if (selectedIds.size === 0 || batchBusy) return;
    setBatchBusy(true);
    setError("");
    const targets = students.filter((s) => selectedIds.has(s.id));
    let ok = 0;
    try {
      for (const student of targets) {
        await adjustStudentPoints(token, student.id, {
          amount: delta,
          reason: delta > 0 ? "课堂批量加分" : "课堂批量扣分",
          requestId: createRequestId()
        });
        ok += 1;
      }
      setSelectedIds(new Set());
      await reload();
      showToast(
        `已为 ${ok} 名学生批量 ${delta > 0 ? `+${delta}` : delta} 分`,
        "success"
      );
    } catch (err) {
      await reload();
      setError(
        err instanceof Error
          ? `已成功 ${ok} 人，后续失败：${err.message}`
          : "批量调整积分失败"
      );
    } finally {
      setBatchBusy(false);
    }
  }

  function toggleSelectStudent(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (
      sortedStudents.length > 0 &&
      sortedStudents.every((s) => selectedIds.has(s.id))
    ) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(sortedStudents.map((s) => s.id)));
    }
  }

  function createRequestId(): string {
    return typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function openAdjustModal(student: Student) {
    setAdjustTarget(student);
    setAdjustAmount("");
    setAdjustReason("");
    setAdjustRequestId(createRequestId());
  }

  async function reload() {
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    setLoading(true);
    try {
      const filters =
        selectedClass === "ALL"
          ? { keyword }
          : { keyword, className: selectedClass };
      const result = await listStudents(token, filters);
      if (seq !== requestSeqRef.current) {
        return;
      }
      setStudents(result);
      setError("");
    } catch (err) {
      if (seq !== requestSeqRef.current) {
        return;
      }
      setError(err instanceof Error ? err.message : "加载学生失败");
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
  }, [token, keyword, selectedClass]);

  async function handleExport() {
    setExporting(true);
    setError("");
    try {
      const filters =
        selectedClass === "ALL"
          ? { keyword }
          : { keyword, className: selectedClass };
      await exportStudentsFile(token, filters);
    } catch (err) {
      setError(err instanceof Error ? err.message : "导出失败");
    } finally {
      setExporting(false);
    }
  }

  async function handleAdjustPoints(event?: FormEvent) {
    event?.preventDefault();
    if (!adjustTarget || adjustSubmitting) {
      return;
    }
    if (adjustAmount.trim() === "") {
      setError("请填写积分变动值（加分为正数，扣分为负数）");
      return;
    }
    const amount = Number(adjustAmount);
    if (!Number.isInteger(amount) || amount === 0) {
      setError("积分变动必须是≠0 的整数");
      return;
    }
    setError("");
    setAdjustSubmitting(true);
    try {
      await adjustStudentPoints(token, adjustTarget.id, {
        amount,
        reason: adjustReason,
        // 幂等标识在打开弹窗时生成一次，连点或重试复用同一 requestId，避免重复记账。
        requestId: adjustRequestId || createRequestId()
      });
      const updatedName = adjustTarget.name;
      const updatedId = adjustTarget.id;
      setAdjustTarget(null);
      setAdjustAmount("");
      setAdjustReason("");
      await reload();
      if (selectedDetail?.student.id === updatedId) {
        const detail = await getStudentPoints(token, updatedId);
        setSelectedDetail(detail);
      }
      showToast(
        `已为 ${updatedName} ${amount > 0 ? `+${amount}` : amount} 积分`,
        "success"
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "修改积分失败");
    } finally {
      setAdjustSubmitting(false);
    }
  }

  async function handleShowDetail(student: Student) {
    if (loadingDetailId !== null) return;
    setLoadingDetailId(student.id);
    try {
      const detail = await getStudentPoints(token, student.id);
      setSelectedDetail(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载积分明细失败");
    } finally {
      setLoadingDetailId(null);
    }
  }

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
  }

  const sortedStudents = useMemo(() => {
    if (!sortKey) {
      return students;
    }
    const direction = sortDirection === "asc" ? 1 : -1;
    return [...students].sort((a, b) => {
      if (sortKey === "totalPoints") {
        return (a.totalPoints - b.totalPoints) * direction;
      }
      const left = (a[sortKey] ?? "").toString();
      const right = (b[sortKey] ?? "").toString();
      return (
        left.localeCompare(right, "zh-CN", {
          numeric: true,
          sensitivity: "base"
        }) * direction
      );
    });
  }, [students, sortKey, sortDirection]);

  function sortIndicator(key: SortKey) {
    if (sortKey !== key) {
      return " ↕";
    }
    return sortDirection === "asc" ? " ↑" : " ↓";
  }

  function handleSearch() {
    setKeyword(searchText.trim());
  }

  return (
    <div className="page-content">
      <header className="page-header">
        <div>
          <p className="page-kicker">{t("pages.points.kicker")}</p>
          <h1>{t("pages.points.title")}</h1>
          <p>{t("pages.points.subtitle")}</p>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      <section className="panel">
        <div className="toolbar">
          <input
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                handleSearch();
              }
            }}
            placeholder="搜索姓名或学号"
          />
          <button
            className="secondary toolbar-action"
            onClick={handleSearch}
          >
            搜索
          </button>
        </div>
      </section>

      <section className="panel">
        <div className="section-header">
          <h2>积分列表</h2>
          <button
            className="secondary toolbar-action"
            disabled={exporting}
            onClick={handleExport}
          >
            <Download size={16} />
            {exporting ? "正在导出..." : "导出 Excel"}
          </button>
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
        {selectedIds.size > 0 && (
          <div className="batch-bar">
            <span>已选 {selectedIds.size} 名学生</span>
            <button
              type="button"
              className="primary"
              disabled={batchBusy}
              onClick={() => void handleBatchAdjust(1)}
            >
              {batchBusy ? "处理中..." : "批量 +1"}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={batchBusy}
              onClick={() => void handleBatchAdjust(2)}
            >
              批量 +2
            </button>
            <button
              type="button"
              className="secondary"
              disabled={batchBusy}
              onClick={() => void handleBatchAdjust(-1)}
            >
              批量 -1
            </button>
            <button
              type="button"
              className="secondary"
              disabled={batchBusy}
              onClick={() => setSelectedIds(new Set())}
            >
              取消选择
            </button>
          </div>
        )}
        {loading ? (
          <LoadingSkeleton rows={5} label="正在加载学生..." />
        ) : students.length === 0 ? (
          <p className="panel-empty">
            暂无学生数据，请先到「学生管理」导入或添加学生。
          </p>
        ) : (
          <table className="result-table">
            <thead>
              <tr>
                <th style={{ width: 36 }}>
                  <input
                    type="checkbox"
                    aria-label="全选学生"
                    checked={
                      sortedStudents.length > 0 &&
                      sortedStudents.every((s) => selectedIds.has(s.id))
                    }
                    onChange={toggleSelectAll}
                  />
                </th>
                <th>
                  <button
                    className="sort-button"
                    onClick={() => handleSort("name")}
                  >
                    姓名{sortIndicator("name")}
                  </button>
                </th>
                <th>
                  <button
                    className="sort-button"
                    onClick={() => handleSort("studentNo")}
                  >
                    学号{sortIndicator("studentNo")}
                  </button>
                </th>
                <th>
                  <button
                    className="sort-button"
                    onClick={() => handleSort("className")}
                  >
                    班级{sortIndicator("className")}
                  </button>
                </th>
                <th>
                  <button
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
              {sortedStudents.map((student) => (
                <tr key={student.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`选择 ${student.name}`}
                      checked={selectedIds.has(student.id)}
                      onChange={() => toggleSelectStudent(student.id)}
                    />
                  </td>
                  <td>{student.name}</td>
                  <td>{student.studentNo}</td>
                  <td>{student.className ?? "-"}</td>
                  <td>{student.totalPoints}</td>
                  <td>
                    <div className="class-actions">
                      <span className="quick-points-group">
                        <button
                          type="button"
                          className="quick-point-btn is-plus"
                          disabled={quickBusyId === student.id || batchBusy}
                          onClick={() => void handleQuickAdjust(student, 1)}
                        >
                          +1
                        </button>
                        <button
                          type="button"
                          className="quick-point-btn is-minus"
                          disabled={quickBusyId === student.id || batchBusy}
                          onClick={() => void handleQuickAdjust(student, -1)}
                        >
                          -1
                        </button>
                      </span>
                      <button
                        type="button"
                        disabled={loadingDetailId === student.id}
                        onClick={() => void handleShowDetail(student)}
                      >
                        {loadingDetailId === student.id ? "加载中..." : "明细"}
                      </button>
                      <button
                        type="button"
                        onClick={() => openAdjustModal(student)}
                      >
                        改积分
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {adjustTarget && (
        <Modal
          onClose={() => setAdjustTarget(null)}
          preventClose={adjustSubmitting}
          ariaLabel={`调整 ${adjustTarget.name} 的积分`}
        >
          <form onSubmit={handleAdjustPoints}>
            <h2>调整 {adjustTarget.name} 的积分</h2>
            <label>
              积分变动
              <input
                autoFocus
                type="number"
                value={adjustAmount}
                onChange={(event) => setAdjustAmount(event.target.value)}
                placeholder="加分填正数，扣分填负数"
              />
            </label>
            <label>
              原因
              <input
                value={adjustReason}
                maxLength={32}
                onChange={(event) => setAdjustReason(event.target.value)}
                placeholder="例如：课堂表现"
              />
            </label>
            <div className="modal-actions">
              <button
                className="primary"
                type="submit"
                disabled={adjustSubmitting}
              >
                {adjustSubmitting ? "提交中..." : "确认"}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={adjustSubmitting}
                onClick={() => setAdjustTarget(null)}
              >
                取消
              </button>
            </div>
          </form>
        </Modal>
      )}

      {selectedDetail && (
        <Modal
          onClose={() => setSelectedDetail(null)}
          ariaLabel={`${selectedDetail.student.name} 的积分明细`}
        >
          <h2>{selectedDetail.student.name} 的积分明细</h2>
          <p>当前积分：{selectedDetail.student.totalPoints}</p>
          <table className="result-table">
            <thead>
              <tr>
                <th>类型</th>
                <th>变动</th>
                <th>变动后</th>
                <th>原因 / 来源</th>
              </tr>
            </thead>
            <tbody>
              {selectedDetail.ledger.map((item) => (
                <tr key={item.id}>
                  <td>
                    <span
                      className={`ledger-type-badge ${
                        CHANGE_TYPE_CLASS[item.changeType] ??
                        "ledger-type-other"
                      }`}
                    >
                      {ledgerTypeLabel(item.changeType)}
                    </span>
                  </td>
                  <td>{item.amount > 0 ? `+${item.amount}` : item.amount}</td>
                  <td>{item.balanceAfter}</td>
                  <td>{ledgerReason(item)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="modal-actions">
            <button type="button" onClick={() => setSelectedDetail(null)}>
              关闭
            </button>
          </div>
        </Modal>
      )}

      <div className="page-footer-actions">
        <Link className="secondary button-link" to="/">
          返回游戏中心
        </Link>
      </div>
    </div>
  );
}
