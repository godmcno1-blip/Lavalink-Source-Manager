import { getPool } from "./pool";
import { logger } from "../../lib/logger";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS godlink_sessions (
    session_id VARCHAR(64) PRIMARY KEY,
    client_name VARCHAR(255) NULL,
    user_id VARCHAR(64) NULL,
    resuming TINYINT(1) NOT NULL DEFAULT 0,
    resume_timeout_seconds INT NOT NULL DEFAULT 60,
    connected TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS godlink_players (
    session_id VARCHAR(64) NOT NULL,
    guild_id VARCHAR(64) NOT NULL,
    encoded_track MEDIUMTEXT NULL,
    identifier VARCHAR(1024) NULL,
    position BIGINT NOT NULL DEFAULT 0,
    paused TINYINT(1) NOT NULL DEFAULT 0,
    volume INT NOT NULL DEFAULT 100,
    filters JSON NULL,
    voice_token VARCHAR(512) NULL,
    voice_endpoint VARCHAR(255) NULL,
    voice_session_id VARCHAR(255) NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id, guild_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS godlink_stats_history (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    players INT NOT NULL,
    playing_players INT NOT NULL,
    uptime_ms BIGINT NOT NULL,
    memory_used BIGINT NOT NULL,
    memory_free BIGINT NOT NULL,
    cpu_system_load DOUBLE NOT NULL,
    cpu_lavalink_load DOUBLE NOT NULL,
    recorded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS godlink_settings (
    setting_key VARCHAR(128) PRIMARY KEY,
    setting_value TEXT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

export async function runMigrations(): Promise<void> {
  const pool = getPool();

  for (const statement of STATEMENTS) {
    await pool.query(statement);
  }

  logger.info("GodLink MySQL schema is ready");
}
