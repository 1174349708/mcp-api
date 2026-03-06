import { BaseAPI } from "./base.js";
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// 获取当前文件的目录路径
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * API1 - 示例API模块
 * 你可以根据实际需求修改这个模块
 */
// 获取YYYY-MM-DD格式
function getCurrentFormattedDate() {
  const now = new Date();
  const year = now.getFullYear();
  // getMonth() 返回 0-11，所以需要 +1
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  
  return `${year}-${month}-${day}`;
}



// - nameLike: 产品名称模糊查询（可选），如"前腿"可查询"猪前腿肉"等
export class API1 extends BaseAPI {
    //同个服务 7070
    constructor() {
        super({
            name: "api1",
            //线上的端口 http://localhost:7070
            baseURL: "http://localhost:7070",//process.env.API1_BASE_URL || "http://36.136.101.24:92",
            apiKey: process.env.API1_KEY || "",
            timeout: 120000,  // 增加到 120 秒 (2分钟),给数据库查询足够时间
            headers: {
                // 可以添加API1特定的headers
            },
        });
    }
    /**
     * 定义API1的工具
     */
    getTools() {
        return [
            {
                name: "inventory_query_tool",
                description: `
库存查询工具 - 查询产品库存情况（默认今天 ${getCurrentFormattedDate()}）

【参数】
- stockDate: 日期 YYYY-MM-DD（默认今天 ${getCurrentFormattedDate()}）
- freshType: 冷鲜/热鲜（默认冷鲜）
- isSendOut: 已发货/未发货（默认未发货，查缺货时用此）

- productCode: 产品编码精确查询（可选）
- limit: 返回条数（默认10，最大200）

【返回字段】
基础: productCode（产品编码）, productName（产品名称）
库存: demand（需求量）, earlyInventory（早库存-昨日剩余）, stockAmount（入库量-今日新入）
计算: inventory（实际库存）, lack（缺货量）, fillRate（满足率%）, status（状态）


【汇总 summary】
totalProducts（产品数）, shortageCount（缺货数）, totalShortage（总缺货量）, avgFillRate（平均满足率）, totalEarlyInventory（总早库存）, totalStockAmount（总入库量）

【提示】所有计算已完成，inventory/lack/fillRate 直接使用，无需重算
                `,
                inputSchema: {
                    type: "object",
                    properties: {
                        freshType: {
                            type: "string",
                            description: "鲜度类型：冷鲜或热鲜。冷鲜表示冷藏保存的产品，热鲜表示常温或热加工的产品。默认查询冷鲜产品",
                            enum: ["冷鲜", "热鲜"],
                            default: "冷鲜"

                        },
                        isSendOut: {
                            type: "string",
                            description: "发货状态：已发货表示已经发出的货物，未发货表示尚未发出的库存。【重要】查询缺货或库存情况时，默认查询未发货数据，因为这样可以直接看到当前可用库存和缺货量",
                            enum: ["未发货", "已发货"],
                            default: "未发货"
                        },
                        stockDate: {
                            type: "string",
                            description: `入库日期，格式：YYYY-MM-DD。如果用户没有指定日期，默认使用今天（${getCurrentFormattedDate()}）`,
                            pattern: "^\\d{4}-\\d{2}-\\d{2}$",
                            default: getCurrentFormattedDate()
                        },
                        // nameLike: {
                        //     type: "string",
                        //     description: "物料名称模糊查询，可选参数。用于查询猪肉相关产品，支持产品名称的部分匹配。例如：输入前腿可查询猪前腿肉、无骨前腿等；输入排骨可查询猪排骨、精排等。如果不提供，则返回所有产品",
                        //     default: ''
                        // },
                        productCode: {
                            type: "string",
                            description: "产品编码，可选参数。如果提供，将只返回该产品的库存信息；如果不提供，则返回所有产品的库存信息"
                        },
                        limit: {
                            type: "number",
                            description: "返回结果的最大条数，默认10条。【智能使用建议】如果用户只是询问概况（如'有多少缺货'、'库存情况'），使用默认10条即可；如果用户明确要求查看详细列表或所有数据，可以设置为50-100条。避免一次性返回过多数据以保证响应速度",
                            default: 10,
                            minimum: 1,
                            maximum: 200
                        }

                    },
                    // required: ["stockDate"], // 移除required，允许使用默认值
                },
            },
        ];
    }

    /**
     * 【核心优化】转换库存数据 - 预计算关键指标，减少 AI 推理负担
     *
     * 优化目标：
     * 1. 将 18 个原始字段简化为 9 个核心字段，减少 50% 数据量
     * 2. 预先计算 inventory/lack/fillRate，AI 无需重新计算
     * 3. 添加 summary 汇总信息，方便 AI 快速理解整体情况
     *
     * 预期效果：
     * - 数据大小：5500字符 → 1800字符 (减少 67%)
     * - AI 推理时间：41秒 → 8-15秒 (减少 60-80%)
     * - tokens 消耗：6300 → 2000 (减少 68%)
     *
     * @param {Array} items - 原始库存数据数组
     * @param {Object} queryParams - 查询参数 {isSendOut, freshType, ...}
     * @returns {Object} {data: 转换后的数据数组, summary: 汇总信息}
     */
    transformInventoryData(items, queryParams) {
        const { isSendOut, freshType } = queryParams;

        // ========== 第一步：逐条转换数据 ==========
        const transformedData = items.map(item => {
            // 1️⃣ 计算实际库存 (inventory)
            // 根据查询条件 (已发货/未发货 + 冷鲜/热鲜) 动态计算
            let inventory=0;
            if (isSendOut === "已发货") {
                // 场景1：查询已发货的量 → 库存 = 发货量
                inventory = item.sendOutAmount || 0;
            } else {
                // 场景2：查询当前仓库可用库存
                // 公式：库存 = 昨日剩余 + 今日入库 + 调整量 - 已发货
                const adjustAmount = freshType === "冷鲜"
                    ? (item.coldAdjust || 0)      // 冷鲜使用冷调整量
                    : (item.hotAdjust || 0);      // 热鲜使用热调整量


                inventory = (item.earlyInventory || 0) + (item.stockAmount || 0) + adjustAmount - (item.sendOutAmount || 0);   // 减去已发货

                // 🐛 调试日志：打印计算过程（控制台红色 + 文件输出）
                if (item.productCode === "010612001") {  // 只打印这个产品的日志
                    const RED = '\x1b[31m';      // 红色
                    const BRIGHT_RED = '\x1b[91m'; // 亮红色
                    const RESET = '\x1b[0m';     // 重置颜色
                    const BOLD = '\x1b[1m';      // 粗体

                    // 准备日志内容（纯文本，用于文件）
                    const logLines = [
                        "========================================",
                        `🐛 Inventory计算详情 (产品: ${item.productCode})`,
                        "========================================",
                        `产品名称: ${item.productName}`,
                        `早库存 earlyInventory: ${item.earlyInventory}`,
                        `入库量 stockAmount: ${item.stockAmount}`,
                        `调整量 adjustAmount: ${adjustAmount} (${freshType === "冷鲜" ? "coldAdjust" : "hotAdjust"})`,
                        `已发货 sendOutAmount: ${item.sendOutAmount}`,
                        `计算公式: ${item.earlyInventory} + ${item.stockAmount} + ${adjustAmount} - ${item.sendOutAmount}`,
                        `➡️  计算结果 inventory: ${inventory}`,
                        `原始数据中的 availableNum: ${item.availableNum}`,
                        `差异: ${item.availableNum} - ${inventory} = ${(item.availableNum - inventory).toFixed(2)}`,
                        "========================================"
                    ];

                    // 输出到控制台（红色）
                    console.error(`${BRIGHT_RED}${BOLD}${logLines[0]}${RESET}`);
                    console.error(`${BRIGHT_RED}${BOLD}   ${logLines[1]}${RESET}`);
                    console.error(`${BRIGHT_RED}${BOLD}${logLines[2]}${RESET}`);
                    console.error(`${RED}${logLines[3]}${RESET}`);
                    console.error(`${RED}${logLines[4]}${RESET}`);
                    console.error(`${RED}${logLines[5]}${RESET}`);
                    console.error(`${RED}${logLines[6]}${RESET}`);
                    console.error(`${RED}${logLines[7]}${RESET}`);
                    console.error(`${BRIGHT_RED}${BOLD}${logLines[8]}${RESET}`);
                    console.error(`${BRIGHT_RED}${BOLD}${logLines[9]}${RESET}`);
                    console.error(`${RED}${logLines[10]}${RESET}`);
                    console.error(`${RED}${logLines[11]}${RESET}`);
                    console.error(`${BRIGHT_RED}${BOLD}${logLines[12]}${RESET}\n`);

              
                }
            }

            // 2️⃣ 计算缺货量 (lack)
            // 公式：缺货量 = max(0, 需求量 - 实际库存)
            // 负数表示库存充足，转为 0
            const lackAmount = (item.demandAmount || 0) - inventory;

            // 3️⃣ 计算满足率 (fillRate)
            // 公式：满足率 = (实际库存 / 需求量) × 100%
            // 特殊情况：需求为 0 时，视为 100% 满足
            const fillRate = (item.demandAmount || 0) > 0
                ? parseFloat((inventory / item.demandAmount * 100).toFixed(1))  // 保留1位小数
                : 100;

            // 4️⃣ 判断状态 (status)
            // 简单规则：缺货量 > 0 为"缺货"，否则为"充足"
            const status = lackAmount > 0 ? "缺货" : "充足";

            // 5️⃣ 返回优化后的数据结构（9个字段）
            // ✅ 保留：productCode, productName（标识信息）
            // ✅ 保留：earlyInventory, stockAmount（业务透明度）
            // ✅ 简化：demand (原 demandAmount)
            // ✅ 新增：inventory, lack, fillRate, status（计算字段）
            // ❌ 删除：coldAdjust, hotAdjust, totalAdjust, sendOutAmount,
            //         availableNum, stockInMaxTs, contOrderColdAdjust 等 (AI不需要)
            return {
                productCode: item.productCode,               // 产品编码
                productName: item.productName,               // 产品名称
                demand: item.demandAmount || 0,              // 需求量
                earlyInventory: item.earlyInventory || 0,    // 早库存（昨日剩余）
                stockAmount: item.stockAmount || 0,          // 入库量（今日新入）
                inventory: Math.round(inventory * 100) / 100,// 实际库存（计算值，保留2位小数）
                lack: Math.round(lackAmount * 100) / 100,    // 缺货量（计算值，保留2位小数）
                fillRate: fillRate,                          // 满足率（计算值，百分比）
                status: status                               // 状态（计算值，充足/缺货）
            };
        });

        // ========== 第二步：计算汇总信息 ==========
        // 提供整体概览，让 AI 快速理解数据全貌
        const summary = {
            // 基础统计
            totalProducts: transformedData.length,                                    // 产品总数
            shortageCount: transformedData.filter(x => x.lack > 0).length,            // 缺货产品数
            sufficientCount: transformedData.filter(x => x.lack === 0).length,        // 充足产品数

            // 缺货统计
            totalShortage: Math.round(                                                // 总缺货量（所有产品）
                transformedData.reduce((sum, x) => sum + x.lack, 0) * 100
            ) / 100,

            // 满足率统计
            avgFillRate: transformedData.length > 0                                   // 平均满足率
                ? parseFloat((
                    transformedData.reduce((sum, x) => sum + x.fillRate, 0) /
                    transformedData.length
                ).toFixed(1))
                : 0,

            // 库存统计
            totalEarlyInventory: Math.round(                                          // 总早库存
                transformedData.reduce((sum, x) => sum + x.earlyInventory, 0) * 100
            ) / 100,
            totalStockAmount: Math.round(                                             // 总入库量
                transformedData.reduce((sum, x) => sum + x.stockAmount, 0) * 100
            ) / 100
        };

        // ========== 返回结果 ==========
        return {
            data: transformedData,   // 转换后的产品数据列表
            summary: summary         // 汇总统计信息
        };
    }

    /**
     * 验证日期格式
     */
    validateDateFormat(dateString, fieldName = "日期") {
        const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
        if (!dateRegex.test(dateString)) {
            throw new Error(`${fieldName} 格式错误！请使用 YYYY-MM-DD 格式，例如：${getCurrentFormattedDate()}`);
        }

        // 验证日期是否有效
        const date = new Date(dateString);
        if (isNaN(date.getTime())) {
            throw new Error(`${fieldName} 不是有效的日期！请检查日期是否正确`);
        }

        return true;
    }

    /**
     * 处理API1的工具调用
     */
    async handleToolCall(toolName, args) {
        switch (toolName) {

            case "inventory_query_tool":

                // 如果没有提供stockDate，使用今天的日期
                args.stockDate = args.stockDate || getCurrentFormattedDate();
                // 如果没有提供nameLike，使用空字符串
                args.nameLike = args.nameLike || '';
                // 如果没有提供limit，使用默认值10
                const limit = args.limit || 10;
                console.error('使用日期:', args.stockDate);
                console.error('返回条数限制:', limit);

                if (false) { // 原来的检查逻辑，已禁用
                    throw new Error("stockDate 是必填参数！请提供入库日期，格式：YYYY-MM-DD");
                }

                // 验证日期格式
                this.validateDateFormat(args.stockDate, "入库日期");

                // 记录开始时间
                const startTime = Date.now();
                console.error("========== API 查询开始 ==========");
                console.error("开始时间:", new Date().toISOString());
                console.error("查询参数:", JSON.stringify(args, null, 2));

                try {
                    const result = await this.get("/api/v1/available-inventory/getDataByParams", args);

                    // 记录结束时间
                    const endTime = Date.now();
                    const duration = endTime - startTime;

                    console.error("========== API 查询成功 ==========");
                    console.error("结束时间:", new Date().toISOString());
                    console.error("耗时:", duration, "毫秒 (", (duration / 1000).toFixed(2), "秒)");

                    // 统计返回数据并应用 limit
                    if (result && result.data && Array.isArray(result.data)) {
                        const originalCount = result.data.length;
                        console.error("API返回数据条数:", originalCount);

                        // 应用 limit 截取数据
                        if (originalCount > limit) {
                            result.data = result.data.slice(0, limit);
                            console.error("应用limit限制，截取前", limit, "条数据");
                        }

                        // ========== 🚀 关键优化: 转换数据结构 ==========
                        // 将原始 API 返回的 18 字段数据转换为 9 字段优化数据
                        // 目的：减少 AI 推理负担，加快响应速度
                        console.error("========== 开始转换数据结构 ==========");
                        const transformed = this.transformInventoryData(result.data, args);
                        console.error("✅ 转换完成，返回", transformed.data.length, "条优化数据");
                        console.error("📊 汇总信息:", JSON.stringify(transformed.summary, null, 2));

                        // 返回优化后的数据结构
                        // - data: 简化的产品数据（9个字段）
                        // - summary: 汇总统计信息（7个指标）
                        // - _meta: 元数据（分页信息）
                        return {
                            code: result.code || 0,
                            data: transformed.data,           // 优化后的产品列表
                            summary: transformed.summary,     // 汇总信息（新增）
                            _meta: {                          // 元数据（替换原 _debug）
                                originalCount: originalCount, // 原始数据总条数
                                limitApplied: limit,          // 应用的条数限制
                                hasMore: originalCount > limit // 是否还有更多数据
                            }
                        };

                    } else if (Array.isArray(result)) {
                        // 兼容处理：如果 API 直接返回数组（无 result.data 包裹）
                        const originalCount = result.length;
                        console.error("返回数据条数:", originalCount);

                        // 应用 limit 限制
                        if (originalCount > limit) {
                            result = result.slice(0, limit);
                            console.error("应用limit限制，截取前", limit, "条数据");
                        }

                        // 同样进行数据转换优化
                        console.error("========== 开始转换数据结构（数组模式）==========");
                        const transformed = this.transformInventoryData(result, args);
                        console.error("✅ 转换完成，返回", transformed.data.length, "条优化数据");

                        return {
                            code: 0,
                            data: transformed.data,
                            summary: transformed.summary,
                            _meta: {
                                originalCount: originalCount,
                                limitApplied: limit,
                                hasMore: originalCount > limit
                            }
                        };
                    } else {
                        // 兜底：返回类型不符合预期，直接返回原始结果
                        console.error("⚠️ 返回数据类型异常:", typeof result);
                        console.error("原始数据:", JSON.stringify(result).substring(0, 200));
                        return result;
                    }

                } catch (error) {
                    const endTime = Date.now();
                    const duration = endTime - startTime;

                    console.error("========== API 查询失败 ==========");
                    console.error("结束时间:", new Date().toISOString());
                    console.error("耗时:", duration, "毫秒 (", (duration / 1000).toFixed(2), "秒)");
                    console.error("错误信息:", error.message);
                    console.error("错误详情:", error.code, error.response && error.response.status);

                    throw error;
                }

            default:
                throw new Error(`未知的工具: ${toolName}`);
        }
    }
}
