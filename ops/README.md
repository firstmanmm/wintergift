# WinterGift 服务器运维

在 Linux 宿主机的 `/opt/wintergift` 内执行。需要 Python 3、curl、Docker Engine、BuildKit，以及支持 `up --wait` 的 Docker Compose。首次部署的用户需要有权创建该目录、为新上传目录设置 UID 10001，并使用本机 Docker。脚本只管理 Compose 项目 `wintergift` 的 `wintergift-web` 服务。

## 1. 上传和只读检查

从项目根目录上传 `Dockerfile`、`docker-compose.yml`、`.dockerignore`、`pom.xml`、`src/` 和 `ops/`。上线前检查目标目录归属。更新版本时保留服务器已有的 `.env`、`.wintergift-*` 和 `data/`。不要将本地开发配置、SSH 密钥、上传内容或完整工作区打包上送。

```sh
cd /opt/wintergift
python3 ops/wintergift.py inspect
read -r -p 'MySQL 容器全名 > ' MYSQL_CONTAINER
export MYSQL_CONTAINER
python3 ops/wintergift.py inspect "$MYSQL_CONTAINER"
```

第一次命令列出运行中的容器名、镜像、端口和网络。指定容器时还会用容器内的 MySQL 客户端通过本地 socket 查询版本、实例 UUID 和内部端口。默认从容器已有的 `MYSQL_ROOT_PASSWORD_FILE` 或 `MYSQL_ROOT_PASSWORD` 读取密码。脚本不会打印密码，也不会将管理员密码加入应用配置。

如果容器里的初始化凭据已经失效，可在**宿主机**设置 `MYSQL_DBA_PASSWORD_FILE` 指向受保护的单行 UTF-8 密码文件，权限设为 600 或 400，并按需设置 `MYSQL_DBA_USER`，默认用户为 `root`。脚本通过标准输入传入该密码。使用覆盖配置时，每次执行检查、部署和验收都需要保留这两个环境变量。该账号需要能查看同名库及用户、创建新库和账号、授予表权限并清理本次验收记录。凭据不匹配时应联系数据库管理员核实。

## 2. 首次部署

MySQL 8 须已连接用户自定义的 IPv4 Docker 网络。如果有多个候选网络，先用 `export MYSQL_NETWORK=网络名` 指定目标。脚本不会为现有容器改网或发布数据库端口。

```sh
read -r -p '应用对外端口 > ' APP_PORT
export APP_PORT
python3 ops/wintergift.py deploy
```

默认在宿主机全部 IPv4 接口发布应用端口。如果使用同一宿主机上的 Nginx，在首次部署前设 `export APP_BIND=127.0.0.1 SERVER_FORWARD_HEADERS_STRATEGY=native`，只允许可信代理转发请求。将根目录 `nginx.conf.example` 的域名、应用端口和请求体限制合并到目标站点配置，使用 HTTPS，并让代理覆盖客户端传入的转发头。脚本不会改动 Nginx、其他容器或防火墙。

默认由 Maven 构建阶段运行测试并打包。如果服务器访问 Maven 仓库不便，可在本地使用 JDK 21 执行 `mvn test` 和 `mvn clean package`，额外上传本次构建的 `target/wintergift.jar`，将部署命令改成 `PREBUILT_JAR=1 python3 ops/wintergift.py deploy`。此模式仍需可用的运行时镜像 `eclipse-temurin:21-jre-alpine`。

脚本依次执行以下操作。

1. 检查容器归属、端口、网络和 MySQL。同名库或账号已存在且无本项目的 `.env` 时停止。
2. 创建并检查 `data/uploads/`，生成随机应用密码，构建应用镜像。构建完成后才创建数据库。
3. 新建 `wintergift` 数据库，导入 `src/main/resources/db/schema.sql`，创建仅限所选 Docker 子网连接的 `wintergift_app` 账号。两表允许查询和插入，只有 `gifts.view_count` 允许更新。
4. 将受限配置保存到权限为 600 的 `.env`，其中包含数据库连接、网络、实例 UUID 和应用端口。应用通过容器名连接 MySQL，容器内上传路径为 `/app/data/uploads`。
5. 启动应用并等待健康检查。用 curl 在本机创建和读取一份带随机标记的礼物，核对 MySQL 中的浏览量，清理这条验收记录，检查本次启动以来最近 2000 行应用日志。公网访问另从外部网络打开域名或主机与端口确认。

## 3. 更新、复验和排障

```sh
cd /opt/wintergift
docker compose ps
docker compose logs --tail 100 wintergift-web
python3 ops/wintergift.py verify
python3 ops/wintergift.py deploy
```

`verify` 只执行验收，`deploy` 重新构建并更新应用。保留服务器上的 `.env` 即可复用原配置，脚本会校验 MySQL 实例身份和网络，跳过建库、建表和授权。更新前备份应用库与上传目录，保留上一版代码或已测试的 JAR 以便回退。预构建方式每次更新均需指定 `PREBUILT_JAR=1`。不要在公开输出中粘贴 `.env`、未经筛选的 `docker inspect` 或 `docker compose config`。

如果在初始化中途退出并留下 `.wintergift-pending`，后续部署会停止。保管该文件，其中包含随机密码。MySQL 的建库、建表和授权可能已部分生效，需由管理员先核实本次创建的对象。仅当库、两张表、账号与权限均已正确创建，且当前没有 `.env` 时，才将该文件改名为 `.env` 并重试部署。勿为重试删除现有数据库或重置已有账号。

## 4. 当前服务器的访问与维护

公网入口为服务器 IPv4 地址的 HTTP 80 端口。主机 Nginx 加载 `/etc/nginx/conf.d/wintergift.conf`，内容对应项目根目录的 `nginx.ip.conf.example`。它只匹配数字 IPv4 主机头，保留原有域名虚拟主机和 `/.well-known/` 路径。应用仅绑定本机 8088 端口，`.env` 使用 `APP_BIND=127.0.0.1` 和 `SERVER_FORWARD_HEADERS_STRATEGY=native`。切换至自有域名后可通过 HTTPS 传输照片与暗号。已有 IP 短链和二维码需要保留原入口才能继续访问。

MySQL 8.4 的 Compose 位于 `/srv/mysql/compose.yaml`。应用连接 `mysql_default` 网络中的 `mysql` 服务，端口为 3306，账号为 `wintergift_app`。人工管理使用宿主机 13306 端口，客户端必须启用 TLS。管理员凭据只保存在宿主机权限为 600 的 `/srv/mysql/secrets/wintergift-root-password`。建议在客户端导入当前实例的公开 CA 证书并校验。服务器上可通过 `docker exec mysql cat /var/lib/mysql/ca.pem` 读取公开 CA 证书。不要共享数据库密码或私钥。

本次按空库部署，MySQL 挂载 `/srv/mysql/data-wintergift`。原目录 `/srv/mysql/data` 已脱离容器，未做迁移或备份。更新应用时保留 `/opt/wintergift/.env` 和 `/opt/wintergift/data/uploads/`。使用以下命令检查服务并重新验收，脚本会清理自己创建的测试礼物。

```sh
cd /opt/wintergift
docker compose ps
docker compose logs --tail 100 wintergift-web
docker compose -f /srv/mysql/compose.yaml ps
nginx -t
python3 ops/wintergift.py verify
```

本地可运行 `python -B -m unittest discover -s ops -v`，使用模拟命令验证部署保护和清理逻辑。该测试不会连接 Docker 或数据库。
