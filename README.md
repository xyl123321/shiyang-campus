# 食养校园 · 大学生健康饮食推荐系统

面向高校学生食堂场景的健康饮食推荐 Web 系统，按「学生 / 商家 / 营养师 / 管理员」四个角色划分功能，包含个性化推荐、每周食谱、食材过敏原与规则核验、订单流转、营养数据审核等模块。

技术栈：纯 Python 标准库（`http.server` + `sqlite3` + `hashlib` PBKDF2-SHA256）+ 原生 HTML/CSS/JS，无第三方依赖。前端资源全部内嵌于单文件 `index.html`，可离线使用。

## 运行

### 本地运行（数据库认证版，推荐）

```bash
python server.py
# 打开 http://127.0.0.1:8765/index.html
```

- 默认监听 `127.0.0.1:8765`；设置环境变量 `PORT` 后自动监听 `0.0.0.0:$PORT`（供云端平台使用）。
- 账号保存在 SQLite `users.db`，密码用 PBKDF2-HMAC-SHA256（200000 次迭代、每用户独立随机盐）哈希后存储。
- 支持学生注册（学号 6~20 位字母数字、密码 6~64 位、两次输入一致）、登录、登出、修改密码/账号、会话校验。

### 单文件离线版

直接双击 `【双击打开】食养校园.html`（或 `源码版/` 下同名文件）即可运行离线演示版，数据保存在浏览器 `localStorage`，不支持数据库注册。

## 演示账号

密码统一为 `123456`：

| 角色 | 账号 |
| --- | --- |
| 学生 | 202406120135 |
| 商家 | merchant02 |
| 营养师 | nutritionist01 |
| 管理员 | admin01 |

## 环境变量

| 变量 | 说明 | 默认 |
| --- | --- | --- |
| `PORT` | 监听端口（托管平台自动注入） | `8765` |
| `HOST` | 监听地址 | 有 `PORT` 时为 `0.0.0.0`，否则 `127.0.0.1` |
| `DNRS_DB_PATH` | SQLite 数据库路径 | `./users.db` |

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查，返回 `{"ok": true, "service": "dnrs-auth"}` |
| GET | `/api/me` | 当前登录用户（`Authorization: Bearer <token>`） |
| POST | `/api/register` | 注册并自动登录 |
| POST | `/api/login` | 登录，返回用户信息与会话 token |
| POST | `/api/logout` | 注销会话 |
| POST | `/api/change-pwd` | 修改密码 |
| POST | `/api/change-account` | 修改登录账号 |

## 部署到 Altare（App Hosting）

1. 在 GitHub 创建仓库，推送本目录代码（`git push -u origin main`）。
2. 打开 [console.altare.gg](https://console.altare.gg/apps/new) → **New app** → **GitHub repository**，选择该仓库。
3. 确认检测结果：运行时 **Python**，启动命令来自 `Procfile`（`web: python server.py`）。
4. 选择地区与规格，创建应用，首次部署立即开始。
5. 在 **Deployments → Settings → Health and caching** 把健康检查路径设为 `/api/health`（可选，建议）。
6. 部署完成后访问 `https://<应用名>.go.altare.global/index.html`。

注意事项：

- 应用内 SQLite 文件随部署更新可能被重置（演示数据会自动初始化）；如需长期保存数据请改接外部数据库。
- 所有订单与支付均为模拟流程，不产生真实交易。
