/**
 * API注册器 - 管理所有API模块
 */
export class APIRegistry {
  constructor() {
    this.apis = new Map();
  }

  /**
   * 注册一个API模块
   */
  register(api) {
    this.apis.set(api.name, api);
    // console.error(`已注册API模块: ${api.name}`);
  }

  /**
   * 获取所有工具定义
   */
  getAllTools() {

    const tools = [];
    for (const api of this.apis.values()) {
      tools.push(...api.getTools());
    }
    return tools;
  }

  /**
   * 处理工具调用
   */
  async handleToolCall(toolName, args) {

    // 遍历所有API，找到能处理这个工具的API
    for (const api of this.apis.values()) {
      const tools = api.getTools();


      const tool = tools.find((t) => t.name === toolName);
      
      if (tool) {
        try {
          const result = await api.handleToolCall(toolName, args);
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(result, null, 2),
              },
            ],
          };
        } catch (error) {
          const errorMessage = error.response
            ? `API错误 (${error.response.status}): ${JSON.stringify(error.response.data)}`
            : `请求失败: ${error.message}`;

          return {
            content: [
              {
                type: "text",
                text: errorMessage,
              },
            ],
            isError: true,
          };
        }
      }
    }

    throw new Error(`未找到工具: ${toolName}`);
  }

  /**
   * 获取所有已注册的API名称
   */
  getRegisteredAPIs() {
    return Array.from(this.apis.keys());
  }
}
