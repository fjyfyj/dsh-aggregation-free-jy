/**
 * ========================================
 * 账号备份（导出 / 导入）
 * ========================================
 */
/** 备份文件格式标识（自包含，与 DSH 版本无关）。2026-12-17 统一命名。 */
export const BACKUP_FORMAT = 'dsh-aggregation-free-jy/backup';
/** 旧备份格式标识（导入时仍接受，导出统一写新格式）。 */
export const LEGACY_BACKUP_FORMATS = ['dsh-codearts-auth/backup', 'dsh-providers-fjy/backup'];
/** 备份格式版本：格式演进时递增并保留迁移逻辑。 */
export const BACKUP_VERSION = 1;
//# sourceMappingURL=types.js.map