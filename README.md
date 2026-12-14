# 期末复习智能模考系统

一款面向期末备考的纯前端智能模拟考试助手：上传题库文档 → 自动识别题型 → 自定义组卷 → 全真模拟考试 → 双版答案对照解析。

所有题目与配置仅保存在浏览器本地（localStorage），不上传服务器。

## ✨ 功能

- **智能题库提取**：解析 `.docx` / `.pdf` / `.txt`，自动识别单选/多选/判断/填空/名词解释/简答/论述/计算等题型，拆分题答、去重清洗，预览可编辑后入库。
- **自定义组卷**：按题目总数量、三级难度占比、题型分布随机抽题，不重复，可自定义各题型分值。
- **全真模拟考试**：倒计时、题目跳转、答题卡导航、标记疑问、答题自动暂存、时间结束自动强制交卷。
- **双答案校验**：交卷后三列对照展示——**你的作答 / 用户提供标准答案 / AI 推导验证答案**。AI 答案通过大模型 API 生成，严格标注「推导参考 · 非官方标准答案」，不编造、不冒充。
- **安全**：API Key 仅存本地。

## 🚀 本地运行

```bash
npm install
npm run dev
```

浏览器打开提示的地址（默认 http://localhost:5173）。

## 🔧 配置 AI 验证（可选）

进入「设置」页，填入大模型 API（OpenAI 兼容接口）：
- **Base URL**：如 `https://api.deepseek.com`
- **Model**：如 `deepseek-chat`
- **API Key**：你的密钥

已内置 DeepSeek / 通义千问 / OpenAI / 月之暗面 / 智谱的快捷填充。填入后在结果页点击「开始 AI 验证答案」即可。

> ⚠️ 纯前端网页无法真正抓取高教社/高校官网等官方渠道。AI 答案为模型推导参考，系统强制标注非官方标准答案，绝不伪造来源。如有官方答案，请在上传题库时一并提供。

## 📦 构建

```bash
npm run build
```

产物在 `dist/`，已配置 `base: './'` 相对路径，可部署到任意子目录。

## 🌐 部署到 GitHub Pages

本仓库已包含 `.github/workflows/deploy.yml`，推送后自动构建并部署：

1. 将代码推送到 GitHub 仓库。
2. 打开仓库 **Settings → Pages**。
3. 在 **Build and deployment → Source** 中选择 **GitHub Actions**。
4. 等待 Actions 运行完成，即可在 `https://<你的用户名>.github.io/<仓库名>/` 访问。

> 项目使用 HashRouter（URL 带 `#`），确保 Pages 子路径下刷新不 404。

## 📁 技术栈

React 19 + TypeScript + Vite + React Router + Zustand；文档解析用 `mammoth`(docx) 与 `pdfjs-dist`(pdf)。
