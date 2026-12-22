# 014　第八章 · 单体与技术选型

2026-12-22 · 采纳推荐方向 · [讨论索引](README.md) · [原范围](scope-b-items.md) · [004](004-v1-b-decisions.md)

## 评审问题

如何兼顾 Java 主导、视频复用与框架可替换。

## 结论与操作边界

Java 21、Spring Boot、JdbcClient、Flyway、PostgreSQL 16、Maven Wrapper。Python 独立处理视频，FastAPI、FFmpeg。小程序与本地轻量调试页。Spring AI 优先走兼容探针，失败再验证同一端口后的薄 HTTP。

## 其他选择与代价

不引入多 Agent、MCP、独立向量检索或第二套 AI 框架。单进程牺牲分布式扩展，降低个人维护成本。

## 影响及替代关系

OPS-01 至 06、LLM-05、QA-03/05；覆盖旧包未实测版本设想。

## 验证或待办

JDK、依赖、提供方、工具 ID、隐式重试与超时组合待实验锁定。

本页记录设计方向。测试步骤不表示已实施或已通过。
