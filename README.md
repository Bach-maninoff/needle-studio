# NEEDLE · 采样工作台

**简体中文** · [English](README.en.md) · [在线试弹 8 个切片](https://bach-maninoff.github.io/needle-studio/) · [下载源码](https://github.com/Bach-maninoff/needle-studio/archive/refs/heads/main.zip)

从一首歌里找出喜欢的半秒，变速、切片，再把它敲成自己的 Beat。NEEDLE 在本机运行，浏览器负责编辑和试听，Python 负责音频解码、分析与工程保存。

**NEEDLE is a sampler and beat sequencer that runs on your computer.** Chop a recording into playable slices, move drum hits off the grid, and audition edits suggested by Codex. [Read the English guide](README.en.md) · [Play the demo](https://bach-maninoff.github.io/needle-studio/en/)

## 先试一次

工作台首次启动时跟随浏览器语言。点顶栏的 **English** 或 **简体中文** 即可切换，重启后会记住选择。

打开合成练习曲 *After Hours*。按数字键 **1–8** 试听，按 **A / S / D** 试打底鼓、军鼓、踩镲。点「做 Beat」，再点「播放 Beat」。在原始 96 BPM 示例里，选中「军鼓」轨的第一下，把下方「起点」从 625 改到 643 毫秒，按回车。点「撤销」和「重做」来回听，留意这一下军鼓和踩镲的位置变化。

| 想做的事 | 在哪里操作 |
| --- | --- |
| 抓一小段声音 | 拖动波形框选，按 F 放大，按 L 切换循环，Shift 点击打击垫保存 |
| 改速度和音高 | 拖片段右边缘。时长翻倍会降低一个八度 |
| 自由放鼓点 | 关闭吸附，用鼠标拖动或输入毫秒数。可独立编辑 1 到 16 小节 |
| 分轨与扒谱 | 可选 Demucs 六轨分离、Basic Pitch 音符估计、钢琴卷帘和 MIDI 导出 |
| 带去其他软件 | 选区、单片和完整 Beat 都能导出 24-bit WAV |

<a id="quick-start"></a>
## 本机安装

建议在 macOS 上使用 Python 3.11、FFmpeg 和新版 Chrome。首轮试弹使用程序合成的练习曲，无须下载模型。导入自己的音频需要 FFmpeg 在 PATH 中。

```sh
git clone https://github.com/Bach-maninoff/needle-studio.git
cd needle-studio
python3.11 -m venv .runtime/env
source .runtime/env/bin/activate
python -m pip install -r requirements.txt
python studio.py
```

后续可双击「打开采样台.command」。如果要手动打开浏览器，使用 `python studio.py --test` 并访问终端打印的本地地址。点右上角「退出」关闭服务。

### 可选的模型

在已激活的环境中运行下面两条命令。脚本从 PyPI 和 Meta 的服务器下载模型并校验 SHA-256。模型、依赖及其许可遵循各自的上游条款。

```sh
python -m pip install -r requirements-models.txt
python install_models.py
```

建议先安装模型再导入歌曲。点「分离六轨」开始本机分析。分离可能串音，音符和 BPM 为估算值，鼓组不做旋律推断。单文件限 1 GB、30 分钟，编排中的单个片段上限为 3 分钟。

### 可选的 AI 编曲助手

安装 [Codex CLI](https://developers.openai.com/codex/cli/)，运行 `codex login`，确认 `codex login status` 已登录。需要支持 `--ephemeral`、`--ignore-user-config` 和结构化输出的新版 CLI。参见 [非交互模式](https://developers.openai.com/codex/noninteractive/)。

点击「✦ AI 编曲」，试着输入下面这句话。

> 保留现有切片，速度改成 86 BPM，军鼓每一下都往后移 18 毫秒。

助手也能只讲解操作。修改建议会列出具体参数，先点「试听方案」，满意后点「应用到时间轴」。⌘Z 可整组撤销。助手只接受预定义的音乐操作，无法通过返回文本执行代码。它依据结构化参数推理，不能听见录音。

每次点击发送都会使用登录账号的 Codex 额度。请求包含输入文字、最近两轮问答、速度、切片时长、声部标识、每轨最多 96 个落点与选区信息。程序不附加音频、曲名或文件路径。请勿把机密信息写入提示词。其他编辑功能不需要登录。

## 工程与开发

- `Projects/` 保存导入副本、分轨和编排。请备份该目录。不要把本地 HTTP 服务暴露到公网。
- `app.js`、`index.html` 和 `style.css` 实现时间轴和波形。Web Audio 用同一套渲染逻辑试听与导出。
- `i18n.js` 提供英文界面。激活虚拟环境并安装 Chrome 和 `playwright-core` 后，运行 `node tests/language.cjs` 可在临时工程里测试语言切换及模拟 AI 回复。
- `studio.py`、`engine.py` 和 `beat.py` 处理本机请求、声部分析和鼓声合成。
- `assistant.py`、`assistant.js` 和 `arranger.js` 负责模型调用、预览和操作校验。可用 Node.js 运行 `node tests/arranger.cjs`。
- `docs/` 为独立的 GitHub Pages 介绍页。试玩只合成声音，不连接本机服务。


### 相关项目

[Demucs](https://github.com/facebookresearch/demucs) · [Basic Pitch](https://github.com/spotify/basic-pitch) · [FFmpeg](https://ffmpeg.org/) · [Codex](https://github.com/openai/codex)
