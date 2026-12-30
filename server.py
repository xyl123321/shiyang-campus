# -*- coding: utf-8 -*-
"""食养校园 · 用户认证与静态资源服务（SQLite + PBKDF2-SHA256 加盐哈希）

启动：python server.py
本地默认监听 127.0.0.1:8765；云端部署（检测到 PORT 环境变量）时监听 0.0.0.0:$PORT。
数据库文件默认 users.db（位于本目录，可用 DNRS_DB_PATH 覆盖）。
"""
import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import sqlite3
import threading
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("DNRS_DB_PATH") or os.path.join(BASE_DIR, "users.db")
# 云端（如 Altare App Hosting）会注入 PORT，此时须监听 0.0.0.0；本地仍只绑定回环地址
PORT = int(os.environ.get("PORT") or 8765)
HOST = os.environ.get("HOST") or ("0.0.0.0" if os.environ.get("PORT") else "127.0.0.1")
ITERATIONS = 200_000
ACCOUNT_RE = re.compile(r"^[0-9A-Za-z]{6,20}$")
# 开放注册的四类角色（学生 / 商家 / 营养师 / 管理员均可注册并登录）
REGISTER_ROLES = {"student": ("同学", "s"), "merchant": ("商家", "m"), "nutritionist": ("营养师", "n"), "admin": ("管理员", "a")}
# 四个独立登录端（登录时校验账号角色是否与所选登录端一致）
ROLE_CN = {"student": "学生端", "merchant": "商家端", "nutritionist": "营养师端", "admin": "管理端"}
LOCK = threading.Lock()

mimetypes.add_type("text/css", ".css")
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/html", ".html")


def now_str():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def hash_password(password, iterations=ITERATIONS):
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return "pbkdf2_sha256$%d$%s$%s" % (iterations, salt.hex(), dk.hex())


def verify_password(password, stored):
    try:
        algo, iters, salt_hex, hash_hex = stored.split("$")
        if algo != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), int(iters)
        )
        return hmac.compare_digest(dk.hex(), hash_hex)
    except Exception:
        return False


def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_conn()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                account TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'student',
                status TEXT NOT NULL DEFAULT '正常',
                pwd_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        demo = [
            ("u1", "202406120135", "张同学", "student",
             "{gender:'女',age:20,height:165,weight:56,activity:1.375,goal:'保持',target:1800,prefs:['低脂','高蛋白'],avoid:['花生'],allergy:['花生'],notify:true}"),
            ("u2", "202406120208", "李同学", "student", ""),
            ("m1", "merchant02", "第三食堂·营养窗口", "merchant", ""),
            ("n1", "nutritionist01", "营养师A", "nutritionist", ""),
            ("a1", "admin01", "管理员01", "admin", ""),
        ]
        # 演示账号密码统一为 123456，每个账号独立随机盐，仅以哈希形式入库
        accounts = [a for _, a, _, _, _ in demo]
        for uid, account, name, role, _ in demo:
            row = conn.execute("SELECT id FROM users WHERE account=?", (account,)).fetchone()
            if row is None:
                conn.execute(
                    "INSERT INTO users (id,account,name,role,status,pwd_hash,created_at) VALUES (?,?,?,?,?,?,?)",
                    (uid, account, name, role, "正常", hash_password("123456"), now_str()),
                )
        # 兼容早期共用同一哈希的演示账号：拆分为独立盐
        placeholders = ",".join("?" * len(accounts))
        hashes = conn.execute(
            "SELECT DISTINCT pwd_hash FROM users WHERE account IN (%s)" % placeholders, accounts
        ).fetchall()
        if len(hashes) == 1:
            for account in accounts:
                conn.execute(
                    "UPDATE users SET pwd_hash=? WHERE account=?",
                    (hash_password("123456"), account),
                )
        conn.commit()
    finally:
        conn.close()


def public_user(row):
    return {
        "id": row["id"],
        "account": row["account"],
        "name": row["name"],
        "role": row["role"],
        "status": row["status"],
    }


def create_session(conn, user_id):
    token = secrets.token_urlsafe(32)
    conn.execute(
        "INSERT INTO sessions (token,user_id,created_at) VALUES (?,?,?)",
        (token, user_id, now_str()),
    )
    conn.commit()
    return token


def session_user(conn, token):
    if not token:
        return None
    row = conn.execute(
        """SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
           WHERE s.token = ?""",
        (token,),
    ).fetchone()
    return row


class Handler(BaseHTTPRequestHandler):
    server_version = "DNRS-Auth/1.0"

    def log_message(self, fmt, *args):
        # 不打印请求中的敏感信息，仅记录方法与路径
        print("[%s] %s %s" % (now_str(), self.command, self.path.split("?")[0]))

    def send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > 65536:
            return None
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            return None

    def bearer_token(self):
        auth = self.headers.get("Authorization") or ""
        if auth.startswith("Bearer "):
            return auth[7:].strip()
        return ""

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/health":
            self.send_json(200, {"ok": True, "service": "dnrs-auth"})
            return
        if path == "/api/me":
            with LOCK:
                conn = get_conn()
                try:
                    row = session_user(conn, self.bearer_token())
                    if not row:
                        self.send_json(401, {"ok": False, "error": "未登录或登录已过期"})
                        return
                    self.send_json(200, {"ok": True, "user": public_user(row)})
                finally:
                    conn.close()
            return
        self.serve_static(path)

    def do_POST(self):
        path = urlparse(self.path).path
        data = self.read_json()
        if data is None:
            self.send_json(400, {"ok": False, "error": "请求格式不正确"})
            return

        if path == "/api/register":
            sid = str(data.get("student_id") or data.get("account") or "").strip()
            pwd = str(data.get("password") or "")
            pwd2 = str(data.get("confirm_password") or "")
            role = str(data.get("role") or "student").strip()
            if role not in REGISTER_ROLES:
                self.send_json(400, {"ok": False, "error": "注册身份不正确，仅支持学生、商家、营养师或管理员"})
                return
            if not ACCOUNT_RE.match(sid):
                self.send_json(400, {"ok": False, "error": "账号需为 6~20 位数字或字母"})
                return
            if len(pwd) < 6 or len(pwd) > 64:
                self.send_json(400, {"ok": False, "error": "密码长度需为 6~64 位"})
                return
            if pwd != pwd2:
                self.send_json(400, {"ok": False, "error": "两次输入的密码不一致"})
                return
            with LOCK:
                conn = get_conn()
                try:
                    if conn.execute("SELECT id FROM users WHERE account=?", (sid,)).fetchone():
                        self.send_json(409, {"ok": False, "error": "该账号已注册，请直接登录"})
                        return
                    name_prefix, id_prefix = REGISTER_ROLES[role]
                    uid = id_prefix + secrets.token_hex(6)
                    name = name_prefix + sid[-4:]
                    conn.execute(
                        "INSERT INTO users (id,account,name,role,status,pwd_hash,created_at) VALUES (?,?,?,?,?,?,?)",
                        (uid, sid, name, role, "正常", hash_password(pwd), now_str()),
                    )
                    conn.commit()
                    row = conn.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
                    token = create_session(conn, uid)
                    self.send_json(200, {
                        "ok": True,
                        "message": "注册成功",
                        "user": public_user(row),
                        "token": token,
                    })
                finally:
                    conn.close()
            return

        if path == "/api/login":
            account = str(data.get("account") or "").strip()
            pwd = str(data.get("password") or "")
            portal = str(data.get("role") or "").strip()
            with LOCK:
                conn = get_conn()
                try:
                    row = conn.execute("SELECT * FROM users WHERE account=?", (account,)).fetchone()
                    if row and portal and portal in ROLE_CN and row["role"] != portal:
                        self.send_json(403, {"ok": False, "error": "该账号属于%s，请返回选择对应登录端" % ROLE_CN.get(row["role"], row["role"])})
                        return
                    if not row or not verify_password(pwd, row["pwd_hash"]):
                        self.send_json(401, {"ok": False, "error": "账号或密码不正确"})
                        return
                    if row["status"] == "已停用":
                        self.send_json(403, {"ok": False, "error": "该账号已停用，请联系管理员"})
                        return
                    token = create_session(conn, row["id"])
                    self.send_json(200, {
                        "ok": True,
                        "user": public_user(row),
                        "token": token,
                    })
                finally:
                    conn.close()
            return

        if path in ("/api/change-pwd", "/api/change-account"):
            with LOCK:
                conn = get_conn()
                try:
                    row = session_user(conn, self.bearer_token())
                    if not row:
                        self.send_json(401, {"ok": False, "error": "未登录或登录已过期"})
                        return
                    if path == "/api/change-pwd":
                        old_pwd = str(data.get("old_password") or "")
                        new_pwd = str(data.get("new_password") or "")
                        if not verify_password(old_pwd, row["pwd_hash"]):
                            self.send_json(400, {"ok": False, "error": "原密码不正确"})
                            return
                        if len(new_pwd) < 6 or len(new_pwd) > 64:
                            self.send_json(400, {"ok": False, "error": "新密码长度需为 6~64 位"})
                            return
                        conn.execute(
                            "UPDATE users SET pwd_hash=? WHERE id=?",
                            (hash_password(new_pwd), row["id"]),
                        )
                    else:
                        new_account = str(data.get("new_account") or "").strip()
                        if not ACCOUNT_RE.match(new_account):
                            self.send_json(400, {"ok": False, "error": "账号需为 6~20 位数字或字母"})
                            return
                        if conn.execute(
                            "SELECT id FROM users WHERE account=? AND id!=?", (new_account, row["id"])
                        ).fetchone():
                            self.send_json(409, {"ok": False, "error": "该账号已被使用"})
                            return
                        conn.execute(
                            "UPDATE users SET account=? WHERE id=?", (new_account, row["id"])
                        )
                    conn.commit()
                    updated = conn.execute("SELECT * FROM users WHERE id=?", (row["id"],)).fetchone()
                    self.send_json(200, {"ok": True, "user": public_user(updated)})
                finally:
                    conn.close()
            return

        if path == "/api/logout":
            token = self.bearer_token() or str(data.get("token") or "")
            with LOCK:
                conn = get_conn()
                try:
                    conn.execute("DELETE FROM sessions WHERE token=?", (token,))
                    conn.commit()
                finally:
                    conn.close()
            self.send_json(200, {"ok": True})
            return

        self.send_json(404, {"ok": False, "error": "接口不存在"})

    def serve_static(self, path):
        rel = unquote(path).lstrip("/")
        if not rel:
            rel = "index.html"
        full = os.path.normpath(os.path.join(BASE_DIR, rel))
        if not (full == BASE_DIR or full.startswith(BASE_DIR + os.sep)):
            self.send_json(403, {"ok": False, "error": "禁止访问"})
            return
        if not os.path.isfile(full):
            self.send_error(404, "Not Found")
            return
        ctype, _ = mimetypes.guess_type(full)
        if not ctype:
            ctype = "application/octet-stream"
        if ctype.startswith("text/") or ctype == "application/javascript":
            ctype += "; charset=utf-8"
        with open(full, "rb") as f:
            content = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(content)


if __name__ == "__main__":
    init_db()
    print("食养校园认证服务已启动： http://%s:%d/index.html" % (HOST, PORT))
    print("监听地址：%s:%d  数据库：%s" % (HOST, PORT, DB_PATH))
    print("数据库文件：", DB_PATH)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
