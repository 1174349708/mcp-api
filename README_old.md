# MCP API Server 文档
11
## 目录
- [什么是 MCP](#什么是-mcp)
- [MCP 架构说明](#mcp-架构说明)
- [如何搭建 MCP Server](#如何搭建-mcp-server)
- [mcp-api-server 功能介绍](#mcp-api-server-功能介绍)
- [项目结构](#项目结构)
- [快速开始](#快速开始)
- [API 模块开发指南](#api-模块开发指南)
- [与 Java 后端集成](#与-java-后端集成)

---

## 什么是 MCP

**MCP (Model Context Protocol)** 是一个开放的标准协议，用于 AI 应用与外部工具/数据源之间的通信。

### 核心概念

1. **协议标准**: 基于 JSON-RPC 2.0，通过 stdio（标准输入输出）进行通信
2. **工具调用**: AI 模型可以通过 MCP 调用外部工具（如 API、数据库查询等）
3. **解耦设计**: AI 应用与具体工具实现解耦，便于扩展和维护

### MCP 的优势

- **标准化**: 统一的协议规范，不同工具可以无缝集成
- **可扩展**: 轻松添加新的工具和功能
- **语言无关**: 可以用任何语言实现 MCP Server
- **安全隔离**: 通过进程隔离保证安全性

---

## MCP 架构说明

```
┌─────────────────────────────────────────────────────────────┐
│                      AI 应用层                               │
│  (DeepSeek Chat / ChatGPT / Claude 等)                      │
└────────────────────┬────────────────────────────────────────┘
                     │
                     │ Function Calling
                     │
┌────────────────────▼────────────────────────────────────────┐
│                  Java 后端服务                               │
│  - McpService: 工具管理和调用                                │
│  - McpClientFactory: 客户端工厂                              │
│  - LocalMcpClient: 本地进程通信                              │
└────────────────────┬────────────────────────────────────────┘
                     │
                     │ JSON-RPC 2.0 over stdio
                     │
┌────────────────────▼────────────────────────────────────────┐
│              MCP API Server (Node.js)                        │
│  - 接收 JSON-RPC 请求                                        │
│  - 管理 API 工具注册                                         │
│  - 调用外部 API                                              │
└────────────────────┬────────────────────────────────────────┘
                     │
                     │ HTTP/HTTPS
                     │
┌────────────────────▼────────────────────────────────────────┐
│                  外部 API 服务                               │
│  - 库存查询 API (localhost:7070)                             │
│  - 其他业务 API                                              │
└─────────────────────────────────────────────────────────────┘
```

### 通信流程

1. **用户提问** → AI 应用接收用户消息
2. **工具匹配** → Java 后端通过 McpService 匹配相关工具
3. **工具调用** → LocalMcpClient 通过 stdio 向 MCP Server 发送 JSON-RPC 请求
4. **API 调用** → MCP Server 调用外部 API 获取数据
5. **结果返回** → 数据逐层返回给 AI 应用
6. **生成回复** → AI 基于工具返回的数据生成回复

---

## 如何搭建 MCP Server

### 1. 环境准备

```bash
# 安装 Node.js (推荐 v16+)
node --version

# 克隆或创建项目
mkdir mcp-api-server
cd mcp-api-server
```

### 2. 初始化项目

```bash
# 初始化 package.json
npm init -y

# 安装依赖
npm install @modelcontextprotocol/sdk axios
```

### 3. 配置 package.json

```json
{
  "name": "mcp-api-server",
  "version": "1.0.0",
  "type": "module",
  "main": "index.js",
  "scripts": {
    "start": "node index.js",
    "dev": "node --watch index.js"
  },
  "dependencies": {
    "@modelcontextprotocol/sdk": "^0.5.0",
    "axios": "^1.6.0"
  }
}
```

### 4. 创建核心文件

参考本项目的文件结构（见下文）

### 5. 配置 Java 后端

在 `application.yml` 中配置 MCP Server：

```yaml
mcp:
  enabled: true
  servers:
    - name: inventoryQuery
      type: LOCAL
      command: node
      args:
        - F:/wx-h5/server/deepseek-chat/mcp-api-server/index.js
      env:
        NODE_ENV: production
      timeout: 120000
```

### 6. 启动测试

```bash
# 启动 MCP Server（开发模式）
npm run dev

# 或生产模式
npm start
```

---

## mcp-api-server 功能介绍

### 核心功能

1. **工具注册管理**
   - 支持多个 API 模块注册
   - 自动生成工具列表供 AI 调用
   - 动态加载和管理工具

2. **JSON-RPC 2.0 通信**
   - 实现标准的 MCP 协议
   - 支持 `initialize`、`tools/list`、`tools/call` 方法
   - 错误处理和异常捕获

3. **API 调用封装**
   - 基于 Axios 的 HTTP 客户端
   - 支持 GET/POST/PUT/DELETE/PATCH 方法
   - 自动处理认证和超时

4. **数据优化**
   - 智能数据转换和简化
   - 预计算关键指标（库存、缺货量、满足率）
   - 减少 AI 推理负担，提升响应速度

### 当前实现的工具

#### 1. inventory_query_tool (库存查询工具)

**功能**: 查询产品库存情况

**参数**:
- `stockDate`: 入库日期 (YYYY-MM-DD，默认今天)
- `freshType`: 冷鲜/热鲜 (默认冷鲜)
- `isSendOut`: 已发货/未发货 (默认未发货)
- `productCode`: 产品编码 (可选)
- `limit`: 返回条数 (默认 10，最大 200)

**返回数据**:
```json
{
  "code": 0,
  "data": [
    {
      "productCode": "010612001",
      "productName": "猪前腿肉",
      "demand": 100,
      "earlyInventory": 50,
      "stockAmount": 80,
      "inventory": 130,
      "lack": 0,
      "fillRate": 130,
      "status": "充足"
    }
  ],
  "summary": {
    "totalProducts": 10,
    "shortageCount": 3,
    "totalShortage": 25.5,
    "avgFillRate": 85.2
  }
}
```

**优化特性**:
- 数据字段从 18 个简化为 9 个，减少 50% 数据量
- 预计算库存、缺货量、满足率，AI 无需重新计算
- 提供汇总信息，快速理解整体情况
- 响应时间从 41 秒优化到 8-15 秒

---

## 项目结构

```
mcp-api-server/
├── index.js              # 主入口，处理 JSON-RPC 请求
├── package.json          # 项目配置
├── README.md            # 本文档
└── apis/                # API 模块目录
    ├── index.js         # API 注册器入口
    ├── registry.js      # API 注册管理器
    ├── base.js          # 基础 API 类
    └── api1.js          # 示例 API 模块（库存查询）
```

### 文件说明

#### index.js
- MCP Server 主入口
- 监听 stdin，处理 JSON-RPC 请求
- 路由请求到对应的处理函数

#### apis/base.js
- 所有 API 模块的基类
- 封装 Axios HTTP 客户端
- 提供通用的 GET/POST/PUT/DELETE 方法

#### apis/registry.js
- API 注册器，管理所有 API 模块
- 提供工具列表查询
- 路由工具调用到对应的 API 模块

#### apis/api1.js
- 示例 API 模块（库存查询）
- 实现具体的工具定义和调用逻辑
- 包含数据转换和优化逻辑

---

## 快速开始

### 1. 安装依赖

```bash
cd mcp-api-server
npm install
```

### 2. 启动服务

```bash
# 开发模式（自动重启）
npm run dev

# 生产模式
npm start
```

### 3. 测试工具调用

通过 stdin 发送 JSON-RPC 请求：

```bash
# 初始化
echo '{"jsonrpc":"2.0","id":"1","method":"initialize","params":{}}' | node index.js

# 列出工具
echo '{"jsonrpc":"2.0","id":"2","method":"tools/list","params":{}}' | node index.js

# 调用工具
echo '{"jsonrpc":"2.0","id":"3","method":"tools/call","params":{"name":"inventory_query_tool","arguments":{"stockDate":"2024-03-04","limit":5}}}' | node index.js
```

---

## API 模块开发指南

### 1. 创建新的 API 模块

在 `apis/` 目录下创建新文件，例如 `api2.js`：

```javascript
import { BaseAPI } from "./base.js";

export class API2 extends BaseAPI {
  constructor() {
    super({
      name: "api2",
      baseURL: "https://api.example.com",
      apiKey: process.env.API2_KEY || "",
      timeout: 30000
    });
  }

  // 定义工具
  getTools() {
    return [
      {
        name: "example_tool",
        description: "这是一个示例工具",
        inputSchema: {
          type: "object",
          properties: {
            query: {
              type: "string",
              description: "查询关键词"
            }
          },
          required: ["query"]
        }
      }
    ];
  }

  // 处理工具调用
  async handleToolCall(toolName, args) {
    switch (toolName) {
      case "example_tool":
        const result = await this.get("/search", { q: args.query });
        return result;

      default:
        throw new Error(`未知的工具: ${toolName}`);
    }
  }
}
```

### 2. 注册新模块

在 `apis/index.js` 中注册：

```javascript
import { APIRegistry } from "./registry.js";
import { API1 } from "./api1.js";
import { API2 } from "./api2.js";  // 导入新模块

const registry = new APIRegistry();

registry.register(new API1());
registry.register(new API2());  // 注册新模块

export default registry;
```

### 3. 工具定义规范

工具定义遵循 MCP 标准：

```javascript
{
  name: "tool_name",           // 工具名称（唯一标识）
  description: "工具描述",      // 详细说明工具功能
  inputSchema: {               // 参数定义（JSON Schema）
    type: "object",
    properties: {
      param1: {
        type: "string",
        description: "参数说明",
        default: "默认值"
      }
    },
    required: ["param1"]       // 必填参数
  }
}
```

---

## 与 Java 后端集成

### 1. Java 端配置

在 `application.yml` 中配置 MCP Server：

```yaml
mcp:
  enabled: true
  servers:
    - name: inventoryQuery
      type: LOCAL
      command: node
      args:
        - /path/to/mcp-api-server/index.js
      env:
        NODE_ENV: production
      timeout: 120000
```

### 2. Java 端调用流程

```java
// 1. 获取所有可用工具
List<Tool> tools = mcpService.convertToDeepSeekTools().block();

// 2. 将工具传递给 DeepSeek API
ChatRequest request = new ChatRequest();
request.setTools(tools);

// 3. DeepSeek 返回工具调用
Message.ToolCall toolCall = response.getToolCalls().get(0);

// 4. 执行工具调用
String result = mcpService.executeToolCall(toolCall).block();

// 5. 将结果返回给 DeepSeek 继续对话
```

### 3. 关键 Java 类说明

- **McpService**: 高层次的工具管理和调用封装
- **McpClientFactory**: 管理多个 MCP Server 客户端
- **LocalMcpClient**: 通过 stdio 与本地 MCP Server 通信
- **IMcpClient**: MCP 客户端接口（支持本地和远程）

---

## 性能优化

### 数据优化策略

1. **字段简化**: 从 18 个字段减少到 9 个核心字段
2. **预计算**: 提前计算库存、缺货量、满足率
3. **汇总信息**: 提供 summary 快速了解整体情况
4. **分页限制**: 支持 limit 参数控制返回数据量

### 效果对比

| 指标 | 优化前 | 优化后 | 提升 |
|------|--------|--------|------|
| 数据大小 | 5500 字符 | 1800 字符 | 67% ↓ |
| 响应时间 | 41 秒 | 8-15 秒 | 60-80% ↓ |
| Token 消耗 | 6300 | 2000 | 68% ↓ |

---

## 常见问题

### Q1: MCP Server 启动失败？

**检查项**:
1. Node.js 版本是否 >= 16
2. 依赖是否正确安装 (`npm install`)
3. 文件路径是否正确（Java 配置中的 args）

### Q2: 工具调用超时？

**解决方案**:
1. 增加 timeout 配置（默认 120 秒）
2. 检查外部 API 是否可访问
3. 查看 MCP Server 日志（stderr）

### Q3: 如何调试 MCP Server？

**调试方法**:
1. 使用 `console.error()` 输出日志（不影响 stdout）
2. 查看 Java 后端日志中的 MCP 通信记录
3. 手动测试 JSON-RPC 请求（见快速开始）

### Q4: 如何添加认证？

**方法**:
```javascript
constructor() {
  super({
    name: "api_name",
    baseURL: "https://api.example.com",
    apiKey: process.env.API_KEY,  // 从环境变量读取
    headers: {
      "X-Custom-Header": "value"  // 自定义 header
    }
  });
}
```

---

## 扩展阅读

- [MCP 官方文档](https://modelcontextprotocol.io/)
- [JSON-RPC 2.0 规范](https://www.jsonrpc.org/specification)
- [DeepSeek Function Calling](https://platform.deepseek.com/docs)

---

## 许可证

MIT License

---

## 更新日志

### v1.0.0 (2024-03-04)
- 初始版本
- 实现库存查询工具
- 支持数据优化和预计算
- 完整的 MCP 协议实现
