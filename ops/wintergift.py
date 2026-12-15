#!/usr/bin/env python3
"""Run on the Docker host. No external Python packages required."""
import argparse
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import socket
import string
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / ".env"
PENDING = ROOT / ".wintergift-pending"
UPLOADS = ROOT / "data/uploads"
COMPOSE = ["docker", "compose", "-p", "wintergift", "-f", "docker-compose.yml"]
SERVICE = "wintergift-web"

# Use the container secret or read a DBA override from stdin, never from process arguments.
MYSQL = """
if [ "$2" = stdin ]; then
    IFS= read -r MYSQL_PWD
elif [ -n "${MYSQL_ROOT_PASSWORD_FILE:-}" ]; then
    MYSQL_PWD="$(cat "$MYSQL_ROOT_PASSWORD_FILE")"
else
    MYSQL_PWD="${MYSQL_ROOT_PASSWORD:-}"
fi
test -n "$MYSQL_PWD"
export MYSQL_PWD
exec mysql --user="$1" --protocol=socket --batch --raw --skip-column-names --default-character-set=utf8mb4
"""


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(*args, stdin=None, stream=False, logs=False):
    result = subprocess.run(args, input=stdin, text=True, encoding="utf-8", errors="replace",
                            stdout=None if stream else subprocess.PIPE,
                            stderr=subprocess.STDOUT if logs else subprocess.PIPE if stdin else None)
    if result.returncode:
        # MySQL can include the failing SQL and its password in diagnostics.
        code = re.search(r"ERROR \d+", result.stderr or "")
        raise RuntimeError(f"{args[0]} {args[1]} 失败，退出码 {result.returncode} "
                           + (code.group() if code else ""))
    return (result.stdout or "").strip()


def sql(container, statement):
    user = os.getenv("MYSQL_DBA_USER", "root")
    filepath = os.getenv("MYSQL_DBA_PASSWORD_FILE")
    require(re.fullmatch("[A-Za-z0-9_.-]{1,32}", user) and (user == "root" or filepath),
            "自定义 MYSQL_DBA_USER 时请提供 MYSQL_DBA_PASSWORD_FILE")
    if filepath:
        path = Path(filepath)
        require(path.is_file() and path.stat().st_mode & 0o077 == 0, "DBA 密码文件应仅限所有者读写")
        secret = path.read_bytes().decode("utf-8").rstrip("\r\n")
        require(secret and not any(c in secret for c in "\r\n\0"), "DBA 密码文件应只含一行密码")
        statement = secret + "\n" + statement
    return run("docker", "exec", "-i", container, "sh", "-ec", MYSQL, "sh", user,
               "stdin" if filepath else "container", stdin=statement + "\n")


def docker_name(name):
    require(re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]*", name), "容器名或网络名无效")
    return name


def inspect_mysql(container, network=None):
    docker_name(container)
    fmt = "{{.Name}} {{.State.Running}} {{.Config.Image}} {{json .NetworkSettings.Networks}}"
    name, running, image, attached = run("docker", "inspect", "--type", "container",
                                        "--format", fmt, container).split(" ", 3)
    require(name == "/" + container and running == "true", "请提供运行中的 MySQL 容器全名")
    networks = json.loads(attached)
    choices = sorted(set(networks) - {"host", "bridge", "none"})
    print(f"MySQL 容器 {container}  镜像 {image}  用户网络 {', '.join(choices) or '无'}")
    version, uuid, port = sql(container, "SELECT VERSION(), @@server_uuid, @@port;").split("\t")
    print(f"MySQL {version}  内网端口 {port}")
    require(version.startswith("8.") and re.fullmatch(r"[0-9a-fA-F-]{36}", uuid)
            and port.isdigit(), "仅支持 MySQL 8")
    if network is None:
        return
    if not network and len(choices) == 1:
        network = choices[0]
    require(network in choices, "请用 MYSQL_NETWORK 指定 MySQL 已加入的用户自定义网络")
    endpoint = networks[docker_name(network)]
    subnet = ipaddress.IPv4Network((endpoint["IPAddress"], endpoint["IPPrefixLen"]), strict=False)
    require(subnet.prefixlen > 0, "请确认 MySQL 的 Docker IPv4 子网")
    return {"DB_HOST": container, "DB_PORT": port, "DB_NAME": "wintergift",
            "DB_USERNAME": "wintergift_app", "MYSQL_NETWORK": network,
            "MYSQL_SERVER_UUID": uuid, "MYSQL_SUBNET": subnet.with_netmask}


def read_env():
    require(not ENV.is_symlink() and ENV.is_file() and ENV.stat().st_mode & 0o077 == 0,
            "需要权限为 600 的 .env 普通文件")
    config = {}
    for line in ENV.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        key, _, value = line.partition("=")
        require(key not in config and re.fullmatch("[A-Z_]+", key)
                and re.fullmatch(r"[A-Za-z0-9_./-]+", value), ".env 格式错误或有重复键")
        config[key] = value
    return config


def password():
    alphabet = string.ascii_letters + string.digits + "_-"
    while True:
        value = "".join(secrets.choice(alphabet) for _ in range(48))
        if all(re.search(pattern, value) for pattern in ("[a-z]", "[A-Z]", "[0-9]", "[_-]")):
            return value


def preflight(first):
    if first:
        config = inspect_mysql(os.environ.get("MYSQL_CONTAINER", ""), os.getenv("MYSQL_NETWORK", ""))
        config.update(APP_PORT=os.getenv("APP_PORT", ""), APP_BIND=os.getenv("APP_BIND", "0.0.0.0"),
                      SERVER_FORWARD_HEADERS_STRATEGY=os.getenv("SERVER_FORWARD_HEADERS_STRATEGY", "none"),
                      DB_PASSWORD=password())
    else:
        config = read_env()
        current = inspect_mysql(config["DB_HOST"], config["MYSQL_NETWORK"])
        require(all(config[key] == value for key, value in current.items()),
                "MySQL 实例、网络或账号与 .env 记录不一致")
        require(set(config) == set(current) | {"APP_PORT", "APP_BIND", "SERVER_FORWARD_HEADERS_STRATEGY",
                                              "DB_PASSWORD"}, ".env 中有未知配置")

    port, bind = config["APP_PORT"], config["APP_BIND"]
    require(re.fullmatch("[1-9][0-9]{0,4}", port) and int(port) <= 65535, "请指定应用端口 APP_PORT")
    require(bind in ("0.0.0.0", "127.0.0.1"), "APP_BIND 仅允许监听全部 IPv4 地址或本机")
    strategy = config["SERVER_FORWARD_HEADERS_STRATEGY"]
    require(strategy == "none" or strategy == "native" and bind == "127.0.0.1",
            "仅当应用通过本机可信反向代理访问时才可启用 native")
    owners = run("docker", "ps", "-a", "--filter", "label=com.docker.compose.project=wintergift",
                 "--format", '{{.Label "com.docker.compose.project.working_dir"}}/{{.Label "com.docker.compose.service"}}')
    require(not owners or (not first and owners == f"{ROOT}/{SERVICE}"), "存在未受本项目管理的同名容器")
    if first or not owners:
        with socket.socket() as sock:
            sock.bind((bind, int(port)))
    existing = sql(config["DB_HOST"], """
        SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name='wintergift';
        SELECT COUNT(*) FROM mysql.user WHERE User='wintergift_app';
    """).splitlines()
    if first:
        require(existing == ["0", "0"], "已存在同名数据库或用户，已停止初始化")
    else:
        require(existing == ["1", "1"], "数据库或账号状态异常，已停止")
    # Shell variables otherwise take priority over .env in Compose.
    for key in list(os.environ):
        if key in config or key.startswith("COMPOSE_"):
            os.environ.pop(key)
    return config


def initialize(config):
    schema = (ROOT / "src/main/resources/db/schema.sql").read_text(encoding="utf-8")
    account = f"'wintergift_app'@'{config['MYSQL_SUBNET']}'"
    sql(config["DB_HOST"], f"""
        CREATE DATABASE wintergift CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
        USE wintergift;
        {schema}
        CREATE USER {account} IDENTIFIED BY '{config['DB_PASSWORD']}';
        GRANT SELECT, INSERT, UPDATE (view_count) ON wintergift.gifts TO {account};
        GRANT SELECT, INSERT ON wintergift.gift_replies TO {account};
    """)


def deploy(config, first):
    require(not UPLOADS.parent.is_symlink() and not UPLOADS.is_symlink(), "上传目录不能是软链接")
    if not UPLOADS.exists():
        UPLOADS.mkdir(parents=True, mode=0o750)
        os.chown(UPLOADS, 10001, 10001)
    require(UPLOADS.is_dir() and UPLOADS.stat().st_uid == 10001
            and UPLOADS.stat().st_mode & 0o700 == 0o700, "上传目录须可供 UID 10001 读写")
    flags = []
    if os.getenv("PREBUILT_JAR") == "1":
        require((ROOT / "target/wintergift.jar").is_file(), "请上传本次已测试的 target/wintergift.jar")
        flags = ["--build-arg", "JAR_STAGE=prebuilt"]
    if first:
        with PENDING.open("x", encoding="utf-8") as env:
            for key, value in config.items():
                env.write(f"{key}={value}\n")
    try:
        run(*COMPOSE, "--env-file", str(PENDING if first else ENV), "build", *flags, SERVICE, stream=True)
    except Exception:
        if first:
            PENDING.unlink()
        raise
    if first:
        # Keep the secret for manual recovery if a nontransactional DDL command fails.
        initialize(config)
        PENDING.rename(ENV)
    run(*COMPOSE, "up", "-d", "--no-build", "--no-deps", "--wait", "--wait-timeout", "150", SERVICE,
        stream=True)


def verify(config):
    app = run(*COMPOSE, "ps", "-q", SERVICE)
    require(re.fullmatch("[0-9a-f]{12,64}", app), "应用容器未运行")
    started = run("docker", "inspect", "--format", "{{.State.StartedAt}}", app)
    base = f"http://127.0.0.1:{config['APP_PORT']}"
    curl = ["curl", "-fsS", "--noproxy", "*", "--max-time", "15"]
    run(*curl, base + "/")
    tag = "wg-" + secrets.token_hex(20)
    body = {"recipientName": tag, "message": tag, "templateId": "ice-ide-tree"}
    where = f"recipient_name='{tag}' AND message='{tag}' AND template_id='ice-ide-tree'"
    container = config["DB_HOST"]
    try:
        created = json.loads(run(*curl, "-H", "Content-Type: application/json",
                                 "-d", json.dumps(body), base + "/api/gifts"))
        code = created["shortCode"]
        require(re.fullmatch("[A-HJ-NP-Za-km-z2-9]{6}", code), "短码格式异常")
        where += f" AND BINARY short_code='{code}'"
        require(created["sharePath"] == "/g/" + code, "分享路径异常")
        gift = json.loads(run(*curl, base + "/api/gifts/" + code))
        require(all(gift.get(key) == value for key, value in body.items())
                and gift.get("viewCount", 0) >= 1, "读取礼物失败")
        count = sql(container, f"SELECT COUNT(*) FROM wintergift.gifts WHERE {where} AND view_count>=1;")
        require(count == "1", "MySQL 验收记录不匹配")
    finally:
        count = sql(container, f"DELETE FROM wintergift.gifts WHERE {where} LIMIT 1;\n"
                               f"SELECT COUNT(*) FROM wintergift.gifts WHERE {where};")
        require(count == "0", f"请检查验收记录 {tag} 是否已清理")
    logs = run("docker", "logs", "--since", started, "--tail", "2000", app, logs=True)
    require(not re.search(r"\b(ERROR|FATAL)\b|Application run failed|Exception in thread", logs),
            "本次启动的应用日志含错误，请在服务器检查")
    print(f"验收通过，短链读写、浏览量和日志正常。测试数据已清理。应用监听 {config['APP_BIND']}:{config['APP_PORT']}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("inspect", "deploy", "verify"))
    parser.add_argument("container", nargs="?")
    args = parser.parse_args()
    if args.action == "inspect":
        run("docker", "ps", "--format", "table {{.Names}}\t{{.Image}}\t{{.Ports}}\t{{.Networks}}", stream=True)
        if args.container:
            inspect_mysql(args.container)
        return

    import fcntl
    require(ROOT == Path("/opt/wintergift"), "请在服务器 /opt/wintergift 部署")
    os.chdir(ROOT)
    os.umask(0o077)
    with open(".wintergift-lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        require(not PENDING.exists(), "发现未完成的初始化，请先核实 .wintergift-pending 和数据库状态")
        first = not (ENV.exists() or ENV.is_symlink())
        require(not first or args.action == "deploy", "请先部署")
        config = preflight(first)
        if args.action == "deploy":
            deploy(config, first)
        verify(config)


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, OSError, KeyError, ValueError, TypeError) as error:
        sys.exit(f"WinterGift 已停止操作。{error}")
