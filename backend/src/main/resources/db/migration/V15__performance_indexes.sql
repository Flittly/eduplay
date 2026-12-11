-- 高频查询性能索引：积分流水按学生时间倒序、激活码按状态、用户按角色状态、游戏按状态
CREATE INDEX IF NOT EXISTS idx_ledger_student_created
    ON student_points_ledger (student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activation_code_status
    ON activation_code (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_app_user_role_status
    ON app_user (role, status);

CREATE INDEX IF NOT EXISTS idx_game_product_status
    ON game_product (status);
