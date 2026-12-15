# 变更结案：下载登录墙移除（chg_ux_687cf0c413266db4）

## 变更范围

移除下载前的强制 Google 登录墙：访客在工具中做完 nightcore 后，首次完整下载（WAV 或 320 kbps MP3）免费、无需登录，直接获得完整文件；此后再下载完整文件时提示免费登录（免费档每月 3 首完整歌曲，措辞与定价页一致）。页面在下载按钮上方按授予状态提前说明当前是否需要登录。

## 上线信息

- 变更 ID：chg_ux_687cf0c413266db4
- 上线时间：2026-12-14T08:22
- 目标站点：https://nightcoremaker.app
- Cloudflare Worker：shipsite-site-prj-b2b04a4d-778-nightcore-maker

## 复验结论

已在正式站 https://nightcoremaker.app 以未登录访客身份复验：

- 桌面（1440px）：生成 nightcore 后点 Download WAV / Download MP3，可直接获得完整文件，未触发 Google 登录跳转。
- 手机（390px）：同一下载路径可用，首次完整下载免费、无登录墙。
- 首次完整下载后，页面才提示登录，说明免费档每月 3 首完整歌曲，与定价页一致。

复验通过，本变更结案。