CREATE TABLE IF NOT EXISTS gifts (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    short_code VARCHAR(12) NOT NULL UNIQUE,
    template_id VARCHAR(32) NOT NULL,
    recipient_name VARCHAR(64) NOT NULL,
    sender_name VARCHAR(64) DEFAULT NULL,
    message VARCHAR(500) DEFAULT NULL,
    passcode_hash VARCHAR(128) DEFAULT NULL,
    passcode_hint VARCHAR(120) DEFAULT NULL,
    config_json TEXT,
    photos_json TEXT,
    view_count BIGINT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gift_replies (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    gift_code VARCHAR(12) NOT NULL,
    author_name VARCHAR(48) NOT NULL,
    content VARCHAR(200) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_gift_code (gift_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
