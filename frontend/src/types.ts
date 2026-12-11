export interface ApiResponse<T> {
  success: boolean;
  code: string;
  message: string;
  data: T;
}

export interface User {
  id: number;
  username: string;
  nickname: string;
  userType: string;
  role: string;
  studentNo: string | null;
  className: string | null;
  phone: string | null;
  email: string | null;
  gender: string | null;
  birthday: string | null;
}

export interface StoreGame {
  id: number;
  gameCode: string;
  name: string;
  description: string;
  coverUrl: string | null;
  priceCents: number;
  accessMode?: "FREE" | "CODE";
  version: string;
  owned: boolean;
  entitlementSource: string | null;
  installed: boolean;
  installedVersion: string | null;
  updateAvailable: boolean;
  tags?: GameTag[];
}

export interface InstalledGame {
  id: number;
  gameCode: string;
  name: string;
  description: string;
  coverUrl: string | null;
  version: string;
  installedVersion: string;
  status: string;
  updateAvailable: boolean;
  tags?: GameTag[];
}

export interface ToolPlugin {
  toolCode: string;
  name: string;
  description: string;
  version: string;
  entry: string;
  capabilities?: ("classroomRoster" | "localStorage")[];
}

export interface StoreTool extends ToolPlugin {
  accessMode: "FREE" | "CODE";
  owned: boolean;
}

export interface ImportedPlugin {
  pluginType: "game" | "tool";
  code: string;
  name: string;
  version: string;
}

export interface GameTag {
  category: string;
  name: string;
}

export interface RedeemResult {
  gameCode: string;
  gameName: string;
  status: string;
}

export interface GameManifest {
  gameCode: string;
  name: string;
  version: string;
  minPlatformVersion?: string;
  maxPlatformVersion?: string;
  entry: string;
  backendPlugin?: string | null;
  description?: string;
  /** 是否需要平台在进入游戏前选择学生名单；false 表示纯展示型游戏，直接进入。 */
  requiresRoster?: boolean;
}

export interface GameScoreResult {
  id: number;
  name: string;
  studentNo: string;
  className: string | null;
  totalPoints: number;
  score: number;
  recorded: boolean;
}

export interface ClassSummary {
  className: string;
  studentCount: number;
  monitorName: string | null;
  avgPoints: number;
  maxPoints: number | null;
  topStudents: string[];
}

export interface AuthResult {
  token: string;
  user: User;
}

export interface StudentImportFailure {
  rowNumber: number;
  name: string;
  studentNo: string;
  reason: string;
}

export interface StudentImportResult {
  total: number;
  success: number;
  failed: number;
  failures: StudentImportFailure[];
}

export interface Student {
  id: number;
  name: string;
  studentNo: string;
  className: string | null;
  totalPoints: number;
}

export interface StudentPointsLedger {
  id: number;
  changeType: string;
  amount: number;
  balanceAfter: number;
  bizType: string;
  gameCode: string | null;
  gameName: string | null;
  createdAt: string;
}

export interface StudentPointsDetail {
  student: Student;
  ledger: StudentPointsLedger[];
}

export interface StudentPointsResponse {
  id: number;
  name: string;
  studentNo: string;
  className: string | null;
  totalPoints: number;
}

export interface PlatformSettings {
  version: string;
  pluginInstallDir: string;
  serverPort: string;
  databasePath: string;
  cloudBaseUrl: string;
}
