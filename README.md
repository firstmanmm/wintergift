# WinterGift · 冬日礼物工坊

在工坊按圣诞、跨年或浪漫场景挑选模板，写下收礼人的名字和祝福，预览后用短链或二维码分享。收礼人可在浏览器里拆开礼物、体验互动、阅读信件和回信。发送人再次打开同一链接就能读到留言。

- **冰蓝全息树**用 6.4 秒从冰环逐层聚成圣诞树。打开 IDE 背景后可切换 Python 标签，底部终端跟随光点组装进度。
- **星海回忆树**可悬挂 1 到 6 张照片，未上传时展示六张 Canvas 冬日插画。点击「散作漫天星海」进入照片画廊，点击拍立得看大图，再次切换可还原树体。
- **玫瑰粉金树**从星尘中升起，点「绽放星钻」让粉金光点绕树而上。可选填最多 6 张照片。
- **跨年烟花**按设备当地时间倒数到 2027 年元旦零点。轻触夜空可指定绽放位置，点「齐放跨年烟花」连放五发。
- **雪花水晶球**可以拖动旋转。点「摇一摇水晶球」让雪花飞舞。在安全上下文中可用设备运动事件，有权限提示的设备在首次点击时请求授权。HTTP、拒绝权限或缺少传感器时仍可用按钮。
- **极光之心**由星尘汇聚成心形。点「许愿流星」可在心跳间看见流星划过极光。

随机祝福和配乐按模板氛围选择。星海树和玫瑰树共用当前页面的照片草稿，其他模板不会提交这些照片。模板和曲目共用原有字段，更新时不需要运行建表 SQL。

## 选择音乐、维护曲库

在工坊的「背景音乐」下拉框选曲并试听。切换模板时会自动推荐曲目，在高级设置中可以关闭打开礼物时的自动播放。礼物页点击音乐按钮旁的箭头可以临时换曲和调节音量。音量默认 75%，保存在当前浏览器，收礼人的选择不会改写礼物。

| 曲目 | 曲目 ID | 小节数 | 推荐模板 |
| --- | --- | ---: | --- |
| 平安夜 | `builtin:silent-night` | 24 | 雪花水晶球、玫瑰粉金树 |
| We Wish You a Merry Christmas | `builtin:we-wish` | 24 | 星海回忆树 |
| 钟声颂歌 | `builtin:carol-bells` | 32 | 冰蓝全息树 |
| 友谊地久天长 | `builtin:auld-lang-syne` | 16 | 跨年烟花 |
| 星空圆舞曲 | `builtin:starlight-waltz` | 24 | 极光之心 |

将有权公开分享的 MP3、OGG、M4A 放到宿主机 `/opt/wintergift/data/audio/` 第一层。Compose 会自动创建此目录并只读挂载到容器 `/app/data/audio`。确保 UID 10001 能读取文件。例如放入 `初雪.mp3` 后会显示「初雪」，ID 为 `file:初雪.mp3`。音频链接公开，目录中不要存放私人录音。

新增或移除文件后无需重启。刷新页面即可重新读取，页面处于前台时也会每 30 秒检查一次。大文件建议先用临时扩展名上传，完成后再改成正式文件名。文件名就是曲目标识，改名会影响已有礼物。旧礼物未选曲、文件已下架或浏览器无法解码时，自动使用模板推荐曲。内置曲由三声部和大厅混响合成，外部曲目通过浏览器的音频播放器循环播放。

## 本地预览

使用 JDK 21 和 Maven 3.9。页面和依赖资源随 Spring Boot 一起提供，无需安装 Node.js。

```sh
mvn spring-boot:test-run "-Dspring-boot.run.profiles=test" "-Dspring-boot.run.addResources=true"
```

打开 [本机工坊](http://localhost:8080/)。测试配置只监听本机，数据使用 H2 的 MySQL 兼容模式，重启后消失。照片位于 `target/test-uploads/`。本机链接和二维码仅用于本机测试。正式分享时请从对方能访问的站点地址创建礼物。

```sh
mvn test
mvn clean package
python -B -m unittest discover -s ops -v
```

前两条命令都会运行 JUnit 5 与 MockMvc 集成测试。测试使用临时上传目录和 `src/main/resources/db/schema.sql`。可执行包位于 `target/wintergift.jar`，其中不包含 H2。最后一条用 Python 标准库检查部署脚本的保护与清理逻辑，不连接服务器。

## 生产运行

推荐按 [Docker 部署与运维说明](ops/README.md) 操作。服务器目录为 `/opt/wintergift`。首次部署会先检查现有 MySQL 8，再创建独立库、两张表和最小权限账号，使用容器名在已有 Docker 网络内访问数据库。上传图片通过宿主机的 `data/uploads/` 持久化。发布和更新前均应备份库与照片。

也可直接运行单 JAR。先在新的 `wintergift` 库中导入 [schema.sql](src/main/resources/db/schema.sql)，为应用用户授予两表的 SELECT 和 INSERT，以及 `gifts.view_count` 的 UPDATE 权限。通过进程环境注入下列参数，运行 `java -jar target/wintergift.jar`。Spring Boot 不会自动读取工作目录中的 `.env`，Compose 会将其值映射到应用环境。

| 变量 | 说明 |
| --- | --- |
| `DB_HOST`、`DB_PORT` | MySQL 主机名与内部端口，端口默认 3306 |
| `DB_NAME` | 默认 `wintergift`，字符集 utf8mb4，排序规则 utf8mb4_unicode_ci |
| `DB_USERNAME`、`DB_PASSWORD` | 应用专属数据库账户与密码 |
| `UPLOAD_DIR` | 本地默认 `./data/uploads`，容器中为 `/app/data/uploads` |
| `AUDIO_DIR` | 对应 `app.audio-dir`，单 JAR 默认 `./data/audio`，测试使用 `target/test-audio` |
| `APP_PORT`、`MYSQL_NETWORK` | Compose 发布的宿主机端口和已有的 Docker 网络名 |

常用命令在服务器项目目录运行。首次部署和更新参数见运维说明。验收会生成一份带随机标记的礼物，读取并核验浏览量，在结束时清理该条记录，再检查应用日志。

```sh
cd /opt/wintergift
docker compose ps
docker compose logs --tail 100 wintergift-web
python3 ops/wintergift.py verify
PREBUILT_JAR=1 python3 ops/wintergift.py deploy
```

## 接口与数据

| 请求 | 行为 |
| --- | --- |
| `GET /`、`GET /g/{code}` | 定制工坊和收礼页，短码区分大小写 |
| `GET /api/audio/tracks` | 实时扫描，返回 `id`、`name`、`url` 的数组，内置曲的 URL 为 null |
| `GET /audio/{filename}` | 只读音频，支持 Range 分段请求及 ETag 缓存重验证 |
| `POST /api/uploads/photo` | multipart 的 `file` 字段，返回 `url` |
| `GET /uploads/{filename}` | 仅读取本项目生成的 UUID JPEG，公开缓存 30 天 |
| `POST /api/gifts` | 返回 `shortCode`、`sharePath`、`templateId` |
| `GET /api/gifts/{code}` | 原子递增浏览量。加锁礼物只返回锁定状态、短码、模板、收礼人、提示与浏览量 |
| `POST /api/gifts/{code}/unlock` | 提交 `passcode`，成功返回完整礼物，在当前会话内授予该礼物的回信权限 |
| `GET /api/gifts/{code}/replies` | 按时间顺序读取回信，已加锁时需带解锁会话 Cookie |
| `POST /api/gifts/{code}/replies` | 提交 `authorName` 和 `content`，分别限 48 和 200 字符 |

创建示例中只需要 `recipientName` 和 `templateId`。可选的 `passcode` 和 `passcodeHint` 用于上锁，照片数组使用上传接口返回的相对地址。

```json
{
  "recipientName": "小雪",
  "senderName": "小树",
  "templateId": "galaxy-photo-tree",
  "message": "明年冬天，我们还在一起数窗外的雪花。",
  "photos": [],
  "config": { "bgmEnabled": true, "musicTrack": "builtin:we-wish", "showIdeCode": false, "accentTheme": "gold" }
}
```

- 失败响应为 `{"code": HTTP状态码, "message": "原因"}`。错误暗号返回 403，短码不存在返回 404，频率超限返回 429。单实例每个来源 IP 每分钟最多创建 15 份、解锁 15 次、上传 30 张、回信 10 次。反向代理需要正确配置可信转发头，见 [Nginx 示例](nginx.conf.example)。
- 暗号使用独立随机盐和 PBKDF2-HMAC-SHA256 计算摘要。暗号控制内容访问，祝福和照片未做端到端加密。知道照片直链的人可访问该照片。请通过 HTTPS 分享，避免上传敏感信息，暗号和链接分开发送。
- 仅接收 JPEG、PNG、WebP，限制每张 5 MiB、最长边 16384、总像素 4800 万。检查文件名、扩展名、MIME、图片签名和解码结果，等比缩放到最长边 1280 以内并转存为 JPEG。预览使用浏览器本地文件，提交时才上传。
- 页面根据创建时地址生成二维码。浏览器有时会阻止自动播放，点击页面或音乐按钮即可启动配乐。设备不支持 WebGL 时仍可查看对应场景的静态图、祝福、已上传照片和留言。

## 项目结构与模板扩展

```text
src/main/java/dev/wintergift/     Spring Boot 3.3、MyBatis-Plus、REST、图片处理
src/main/resources/
  application.yml                 环境变量配置
  db/schema.sql                   生产与测试共用 DDL
  static/
    index.html, gift.html         工坊和收礼页
    assets/, css/, js/            图像、字体、样式、交互与音乐
    templates/shared/             Three.js 相机、后期处理、粒子与光丝
    templates/ice-ide-tree/       全息树及 IDE 氛围层
    templates/galaxy-photo-tree/  照片树、星海与冬日插画
    templates/rose-crystal-tree/  粉金光丝、晶钻和照片
    templates/newyear-fireworks/  烟花、点阵年份和城市水岸
    templates/winter-snowglobe/   玻璃球、木屋和风雪
    templates/aurora-heart/       极光、心跳与流星
    vendor/                       QR 生成器及 Three.js 本地回退
src/test/                         H2 配置与集成测试
ops/                              部署、验收、运维文档和脚本测试
```

新增模板时在 `templates/<templateId>/scene.js` 导出 `mount(container, giftData, hooks)` 和 `dispose()`。挂载函数返回含 `replay()`、`resetView()` 的控制器。专属互动使用 `trigger()`，星海画廊保留 `toggleGalaxy()`。工坊传入 `hooks.preview = true` 直接展示成型场景，收礼页通过 `onReady`、`onError`、`onPhoto`、`onGalaxyChange` 响应场景事件。注销时释放动画帧、监听器、纹理、材质和 WebGL 上下文。同步扩展 `GiftApi` 白名单及默认配色、`js/templates.js`、缩略图和集成测试。

Three.js 0.160.0 通过 jsDelivr importmap 加载，失败或超时后切换到同版内置模块。二维码使用 qrcode-generator 1.4.4。Three.js 和二维码库使用 MIT 许可，Great Vibes、Cormorant Garamond 字体使用 SIL OFL 许可，许可信息位于 `vendor/` 和 `assets/` 中。
