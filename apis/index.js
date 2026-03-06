/**
 * APIs模块入口
 * 在这里导入和注册所有的API模块
 */
import { APIRegistry } from "./registry.js";
import { API1 } from "./api1.js";


// 创建注册器
const registry = new APIRegistry();

// 注册所有API模块
// 添加新的API时，只需要在这里导入并注册即可
registry.register(new API1());


export default registry;
