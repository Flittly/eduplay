import { Download, Ticket, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { adminExportToolPackage, adminPublishTool, adminTools, adminUnpublishTool, adminUploadTool } from "../api";
import AccessModeSelect, { accessModeLabels } from "../components/AccessModeSelect";
import type { AdminTool, StoreAccessMode } from "../types";

export default function ToolsPage({ token }: { token: string }) {
  const [tools, setTools] = useState<AdminTool[]>([]);
  const [uploadTarget, setUploadTarget] = useState<AdminTool | "new" | null>(null);
  const [exportTarget, setExportTarget] = useState<AdminTool | null>(null);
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

  async function change(action: () => Promise<string>, refresh = true) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setNotice(await action());
      if (refresh) setTools(await adminTools(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }

  function openUpload(target: AdminTool | "new") {
    setError("");
    setFile(null);
    setUploadTarget(target);
  }

  function selectDefaultVersion(tool: AdminTool) {
    setError("");
    setVersion(tool.publishedVersion && tool.versions.includes(tool.publishedVersion)
      ? tool.publishedVersion
      : tool.versions[0] ?? "");
  }

  function openPublish(tool: AdminTool) {
    selectDefaultVersion(tool);
    setMode(tool.accessMode);
    setPublishTarget(tool);
  }

  function openExport(tool: AdminTool) {
    selectDefaultVersion(tool);
    setExportTarget(tool);
  }

  return (
    <div className="admin-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">TOOLS</p>
          <h1>工具管理</h1>
        </div>
        <button className="neu-button" disabled={busy} onClick={() => openUpload("new")}>
          <Upload size={17} />
          导入新工具
        </button>
      </header>

      {error && !uploadTarget && !publishTarget && !exportTarget && <p className="login-error" role="alert">{error}</p>}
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
                  <th title="兑换或免费下载的教师账号数，按账号去重">已获取</th>
                  <th title="已同步、当前装有此工具的客户端数">已安装</th>
                  <th>版本数</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {tools.length === 0 && <tr><td colSpan={9}>还没有工具包。</td></tr>}
                {tools.map((tool) => (
                  <tr key={tool.toolCode}>
                    <td>{tool.name}</td>
                    <td>{tool.toolCode}</td>
                    <td>{tool.active ? tool.publishedVersion : tool.versions[0] ?? "—"}</td>
                    <td>{tool.active ? "已上架" : "草稿"}</td>
                    <td>{accessModeLabels[tool.accessMode]}</td>
                    <td>{tool.acquiredCount ?? "—"}</td>
                    <td>{tool.installCount ?? "—"}</td>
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
                        <button className="neu-button small" disabled={busy} onClick={() => openUpload(tool)}>
                          <Upload size={14} />
                          上传插件包
                        </button>
                        <button className="neu-button small" disabled={busy || !tool.versions.length} onClick={() => openExport(tool)}>
                          <Download size={14} />
                          导出 ZIP
                        </button>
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

      {uploadTarget && (
        <div className="modal-mask">
          <form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="tool-upload-title" onSubmit={(event) => {
            event.preventDefault();
            if (!file || busy) return;
            void change(async () => {
              const code = uploadTarget === "new" ? undefined : uploadTarget.toolCode;
              const tool = await adminUploadTool(token, file, code);
              setFile(null);
              setUploadTarget(null);
              return `已上传 ${tool.name} v${tool.version}，可在操作栏选择上架版本。`;
            });
          }}>
            <h2 id="tool-upload-title">
              {uploadTarget === "new" ? "导入新工具" : `上传插件包 · ${uploadTarget.name}`}
            </h2>
            <label>
              ZIP 文件
              <input type="file" accept=".zip" disabled={busy} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            </label>
            {error && <p className="login-error" role="alert">{error}</p>}
            <button type="submit" className="neu-button accent" disabled={!file || busy}>上传</button>
            <button type="button" className="neu-button" disabled={busy} onClick={() => {
              setFile(null);
              setError("");
              setUploadTarget(null);
            }}>取消</button>
          </form>
        </div>
      )}

      {exportTarget && (
        <div className="modal-mask">
          <form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="tool-export-title" onSubmit={(event) => {
            event.preventDefault();
            if (busy || !version) return;
            void change(async () => {
              await adminExportToolPackage(token, exportTarget.toolCode, version);
              setExportTarget(null);
              return `已导出 ${exportTarget.name} v${version}`;
            }, false);
          }}>
            <h2 id="tool-export-title">导出 ZIP · {exportTarget.name}</h2>
            <label>
              版本
              <select value={version} disabled={busy} onChange={(event) => setVersion(event.target.value)}>
                {exportTarget.versions.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            {error && <p className="login-error" role="alert">{error}</p>}
            <button type="submit" className="neu-button accent" disabled={busy || !version}>下载 ZIP</button>
            <button type="button" className="neu-button" disabled={busy} onClick={() => {
              setError("");
              setExportTarget(null);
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
