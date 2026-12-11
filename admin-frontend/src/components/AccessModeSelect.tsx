import type { StoreAccessMode } from "../types";

export const accessModeLabels: Record<StoreAccessMode, string> = {
  FREE: "免费下载",
  CODE: "兑换后下载"
};

export default function AccessModeSelect({ value, onChange }: {
  value: StoreAccessMode;
  onChange: (value: StoreAccessMode) => void;
}) {
  return (
    <label>
      获取方式
      <select value={value} onChange={(event) => onChange(event.target.value === "FREE" ? "FREE" : "CODE")}>
        <option value="FREE">{accessModeLabels.FREE}</option>
        <option value="CODE">{accessModeLabels.CODE}</option>
      </select>
    </label>
  );
}
