---
title: Docker Compose secrets 文件说明
doc_type: runbook
status: active
owner: ops
last_verified: 2026-12-24
source_paths:
  - deploy/compose.https.yml
  - deploy/compose.stack.yml
---

# Docker Compose file secrets

本目录**不提交 Git**（见 `.gitignore`），仅在目标主机创建：

```bash
mkdir -p deploy/secrets
chmod 700 deploy/secrets
umask 077
```

## 必需/可配置文件

| 文件 | 用途 |
| --- | --- |
| `postgres_password` | PostgreSQL 超级用户（`POSTGRES_USER`）密码 |
| `app_password` | `shiyuan_app`（API DML 角色）密码 |
| `redis_password` | Redis `requirepass` |
| `secret_encryption_key` | 加密邮件中继等敏感配置的 AES 密钥材料 |
| `secret_encryption_key_previous` | 可选旧密钥，仅用于轮换窗口内解密（可为空） |
| `seed_admin_password` | 首次启动管理员密码（库已有用户时可为空） |
| `seed_admin_two_factor_code` | 可选静态管理员二验码（生产保持为空/关闭） |
| `jwt_key` | 旧版 `Jwt:Key` 回退；同时保持 `SecretProtector` 兼容 |
| `jwt_keys.json` | JWT key ring（见下文） |
| `migrator_password` | `shiyuan_migrator` 迁移角色密码 |
| `ops_alert_token` | 运维告警调用方用于发送安全告警邮件的共享 token |
| `email_relays.json` | 验证码/邮件中继初始配置（可被后台管理覆盖） |

`email_relays.json` 是 ASP.NET 配置片段，示例：

```json
{
  "Verification": {
    "Smtp": {
      "Enabled": true,
      "Providers": [
        { "Name": "Mailtrap", "Mode": "MailtrapApi", "Enabled": true, "ApiToken": "...", "FromAddress": "noreply@example.com", "DailyLimit": 105 }
      ]
    }
  }
}
```

当前中继模式为 `Smtp`、`MailtrapApi`、`ResendApi`；密码/Token 入数据库前由 API 加密，不要写入仓库。文件建议设置为 `root:1654`、权限 `640`，确保非 root API 用户可读。后台可编辑中继、设置每日限额、启用/停用与熔断；种子配置只在密钥为空时补充，不覆盖后台修改。

`jwt_keys.json` 格式：

```json
{
  "keys": [
    { "kid": "2026-11-primary", "key": "at-least-32-bytes-of-random-material", "active": true },
    { "kid": "legacy-2026-10", "key": "old-key-still-accepted-for-verify", "active": false }
  ]
}
```

只有标记 `active` 的密钥用于签新 Token；在旧 Access Token 与 Refresh 会话轮换完前，保留旧密钥以验证存量令牌。**不要把以上文件提交 Git、放入备份包或公开分发。**

生成 JWT key ring 示例：

```bash
python3 - <<'PY'
import json, secrets
print(json.dumps({"keys": [
  {"kid": "2026-11-primary", "key": secrets.token_urlsafe(48), "active": True},
  {"kid": "legacy-2026-10", "key": "REPLACE_WITH_CURRENT_JWT_KEY", "active": False}
]}, indent=2))
PY
```

部署前请阅读仓库根目录的 [README](../../README.md) 与 [SECURITY.md](../../SECURITY.md)；
本仓库处于 pre-alpha 阶段，不提供可直接复制的生产密钥或已完成的生产加固承诺。
