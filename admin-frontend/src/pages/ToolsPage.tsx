import { Ticket, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { adminPublishTool, adminTools, adminUnpublishTool, adminUploadTool } from "../api";
import AccessModeSelect, { accessModeLabels } from "../components/AccessModeSelect";
import type { AdminTool, StoreAccessMode } from "../types";

export default function ToolsPage({ token }: { token: string }) {
  const [tools, setTools] = useState<AdminTool[]>([]);
  const [showUpload, setShowUpload] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [publishTarget, setPublishTarget] = useState<AdminTool | null>(null);
  const [version, setVersion] = useState("");
  const [mode, setMode] = useState<StoreAccessMode>("FREE");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    adminTools(token).then((items) => {
      if (active) setTools(items);
    }).catch((err: Error) => {
      if (active) setError(err.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [token]);

  async function change(action: () => Promise<string>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setNotice(await action());
      setTools(await adminTools(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }

  function openPublish(tool: AdminTool) {
    setError("");
    setVersion(tool.publishedVersion && tool.versions.includes(tool.publishedVersion)
      ? tool.publishedVersion
      : tool.versions[0] ?? "");
    setMode(tool.accessMode);
    setPublishTarget(tool);
  }

  return (
    <div className="admin-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">TOOLS</p>
          <h1>工具管理</h1>
        </div>
        <button className="neu-button" disabled={busy} onClick={() => {
          setError("");
          setShowUpload(true);
        }}>
          <Upload size={17} />
          上传工具 ZIP
        </button>
      </header>

      {error && !showUpload && !publishTarget && <p className="login-error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {loading ? <p>正在加载工具...</p> : (
        <section className="neu-card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>工具</th>
                  <th>代码</th>
                  <th>版本</th>
                  <th>状态</th>
                  <th>获取方式</th>
                  <th>版本数</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {tools.length === 0 && <tr><td colSpan={7}>还没有工具包。</td></tr>}
                {tools.map((tool) => (
                  <tr key={tool.toolCode}>
                    <td>{tool.name}</td>
                    <td>{tool.toolCode}</td>
                    <td>{tool.active ? tool.publishedVersion : tool.versions[0] ?? "—"}</td>
                    <td>{tool.active ? "已上架" : "草稿"}</td>
                    <td>{accessModeLabels[tool.accessMode]}</td>
                    <td>{tool.versions.length}</td>
                    <td>
                      <div className="row-actions">
                        <button className="neu-button small" disabled={busy || !tool.versions.length} onClick={() => openPublish(tool)}>
                          {tool.active ? "上架设置" : "上架"}
                        </button>
                        {tool.active && <button className="neu-button small" disabled={busy} onClick={() => void change(async () => {
                          await adminUnpublishTool(token, tool.toolCode);
                          return `已下架 ${tool.name}`;
                        })}>下架</button>}
                        {tool.versions.length > 0 && (
                          <Link className="neu-button small" to={`/codes?type=TOOL&product=${encodeURIComponent(tool.toolCode)}`}>
                            <Ticket size={14} />
                            生成兑换码
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {showUpload && (
        <div className="modal-mask">
          <form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="tool-upload-title" onSubmit={(event) => {
            event.preventDefault();
            if (!file || busy) return;
            void change(async () => {
              const tool = await adminUploadTool(token, file);
              setFile(null);
              setShowUpload(false);
              return `已上传 ${tool.name} v${tool.version}，可在操作栏选择上架版本。`;
            });
          }}>
            <h2 id="tool-upload-title">上传工具 ZIP</h2>
            <label>
              ZIP 文件
              <input type="file" accept=".zip" disabled={busy} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            </label>
            {error && <p className="login-error" role="alert">{error}</p>}
            <button type="submit" className="neu-button accent" disabled={!file || busy}>上传</button>
            <button type="button" className="neu-button" disabled={busy} onClick={() => {
              setFile(null);
              setError("");
              setShowUpload(false);
            }}>取消</button>
          </form>
        </div>
      )}

      {publishTarget && (
        <div className="modal-mask">
          <form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="tool-publish-title" onSubmit={(event) => {
            event.preventDefault();
            if (busy || !version) return;
            void change(async () => {
              await adminPublishTool(token, publishTarget.toolCode, version, mode);
              setPublishTarget(null);
              return `已上架 ${publishTarget.name} v${version}`;
            });
          }}>
            <h2 id="tool-publish-title">上架设置 · {publishTarget.name}</h2>
            <label>
              版本
              <select value={version} onChange={(event) => setVersion(event.target.value)}>
                {publishTarget.versions.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <AccessModeSelect value={mode} onChange={setMode} />
            {error && <p className="login-error" role="alert">{error}</p>}
            <button type="submit" className="neu-button accent" disabled={busy || !version}>{publishTarget.active ? "更新上架" : "上架"}</button>
            <button type="button" className="neu-button" disabled={busy} onClick={() => {
              setError("");
              setPublishTarget(null);
            }}>取消</button>
          </form>
        </div>
      )}
    </div>
  );
}
