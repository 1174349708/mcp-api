import axios from "axios";

/**
 * 基础API类 - 所有API模块的基类
 */
export class BaseAPI {
  constructor(config) {
    this.name = config.name;
    this.baseURL = config.baseURL;
    this.apiKey = config.apiKey || "";
    this.timeout = config.timeout || 30000;
    this.headers = config.headers || {};
    
    // 创建axios实例
    this.client = axios.create({
      baseURL: this.baseURL,
      timeout: this.timeout,
      headers: {
        "Content-Type": "application/json",
        ...this.headers,
        ...(this.apiKey && { Authorization: `Bearer ${this.apiKey}` }),
      },
    });
  }

  /**
   * 获取工具定义 - 子类需要实现
   */
  getTools() {
    throw new Error("子类必须实现 getTools() 方法");
  }

  /**
   * 处理工具调用 - 子类需要实现
   */
  async handleToolCall(toolName, args) {
    throw new Error("子类必须实现 handleToolCall() 方法");
  }

  /**
   * 通用GET请求
   */
  async get(endpoint, params = {}) {
    const response = await this.client.get(endpoint, { params });
    return response.data;
  }

  /**
   * 通用POST请求
   */
  async post(endpoint, data) {
    const response = await this.client.post(endpoint, data);
    return response.data;
  }

  /**
   * 通用PUT请求
   */
  async put(endpoint, data) {
    const response = await this.client.put(endpoint, data);
    return response.data;
  }

  /**
   * 通用DELETE请求
   */
  async delete(endpoint) {
    const response = await this.client.delete(endpoint);
    return response.data;
  }

  /**
   * 通用PATCH请求
   */
  async patch(endpoint, data) {
    const response = await this.client.patch(endpoint, data);
    return response.data;
  }
}
