#!/usr/bin/env node

/**
 * MCP 本地服务器示例 - 用于调试
 * 实现 Model Context Protocol (MCP) 标准
 * 通信方式: JSON-RPC 2.0 over stdio
 */

import readline from 'readline';
import apiRegistry from "./apis/index.js";
/**
 * 创建 readline 接口，用于读取标准输入
 */
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: false
});



/**
 * 工具实现函数
 */




/**
 * 处理 JSON-RPC 请求
 */
async function handleRequest(request) {


  let result;

  try {
    switch (request.method) {
      // 初始化
      case 'initialize':
        result = {
          protocolVersion: '2024-11-05',
          capabilities: {
            tools: {}
          },
          serverInfo: {
            name: 'mcp-debug-server',
            version: '1.0.0'
          }
        };

        break;

      // 列出可用工具
      case 'tools/list':
        result = {
          tools: apiRegistry.getAllTools()
        };

        break;

      // 调用工具
      case 'tools/call':
        const { name, arguments: args } = request.params;
        // 直接使用其返回值，不需要再次包装
        result = await apiRegistry.handleToolCall(name, args);
        break;

      // 未知方法
      default:
        throw new Error(`Unknown method: ${request.method}`);
    }

    // 构造成功响应
    const response = {
      jsonrpc: '2.0',
      id: request.id,
      result: result
    };


    return response;

  } catch (error) {


    // 构造错误响应
    const errorResponse = {
      jsonrpc: '2.0',
      id: request.id,
      error: {
        code: -32603,
        message: error.message,
        data: {
          stack: error.stack
        }
      }
    };

    return errorResponse;
  }
}

/**
 * 监听标准输入的每一行
 */
rl.on('line', async (line) => {


  try {
    // 忽略空行
    if (!line.trim()) {
      return;
    }

    // 解析 JSON-RPC 请求
    const request = JSON.parse(line);

    // 处理请求
    const response = await handleRequest(request);

    // 将响应写入标准输出
    console.log(JSON.stringify(response));

  } catch (error) {

    // 发送解析错误响应
    const errorResponse = {
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32700,
        message: 'Parse error: ' + error.message
      }
    };

    console.log(JSON.stringify(errorResponse));
  }
});

/**
 * 监听进程退出
 */
rl.on('close', () => {

  process.exit(0);
});

/**
 * 错误处理
 */
process.on('uncaughtException', (error) => {

  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {

});


