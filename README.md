# 不属于我的周末

> 关于我的学校周末要上课这件事

一款个人制作的测试阶段 Demo，校园调查题材的视觉小说。当所有人都说一件事是自愿的，一个人是否真的拥有说不的自由。

- **项目官网**：https://baoliaojiang.github.io/not-my-weekend/
- 作者：爆料酱 · [B 站主页](https://space.bilibili.com/525298385)
- 类型：文字冒险 / 校园日常 / 剧情解谜
- 适龄：16+（详见 [适龄提示](docs/适龄提示.md)）
- 状态：**当前处于测试阶段**，公开下载暂未开放；剧情正文尚未放入，界面、引擎、开发入口与战斗测试可运行

---

## 关于这个项目

- **这是一个人的业余项目，过程中有 AI 与智能体参与**：剧情梳理、代码、美术与音频的产出都借助了 AI 工具，最后由我统稿和调整。它不是一支团队的作品，也不假装是。
- **当前重点是引擎与界面**：剧情正文尚未接入（`CHAPTERS={}` 只留桥接接口），不放假台词；标题页、主界面、各子页、存档、设置、战斗测试与开发者入口均可运行。
- 当前测试阶段免费提供、仅供个人非商业使用；未来不排除开放收费或商业发行，届时测试阶段用户及部分有资格用户可继续免费游玩，以更新后的协议与公告为准。

## 现在包含什么

- 原生 ES Modules 自研视觉小说引擎（`VNEngine` 节点解释、打字机、自动/跳过、帧栈与快照）与 V2 全套界面
- 标题 / 启动 / 剧情对话 / 剧情过场数值 / 地图 / 角色档案 / 背包 / 日程 / 月度总结 / 小卖部 / 答题 / 存档 / 设置 / 战斗测试等页面
- 独立拟真手机 MintOS（仅含「薄聊」一个应用）与「问薄荷」可选 AI 助手（由用户自配接口）
- 存档与设置全部保存在本机，不设账号系统、不上传个人信息
- 14 张角色立绘与 28 张场景背景由本项目 AI 生成；场景配乐 24 段中的 23 段为 Kevin MacLeod 的 CC BY 4.0 授权曲，标题曲由 AI 音乐模型生成，另 1 段 `home.mp3` 与 UI 音效由脚本合成（见下方「音乐来源与授权」）

## 下载与运行

当前处于定向内测阶段，公开下载暂未开放，官网按钮为「敬请期待」。**内测安装包通过本仓库 GitHub Releases 分发**（进入游戏前需输入作者发放的内测码，不区分大小写），官网只发布公告与资料、不直接挂安装包。**本作没有网页端，只有项目官网**（https://baoliaojiang.github.io/not-my-weekend/）；下面的「开发预览」仅指本地构建流程，不是对外网页版。

- Windows：Electron 便携版（解压运行 `不属于我的周末.exe`，`不属于我的周末-v0.7.3.2-win.zip`）
- Android：系统 WebView 壳（横屏，minSdk 21 / targetSdk 34，`NotMyWeekend-0.7.3.2-test.apk`）
- Linux x64（beta）：Electron 便携 tar.gz（`NotMyWeekend-0.7.3.2-linux-x64-beta.tar.gz`），解压后运行 `start-linux-beta.sh`；仅作兼容性测试，未做系统安装与代码签名，macOS 暂无测试包
- 开发预览：先跑 `node build/make-www.mjs` 生成 `build/www`，再启动本地静态服务

## 文档

| 文档 | 内容 |
|---|---|
| [用户协议](docs/用户协议.md) / [隐私政策](docs/隐私政策.md) / [小范围测试保密协议](docs/测试保密协议.md) | 游戏与官网共用的协议全文 |
| [许可协议](docs/许可协议.md) / [适龄提示](docs/适龄提示.md) | 分层许可 + MITNC-1.1 附加条款、16+ 适龄说明 |
| [0.7.3.2 公开更新日志](docs/Release-v0.7.3.2-公开更新日志.md) | 测试版更新说明与文件校验 |

## 技术栈

纯前端，没有框架，也没有后端。

- **渲染**：原生 HTML / CSS / ES Modules
- **音乐**：场景配乐 23 段为 Kevin MacLeod 授权曲（CC BY 4.0，见「音乐来源与授权」）；`home.mp3` 与 UI 音效由 `tools/make_music_sf2.py` 等脚本合成，标题曲由 AI 音乐模型生成
- **图像**：`tools/sprite_cut.py`（泛洪去白底）、`tools/bg_tone.py`（场景昼夜调色）
- **Windows / Linux x64（beta）**：Electron 便携包；**Android**：纯 Java WebView 壳（aapt2 + d8 + apksigner）
- **资源加密**：APK 与 EXE 不直接放明文网页资源，统一打成 `www.pkg`（SHA-256 计数器流加密的 tar 容器），首次启动时由客户端流式解密解包；只用于防止随手扒包，不防专业逆向
- **更新源**：APK 与 EXE 共用 `v2/scripts/services.js` 的 `CONFIG_UPDATE`，启动时请求项目官网静态 `update/version.json` 比对版本，不上传设备信息或存档，失败按离线处理；更新页指向 GitHub Releases

## 自己构建

需要 Node.js 22+；Android 端另外需要 JDK 与 Android SDK（build-tools 37.0.0）。签名密钥与密码属于本机私有文件，不入仓库。

```bash
node build/make-www.mjs     # 网页产物 → build/www（必做，build-apk.sh 不自动跑）
bash build/build-apk.sh     # Android APK → build/out/
bash build/pack-exe.sh      # Windows 便携版 + zip → build/out/
VER=0.7.3.2 bash build/build-linux-beta.sh   # Linux x64 beta 便携 tar.gz → build/out/
node tools/make-dist.mjs    # 版本清单与热更包镜像（dist/、site/ 三处，供旧版检测更新）
node build/gen-agreements.mjs   # 从协议真源同步官网与 docs/*.md
```

## 反馈问题

当前游戏内**没有**独立的「反馈问题」提交入口，但**支持导出运行日志**：在「设置 → 数据与日志 → 导出运行日志」可保存本机最近 200 条告警/报错、环境/视口摘要、本机 `zbnx.*` 存储键名清单与脱敏后的设置摘要（仅内存环形缓冲、不自动上传；API Key、搜索 Key、接口地址查询凭据与自定义提示词正文自动打码，不记录对话正文、请求体与存档内容）。导出文件默认保存到设备/浏览器的「下载」文件夹（Windows 便携版会先弹出保存对话框，默认同为「下载」文件夹、可另选路径），导出后会明确提示文件保存位置。导出日志后可通过下列官方渠道提交。反馈请用以下渠道：

1. **提 Issue**：[新建 Issue](https://github.com/baoliaojiang/not-my-weekend/issues/new) —— 适合能描述清楚的问题。建议附界面截图、操作步骤与设备型号。

## 声明

- 本作是**个人制作的测试阶段 Demo**，当前免费提供、不对外发售、仅供个人非商业使用；未来不排除开放收费或商业发行（含小额付费），测试阶段用户及部分有资格用户可继续免费游玩，具体安排以届时更新的协议、许可与公告为准。
- 故事中的学校、人物、组织、地名与事件均为虚构，如有雷同纯属巧合，请勿与现实对号入座。
- 涉及就学安排、家校沟通与程序性表达的情节仅为叙事与思辨之用，**不构成任何法律意见**。
- 全部角色立绘与场景背景由 **AI 生成**；**标题曲由 AI 音乐模型生成**，**场景配乐 24 段中的 23 段为 Kevin MacLeod 作品、以 CC BY 4.0 授权使用**（逐首署名见下方「音乐来源与授权」），另 1 段 `home.mp3` 与 UI 音效由本项目程序合成。
- 界面图标为**本项目自绘白线 SVG**（`v2/scripts/icons.js`，沿用本项目旧 `hudicons.js` / `statsui.js` 图标表），**不使用任何第三方图标集**；**字体**为 MiSans 与钉钉进步体（详见下一节），是本项目唯一使用的第三方图形资源，版权归各自权利人。
- 本作含闪烁与快速切换的画面（如闪回、故障效果），如感不适可在「设置 · 界面动画」中关闭动效。

## 图标与字体

V2 界面图标全部由本项目自绘（白线 SVG 表 `v2/scripts/icons.js`），字体使用两款第三方字体；下表说明来源与用途：

| 资源 | 来源 | 用途 | 权利 |
|---|---|---|---|
| 界面图标（菜单、导航、设置、邮件、日历等） | **本项目自绘 SVG**（`v2/scripts/icons.js`，沿用本项目旧 `hudicons.js` / `statsui.js`） | 全站控件与导航图标 | 随本项目分层许可 |
| MiSans | 小米开源字体（OFL） | 全局正文、按钮与数值字体 | 依 OFL 授权使用 |
| 钉钉进步体（DingTalk JinBuTi） | 钉钉（中国）信息技术有限公司，官方声明永久免费商用 | 仅用于标题级展示文字 | 依钉钉官方的免费商用声明使用，字体文件版权归钉钉 |

几点说明：

- MiSans 与钉钉进步体不代表与小米或钉钉有任何关联、合作或背书。
- 如果权利人认为使用方式不妥，通过 [B 站私信](https://space.bilibili.com/525298385) 告知，会立刻替换掉。
- 本项目不提供、也不再分发这些图标与字体的原始资源包。

## 许可

本项目采用**分层许可**，完整条款见 [LICENSE](LICENSE)：

| 范围 | 允许 |
|---|---|
| **引擎代码**（`scripts/core`、`scripts/ui`、`build/`、`tools/`） | 当前测试阶段可学习、修改、非商业复用与再分发；需保留署名与原仓库链接，当前阶段不得商用；未来商业许可另行公布 |
| **故事与素材**（`scripts/data/` 的剧情文本、`assets/` 的立绘 / 背景 / 音频、作品名称与标识） | 保留所有权利。未经许可不得复制、转载、改编、二次创作或商用；第三方 CC BY 4.0 配乐另按署名条款使用 |
| **第三方字体**（`assets/fonts/` 的 MiSans 与钉钉进步体） | 不属于本项目，版权归小米 / 钉钉；按各自授权条款使用，不随本项目的分层许可转授 |
| **AI 抓取与训练**（`LICENSE` 第六节） | 叠加 MITNC-1.1（MIT + No Capture，`LicenseRef-MITNC-1.1`，source-available，非 OSI 开源）的排除与文本数据挖掘权保留：禁止「用公开作品训练模型却限制公众研究 / VIP 门控前沿能力」的排除方抓取、训练、评测或再分发受覆盖成果；独立用户使用自选 AI 编程工具不受限制 |

一句话：**引擎可以拿去学，故事和画面不能拿走；公开作品不许被攫取训练。**
需要授权（同人作品、视频搬运等）请通过 B 站私信联系。

## 音乐来源与授权

场景配乐（24 段中的 23 段）来自 **Kevin MacLeod**（[incompetech.com](https://incompetech.com)），
以 **Creative Commons: By Attribution 4.0**（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）授权使用。
该授权**允许商业使用**，条件是保留署名——本节的曲目清单即为署名。

每首曲子都按场景挑过：慢钢琴给安静与沉默、明亮吉他给清晨、Bossa 给食堂、低音弦乐给绷紧的段落。
进游戏前统一做了三件事：截取中段 64 秒、首尾 2 秒交叉淡化（循环无接缝）、
RMS 归一到 −21 dBFS 并把真峰值压到 −3 dBFS 以下。**没有改动原曲的编曲与演奏。**

标题曲 `title.mp3` 由 AI 音乐模型生成，不属于上述授权范围；另 1 段 `home.mp3` 由本项目程序合成。

| 场景 | 曲目 | 原作者 | 授权 |
|---|---|---|---|
| `daily` | Daily Beetle | Kevin MacLeod | CC BY 4.0 |
| `morning` | Clear Air | Kevin MacLeod | CC BY 4.0 |
| `classroom` | Almost New | Kevin MacLeod | CC BY 4.0 |
| `calm` | Avec Soin | Kevin MacLeod | CC BY 4.0 |
| `calm2` | Facile | Kevin MacLeod | CC BY 4.0 |
| `silent` | Blue Paint | Kevin MacLeod | CC BY 4.0 |
| `room` | Continue Life | Kevin MacLeod | CC BY 4.0 |
| `playground` | Cheery Monday | Kevin MacLeod | CC BY 4.0 |
| `canteen` | BossaBossa | Kevin MacLeod | CC BY 4.0 |
| `relax` | Clear Waters | Kevin MacLeod | CC BY 4.0 |
| `city` | Clean Soul | Kevin MacLeod | CC BY 4.0 |
| `night_street` | Comfortable Mystery | Kevin MacLeod | CC BY 4.0 |
| `office` | Bittersweet | Kevin MacLeod | CC BY 4.0 |
| `hall` | Dreams Become Real | Kevin MacLeod | CC BY 4.0 |
| `sunset` | Aretes | Kevin MacLeod | CC BY 4.0 |
| `hope` | Eternal Hope | Kevin MacLeod | CC BY 4.0 |
| `tense` | Dark Times | Kevin MacLeod | CC BY 4.0 |
| `exam` | Colorless Aura | Kevin MacLeod | CC BY 4.0 |
| `memory` | Danse Morialta | Kevin MacLeod | CC BY 4.0 |
| `goodbye` | At Rest | Kevin MacLeod | CC BY 4.0 |
| `daydream` | Dream Culture | Kevin MacLeod | CC BY 4.0 |
| `rain` | Calmant | Kevin MacLeod | CC BY 4.0 |
| `broadcast` | Eastminster | Kevin MacLeod | CC BY 4.0 |

> 商用前请自行核对上游条款的最新版本；若后续替换曲目，请同步更新本节清单。
