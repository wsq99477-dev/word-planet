# 单词星球

基于 uni-app（Vue 3）+ uniCloud 的背单词应用，支持 H5 与微信小程序多端运行。用户可按词书学习新词，答错即时进入复习队列，并通过等级制间隔重复算法安排复习，个人学习数据保存在 uniCloud 云端。

## 功能

- 注册 / 登录：用户名 + 密码，密码加盐 SHA-256 存储，登录态为 HMAC-SHA256 签名的 token（7 天有效）
- 今日学习计划：当前词书、今日新词进度、待复习数、连续打卡天数
- 词书管理：四级 / 六级 / 考研三本词书，展示词数与学习进度，可切换当前词书，各词书进度独立
- 新词学习：卡片先隐藏释义，点击揭示释义和例句后再选「认识 / 不认识」，完成后展示结果页
- 复习巩固：到期单词进入复习队列；答对升一级（间隔 1 / 2 / 4 / 7 / 15 天，Lv.5 封顶），答错重置 Lv.0 并立即到期
- 学习统计：已学 / 掌握 / 打卡 / 正确率、近 7 天学习量柱状图、词书进度
- 个人设置：每日新词目标（5–100）、昵称修改、退出登录

## 技术栈

- 前端：uni-app（Vue 3）页面开发，`pages.json` 配置 tabBar 路由；不依赖第三方 UI 库
- 后端：uniCloud 云对象 `study-api`（数据库操作、鉴权、间隔重复算法）
- 数据：`users`、`word_books`、`words`、`user_word_progress`、`study_logs`，均通过 schema 将 clientDB 权限设为 false，仅允许云对象读写
- 词库：四级 4,078、六级 5,340、考研 5,670 词；拼写来自公开考试大纲，音标与释义来自墨墨开放 API

## 目录结构

```
├── App.vue                       # 应用入口
├── main.js
├── manifest.json                 # 应用配置（appid、H5 路由等）
├── pages.json                    # 页面路由与 tabBar
├── common/
│   └── api.js                    # 云对象调用封装、登录态存取、401 处理
├── pages/
│   ├── login/                    # 登录 / 注册
│   ├── index/                    # 学习首页（今日计划）
│   ├── study/                    # 学习 / 复习卡片与结果页
│   ├── wordbook/                 # 词库列表与切换
│   ├── stats/                    # 学习统计
│   └── mine/                     # 个人设置
├── scripts/
│   ├── build-books.js            # 生成词书与单词数据（指向 .maimemo-token）
│   └── maimemo.js                # 墨墨开放 API 封装
└── uniCloud-alipay/
    ├── cloudfunctions/study-api/ # 云对象：全部业务接口
    └── database/                 # db_init.json、集合 schema 与初始数据
```

## 云对象接口

注册 `register`、登录 `login`、当前用户 `me`、首页 `getHome`、词库 `getBooks` / `setCurrentBook`、学习队列 `getStudyQueue`、提交作答 `submitAnswer`、统计 `getStats`、设置 `updateSettings`、词库同步与导入 `lookupWords` / `syncWords` / `importWords`。

所有接口统一返回 `{ code, msg, data }`，`code = 1` 为业务失败，`code = 401` 表示未登录或 token 失效。

## 本地运行

1. 安装 HBuilderX，导入本目录为 uni-app 项目，并登录 DCloud 账号。
2. 在 HBuilderX 中关联你**自己的** uniCloud 服务空间（支付宝云或阿里云均可，需与 `uniCloud-alipay` 的目录选择一致）。
3. 右键 `uniCloud-alipay/database/db_init.json` →「初始化云数据库」，创建 5 个集合并导入词书元信息。
4. 右键 `uniCloud-alipay/cloudfunctions/study-api` →「上传部署」（需同时上传 `words.data.json`、`books.data.json`）。
5. 在 HBuilderX 中运行到浏览器或微信开发者工具即可。

> 词库数据文件 `words.init_data.json`、`words.data.json` 较大，首次初始化数据库或部署云函数时可能需要稍等。如果不需要同步词库，可以跳过 `importWords` 相关步骤。

## 敏感信息说明

本仓库不包含任何 Token 或密钥：

- `scripts/.maimemo-token`、`uniCloud-alipay/cloudfunctions/study-api/maimemo-token.json` 已从仓库移除，如需重新同步词库，请自行填入墨墨开放 API Token，并确保不提交到版本库。
- `uniCloud-alipay/cloudfunctions/study-api/study-api.param.js` 为 HBuilderX 调试参数文件，已清空，仅保留说明注释。

## 设计文档

详细需求、数据模型、接口与测试设计见 [需求设计文档.md](./需求设计文档.md)。
