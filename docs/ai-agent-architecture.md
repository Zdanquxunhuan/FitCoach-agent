# FitCoach · AI Agent 演进设计（V2）

> 2026-12-12 · 面向两个目标：做成能上线的产品；作为 Java 工程师转 AI Agent 工程师的作品。
> 说明：本文的岗位要求部分来自行业一般认知，**非**招聘网站实时数据（搜索接口不可用）。技术选型部分是基于本项目真实需求的判断。

---

## 1. 结论先行：清单逐项评级

| 技术 | 评级 | 为什么 |
| --- | --- | --- |
| LLM 报告生成 | **必做** | 你刚决定的。模板文字干，是当前最大的体验短板 |
| 数据库（Postgres） | **必做** | 现在所有数据在内存和手机本地存储，换设备就没了——这是产品化的第一道坎 |
| Tool calling | **必做** | 教练问答的唯一实现方式：Agent 调分析接口，而不是把数据塞进 prompt |
| Memory（会话 + 长期） | **必做** | 「上次那个问题改善了吗」必须有记忆，否则每次对话从零开始 |
| State / 挑战状态机 | **必做** | 挑战有进行中/达标/放弃，必须持久化 |
| Agent evaluation | **必做** | 接了 LLM 就必须有幻觉检测和回归集，否则线上编造数字你无从得知 |
| Spring Boot 业务层 | **建议做** | 你本来就要写 Java；把编排层放 Java、分析留 Python，是真实合理的分工 |
| Spring AI | **建议做** | 与 Spring Boot 同栈，能体现 Java 生态的 AI 工程能力 |
| RAG / 向量库 | **中期做** | 有真实场景（动作知识库、历史案例检索），但对 5 个动作的规则表收益有限 |
| pgvector | **建议** | 单机项目不需要 Milvus/Qdrant，Postgres 扩展就够 |
| Redis | **可选** | 只有在「分析任务队列 + 限流」真实存在时才需要；现在没有并发压力 |
| MCP | **低成本加分** | 把 FitCoach 的三个能力包装成 MCP server，让外部 agent 能调用 |
| Checkpoint（LangGraph 式） | **不推荐** | 需要额外引入编排框架，收益不抵成本；用 DB 存状态 + 会话表足够 |
| 多智能体编排 | **不做** | 单 Agent + 工具足够，多 Agent 是复杂度而非能力 |

**一句话**：这份清单里，真正撑起产品的是「数据库 + 工具调用 + 记忆 + 评测」四项；Spring 那一套是**实现语言的选择**，不是能力；向量库和 MCP 是**锦上添花但成本低**；Checkpoint 和多 Agent 属于**为了简历硬上，会拖慢产品**。

---

## 2. 现状与差距

| 能力 | 现在 | 目标 |
| --- | --- | --- |
| 动作分析 | Python + MediaPipe，规则判定 | 保留，作为独立的分析微服务 |
| 报告文字 | 模板 + 映射表 | LLM 生成（判定仍由规则给出） |
| 用户/历史 | 无账号，存在手机本地 | 账号 + 服务端历史 |
| 对话 | 无 | 教练问答（带工具调用与记忆） |
| 挑战 | 存本地 storage | 服务端状态机 |
| 部署 | 本机 + 临时隧道 | 云服务器 / 云托管 |
| 评测 | 无 | 固定样本回归 + 幻觉检测 |

---

## 3. 目标架构

```
┌──────────────┐      ┌───────────────────────────────┐
│ 微信小程序    │─────▶│  Spring Boot 业务层（Java）    │
│ 上传 / 报告   │      │  账号 · 记录 · 挑战 · 对话      │
└──────────────┘      │  Spring AI：报告生成 / Agent   │
                      └──────┬───────────────┬────────┘
                             │ HTTP          │ JDBC
                      ┌──────▼──────┐   ┌────▼─────────────┐
                      │ Python 分析  │   │ Postgres         │
                      │ 服务（不变） │   │ + pgvector       │
                      └─────────────┘   └──────────────────┘
```

**为什么拆两个服务**：分析是 CPU 密集的 Python 生态（MediaPipe/OpenCV），业务是 I/O 密集的典型 Spring 场景。这个拆分不是为了「微服务好看」，是因为两边生态确实不重叠。

---

## 4. 分层设计

### 4.1 业务层（Spring Boot）

职责：账号、分析记录、报告、挑战、对话。不碰图像处理。

核心表：

```sql
user(id, open_id, nickname, created_at)
analysis(id, user_id, action, captured_at, metrics jsonb, report jsonb, engine_version)
challenge(id, user_id, action, baseline_analysis_id, goals jsonb, status, created_at)
challenge_check(id, challenge_id, goal_key, verdict, checked_at)
conversation(id, user_id, created_at)
message(id, conversation_id, role, content, tool_calls jsonb, tokens, created_at)
user_profile(user_id, goals text, known_issues jsonb, updated_at)  -- 长期记忆
```

### 4.2 分析服务（Python，保留）

保持现状。对外只暴露两个接口：单次分析、两次对比。业务层通过 HTTP 调用，不再让小程序直连——**这是权限与计费的前置条件**。

### 4.3 Agent 层

**为什么选 Spring AI 而不是 LangChain4j**：
- 项目后端是 Spring Boot，Spring AI 的 `ChatClient`、`@Tool`、`VectorStore` 与容器无缝；
- LangChain4j 的编排抽象更强，但我们的 Agent 只需要「单轮工具调用 + 记忆」，用不到它的链式能力；
- 两个都能做出这个项目，选与现有栈一致的那个。

**工具设计（tool calling）**——不是把数据塞进 prompt，而是让模型自己取：

```java
@Tool("获取某个动作最近一次分析的结论") AnalysisSummary latestAnalysis(String action);
@Tool("对比两次分析") ComparisonResult compareSessions(String beforeId, String afterId);
@Tool("查询知识库：动作要领、常见错误、禁忌") List<KnowledgeHit> searchKnowledge(String query);
@Tool("更新下组训练目标") void setNextGoal(String action, String goal);
```

约束：**工具返回结构化数据，模型只负责解释**。判定数值绝不由模型生成。

**记忆三层**：
| 层 | 存什么 | 生命周期 |
| --- | --- | --- |
| 会话窗口 | 最近 N 轮原文 | 单次会话 |
| 会话摘要 | 每 10 轮压缩成要点 | 单次会话 |
| 长期档案 | 目标、伤病、反复出现的问题 | 跨会话（`user_profile`） |

**状态（State）**：挑战用显式状态机 `进行中 → 达标 / 放弃`，存 DB，不放在模型上下文里。模型可以被问「我现在挑战到哪了」，但答案来自 DB。

### 4.4 数据层

- **Postgres**：业务主库。
- **pgvector**：知识库与历史案例的向量检索。选它而不是 Milvus / Qdrant 的理由：单机、量级小（几千条）、避免多一个中间件要运维。上量再迁。
- **Redis**：**V2 不做**。理由：没有并发压力；分析是同步短任务。什么时候需要——当出现「排队分析 + 限流 + 多实例会话共享」时再上，那时它是真需求而不是关键词。

### 4.5 RAG（中期）

两个真实用途：

1. **动作知识库**：每个动作的要领、常见错误、禁忌（伤病/器械），chunk 按「动作 × 要点」切分，检索后作为报告生成的事实依据，并**回链引用**。
2. **历史案例检索**：用户问「我这种情况常见吗」，检索自己过去的报告与相似案例。

**不做**：把规则阈值塞进向量库——阈值是精确查表，向量检索反而会召回错误条目。

### 4.6 评测（agent evaluation）

接 LLM 后必须有的三层：

| 层 | 评什么 | 方法 |
| --- | --- | --- |
| 工具调用 | 该调的工具调了没、参数对不对 | 固定 20 条问答，断言调用的工具与参数 |
| 事实一致性 | 报告里的数字是否都来自输入 | 校验器：数字必须在结构化输入中出现 |
| 报告质量 | 是否可执行、是否过度承诺 | LLM-as-judge + 人工抽检 10% |

回归集：5 段视频 × 4 个动作 = 20 份基准报告，每次改 prompt 或换模型都跑一遍，记录通过率。

---

## 5. 关键决策

| # | 决策 | 理由 | 代价 |
| --- | --- | --- | --- |
| D1 | 判定留在规则层，LLM 只写文字 | 数字可复现、可测试；避免幻觉数字 | 文字受结构化输入限制，不能自由发挥 |
| D2 | 业务 Java + 分析 Python | 生态分工，而非跟风微服务 | 多一次 HTTP 调用，约 10ms |
| D3 | Spring AI 而非 LangChain4j | 与现有栈一致 | 编排能力弱一些（用不上） |
| D4 | pgvector 而非独立向量库 | 量级小、少运维 | 上百万级向量时性能不足 |
| D5 | 不上 Redis / 不上 LangGraph | 当前没有对应问题 | 简历少两个关键词（见第 7 节） |
| D6 | 结构化状态存 DB，不进上下文 | 状态可审计、可恢复 | 上下文里少一点「记忆感」 |

---

## 6. 路线图

| 阶段 | 内容 | 简历关键词 | 估算 |
| --- | --- | --- | --- |
| **V1.5** | Postgres + 账号 + 历史；LLM 报告生成（工具：取指标）；幻觉校验器 | 数据库设计、LLM 集成、prompt 工程 | 1 周 |
| **V2** | Spring Boot 业务层迁移 + Spring AI；教练问答（工具调用 + 三层记忆）；挑战状态机 | Spring Boot、Spring AI、tool calling、memory、state | 2 周 |
| **V2.5** | 知识库 RAG（pgvector）；MCP server 暴露三个能力 | RAG、向量库、pgvector、MCP | 1 周 |
| **V3** | 评测体系（三层 + 回归集）；任务队列（此时才上 Redis） | agent evaluation、回归测试、Redis | 1 周 |

**顺序的理由**：先把「事实层」做稳（DB + 校验器），再上 LLM 表达，最后才是 RAG 和评测。反过来的话，你会有一堆会说话但没有事实支撑的功能。

---

## 7. 对简历的诚实评估

**真用了、能讲清楚原理的**：数据库建模、Spring Boot 服务设计、Spring AI 工具调用、三层记忆、状态机、RAG 检索与回链、评测集与通过率。

**用了但深度有限的**：向量库（pgvector 只能中小规模）、MCP（包装现成接口）。

**没有的**：分布式、高并发、多 Agent 编排、LangGraph checkpoint。**编不出来，也不建议编**——面试官三个追问就会露。

**这个项目真正的卖点**不是「用了多少框架」，而是：**一个把视觉分析、规则引擎和 LLM 表达分层拆开、并且知道每层为什么这么界的系统**。多数 AI 项目是「把东西丢给大模型」，这个不是。

---

## 8. 不做清单

| 不做 | 理由 |
| --- | --- |
| 多智能体编排 | 没有需要协作的独立角色，加了只是流程图好看 |
| LangGraph 式 checkpoint | 单 Agent 无分支，DB 存状态就够 |
| 自训模型 / 微调 | 数据量不够，且判定靠规则不需要 |
| 端上 LLM | 手机跑不动，也没有必要 |
| 为关键词硬塞 Redis / Kafka | 没有问题就没有中间件 |