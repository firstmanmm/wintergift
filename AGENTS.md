# AGENTS.md — WinterGift 项目开发与运维规范

## 技术栈与代码规范
- 后端：JDK 21 + Spring Boot 3.3.x + Maven + MySQL 8 + MyBatis-Plus（必须使用 `mybatis-plus-spring-boot3-starter`，禁止旧版 Boot 2 starter）。
- 前端：内置于 `src/main/resources/static/`，采用原生 ES Modules + Three.js `0.160.0`（importmap），无重型前端构建步骤，支持单 JAR 运行。
- 3D 模板插件化：每个视觉模板独立位于 `static/templates/<templateId>/scene.js`，统一暴露 `mount(container, giftData, hooks)` 与 `dispose()`。

## 3D / WebGL 硬性视觉红线（修改或新增模板时必须遵守）
1. **严防 Bloom 过曝泛白**：背景保持深邃午夜黑蓝 `#030712`；`UnrealBloomPass` 保持克制（`strength <= 0.48`, `radius <= 0.52`, `threshold >= 0.56`），配合 `ACESFilmicToneMapping` + `OutputPass`；Additive 着色器线性输出并令 `alpha = 1.0`。
2. **严防视角错乱**：树体沿 `+Y` 轴构建，默认正侧微俯视视角；`OrbitControls` 限制俯仰角在 `minPolarAngle >= 1.05` ~ `maxPolarAngle <= 1.56`，避免翻转成顶视圆球。
3. **GLSL 兼容**：严禁使用 `pow(0.0, 3.0)`（Windows ANGLE 驱动风险），三次缓出使用 `1.0 - u * u * u`。
4. **移动端流畅度**：`pixelRatio` 上限为 `2`，窄屏（`< 768px`）适当降低粒子密度并拉远相机。

## 安全与部署红线
- 严禁在源码、配置文件或文档中硬编码数据库密码、服务器 IP 或私钥路径，凭据一律通过环境变量 / 服务器 `.env` 注入，`.env` 必须在 `.gitignore` 中。
- 上传图片必须校验扩展名、MIME 与体积（≤ 5MB），使用 UUID 命名并防止路径穿越。
- 操作生产服务器时禁止重启、删除或修改任何非 `wintergift` 的已有容器与数据库；应用容器优先加入 MySQL 所在 Docker Network 内网直连。

## 验证要求
- 任何后端改动提交前必须运行 `mvn test`（使用 H2 MySQL 模式测试配置，不污染线上库）与 `mvn clean package` 确保通过。