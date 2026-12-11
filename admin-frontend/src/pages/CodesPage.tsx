import { Download, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  adminCodes,
  adminDownloadCodes,
  adminGenerateCodes,
  adminGames,
  adminRevokeCode,
  adminTools
} from "../api";
import type { ActivationCode, ProductType } from "../types";

interface CodesPageProps {
  token: string;
}

export default function CodesPage({ token }: CodesPageProps) {
  const [params] = useSearchParams();
  const [codes, setCodes] = useState<ActivationCode[]>([]);
  const [type, setType] = useState<ProductType>(params.get("type") === "TOOL" ? "TOOL" : "GAME");
  const [productCode, setProductCode] = useState(params.get("product") ?? "");
  const [games, setGames] = useState<{ code: string; name: string }[]>([]);
  const [tools, setTools] = useState<{ code: string; name: string }[]>([]);
  const [filter, setFilter] = useState<ProductType | "">(params.get("type") === "TOOL" ? "TOOL" : "");
  const [count, setCount] = useState(10);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const products = type === "TOOL" ? tools : games;
  const selected = products.find((product) => product.code === productCode) ?? products[0];

  async function load() {
    setLoading(true);
    try {
      setCodes(await adminCodes(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载兑换码失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    void Promise.all([adminGames(token), adminTools(token)]).then(([games, tools]) => {
      setGames(games.map(({ gameCode: code, name }) => ({ code, name })));
      setTools(tools.filter(({ versions }) => versions.length > 0).map(({ toolCode: code, name }) => ({ code, name })));
    }).catch((err: Error) => setError(err.message));
  }, [token]);

  async function generate() {
    if (!selected) return;
    const code = selected.code;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const generated = await adminGenerateCodes(token, type, code, count);
      setNotice(`已生成 ${generated.length} 个兑换码。`);
      setFilter(type);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "生成失败");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(code: string) {
    if (!window.confirm(`确定作废兑换码 ${code} 吗？`)) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await adminRevokeCode(token, code);
      setNotice("兑换码已作废。");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "作废失败");
    } finally {
      setBusy(false);
    }
  }

  async function exportCodes() {
    setError("");
    try {
      await adminDownloadCodes(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "导出失败");
    }
  }

  return (
    <div className="admin-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">ACTIVATION</p>
          <h1>兑换码</h1>
        </div>
        <button className="neu-button" onClick={exportCodes}>
          <Download size={17} />
          导出 CSV
        </button>
      </header>

      {error && <p className="login-error">{error}</p>}
      {notice && <p role="status">{notice}</p>}

      <section className="neu-card">
        <h2>批量生成</h2>
        <div className="toolbar">
          <label>
            商品类型
            <select value={type} onChange={(event) => {
              setType(event.target.value as ProductType);
              setProductCode("");
            }}>
              <option value="GAME">游戏</option>
              <option value="TOOL">工具</option>
            </select>
          </label>
          <label>
            商品
            <select value={selected?.code ?? ""} onChange={(event) => setProductCode(event.target.value)}>
              {products.length === 0 && <option value="">暂无可选商品</option>}
              {products.map((product) => <option key={product.code} value={product.code}>{product.name}（{product.code}）</option>)}
            </select>
          </label>
          <label>
            数量
            <input
              type="number"
              min={1}
              max={500}
              value={count}
              onChange={(event) => setCount(Number(event.target.value))}
            />
          </label>
          <button className="neu-button accent" disabled={busy || !selected || !Number.isInteger(count) || count < 1 || count > 500} onClick={generate}>
            <Plus size={17} />
            生成
          </button>
        </div>
      </section>

      <section className="neu-card">
        <div className="toolbar">
          <label>按商品类型筛选
            <select value={filter} onChange={(event) => setFilter(event.target.value as ProductType | "")}>
              <option value="">全部</option>
              <option value="GAME">游戏</option>
              <option value="TOOL">工具</option>
            </select>
          </label>
        </div>
        {loading ? (
          <p>正在加载兑换码...</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>兑换码</th>
                  <th>类型</th>
                  <th>商品编号</th>
                  <th>状态</th>
                  <th>使用人</th>
                  <th>生成时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {codes.filter((item) => !filter || item.productType === filter).map((item) => (
                  <tr key={item.id}>
                    <td>{item.code}</td>
                    <td>{item.productType === "TOOL" ? "工具" : "游戏"}</td>
                    <td>{item.productCode}</td>
                    <td>{item.status === "USED" ? "已使用" : item.status === "REVOKED" ? "已作废" : "未使用"}</td>
                    <td>{item.usedBy ?? "-"}</td>
                    <td>{item.createdAt ?? "-"}</td>
                    <td>{item.status === "UNUSED" && <button className="neu-button" disabled={busy} onClick={() => void revoke(item.code)}>作废</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
