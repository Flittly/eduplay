import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode
} from "react";

export type Language = "zh" | "en";

const LANG_STORAGE_KEY = "eduplay.language";

type Dict = Record<string, string>;

const dictionaries: Record<Language, Dict> = {
  zh: {
    // 侧边栏导航
    "nav.games": "游戏中心",
    "nav.store": "商城",
    "nav.points": "学生积分",
    "nav.students": "学生管理",
    "nav.classes": "班级管理",
    "nav.tools": "工具箱",
    "nav.settings": "设置",
    "nav.logout": "退出登录",
    "nav.about": "关于平台",
    "role.teacher": "教师",
    "role.student": "学生",

    // 页面头
    // 约定：kicker 一律是「该页自己的英文名」（与设置页 settings.kicker 同规则），
    // 中文界面下也保留英文，作为版式上的小标签；title / subtitle 随语言切换。
    "pages.dashboard.title": "游戏中心",
    "pages.dashboard.subtitle": "选择一个学科游戏开始学习",
    "pages.store.title": "商城",
    "pages.store.subtitle": "商城数据来自云端服务器，学生和积分仍保存在本机",
    "pages.store.cloudPrefix": "云端：",
    "pages.store.categories": "商城分类",
    "pages.store.games": "游戏",
    "pages.store.tools": "工具",
    "pages.store.open": "前往商城",
    "pages.store.loading": "正在加载商城…",
    "pages.store.noTools": "商城暂无已发布的工具。已有 ZIP 包可在工具箱导入。",
    "plugins.drop": "将插件 ZIP 拖到这里",
    "plugins.hint": "自动识别游戏或工具，导入后可离线使用。",
    "plugins.browse": "选择 ZIP",
    "plugins.chooseZip": "请一次选择一个 .zip 插件包。",
    "plugins.processing": "正在识别并加载…",
    "plugins.toolLoaded": "已识别并加载工具：",
    "plugins.gameLoaded": "已识别并加载游戏：",
    "plugins.loadFailed": "插件加载失败",
    "plugins.open": "打开",
    "plugins.opening": "正在打开工具…",
    "plugins.reload": "重新加载工具",
    "plugins.rosterTitle": "读取课堂名单",
    "plugins.rosterPrompt": "此工具需要读取班级、学生姓名和学号。本次打开时允许读取吗？",
    "plugins.rosterAllow": "允许读取并打开",
    "plugins.toolPermissionDenied": "此工具没有执行该操作的权限",
    "plugins.confirmRemove": "确定卸载",
    "plugins.remove": "卸载工具",
    "plugins.removing": "正在卸载…",
    "plugins.installed": "已安装",
    "plugins.installing": "正在下载安装…",
    "plugins.install": "下载并安装",
    "plugins.update": "更新工具",
    "plugins.codeRequired": "兑换后下载",
    "plugins.owned": "已拥有",
    "plugins.free": "免费下载",
    "plugins.redeem": "兑换工具",
    "plugins.codeLabel": "兑换码",
    "plugins.redeemConfirm": "确认兑换",
    "plugins.cancel": "取消",
    "pages.points.kicker": "Student Points",
    "pages.points.title": "学生积分",
    "pages.points.subtitle": "查看学生积分，手动增加或扣减课堂积分",
    "pages.students.kicker": "Student Management",
    "pages.students.title": "学生管理",
    "pages.students.subtitle": "导入或添加学生，维护班级名单",
    "pages.classes.kicker": "Class Management",
    "pages.classes.title": "班级管理",
    "pages.classes.subtitle": "查看班级人数、课代表、平均积分与最高积分学生",
    "pages.tools.kicker": "Toolbox",
    "pages.tools.title": "工具箱",
    "pages.tools.subtitle": "打开课堂工具，或导入新的工具插件",
    "pages.rollcall.kicker": "Roll Call",
    "pages.rollcall.title": "课堂点名",
    "pages.rollcall.subtitle": "点击姓名切换状态，点到右边即表示已点名",
    "pages.randompick.kicker": "Random Pick",
    "pages.randompick.title": "随机点名",
    "pages.randompick.subtitle": "从学生名单中随机抽取一名同学，学号姓名大屏展示",
    "pages.seating.kicker": "Seating Chart",
    "pages.seating.title": "座位表",
    "pages.seating.subtitle": "设置排数和列数，安排或随机排座位",
    "pages.redpacket.kicker": "Lucky Draw",
    "pages.redpacket.title": "奖品红包",
    "pages.redpacket.subtitle": "输入奖品和份数，生成一屏红包逐个点开，适合课堂抽奖发奖",

    // 设置页
    "settings.kicker": "Settings",
    "settings.title": "设置",
    "settings.subtitle": "管理平台偏好与运行参数",
    "settings.section.general": "通用",
    "settings.language": "界面语言",
    "settings.language.hint": "界面语言切换后立即生效；各业务页面将逐步支持英文。",
    "settings.theme": "背景主题",
    "settings.theme.hint":
      "选择界面底色：米黄纸张（默认，偏暖）或纯白（对比更干净）。切换后立即生效并记住选择。",
    "settings.theme.paper": "米黄纸张",
    "settings.theme.white": "纯白",
    "settings.reload": "重新加载界面",
    "settings.reload.hint":
      "界面卡住、显示异常或改了设置没生效时点一下，等同于浏览器按 F5。登录状态和本机学生数据都会保留；正在进行的游戏会重开一局。",
    "settings.reload.action": "重新加载",
    "settings.section.plugins": "插件安装位置",
    "settings.plugins.current": "当前目录",
    "settings.plugins.hint":
      "修改后会把已安装的游戏和工具迁移到新目录，保存即生效，无需重启。打包版桌面应用每次启动会自动选一个空闲端口，不受此目录影响。",
    "settings.plugins.save": "保存并迁移",
    "settings.plugins.saving": "迁移中…",
    "settings.plugins.done": "已迁移到新目录",
    "settings.section.info": "平台信息",
    "settings.info.version": "平台版本",
    "settings.info.port": "本地服务端口",
    "settings.info.db": "游戏数据库文件",
    "settings.info.cloud": "云端服务状态",
    "settings.cloud.online": "在线",
    "settings.cloud.offline": "离线",
    "settings.cloud.checking": "检测中…",
    "settings.section.cloud": "云端服务",
    "settings.cloud.url": "云端服务地址",
    "settings.cloud.hint":
      "当前未购买服务器，商城功能暂不可用。将来部署云端服务器后，在此填写其 IP:端口或域名（如 http://192.168.1.100:17070 或 https://shop.example.com），保存后商城、激活码等云端请求将指向该地址并立即生效。",
    "settings.cloud.save": "保存云端地址",
    "settings.cloud.saved": "云端地址已保存",
    "settings.section.data": "数据与隐私",
    "settings.data.export": "导出全部数据",
    "settings.data.export.hint":
      "把班级、学生、积分等全部数据打包成一个 zip 文件，用于换电脑、备份到 U 盘或网盘。包内附有中文的恢复说明。",
    "settings.data.export.done": "已导出，请查看浏览器的下载列表",
    "settings.data.diagnose": "生成诊断信息",
    "settings.data.diagnose.hint":
      "打包运行环境、数据库状态和最近的运行日志，遇到问题时把它发给开发者，可以更快定位原因。",
    "settings.data.diagnose.done": "诊断包已生成，请查看浏览器的下载列表",
    "settings.data.working": "处理中…",
    "settings.data.clear": "清除记住的登录密码",
    "settings.data.cleared": "已清除本机保存的登录密码",
    "settings.data.hint":
      "删除本机自动填写的本地与云端登录密码。清除后需重新输入密码登录。",
    "settings.section.about": "关于",
    "settings.section.desktop": "桌面行为",
    "settings.desktop.ball": "悬浮球常驻",
    "settings.desktop.ball.hint":
      "开启后，关闭窗口会把平台收成一个悬浮球常驻桌面，点球即可恢复，正在进行的游戏不会中断。悬浮球模式下本地服务保持运行，请从球右键菜单或托盘选择「完全退出」来彻底结束程序。",
    "settings.desktop.ball.enabled": "已开启",
    "settings.desktop.ball.disabled": "已关闭",
    "settings.desktop.ballOn": "悬浮球常驻已开启，关闭窗口将收成悬浮球",
    "settings.desktop.ballOff": "悬浮球常驻已关闭，关闭窗口即退出程序",
    "settings.message.saved": "设置已保存",
    "settings.message.failed": "操作失败"
  },
  en: {
    "nav.games": "Game Center",
    "nav.store": "Store",
    "nav.points": "Student Points",
    "nav.students": "Students",
    "nav.classes": "Classes",
    "nav.tools": "Toolbox",
    "nav.settings": "Settings",
    "nav.logout": "Log out",
    "nav.about": "About",
    "role.teacher": "Teacher",
    "role.student": "Student",

    // Page headers — kicker is always the page's own English name
    "pages.dashboard.title": "Game Center",
    "pages.dashboard.subtitle": "Pick a subject game and start learning",
    "pages.store.title": "Store",
    "pages.store.subtitle":
      "Store data comes from the cloud; students and points stay on this device",
    "pages.store.cloudPrefix": "Cloud: ",
    "pages.store.categories": "Store categories",
    "pages.store.games": "Games",
    "pages.store.tools": "Tools",
    "pages.store.open": "Open Store",
    "pages.store.loading": "Loading the store…",
    "pages.store.noTools": "No tools have been published yet. Import a ZIP from the Toolbox.",
    "plugins.drop": "Drop a plugin ZIP here",
    "plugins.hint": "Games and tools are detected automatically and work offline after import.",
    "plugins.browse": "Choose ZIP",
    "plugins.chooseZip": "Choose one .zip plugin package at a time.",
    "plugins.processing": "Identifying and loading…",
    "plugins.toolLoaded": "Tool detected and loaded:",
    "plugins.gameLoaded": "Game detected and loaded:",
    "plugins.loadFailed": "Could not load the plugin",
    "plugins.open": "Open",
    "plugins.opening": "Opening tool…",
    "plugins.reload": "Reload tool",
    "plugins.rosterTitle": "Access the class roster",
    "plugins.rosterPrompt": "Allow this tool to read class names, student names and student numbers while it is open?",
    "plugins.rosterAllow": "Allow and open",
    "plugins.toolPermissionDenied": "This tool lacks permission for that action",
    "plugins.confirmRemove": "Uninstall",
    "plugins.remove": "Uninstall tool",
    "plugins.removing": "Uninstalling…",
    "plugins.installed": "Installed",
    "plugins.installing": "Downloading and installing…",
    "plugins.install": "Download and install",
    "plugins.update": "Update tool",
    "plugins.codeRequired": "Code required",
    "plugins.owned": "Owned",
    "plugins.free": "Free download",
    "plugins.redeem": "Redeem tool",
    "plugins.codeLabel": "Redemption code",
    "plugins.redeemConfirm": "Redeem",
    "plugins.cancel": "Cancel",
    "pages.points.kicker": "Student Points",
    "pages.points.title": "Student Points",
    "pages.points.subtitle":
      "Review student points and adjust classroom scores by hand",
    "pages.students.kicker": "Student Management",
    "pages.students.title": "Student Management",
    "pages.students.subtitle": "Import or add students and maintain class rosters",
    "pages.classes.kicker": "Class Management",
    "pages.classes.title": "Class Management",
    "pages.classes.subtitle":
      "Class size, class representative, average and top points",
    "pages.tools.kicker": "Toolbox",
    "pages.tools.title": "Toolbox",
    "pages.tools.subtitle":
      "Open classroom tools or import a new tool plugin",
    "pages.rollcall.kicker": "Roll Call",
    "pages.rollcall.title": "Roll Call",
    "pages.rollcall.subtitle":
      "Tap a name to toggle status; moved to the right means called",
    "pages.randompick.kicker": "Random Pick",
    "pages.randompick.title": "Random Pick",
    "pages.randompick.subtitle":
      "Draw a random student and show the number and name full-screen",
    "pages.seating.kicker": "Seating Chart",
    "pages.seating.title": "Seating Chart",
    "pages.seating.subtitle":
      "Set rows and columns, then assign or shuffle the seats",
    "pages.redpacket.kicker": "Lucky Draw",
    "pages.redpacket.title": "Lucky Draw",
    "pages.redpacket.subtitle":
      "Enter prizes and quantities, then open the red packets one by one",

    "settings.kicker": "Settings",
    "settings.title": "Settings",
    "settings.subtitle": "Manage preferences and runtime options",
    "settings.section.general": "General",
    "settings.language": "Interface language",
    "settings.language.hint":
      "Applies immediately. Other pages will be localized progressively.",
    "settings.theme": "Background theme",
    "settings.theme.hint":
      "Pick the interface background: warm paper (default) or pure white for a cleaner contrast. Applies and is remembered immediately.",
    "settings.theme.paper": "Warm paper",
    "settings.theme.white": "Pure white",
    "settings.reload": "Reload interface",
    "settings.reload.hint":
      "Use this when the interface hangs, renders incorrectly, or a setting seems not to apply. Same as pressing F5 in a browser. Your login and local student data are kept; a game in progress will restart.",
    "settings.reload.action": "Reload",
    "settings.section.plugins": "Plugin install location",
    "settings.plugins.current": "Current folder",
    "settings.plugins.hint":
      "Installed games and tools will be moved to the new folder. The change takes effect immediately. The desktop app picks a free port at startup.",
    "settings.plugins.save": "Save & move",
    "settings.plugins.saving": "Moving…",
    "settings.plugins.done": "Moved to the new folder",
    "settings.section.info": "Platform info",
    "settings.info.version": "Platform version",
    "settings.info.port": "Local server port",
    "settings.info.db": "Game database file",
    "settings.info.cloud": "Cloud service",
    "settings.cloud.online": "Online",
    "settings.cloud.offline": "Offline",
    "settings.cloud.checking": "Checking…",
    "settings.section.cloud": "Cloud service",
    "settings.cloud.url": "Cloud server address",
    "settings.cloud.hint":
      "No server is deployed yet, so the store is unavailable. Once your cloud server is up, enter its IP:port or domain (e.g. http://192.168.1.100:17070 or https://shop.example.com). Store and activation-code requests will target it immediately after saving.",
    "settings.cloud.save": "Save cloud address",
    "settings.cloud.saved": "Cloud address saved",
    "settings.section.data": "Data & privacy",
    "settings.data.export": "Export all data",
    "settings.data.export.hint":
      "Pack classes, students, points and everything else into a single zip for moving to another computer or backing up to a USB drive. A restore guide is included.",
    "settings.data.export.done": "Exported — check your browser downloads",
    "settings.data.diagnose": "Generate diagnostics",
    "settings.data.diagnose.hint":
      "Bundles the runtime environment, database status and recent logs. Send it to the developer to speed up troubleshooting.",
    "settings.data.diagnose.done": "Diagnostics ready — check your browser downloads",
    "settings.data.working": "Working…",
    "settings.data.clear": "Clear remembered passwords",
    "settings.data.cleared": "Saved passwords on this device were cleared",
    "settings.data.hint":
      "Removes locally remembered local & cloud login passwords. You will need to type the password again next time.",
    "settings.section.about": "About",
    "settings.section.desktop": "Desktop behavior",
    "settings.desktop.ball": "Floating ball",
    "settings.desktop.ball.hint":
      "When enabled, closing the window collapses the platform into a floating ball that stays on the desktop; click it to restore. Games in progress are not interrupted. The local service keeps running in ball mode — use \"Quit completely\" from the ball or tray menu to fully exit.",
    "settings.desktop.ball.enabled": "Enabled",
    "settings.desktop.ball.disabled": "Disabled",
    "settings.desktop.ballOn": "Floating ball enabled — closing the window now collapses to a ball",
    "settings.desktop.ballOff": "Floating ball disabled — closing the window exits the app",
    "settings.message.saved": "Settings saved",
    "settings.message.failed": "Operation failed"
  }
};

function readStoredLanguage(): Language {
  const raw = localStorage.getItem(LANG_STORAGE_KEY);
  return raw === "en" ? "en" : "zh";
}

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "zh",
  setLang: () => undefined,
  t: (key) => dictionaries.zh[key] ?? key
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(readStoredLanguage);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    localStorage.setItem(LANG_STORAGE_KEY, next);
  }, []);

  const t = useCallback(
    (key: string) => dictionaries[lang][key] ?? dictionaries.zh[key] ?? key,
    [lang]
  );

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useTranslation() {
  return useContext(LanguageContext);
}
