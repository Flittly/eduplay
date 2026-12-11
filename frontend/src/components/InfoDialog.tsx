import { useModalPresence } from "../modalStore";
import type { GameTag } from "../types";

export const PLATFORM_DEVELOPER = "奇偶瓜肥实验室";
export const PLATFORM_COPYRIGHT = "© 2026 EduPlay · 奇偶瓜肥实验室 版权所有";

export interface InfoGame {
  name: string;
  description?: string | null;
  version?: string | null;
  tags?: GameTag[];
}

interface InfoDialogProps {
  game?: InfoGame | null;
  onClose: () => void;
}

export default function InfoDialog({ game, onClose }: InfoDialogProps) {
  useModalPresence(true);
  return (
    <div className="modal-mask" onClick={onClose}>
      <div
        className="modal-card info-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="info-modal-head">
          <div>
            <p className="page-kicker">
              {game ? "游戏介绍" : "关于平台"}
            </p>
            <h2>{game ? game.name : "EduPlay 奇偶瓜肥教育平台"}</h2>
          </div>
          <button
            className="info-modal-close"
            type="button"
            aria-label="关闭"
            onClick={onClose}
          >
            ×
          </button>
        </header>

        {game && (
          <section className="info-section">
            <h3>游戏介绍</h3>
            <p>{game.description?.trim() || "暂无详细介绍。"}</p>
            <dl className="info-detail">
              <div>
                <dt>开发者</dt>
                <dd>{PLATFORM_DEVELOPER}</dd>
              </div>
              {game.version ? (
                <div>
                  <dt>版本</dt>
                  <dd>{game.version}</dd>
                </div>
              ) : null}
              {game.tags && game.tags.length > 0 ? (
                <div>
                  <dt>适用标签</dt>
                  <dd>{game.tags.map((tag) => tag.name).join("、")}</dd>
                </div>
              ) : null}
            </dl>
          </section>
        )}

        <section className="info-section">
          <h3>平台介绍</h3>
          <p>
            {/* 中文段落刻意不按行硬折：JSX 会把换行拼成一个空格，中文里就成了「数学、 英语」这种瑕疵 */}
            {"EduPlay 是面向中学课堂的多学科互动游戏平台，覆盖地理、数学、英语、生物、化学等学科，由"}
            {PLATFORM_DEVELOPER}
            {"开发。老师可以按需安装、更新和卸载学科小游戏，在课堂上用于大屏演示、答题互动与学生积分激励；游戏与积分数据保存在本机，离线环境下也可以正常使用。"}
          </p>
        </section>

        <section className="info-section">
          <h3>关注我们</h3>
          <div className="info-contact-card">
            <img
              className="info-contact-qr"
              src="/xiaohongshu-qr.jpg"
              alt="奇偶瓜肥小红书二维码"
            />
            <div>
              <p className="info-contact-name">小红书：奇偶瓜肥</p>
              <p className="info-contact-id">小红书号：11594871358</p>
              <p>扫码关注，获取平台更新和联系我们。</p>
            </div>
          </div>
        </section>

        <section className="info-section">
          <h3>版权说明</h3>
          <p>
            本平台及其内置游戏均由{PLATFORM_DEVELOPER}
            开发，软件、界面、文案与资源的著作权归{PLATFORM_DEVELOPER}
            所有。未经许可，请勿复制、修改、再分发或用于商业用途。
          </p>
        </section>

        <footer className="info-modal-footer">
          <span>{PLATFORM_COPYRIGHT}</span>
          <button className="primary" type="button" onClick={onClose}>
            知道了
          </button>
        </footer>
      </div>
    </div>
  );
}
